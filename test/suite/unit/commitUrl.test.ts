import * as assert from "assert";
import { VCS_PROVIDERS } from "@constants";
import { buildCommitUrl } from "@utils/commitUrl";

suite("buildCommitUrl", () => {
  const commitSha = "3ac903efb1d28bf61c045449720169ebc1804a13";

  test("builds a GitLab commit URL", () => {
    assert.strictEqual(
      buildCommitUrl(
        VCS_PROVIDERS.GITLAB,
        "https://code.company.example",
        "platform/pc/service",
        commitSha,
      ),
      `https://code.company.example/platform/pc/service/-/commit/${commitSha}`,
    );
  });

  test("builds a nested GitLab URL and trims surrounding slashes", () => {
    assert.strictEqual(
      buildCommitUrl(
        VCS_PROVIDERS.GITLAB,
        "https://code.company.example/",
        "/group/subgroup/project/",
        commitSha,
      ),
      `https://code.company.example/group/subgroup/project/-/commit/${commitSha}`,
    );
  });

  test("builds a GitHub commit URL", () => {
    assert.strictEqual(
      buildCommitUrl(
        VCS_PROVIDERS.GITHUB,
        "https://github.company.example",
        "owner/repo",
        commitSha,
      ),
      `https://github.company.example/owner/repo/commit/${commitSha}`,
    );
  });

  test("returns undefined for an unsupported provider", () => {
    assert.strictEqual(
      buildCommitUrl(
        "bitbucket",
        "https://bitbucket.company.example",
        "owner/repo",
        commitSha,
      ),
      undefined,
    );
  });

  test("returns undefined when required URL parts are missing", () => {
    assert.strictEqual(
      buildCommitUrl(VCS_PROVIDERS.GITLAB, "", "group/project", commitSha),
      undefined,
    );
    assert.strictEqual(
      buildCommitUrl(VCS_PROVIDERS.GITLAB, "https://gitlab.com", "", commitSha),
      undefined,
    );
    assert.strictEqual(
      buildCommitUrl(
        VCS_PROVIDERS.GITLAB,
        "https://gitlab.com",
        "group/project",
        "",
      ),
      undefined,
    );
  });
});
