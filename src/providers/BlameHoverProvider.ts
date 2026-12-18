import * as vscode from "vscode";
import { CONFIG_KEYS, DEFAULTS, VcsProviderId } from "@constants";
import { ICacheService } from "@interfaces/ICacheService";
import { IHoverContentService } from "@interfaces/IHoverContentService";
import { IVcsProvider } from "@interfaces/IVcsProvider";
import {
  BlameInfo,
  MergeRequest,
  RemoteInfo,
  VcsError,
} from "@interfaces/types";
import { logger } from "@services/ErrorLogger";
import { GitService } from "@services/GitService";
import { VcsProviderFactory } from "@services/VcsProviderFactory";
import { buildCommitUrl } from "@utils/commitUrl";

/**
 * Callback for handling VCS errors with UI
 */
export type VcsErrorHandler = (error: VcsError, provider: IVcsProvider) => void;

/**
 * Identify the repository so the same SHA cannot mix MR data across repositories.
 */
function getCacheScope(remoteInfo: RemoteInfo): string {
  return `${remoteInfo.host.toLowerCase()}|${remoteInfo.projectPath}`;
}

/**
 * Provides hover information for git blame with MR/PR links
 * Works with any VCS provider (GitLab, GitHub, etc.) via VcsProviderFactory
 */
export class BlameHoverProvider
  implements vscode.HoverProvider, vscode.Disposable
{
  private pendingRequests = new Map<string, Promise<MergeRequest | null>>();
  private pendingStatsRequests = new Map<string, Promise<void>>();

  constructor(
    private gitService: GitService,
    private vcsProviderFactory: VcsProviderFactory,
    private cacheService: ICacheService,
    private hoverContentService: IHoverContentService,
    private onVcsError?: VcsErrorHandler,
  ) {}

  async provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
  ): Promise<vscode.Hover | null> {
    // Avoid running a full-file git blame for every hover in workspaces that
    // this extension cannot serve. Large unrelated repositories are common.
    const remoteUrl = this.gitService.getRemoteUrl(document.uri);
    if (!remoteUrl || !this.vcsProviderFactory.detectProvider(remoteUrl)) {
      logger.debug(
        `Hover skipped for ${document.uri.fsPath}: no enabled provider matches this repository`,
      );
      return null;
    }

    const blameInfo = await this.gitService.getBlameForLine(
      document.uri,
      position.line,
      document.version,
    );

    if (!blameInfo) {
      // No blame info (uncommitted line or error)
      return null;
    }

    if (token.isCancellationRequested) {
      return null;
    }

    const content = await this.buildHoverContent(
      document.uri,
      blameInfo,
      token,
    );

    if (!content) {
      return null;
    }

    return new vscode.Hover(content);
  }

  /**
   * Build the hover content with an MR link, falling back to the commit page.
   * Returns null when there is neither content nor a pending request.
   */
  private async buildHoverContent(
    uri: vscode.Uri,
    blameInfo: BlameInfo,
    token: vscode.CancellationToken,
  ): Promise<vscode.MarkdownString | null> {
    const md = new vscode.MarkdownString();
    md.isTrusted = true;
    md.supportHtml = true;
    md.supportThemeIcons = true;

    const mrResult = await this.getMergeRequestInfo(uri, blameInfo.sha, token);

    // Get provider for prefix
    const remoteUrl = this.gitService.getRemoteUrl(uri);
    const provider = remoteUrl
      ? this.vcsProviderFactory.detectProvider(remoteUrl)
      : undefined;
    const remoteInfo =
      provider && remoteUrl ? provider.parseRemoteUrl(remoteUrl) : null;
    const commitUrl =
      provider && remoteInfo
        ? buildCommitUrl(
            provider.id,
            remoteInfo.host,
            remoteInfo.projectPath,
            blameInfo.sha,
          )
        : undefined;

    const content = this.hoverContentService.formatRichHoverContent(
      mrResult.mr,
      provider?.id as VcsProviderId | undefined,
      {
        loading: mrResult.loading,
        statsLoading: mrResult.statsLoading,
        showStats: vscode.workspace
          .getConfiguration()
          .get<boolean>(
            CONFIG_KEYS.SHOW_CHANGE_STATS,
            DEFAULTS.SHOW_CHANGE_STATS,
          ),
        commitUrl,
        commitSha: blameInfo.sha,
      },
    );

    if (!content) {
      return null;
    }

    md.appendMarkdown(content);
    return md;
  }

  /**
   * Get MR info from cache or fetch from API
   */
  private async getMergeRequestInfo(
    uri: vscode.Uri,
    sha: string,
    token: vscode.CancellationToken,
  ): Promise<{
    mr: MergeRequest | null;
    loading: boolean;
    checked: boolean;
    statsLoading: boolean;
  }> {
    const remoteUrl = this.gitService.getRemoteUrl(uri);
    if (!remoteUrl) {
      logger.debug(`MR lookup skipped for ${uri.fsPath}: no readable origin remote`);
      return { mr: null, loading: false, checked: false, statsLoading: false };
    }

    const provider = this.vcsProviderFactory.detectProvider(remoteUrl);
    if (!provider) {
      logger.debug(`MR lookup skipped for ${uri.fsPath}: no enabled provider`);
      return { mr: null, loading: false, checked: false, statsLoading: false };
    }

    const remoteInfo = provider.parseRemoteUrl(remoteUrl);
    if (!remoteInfo) {
      logger.debug(
        `MR lookup skipped for ${uri.fsPath}: could not parse the remote URL`,
      );
      return { mr: null, loading: false, checked: false, statsLoading: false };
    }
    const scope = getCacheScope(remoteInfo);
    const label = `${provider.name} ${remoteInfo.projectPath}@${sha}`;
    const showChangeStats = vscode.workspace
      .getConfiguration()
      .get<boolean>(
        CONFIG_KEYS.SHOW_CHANGE_STATS,
        DEFAULTS.SHOW_CHANGE_STATS,
      );

    const cached = this.cacheService.get(provider.id, sha, scope);
    if (cached !== undefined) {
      // Cache hit (could be MR or null for "no MR")
      if (cached && !cached.stats && showChangeStats) {
        logger.debug(`Hover ${label}: cache hit, loading missing stats`);
        await this.triggerStatsFetch(provider, remoteInfo, cached, sha);
      }
      logger.info(
        `Hover ${label}: cache hit -> ${cached ? `MR !${cached.iid}` : "no MR"}`,
      );
      return { mr: cached, loading: false, checked: true, statsLoading: false };
    }

    const pendingKey = `${provider.id}:${scope}:${sha}`;
    if (this.pendingRequests.has(pendingKey)) {
      logger.debug(`Hover ${label}: MR lookup already in flight`);
      return { mr: null, loading: true, checked: false, statsLoading: false };
    }

    if (!provider.hasToken()) {
      logger.debug(
        `Hover ${label}: skipped MR lookup because no token is configured`,
      );
      return { mr: null, loading: false, checked: false, statsLoading: false };
    }

    logger.debug(`Hover ${label}: cache miss -> requesting MR list`);
    const requestPromise = this.fetchAndCacheMR(provider, remoteInfo, sha);
    this.pendingRequests.set(pendingKey, requestPromise);

    let mr: MergeRequest | null;
    try {
      mr = await Promise.race([
        requestPromise,
        new Promise<null>((resolve) => {
          token.onCancellationRequested(() => resolve(null));
        }),
      ]);
    } finally {
      this.pendingRequests.delete(pendingKey);
    }

    if (token.isCancellationRequested) {
      logger.debug(`Hover ${label}: MR lookup cancelled by VS Code`);
      return {
        mr: null,
        loading: false,
        checked: false,
        statsLoading: false,
      };
    }

    if (mr && !mr.stats && showChangeStats) {
      await this.triggerStatsFetch(provider, remoteInfo, mr, sha);
    }

    return { mr, loading: false, checked: true, statsLoading: false };
  }

  /**
   * Fetch stats and wait for them before the hover is returned.
   * Concurrent hovers for the same commit share the in-flight promise.
   */
  private triggerStatsFetch(
    provider: IVcsProvider,
    remoteInfo: RemoteInfo,
    mr: MergeRequest,
    sha: string,
  ): Promise<void> {
    const scope = getCacheScope(remoteInfo);
    const statsKey = `${provider.id}:${scope}:stats:${sha}`;

    const pending = this.pendingStatsRequests.get(statsKey);
    if (pending) {
      logger.debug(
        `Stats lookup already in flight for ${provider.name} !${mr.iid} (${sha})`,
      );
      return pending;
    }

    const promise = this.fetchStats(
      provider,
      remoteInfo,
      mr,
      sha,
      scope,
      statsKey,
    );
    this.pendingStatsRequests.set(statsKey, promise);
    return promise;
  }

  private async fetchStats(
    provider: IVcsProvider,
    remoteInfo: RemoteInfo,
    mr: MergeRequest,
    sha: string,
    scope: string,
    statsKey: string,
  ): Promise<void> {
    try {
      const result = await provider.getMergeRequestStats(
        remoteInfo.projectPath,
        mr.iid,
        remoteInfo.host,
      );
      if (result.success && result.data) {
        this.cacheService.updateStats(provider.id, sha, result.data, scope);
        logger.debug(
          `Stats loaded for ${provider.name} !${mr.iid} (${remoteInfo.projectPath}@${sha})`,
        );
      } else {
        if (!result.success && result.error) {
          logger.warn(
            provider.name,
            `Stats lookup failed for MR !${mr.iid}`,
            `${result.error.type}${result.error.statusCode ? ` (${result.error.statusCode})` : ""}: ${result.error.message}`,
            {
              projectPath: remoteInfo.projectPath,
              sha,
              host: remoteInfo.host,
            },
          );
        } else {
          logger.debug(
            `Stats unavailable for ${provider.name} !${mr.iid} (${remoteInfo.projectPath}@${sha})`,
          );
        }
        // Record the attempt (empty stats) so the next hover does not retry the
        // lookup on every hover until the cache entry expires.
        this.cacheService.updateStats(provider.id, sha, {}, scope);
      }
    } catch (error) {
      logger.error(
        provider.name,
        `Stats fetch failed for MR !${mr.iid} (${remoteInfo.projectPath}@${sha})`,
        error,
        { projectPath: remoteInfo.projectPath, sha, host: remoteInfo.host },
      );
      this.cacheService.updateStats(provider.id, sha, {}, scope);
    } finally {
      this.pendingStatsRequests.delete(statsKey);
    }
  }

  /**
   * Dispose of resources and clear pending requests
   */
  dispose(): void {
    this.pendingRequests.clear();
    this.pendingStatsRequests.clear();
  }

  /**
   * Fetch MR from API and cache the result
   */
  private async fetchAndCacheMR(
    provider: IVcsProvider,
    remoteInfo: RemoteInfo,
    sha: string,
  ): Promise<MergeRequest | null> {
    const scope = getCacheScope(remoteInfo);
    const result = await provider.getMergeRequestForCommit(
      remoteInfo.projectPath,
      sha,
      remoteInfo.host,
    );

    if (!result.success && result.error) {
      logger.warn(
        provider.name,
        `MR lookup failed for ${remoteInfo.projectPath}@${sha}`,
        `${result.error.type}${result.error.statusCode ? ` (${result.error.statusCode})` : ""}: ${result.error.message}`,
        { projectPath: remoteInfo.projectPath, sha, host: remoteInfo.host },
      );
    }

    if (!result.success && result.error) {
      if (this.onVcsError) {
        this.onVcsError(result.error, provider);
      }
      // Cache null to avoid repeated errors
      this.cacheService.set(provider.id, sha, null, scope);
      return null;
    }

    const mr = result.data ?? null;
    this.cacheService.set(provider.id, sha, mr, scope);
    logger.info(
      `MR lookup: ${provider.name} ${remoteInfo.projectPath}@${sha} -> ${
        mr ? `MR !${mr.iid}` : "no MR (commit fallback)"
      } (API, cached)`,
    );
    return mr;
  }
}
