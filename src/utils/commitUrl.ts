import { VCS_PROVIDERS } from "@constants";

/**
 * Build the browser URL for a commit from parsed remote information.
 * Constructing it locally gives commits without an MR a useful link without another API call.
 */
export function buildCommitUrl(
  providerId: string,
  hostUrl: string,
  projectPath: string,
  commitSha: string,
): string | undefined {
  const host = hostUrl.replace(/\/+$/, "");
  const path = projectPath.replace(/^\/+|\/+$/g, "");
  if (!host || !path || !commitSha) {
    return undefined;
  }

  const encodedSha = encodeURIComponent(commitSha);
  switch (providerId) {
    case VCS_PROVIDERS.GITLAB:
      return `${host}/${path}/-/commit/${encodedSha}`;
    case VCS_PROVIDERS.GITHUB:
      return `${host}/${path}/commit/${encodedSha}`;
    default:
      return undefined;
  }
}
