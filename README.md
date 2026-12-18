# Git Blame MR/PR Link

[![CI](https://github.com/SebastienLeonce/gitlab-blame/actions/workflows/ci.yml/badge.svg)](https://github.com/SebastienLeonce/gitlab-blame/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/sebastienleonce/gitlab-blame/branch/main/graph/badge.svg)](https://codecov.io/gh/sebastienleonce/gitlab-blame)

[![VS Code Marketplace](https://img.shields.io/vscode-marketplace/v/sebastien-dev.gitlab-blame.svg?label=VS%20Code%20Marketplace&logo=visual-studio-code)](https://marketplace.visualstudio.com/items?itemName=sebastien-dev.gitlab-blame)
[![Installs](https://img.shields.io/vscode-marketplace/i/sebastien-dev.gitlab-blame.svg)](https://marketplace.visualstudio.com/items?itemName=sebastien-dev.gitlab-blame)
[![Rating](https://img.shields.io/vscode-marketplace/r/sebastien-dev.gitlab-blame.svg)](https://marketplace.visualstudio.com/items?itemName=sebastien-dev.gitlab-blame)

[![Open VSX](https://img.shields.io/open-vsx/v/sebastien-dev/gitlab-blame?label=Open%20VSX)](https://open-vsx.org/extension/sebastien-dev/gitlab-blame)
![Open VSX installs](https://img.shields.io/open-vsx/dt/sebastien-dev/gitlab-blame)
![Open VSX rating](https://img.shields.io/open-vsx/rating/sebastien-dev/gitlab-blame)

Instantly see which Merge Request or Pull Request introduced any line of code - right in your git blame hover.

<!-- TODO: Add screenshot showing blame hover with MR/PR link -->
![Hover Example](images/screenshot-hover.png)

## 🎯 What It Does

**The Problem**: Git blame shows who changed code and when, but not **why** - the context behind the change lives in Merge Requests (GitLab) or Pull Requests (GitHub).

**The Solution**: This extension adds clickable MR/PR links directly to VS Code's blame hovers, and falls back to the commit page when no MR/PR exists.

**The Benefit**: Navigate from code → discussion/review/approval in one click. Understand the full context of any change without leaving your editor.

## ✨ Features

- 🔗 **Direct MR/PR Links** - Click to open in browser from blame hover or inline annotations
- 🧭 **Commit Page Fallback** - If a commit has no associated MR/PR, the hover links to its commit page
- 📊 **Change Statistics** - See additions, deletions, and file counts in hover (loaded with the first MR hover, cached afterwards; hide them with `gitlabBlame.showChangeStats: false`)
- 📍 **Inline Annotations** - Show MR/PR links at end-of-line - configurable display modes
- 🌍 **Multi-Provider** - Works with **GitLab** and **GitHub** (including self-hosted/Enterprise)
- 🚀 **Smart Caching** - MR, "no MR" and stats results are reused for `cacheTTL` (default 1 hour), no repeated API call on every hover
- 🔒 **Secure Tokens** - Encrypted storage via VS Code SecretStorage
- ⚡ **Zero Dependencies** - Small bundle, fast activation, native APIs only
- 🎯 **Opt-in Auto-Detection** - Set `gitlabBlame.gitlabUrl` or `gitlabBlame.githubUrl` to enable the extension for that workspace, then it detects the provider from your git remote; self-hosted GitLab hosts without "gitlab" in their name work too

## 📦 Installation

### VS Code Marketplace

1. Open **Extensions** view (`Ctrl+Shift+X` / `Cmd+Shift+X`)
2. Search for **"Git Blame MR/PR Link"**
3. Click **Install**

Or [install directly from marketplace →](https://marketplace.visualstudio.com/items?itemName=sebastien-dev.gitlab-blame)

### Open VSX Registry

For **VSCodium**, **Gitpod**, **Theia**, or other VS Code alternatives:

1. Open **Extensions** view
2. Search for **"Git Blame MR/PR Link"**
3. Click **Install**

Or install via command line:
```bash
codium --install-extension sebastien-dev.gitlab-blame
```

Or [install from Open VSX →](https://open-vsx.org/extension/sebastien-dev/gitlab-blame)

### Manual Installation

1. Download `.vsix` from [releases](https://github.com/SebastienLeonce/gitlab-blame/releases)
2. Run:
   ```bash
   code --install-extension gitlab-blame-*.vsix
   # Or for VSCodium:
   codium --install-extension gitlab-blame-*.vsix
   ```

## ⚙️ Quick Setup

### 1. Generate Personal Access Token

The extension **only runs in a workspace where you explicitly configure** `gitlabBlame.gitlabUrl` or `gitlabBlame.githubUrl`. Built-in default URLs do not enable it. Once configured, it detects the provider from your git remote.

#### GitLab
1. Go to **Settings → Access Tokens** in GitLab
2. Create token with `read_api` scope
3. Copy the token

#### GitHub
1. Go to **Settings → Developer settings → Personal access tokens → Tokens (classic)**
2. Create token with:
   - `repo` scope (for private repositories)
   - OR `public_repo` scope (for public repositories only)
3. Copy the token

### 2. Configure Extension

1. In the workspace's `.vscode/settings.json` (or your User settings), explicitly set the URL for the host you use, for example `"gitlabBlame.gitlabUrl": "https://gitlab.mycompany.com"`. Setting it to `https://gitlab.com` explicitly also enables GitLab.com.
2. Open Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`)
3. Run: **`Git Blame: Set Personal Access Token`**
4. Paste your token (auto-detects GitLab or GitHub)
5. Done! 🎉

### 3. Use It

1. Open any file in a git repository
2. Hover over any line
3. See commit details + clickable MR/PR link

<!-- TODO: Add GIF demonstrating hover → click → browser -->
![Demo GIF](images/demo.gif)

## 🔧 Settings

Configure in VS Code settings (`settings.json`):

| Setting | Default | Description |
|---------|---------|-------------|
| `gitlabBlame.displayMode` | `hover` | How to display MR/PR info: `hover` (tooltip only), `inline` (end-of-line annotations), or `both` |
| `gitlabBlame.gitlabUrl` | `https://gitlab.com` | GitLab instance URL; also recognizes self-hosted hosts without "gitlab" in their name. **Must be explicitly set to enable GitLab lookup** |
| `gitlabBlame.githubUrl` | `https://github.com` | GitHub instance URL. **Must be explicitly set to enable GitHub lookup** |
| `gitlabBlame.cacheTTL` | `3600` | Cache timeout in seconds (0 to disable) |
| `gitlabBlame.showChangeStats` | `true` | Show MR/PR change statistics in hover; set `false` to hide them (stats lookup is also skipped) |
| `gitlabBlame.verboseLogging` | `false` | Write detailed DEBUG diagnostics (cache hits, skipped hovers, blame reads) to the Output channel |

**Example for GitLab Enterprise**:
```json
{
  "gitlabBlame.gitlabUrl": "https://gitlab.mycompany.com"
}
```

**Self-hosted GitLab with a hostname that doesn't contain `gitlab`**:
```json
{
  "gitlabBlame.gitlabUrl": "https://code.company.example"
}
```

With this setting, a remote such as `git@code.company.example:team/project.git` is recognized as GitLab and gets both MR links and commit fallback links.

Setting either URL is also the opt-in for that provider. Workspaces without an explicit URL are skipped, so opening a huge multi-repo source tree does not cause the extension to query or blame its files.

**Example for GitHub Enterprise**:
```json
{
  "gitlabBlame.githubUrl": "https://github.enterprise.com"
}
```

## 💡 Commands

Access via Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`):

| Command | Description | Auto-Detection |
|---------|-------------|----------------|
| `Git Blame: Set Personal Access Token` | Configure your PAT | ✓ Detects GitLab/GitHub from git remote |
| `Git Blame: Delete Personal Access Token` | Remove stored token | ✓ Detects GitLab/GitHub from git remote |
| `Git Blame: Toggle Display Mode` | Cycle through display modes (hover → inline → both) | N/A |
| `Git Blame: Clear Cache` | Clear cached MR/PR data | N/A |
| `Git Blame: Show Status` | Display configuration and cache info | Shows both providers |

## 🧾 Output / Diagnostics

Open **Output** (bottom panel) and select **GitLab Blame** in the channel dropdown.

- **Activation** logs the workspace, display mode, cache TTL, each provider's `enabled` / `url` / token presence (`configured` or `missing`, never the token itself), and the Git connection.
- **During use** logs each hover's cache hit/miss, MR lookup result (`MR !408` or `no MR (commit fallback)`), and stats lookup. A skipped or disabled provider is logged as a DEBUG line.
- **Errors** include file and repository path, HEAD, line and document version, plus stack and Git error details such as `gitCommand`, `gitArgs`, `exitCode`, `gitErrorCode`, `stderr` and `stdout`.
- **Expected skips**: a file that has no tracked content in HEAD (untracked or ignored, for example a local `.vscode/settings.json`) logs `INFO: Blame skipped ... (untracked or ignored)` instead of an ERROR. The empty blame result is reused for the same document version and HEAD, so the failed Git command is not retried on every hover.

Set `gitlabBlame.verboseLogging` to `true` to also see DEBUG-level details such as blame cache hits and skipped lookups. The Output channel never logs token values or request headers.

## 🌐 Supported Remote Formats

### GitLab
- **SSH**: `git@gitlab.com:group/project.git`
- **HTTPS**: `https://gitlab.com/group/project.git`
- **Nested groups**: `group/subgroup/project.git`
- **Custom hostname**: configure `gitlabBlame.gitlabUrl` (for example `https://code.company.example`) so remotes from that host are recognized as GitLab

### GitHub
- **SSH**: `git@github.com:owner/repo.git`
- **HTTPS**: `https://github.com/owner/repo.git`

**Note**: The extension uses the `origin` remote only.

**Hover integration**: the default `displayMode` is `hover`: MR/PR links and the commit fallback are added to the hover that VS Code merges with the built-in blame hover, without inline markers. Set it to `both` if you also want the `!123` / `#456` inline annotations. In `inline`-only mode there is no hover provider and therefore no commit fallback.

## ❓ FAQ

### Does this work with GitHub?

**Yes!** GitHub and GitHub Enterprise are fully supported. Explicitly set `gitlabBlame.githubUrl` to enable it in that workspace; the extension then detects the provider from your git remote URL.

### Does this work with self-hosted instances?

**Yes!** Both GitLab (self-hosted) and GitHub Enterprise Server are supported. Just configure the URL in settings:

```json
{
  "gitlabBlame.gitlabUrl": "https://gitlab.mycompany.com"
  // or
  "gitlabBlame.githubUrl": "https://github.enterprise.com"
}
```

For a self-hosted GitLab hostname that does not contain `gitlab`, `gitlabBlame.gitlabUrl` is required for detection.

### Will this slow down my editor?

**No.** The extension:
- Only makes API calls when you hover over a line
- Uses TTL-based caching to minimize API calls
- Supports request cancellation if you move away
- Has zero runtime dependencies (small bundle size)
- Caches MR, "no MR" and stats results by provider, repository and commit SHA (use `Git Blame: Clear Cache` to refresh early)

### Why isn't the MR/PR link showing?

**Common causes**:

1. **Workspace not enabled** → Explicitly set `gitlabBlame.gitlabUrl` or `gitlabBlame.githubUrl` for this workspace
2. **No token configured** → Run `Git Blame: Set Personal Access Token`
3. **Commit not in any MR/PR** → The hover shows the commit page link instead; no MR link is expected
4. **Stale cache** → Run `Git Blame: Clear Cache`
5. **Wrong remote format or unconfigured self-hosted host** → Run `git remote -v` to verify the URL, and set `gitlabBlame.gitlabUrl` for a GitLab host that does not contain `gitlab`

Use `Git Blame: Show Status` to check token and configuration.

### Can I use this with private repositories?

**Yes!** Make sure your token has the correct scope:
- **GitLab**: `read_api`
- **GitHub**: `repo` (for private repos) or `public_repo` (for public only)

The extension supports:
- Private repositories
- Nested GitLab groups (`group/subgroup/project`)
- GitHub organizations
- Both SSH and HTTPS remote URLs

### Does this support multiple git remotes?

**No, currently only `origin` is supported.** If you have multiple remotes (`origin`, `upstream`, `fork`), the extension only uses `origin`.

**Workaround**: Rename your desired remote to `origin`:
```bash
git remote rename origin old-origin
git remote rename your-remote origin
```

### How do I verify it's working?

Run: **`Git Blame: Show Status`**

This shows:
- ✓ Token status for each provider (GitLab + GitHub)
- Configuration (URLs, cache TTL)
- Cache statistics
- Git extension connection status

## 🐛 Troubleshooting

### Authentication Errors

**Error: "Token not found" or "Authentication failed"**

1. Verify token is set: `Git Blame: Show Status`
2. Check token has correct scope (`read_api` for GitLab, `repo` for GitHub)
3. For self-hosted instances, verify URL setting matches your instance

### Performance Issues

**Hovers are slow**

1. Increase cache TTL: `"gitlabBlame.cacheTTL": 7200` (2 hours)
2. Check network latency to your instance
3. Clear cache if it's become stale: `Git Blame: Clear Cache`

### Still Having Issues?

- Check [GitHub Issues](https://github.com/SebastienLeonce/gitlab-blame/issues)
- Open a new issue with:
  - Extension version
  - VS Code version
  - Provider (GitLab/GitHub)
  - Error message from Output panel (`Output → GitLab Blame`)

## 🤝 Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for:
- Development setup
- Architecture overview
- Testing guidelines
- Pull request process

Quick start:
```bash
git clone https://github.com/SebastienLeonce/gitlab-blame.git
cd gitlab-blame
npm install
npm run watch  # Start development
# Press F5 in VS Code to launch Extension Development Host
```

## 📝 Changelog

See [CHANGELOG.md](CHANGELOG.md) for version history and release notes.

## 📄 License

MIT - See [LICENSE](LICENSE)

---

**Made with ❤️ for developers who want context, not just commits.**
