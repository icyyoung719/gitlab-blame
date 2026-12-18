import * as vscode from "vscode";
import {
  CONFIG_KEYS,
  SECRET_KEYS,
  COMMANDS,
  DEFAULTS,
  VCS_PROVIDERS,
  DISPLAY_MODES,
  DisplayMode,
} from "@constants";
import { IVcsProvider } from "@interfaces/IVcsProvider";
import { VcsError, VcsErrorType } from "@interfaces/types";
import { BlameDecorationProvider } from "@providers/BlameDecorationProvider";
import { BlameHoverProvider } from "@providers/BlameHoverProvider";
import { GitHubProvider } from "@providers/vcs/GitHubProvider";
import { GitLabProvider } from "@providers/vcs/GitLabProvider";
import { CacheService } from "@services/CacheService";
import { logger } from "@services/ErrorLogger";
import { GitService } from "@services/GitService";
import { HoverContentService } from "@services/HoverContentService";
import { TokenService } from "@services/TokenService";
import { VcsProviderFactory } from "@services/VcsProviderFactory";

// Extension-wide output channel for error logging
let outputChannel: vscode.OutputChannel;

// Service instances (encapsulated in object to avoid global mutation)
interface ExtensionState {
  gitService?: GitService;
  cacheService?: CacheService;
  tokenService?: TokenService;
  vcsProviderFactory?: VcsProviderFactory;
  decorationProvider?: BlameDecorationProvider;
}

const state: ExtensionState = {};

/**
 * Extension API exposed for testing
 */
export interface ExtensionApi {
  getGitService: () => GitService | undefined;
  getVcsProviderFactory: () => VcsProviderFactory | undefined;
  getCacheService: () => CacheService | undefined;
  getDecorationProvider: () => BlameDecorationProvider | undefined;
  getTokenService: () => TokenService | undefined;
}

export async function activate(
  context: vscode.ExtensionContext,
): Promise<ExtensionApi> {
  // Create output channel for error logging
  outputChannel = vscode.window.createOutputChannel("GitLab Blame");
  context.subscriptions.push(outputChannel);

  // Initialize centralized error logger
  logger.initialize(outputChannel);

  state.gitService = new GitService();
  const gitInitialized = await state.gitService.initialize();

  if (!gitInitialized) {
    const error = state.gitService.getInitializationError();
    logger.error(
      "Extension",
      "Failed to initialize Git",
      error || "Unknown error",
    );
    void vscode.window.showErrorMessage(
      `GitLab Blame: Failed to initialize Git - ${error}`,
    );
  }

  state.tokenService = new TokenService(context.secrets);
  await state.tokenService.loadTokens();

  state.vcsProviderFactory = new VcsProviderFactory();

  const config = vscode.workspace.getConfiguration();
  logger.setVerbose(
    config.get<boolean>(
      CONFIG_KEYS.VERBOSE_LOGGING,
      DEFAULTS.VERBOSE_LOGGING,
    ),
  );
  const gitlabUrl = config.get<string>(
    CONFIG_KEYS.GITLAB_URL,
    DEFAULTS.GITLAB_URL,
  );
  const gitlabProvider = new GitLabProvider(gitlabUrl);
  const gitlabToken = state.tokenService.getToken(VCS_PROVIDERS.GITLAB);
  gitlabProvider.setToken(gitlabToken);
  state.vcsProviderFactory.registerProvider(gitlabProvider);

  const githubUrl = config.get<string>(
    CONFIG_KEYS.GITHUB_URL,
    DEFAULTS.GITHUB_URL,
  );
  const githubProvider = new GitHubProvider(githubUrl);
  const githubToken = state.tokenService.getToken(VCS_PROVIDERS.GITHUB);
  githubProvider.setToken(githubToken);
  state.vcsProviderFactory.registerProvider(githubProvider);
  state.vcsProviderFactory.setEnabledProviders(
    getExplicitlyConfiguredProviders(),
  );

  state.cacheService = new CacheService();
  state.cacheService.initialize();

  // Create shared hover content service
  const hoverContentService = new HoverContentService();

  const hoverProvider = new BlameHoverProvider(
    state.gitService,
    state.vcsProviderFactory,
    state.cacheService,
    hoverContentService,
    handleVcsError,
  );

  // Get display mode configuration
  const displayMode = config.get<string>(
    CONFIG_KEYS.DISPLAY_MODE,
    DEFAULTS.DISPLAY_MODE,
  );

  state.decorationProvider = new BlameDecorationProvider(
    state.gitService,
    state.vcsProviderFactory,
    state.cacheService,
    hoverContentService,
    displayMode as DisplayMode,
    handleVcsError,
  );

  // Conditionally activate decoration provider
  if (
    displayMode === DISPLAY_MODES.INLINE ||
    displayMode === DISPLAY_MODES.BOTH
  ) {
    state.decorationProvider.activate();
  }

  // Conditionally register hover provider
  if (
    displayMode === DISPLAY_MODES.HOVER ||
    displayMode === DISPLAY_MODES.BOTH
  ) {
    context.subscriptions.push(
      vscode.languages.registerHoverProvider({ scheme: "file" }, hoverProvider),
    );
  }

  // Listen for secret changes (e.g., token updated externally)
  context.subscriptions.push(
    context.secrets.onDidChange(async (e) => {
      if (e.key === SECRET_KEYS.GITLAB_TOKEN) {
        const token = await context.secrets.get(SECRET_KEYS.GITLAB_TOKEN);
        if (state.tokenService && token) {
          await state.tokenService.setToken(VCS_PROVIDERS.GITLAB, token);
        }
        const provider = state.vcsProviderFactory?.getProvider(
          VCS_PROVIDERS.GITLAB,
        );
        if (provider) {
          provider.setToken(token);
          provider.resetErrorState();
        }
      }

      if (e.key === SECRET_KEYS.GITHUB_TOKEN) {
        const token = await context.secrets.get(SECRET_KEYS.GITHUB_TOKEN);
        if (state.tokenService && token) {
          await state.tokenService.setToken(VCS_PROVIDERS.GITHUB, token);
        }
        const provider = state.vcsProviderFactory?.getProvider(
          VCS_PROVIDERS.GITHUB,
        );
        if (provider) {
          provider.setToken(token);
          provider.resetErrorState();
        }
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(CONFIG_KEYS.VERBOSE_LOGGING)) {
        logger.setVerbose(
          vscode.workspace
            .getConfiguration()
            .get<boolean>(
              CONFIG_KEYS.VERBOSE_LOGGING,
              DEFAULTS.VERBOSE_LOGGING,
            ),
        );
      }

      if (e.affectsConfiguration(CONFIG_KEYS.GITLAB_URL)) {
        const config = vscode.workspace.getConfiguration();
        const newUrl = config.get<string>(
          CONFIG_KEYS.GITLAB_URL,
          DEFAULTS.GITLAB_URL,
        );
        const provider = state.vcsProviderFactory?.getProvider(
          VCS_PROVIDERS.GITLAB,
        );
        if (provider) {
          provider.setHostUrl(newUrl);
        }
      }

      if (e.affectsConfiguration(CONFIG_KEYS.GITHUB_URL)) {
        const config = vscode.workspace.getConfiguration();
        const newUrl = config.get<string>(
          CONFIG_KEYS.GITHUB_URL,
          DEFAULTS.GITHUB_URL,
        );
        const provider = state.vcsProviderFactory?.getProvider(
          VCS_PROVIDERS.GITHUB,
        );
        if (provider) {
          provider.setHostUrl(newUrl);
        }
      }

      if (
        e.affectsConfiguration(CONFIG_KEYS.GITLAB_URL) ||
        e.affectsConfiguration(CONFIG_KEYS.GITHUB_URL)
      ) {
        state.vcsProviderFactory?.setEnabledProviders(
          getExplicitlyConfiguredProviders(),
        );
      }

      if (e.affectsConfiguration(CONFIG_KEYS.DISPLAY_MODE)) {
        void vscode.window
          .showInformationMessage(
            "Display mode changed. Reload window to apply changes.",
            "Reload",
          )
          .then((action) => {
            if (action === "Reload") {
              void vscode.commands.executeCommand(
                "workbench.action.reloadWindow",
              );
            }
          });
      }

      if (
        e.affectsConfiguration(CONFIG_KEYS.GITLAB_URL) ||
        e.affectsConfiguration(CONFIG_KEYS.GITHUB_URL) ||
        e.affectsConfiguration(CONFIG_KEYS.DISPLAY_MODE) ||
        e.affectsConfiguration(CONFIG_KEYS.CACHE_TTL) ||
        e.affectsConfiguration(CONFIG_KEYS.SHOW_CHANGE_STATS) ||
        e.affectsConfiguration(CONFIG_KEYS.VERBOSE_LOGGING)
      ) {
        logger.info("Configuration changed");
        logConfigurationSummary();
      }
    }),
  );

  registerCommands(context);
  logger.info(
    `GitLab Blame ${getExtensionVersion(context)} activated (VS Code ${vscode.version})`,
  );
  logConfigurationSummary();

  // Return API for testing
  return {
    getGitService: () => state.gitService,
    getVcsProviderFactory: () => state.vcsProviderFactory,
    getCacheService: () => state.cacheService,
    getDecorationProvider: () => state.decorationProvider,
    getTokenService: () => state.tokenService,
  };
}

/**
 * Handle VCS errors by showing appropriate UI
 * This is the central error handler called by BlameHoverProvider
 */
function handleVcsError(error: VcsError, provider: IVcsProvider): void {
  const context = `${error.type}${error.statusCode ? ` (${error.statusCode})` : ""}`;

  if (!error.shouldShowUI) {
    logger.warn(provider.name, context, error.message);
    return;
  }

  logger.error(provider.name, context, error.message);

  switch (error.type) {
    case VcsErrorType.NoToken:
      void vscode.window
        .showWarningMessage(
          `${provider.name} Blame: No Personal Access Token configured.`,
          "Set Token",
        )
        .then((action) => {
          if (action === "Set Token") {
            void vscode.commands.executeCommand(COMMANDS.SET_TOKEN);
          }
        });
      break;

    case VcsErrorType.InvalidToken:
      void vscode.window
        .showErrorMessage(
          `${provider.name} Blame: Invalid or expired token. Please update your Personal Access Token.`,
          "Set Token",
        )
        .then((action) => {
          if (action === "Set Token") {
            void vscode.commands.executeCommand(COMMANDS.SET_TOKEN);
          }
        });
      break;

    case VcsErrorType.RateLimited:
      void vscode.window.showWarningMessage(
        `${provider.name} Blame: API rate limited. Please try again later.`,
      );
      break;

    case VcsErrorType.NetworkError:
      void vscode.window.showErrorMessage(
        `${provider.name} Blame: Network error. ${error.message}`,
      );
      break;

    default:
      logger.error(provider.name, "Unknown error", error);
  }
}

/**
 * Auto-detect VCS provider from current workspace's git remote
 * @returns The detected provider or undefined if not detected
 */
function detectCurrentProvider(): IVcsProvider | undefined {
  if (!state.gitService || !state.vcsProviderFactory) {
    return undefined;
  }

  const activeEditor = vscode.window.activeTextEditor;
  if (!activeEditor) {
    return undefined;
  }

  const remoteUrl = state.gitService.getRemoteUrl(activeEditor.document.uri);
  if (!remoteUrl) {
    return undefined;
  }

  return state.vcsProviderFactory.detectProvider(remoteUrl);
}

/**
 * Check whether a provider URL was explicitly configured.
 * Built-in default URLs do not opt a workspace into background provider detection.
 */
function isProviderConfigured(section: string): boolean {
  const inspected = vscode.workspace
    .getConfiguration()
    .inspect<string>(section);
  if (!inspected) {
    return false;
  }

  return [
    inspected.globalValue,
    inspected.workspaceValue,
    inspected.workspaceFolderValue,
  ].some(
    (value) => typeof value === "string" && value.trim().length > 0,
  );
}

/**
 * Providers enabled in this window. A provider must have an explicit URL in
 * user or workspace settings; its default URL alone is not an opt-in.
 */
function getExplicitlyConfiguredProviders(): Set<string> {
  const enabled = new Set<string>();
  if (isProviderConfigured(CONFIG_KEYS.GITLAB_URL)) {
    enabled.add(VCS_PROVIDERS.GITLAB);
  }
  if (isProviderConfigured(CONFIG_KEYS.GITHUB_URL)) {
    enabled.add(VCS_PROVIDERS.GITHUB);
  }
  return enabled;
}

function getExtensionVersion(context: vscode.ExtensionContext): string {
  const packageJSON: unknown = context.extension.packageJSON;
  if (
    packageJSON &&
    typeof packageJSON === "object" &&
    "version" in packageJSON &&
    typeof packageJSON.version === "string"
  ) {
    return packageJSON.version;
  }
  return "unknown";
}

/**
 * Log the state a user needs to tell why MR lookup is or is not running.
 * Never logs token values or request headers.
 */
function logConfigurationSummary(): void {
  const config = vscode.workspace.getConfiguration();
  const folders =
    vscode.workspace.workspaceFolders
      ?.map((folder) => folder.uri.fsPath)
      .join(", ") ?? "(no workspace folder)";
  logger.info(`Workspace: ${folders}`);
  logger.info(
    `Settings: displayMode=${String(
      config.get(CONFIG_KEYS.DISPLAY_MODE, DEFAULTS.DISPLAY_MODE),
    )}; cacheTTL=${String(
      config.get(CONFIG_KEYS.CACHE_TTL, DEFAULTS.CACHE_TTL_SECONDS),
    )}s; showChangeStats=${String(
      config.get(CONFIG_KEYS.SHOW_CHANGE_STATS, DEFAULTS.SHOW_CHANGE_STATS),
    )}; verboseLogging=${String(
      config.get(CONFIG_KEYS.VERBOSE_LOGGING, DEFAULTS.VERBOSE_LOGGING),
    )}`,
  );

  const factory = state.vcsProviderFactory;
  const providers = factory?.getAllProviders() ?? [];
  for (const provider of providers) {
    const enabled = factory?.isProviderEnabled(provider.id) ?? false;
    logger.info(
      `Provider ${provider.name}: enabled=${String(enabled)}; url=${provider.getHostUrl()}; token=${
        provider.hasToken() ? "configured" : "missing"
      }`,
    );
  }
  if (
    providers.length > 0 &&
    !providers.some((provider) => factory?.isProviderEnabled(provider.id))
  ) {
    logger.info(
      "No provider is enabled for this workspace. Explicitly set gitlabBlame.gitlabUrl or gitlabBlame.githubUrl to enable MR lookup.",
    );
  }
  logger.info(
    `Git extension: ${
      state.gitService?.isInitialized() ? "connected" : "not connected"
    }; repositories=${String(
      state.gitService?.getAPI()?.repositories.length ?? 0,
    )}`,
  );
}

/**
 * Register all extension commands
 */
function registerCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.SET_TOKEN, async () => {
      let detectedProvider = detectCurrentProvider();

      if (!detectedProvider) {
        const selected = await vscode.window.showQuickPick(
          ["GitLab", "GitHub"],
          {
            placeHolder: "Select VCS provider",
            ignoreFocusOut: true,
          },
        );

        if (!selected) {
          return;
        }

        const providerId =
          selected === "GitLab" ? VCS_PROVIDERS.GITLAB : VCS_PROVIDERS.GITHUB;
        detectedProvider = state.vcsProviderFactory?.getProvider(providerId);
      }

      if (!detectedProvider) {
        void vscode.window.showErrorMessage("Provider not available");
        return;
      }

      const tokenPrompt =
        detectedProvider.id === VCS_PROVIDERS.GITLAB
          ? "Enter your GitLab Personal Access Token"
          : "Enter your GitHub Personal Access Token";

      const tokenPlaceholder =
        detectedProvider.id === VCS_PROVIDERS.GITLAB
          ? "glpat-xxxxxxxxxxxxxxxxxxxx"
          : "ghp_xxxxxxxxxxxxxxxxxxxx";

      const token = await vscode.window.showInputBox({
        prompt: tokenPrompt,
        password: true,
        ignoreFocusOut: true,
        placeHolder: tokenPlaceholder,
      });

      if (token) {
        await state.tokenService?.setToken(detectedProvider.id, token);
        detectedProvider.setToken(token);
        detectedProvider.resetErrorState();

        const wasDetected = detectedProvider.id === detectCurrentProvider()?.id;
        logger.info(
          `${detectedProvider.name} token saved (${wasDetected ? "detected from workspace" : "selected manually"})`,
        );
        void vscode.window.showInformationMessage(
          `${detectedProvider.name} token saved successfully${wasDetected ? " (detected from workspace)" : ""}`,
        );
      }
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.CLEAR_CACHE, () => {
      const size = state.cacheService?.size ?? 0;
      state.cacheService?.clear();
      logger.info(`Cache cleared manually (${size} entries removed)`);
      void vscode.window.showInformationMessage(
        `GitLab Blame: Cache cleared (${size} entries removed)`,
      );
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.DELETE_TOKEN, async () => {
      let detectedProvider = detectCurrentProvider();

      if (!detectedProvider) {
        const selected = await vscode.window.showQuickPick(
          ["GitLab", "GitHub"],
          {
            placeHolder: "Select VCS provider to delete token",
            ignoreFocusOut: true,
          },
        );

        if (!selected) {
          return;
        }

        const providerId =
          selected === "GitLab" ? VCS_PROVIDERS.GITLAB : VCS_PROVIDERS.GITHUB;
        detectedProvider = state.vcsProviderFactory?.getProvider(providerId);
      }

      if (!detectedProvider || !detectedProvider.hasToken()) {
        void vscode.window.showInformationMessage(
          `${detectedProvider?.name ?? "VCS"}: No token configured`,
        );
        return;
      }

      const confirm = await vscode.window.showWarningMessage(
        `Are you sure you want to delete your ${detectedProvider.name} Personal Access Token?`,
        { modal: true },
        "Delete",
      );

      if (confirm === "Delete") {
        await state.tokenService?.deleteToken(detectedProvider.id);
        detectedProvider.setToken(undefined);
        logger.info(`${detectedProvider.name} token deleted`);
        void vscode.window.showInformationMessage(
          `${detectedProvider.name}: Token deleted successfully`,
        );
      }
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.SHOW_STATUS, async () => {
      const config = vscode.workspace.getConfiguration();
      const cacheTTL = config.get<number>(
        CONFIG_KEYS.CACHE_TTL,
        DEFAULTS.CACHE_TTL_SECONDS,
      );
      const cacheSize = state.cacheService?.size ?? 0;
      const gitInitialized = state.gitService?.isInitialized() ?? false;

      const providers = state.vcsProviderFactory?.getAllProviders() ?? [];
      const providerStatus = providers
        .map((p) => {
          const url = p.getHostUrl();
          const hasToken = p.hasToken();
          const enabled =
            state.vcsProviderFactory?.isProviderEnabled(p.id) ?? false;
          return `${p.name}:\n  URL: ${url}\n  Token: ${hasToken ? "✓" : "✗"}\n  Enabled: ${enabled ? "✓" : "✗"}`;
        })
        .join("\n\n");

      const statusItems = [
        providerStatus,
        `Cache TTL: ${cacheTTL} seconds`,
        `Cache entries: ${cacheSize}`,
        `Git extension: ${gitInitialized ? "Connected ✓" : "Not connected ✗"}`,
      ];

      const action = await vscode.window.showInformationMessage(
        `VCS Blame Status\n\n${statusItems.join("\n\n")}`,
        "Set Token",
        "Open Settings",
      );

      if (action === "Set Token") {
        void vscode.commands.executeCommand(COMMANDS.SET_TOKEN);
      } else if (action === "Open Settings") {
        void vscode.commands.executeCommand(
          "workbench.action.openSettings",
          "gitlabBlame",
        );
      }
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.TOGGLE_DISPLAY_MODE, async () => {
      const config = vscode.workspace.getConfiguration();
      const currentMode = config.get<string>(
        CONFIG_KEYS.DISPLAY_MODE,
        DEFAULTS.DISPLAY_MODE,
      );

      // Cycle through modes: hover -> inline -> both -> hover
      const modes = [
        DISPLAY_MODES.HOVER,
        DISPLAY_MODES.INLINE,
        DISPLAY_MODES.BOTH,
      ] as const;
      const currentIndex = modes.indexOf(currentMode as (typeof modes)[number]);
      const nextMode = modes[(currentIndex + 1) % modes.length];

      await config.update(
        CONFIG_KEYS.DISPLAY_MODE,
        nextMode,
        vscode.ConfigurationTarget.Global,
      );

      void vscode.window
        .showInformationMessage(
          `Display mode: ${nextMode}. Reload window to apply.`,
          "Reload",
        )
        .then((action) => {
          if (action === "Reload") {
            void vscode.commands.executeCommand(
              "workbench.action.reloadWindow",
            );
          }
        });
    }),
  );
}

export function deactivate(): void {
  state.decorationProvider?.dispose();
  state.cacheService?.dispose();
  state.vcsProviderFactory?.clear();
  state.gitService = undefined;
  state.cacheService = undefined;
  state.tokenService = undefined;
  state.vcsProviderFactory = undefined;
  state.decorationProvider = undefined;
}

/**
 * Get the GitService instance (for testing)
 */
export function getGitService(): GitService | undefined {
  return state.gitService;
}

/**
 * Get the VcsProviderFactory instance (for testing)
 */
export function getVcsProviderFactory(): VcsProviderFactory | undefined {
  return state.vcsProviderFactory;
}

/**
 * Get the CacheService instance (for testing)
 */
export function getCacheService(): CacheService | undefined {
  return state.cacheService;
}

/**
 * Get the BlameDecorationProvider instance (for testing)
 */
export function getDecorationProvider(): BlameDecorationProvider | undefined {
  return state.decorationProvider;
}

/**
 * Get the TokenService instance (for testing)
 */
export function getTokenService(): TokenService | undefined {
  return state.tokenService;
}
