import { MergeRequest, MergeRequestStats } from "./types";

/**
 * Interface for cache service implementations
 */
export interface ICacheService {
  /**
   * Initialize cache configuration listeners.
   */
  initialize(): void;

  /**
   * Get a cached MR for a commit SHA
   * @param providerId The VCS provider ID (e.g., 'gitlab', 'github')
   * @param sha The commit SHA
   * @param scope Optional repository scope (host and project path) to isolate identical SHAs across repositories
   * @returns The cached MR, null if cached as "no MR", or undefined if not in cache
   */
  get(
    providerId: string,
    sha: string,
    scope?: string,
  ): MergeRequest | null | undefined;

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
  ): void;

  /**
   * Check if a SHA is in the cache (and not expired)
   * @param providerId The VCS provider ID (e.g., 'gitlab', 'github')
   * @param sha The commit SHA
   * @param scope Optional repository scope (host and project path)
   * @returns true if the SHA is cached
   */
  has(providerId: string, sha: string, scope?: string): boolean;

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
  ): boolean;

  /**
   * Clear all cached entries
   */
  clear(): void;

  /**
   * Get the current cache size
   */
  readonly size: number;

  /**
   * Dispose of all resources
   */
  dispose(): void;
}
