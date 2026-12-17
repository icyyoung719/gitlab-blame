# Utilities API Reference

## Remote Parser

**Location**: `src/utils/remoteParser.ts`

Utilities for parsing git remote URLs to extract GitLab project information.

### Types

#### `GitLabRemoteInfo`

```typescript
interface GitLabRemoteInfo {
  host: string;        // Full URL (e.g., "https://gitlab.com")
  projectPath: string; // Project path (e.g., "group/subgroup/project")
}
```

### Functions

#### `parseGitLabRemote(remoteUrl: string): GitLabRemoteInfo | null`

Extract GitLab host and project path from a git remote URL.

**Parameters**:
- `remoteUrl`: Git remote URL (SSH or HTTPS format)

**Returns**: `GitLabRemoteInfo` or `null` if URL cannot be parsed.

**Supported Formats**:

| Format | Example | Result |
|--------|---------|--------|
| SSH | `git@gitlab.com:group/project.git` | `{ host: "https://gitlab.com", projectPath: "group/project" }` |
| HTTPS | `https://gitlab.com/group/project.git` | `{ host: "https://gitlab.com", projectPath: "group/project" }` |
| Nested Groups | `git@gitlab.com:a/b/c/project.git` | `{ host: "https://gitlab.com", projectPath: "a/b/c/project" }` |
| Self-hosted | `git@gitlab.mycompany.com:team/app.git` | `{ host: "https://gitlab.mycompany.com", projectPath: "team/app" }` |

**Examples**:

```typescript
// SSH format
parseGitLabRemote('git@gitlab.com:group/project.git');
// => { host: 'https://gitlab.com', projectPath: 'group/project' }

// HTTPS format
parseGitLabRemote('https://gitlab.example.com/org/team/project.git');
// => { host: 'https://gitlab.example.com', projectPath: 'org/team/project' }

// Self-hosted with nested groups
parseGitLabRemote('git@gitlab.enterprise.net:backend/services/api.git');
// => { host: 'https://gitlab.enterprise.net', projectPath: 'backend/services/api' }

// Invalid URL
parseGitLabRemote('not-a-url');
// => null
```

**Implementation Notes**:
- SSH URLs are matched with regex: `/^git@([^:]+):(.+?)(?:\.git)?$/`
- HTTPS URLs are parsed using `URL` constructor
- `.git` suffix is stripped from project paths
- Returns `null` for invalid URLs or empty paths

---

#### `extractProjectPath(remoteUrl: string): string | null`

Convenience function to get just the project path.

**Parameters**:
- `remoteUrl`: Git remote URL

**Returns**: Project path string or `null`.

**Example**:

```typescript
extractProjectPath('git@gitlab.com:mygroup/myproject.git');
// => 'mygroup/myproject'
```

---

#### `isGitLabRemote(remoteUrl: string): boolean`

Heuristic check if a URL appears to be a GitLab remote.

**Parameters**:
- `remoteUrl`: Git remote URL

**Returns**: `true` if the URL looks like a GitLab remote.

**Detection Logic**:
1. If URL contains "gitlab" (case-insensitive) → `true`
2. Otherwise → `false`

**Note**: This helper only checks the hostname. `GitLabProvider.isProviderUrl` additionally matches the remote hostname against the configured `gitlabBlame.gitlabUrl`, so self-hosted GitLab hosts without `gitlab` in their name are supported after configuration.

**Example**:

```typescript
isGitLabRemote('git@gitlab.com:group/project.git');
// => true

isGitLabRemote('git@my-server.com:group/project.git');
// => false (configure gitlabBlame.gitlabUrl for this host)

isGitLabRemote('not a url');
// => false
```

---

#### `buildCommitUrl(providerId, hostUrl, projectPath, commitSha): string | undefined`

Build the browser URL for a commit from parsed remote information. This is used as the hover fallback when a commit has no associated MR/PR, without an extra API request.

**Parameters**:
- `providerId`: VCS provider identifier (`"gitlab"` or `"github"`)
- `hostUrl`: Provider web URL, for example `https://code.company.example`
- `projectPath`: Project path, for example `group/subgroup/project`
- `commitSha`: Full commit SHA

**Returns**: The commit page URL, or `undefined` when the provider is unsupported or required parts are empty.

**URL formats**:
- GitLab: `<host>/<project>/-/commit/<sha>`
- GitHub: `<host>/<project>/commit/<sha>`

```typescript
buildCommitUrl(
  'gitlab',
  'https://code.company.example',
  'group/project',
  '3ac903efb1d28bf61c045449720169ebc1804a13',
);
// => 'https://code.company.example/group/project/-/commit/3ac903efb1d28bf61c045449720169ebc1804a13'
```

---

## GitHub Remote Parsing

### Types

#### `GitHubRemoteInfo`

```typescript
interface GitHubRemoteInfo {
  host: string;        // Full URL (e.g., "https://github.com")
  projectPath: string; // Repository path (e.g., "owner/repo")
}
```

### Functions

#### `parseGitHubRemote(remoteUrl: string): GitHubRemoteInfo | null`

Extract GitHub host and repository path from a git remote URL.

**Parameters**:
- `remoteUrl`: Git remote URL (SSH or HTTPS format)

**Returns**: `GitHubRemoteInfo` or `null` if URL cannot be parsed.

**Supported Formats**:

| Format | Example | Result |
|--------|---------|--------|
| SSH | `git@github.com:owner/repo.git` | `{ host: "https://github.com", projectPath: "owner/repo" }` |
| HTTPS | `https://github.com/owner/repo.git` | `{ host: "https://github.com", projectPath: "owner/repo" }` |
| Enterprise | `git@github.enterprise.com:owner/repo.git` | `{ host: "https://github.enterprise.com", projectPath: "owner/repo" }` |

**Examples**:

```typescript
// SSH format
parseGitHubRemote('git@github.com:owner/repo.git');
// => { host: 'https://github.com', projectPath: 'owner/repo' }

// HTTPS format
parseGitHubRemote('https://github.com/owner/repo.git');
// => { host: 'https://github.com', projectPath: 'owner/repo' }

// GitHub Enterprise
parseGitHubRemote('git@github.enterprise.com:org/repo.git');
// => { host: 'https://github.enterprise.com', projectPath: 'org/repo' }

// Invalid URL
parseGitHubRemote('not-a-url');
// => null
```

**Implementation Notes**:
- SSH URLs are matched with regex: `/^git@([^:]+):(.+?)(?:\.git)?$/`
- HTTPS URLs are parsed using `URL` constructor
- `.git` suffix is stripped from repository paths
- Returns `null` for invalid URLs or empty paths

---

#### `isGitHubRemote(remoteUrl: string): boolean`

Heuristic check if a URL appears to be a GitHub remote.

**Parameters**:
- `remoteUrl`: Git remote URL

**Returns**: `true` if the URL looks like a GitHub remote.

**Detection Logic**:
1. If URL contains "github" (case-insensitive) in hostname → `true`
2. Otherwise → `false`

**Example**:

```typescript
isGitHubRemote('git@github.com:owner/repo.git');
// => true

isGitHubRemote('https://github.enterprise.com/org/repo.git');
// => true (GitHub Enterprise)

isGitHubRemote('git@gitlab.com:group/project.git');
// => false
```

**Note**: This is intentionally strict. Only URLs with "github" in the hostname are considered GitHub remotes.
