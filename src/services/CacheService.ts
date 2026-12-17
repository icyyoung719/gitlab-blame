import * as vscode from "vscode";
import { CONFIG_KEYS, DEFAULTS, TIME_CONSTANTS } from "@constants";
import { ICacheService } from "@interfaces/ICacheService";
import { MergeRequest, MergeRequestStats } from "@interfaces/types";

interface CacheEntry {
  value: MergeRequest | null;
  expiresAt: number;
}

/**
 * Service for caching commit SHA to MR mappings
 * Implements TTL-based expiration; invalidation is TTL-based or manual
 */
export class CacheService implements ICacheService {
  private cache = new Map<string, CacheEntry>();
  private ttlMs: number;
  private disposables: vscode.Disposable[] = [];

  constructor() {
    // Get TTL from configuration (in seconds), convert to milliseconds
    const config = vscode.workspace.getConfiguration();
    const ttlSeconds = config.get<number>(
      CONFIG_KEYS.CACHE_TTL,
      DEFAULTS.CACHE_TTL_SECONDS,
    );
    this.ttlMs = ttlSeconds * TIME_CONSTANTS.MS_PER_SECOND;
  }

  /**
   * Initialize cache configuration listeners.
   */
  initialize(): void {
    this.disposables.push(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration(CONFIG_KEYS.CACHE_TTL)) {
          const config = vscode.workspace.getConfiguration();
          const ttlSeconds = config.get<number>(
            CONFIG_KEYS.CACHE_TTL,
            DEFAULTS.CACHE_TTL_SECONDS,
          );
          this.ttlMs = ttlSeconds * TIME_CONSTANTS.MS_PER_SECOND;
        }
      }),
    );
  }

  /**
   * Create a cache key from provider ID, repository scope and commit SHA.
   * The scope prevents identical commit SHAs in different repositories from
   * sharing an MR result; the provider ID prevents GitLab/GitHub collisions.
   */
  private getCacheKey(
    providerId: string,
    sha: string,
    scope?: string,
  ): string {
    return `${providerId}:${scope ?? ""}:${sha}`;
  }

  /**
   * Get a cached MR for a commit SHA
   * @param providerId The VCS provider ID (e.g., 'gitlab', 'github')
   * @param sha The commit SHA
   * @param scope Optional repository scope (host and project path)
   * @returns The cached MR, null if cached as "no MR", or undefined if not in cache
   */
  get(
    providerId: string,
    sha: string,
    scope?: string,
  ): MergeRequest | null | undefined {
    const key = this.getCacheKey(providerId, sha, scope);
    const entry = this.cache.get(key);

    if (!entry) {
      return undefined;
    }

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }

    return entry.value;
  }

  /**
   * Cache an MR (or null for "no MR found") for a commit SHA
   * @param providerId The VCS provider ID (e.g., 'gitlab', 'github')
   * @param sha The commit SHA
   * @param mr The MR to cache, or null if no MR was found
   * @param scope Optional repository scope (host and project path)
   */
  set(
    providerId: string,
    sha: string,
    mr: MergeRequest | null,
    scope?: string,
  ): void {
    // Don't cache if TTL is 0 (caching disabled)
    if (this.ttlMs <= 0) {
      return;
    }

    const key = this.getCacheKey(providerId, sha, scope);
    this.cache.set(key, {
      value: mr,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  /**
   * Check if a SHA is in the cache (and not expired)
   * @param providerId The VCS provider ID (e.g., 'gitlab', 'github')
   * @param sha The commit SHA
   * @param scope Optional repository scope (host and project path)
   * @returns true if the SHA is cached
   */
  has(providerId: string, sha: string, scope?: string): boolean {
    return this.get(providerId, sha, scope) !== undefined;
  }

  /**
   * Update an existing cached MR with stats data
   * @param providerId The VCS provider ID (e.g., 'gitlab', 'github')
   * @param sha The commit SHA
   * @param stats The stats to add to the cached MR
   * @param scope Optional repository scope (host and project path)
   * @returns true if cache was updated, false if entry not found or expired
   */
  updateStats(
    providerId: string,
    sha: string,
    stats: MergeRequestStats,
    scope?: string,
  ): boolean {
    const key = this.getCacheKey(providerId, sha, scope);
    const entry = this.cache.get(key);

    if (!entry) {
      return false;
    }

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return false;
    }

    if (!entry.value) {
      return false;
    }

    entry.value.stats = { ...stats };
    return true;
  }

  /**
   * Clear all cached entries
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get the current cache size
   */
  get size(): number {
    return this.cache.size;
  }

  /**
   * Dispose of all resources
   */
  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
    this.cache.clear();
  }
}
