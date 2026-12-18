import * as assert from "assert";
import * as vscode from "vscode";
import { ErrorLogger } from "@services/ErrorLogger";

suite("ErrorLogger", () => {
  let logger: ErrorLogger;
  let lines: string[];

  setup(() => {
    ErrorLogger.reset();
    logger = ErrorLogger.getInstance();
    lines = [];
    logger.initialize({
      appendLine: (line: string) => lines.push(line),
    } as unknown as vscode.OutputChannel);
  });

  teardown(() => {
    ErrorLogger.reset();
  });

  test("logs timestamped info with details", () => {
    logger.info("hello", { file: "a.ts", line: 17, enabled: true });

    const text = lines.join("\n");
    assert.match(text, /^\[\d{2}:\d{2}:\d{2}\] INFO: hello/m);
    assert.match(text, /  file: a\.ts/);
    assert.match(text, /  line: 17/);
    assert.match(text, /  enabled: true/);
  });

  test("logs error details and GitError fields", () => {
    const error = Object.assign(new Error("Failed to execute git"), {
      exitCode: 128,
      gitCommand: "blame",
      gitArgs: ["--line-porcelain", "--", "file.ts"],
      gitErrorCode: "NotAGitRepository",
      stderr: "fatal: not a git repository\nsecond line",
      stdout: "",
    });

    logger.error("Git", "Error getting blame info for file.ts", error, {
      file: "file.ts",
      repository: "D:\\repo",
      line: 17,
      documentVersion: 3,
    });

    const text = lines.join("\n");
    assert.match(
      text,
      /ERROR: \[Git\] Error getting blame info for file\.ts: Failed to execute git/,
    );
    assert.match(text, /  file: file\.ts/);
    assert.match(text, /  repository: D:\\repo/);
    assert.match(text, /  documentVersion: 3/);
    assert.match(text, /  exitCode: 128/);
    assert.match(text, /  gitCommand: blame/);
    assert.match(text, /  gitArgs: \["--line-porcelain","--","file\.ts"\]/);
    assert.match(text, /  gitErrorCode: NotAGitRepository/);
    assert.match(text, /  stderr: fatal: not a git repository/);
    assert.match(text, /    second line/);
    assert.match(text, /\s+at /);
  });

  test("logs non-Error values", () => {
    logger.error("Git", "failure", "plain string");

    assert.match(lines.join("\n"), /ERROR: \[Git\] failure: plain string/);
    assert.match(lines.join("\n"), /  error: plain string/);
  });

  test("writes warnings with provider context", () => {
    logger.warn("GitLab", "lookup failed", "404: not found", {
      sha: "abc123",
    });

    const text = lines.join("\n");
    assert.match(text, /WARN: \[GitLab\] lookup failed: 404: not found/);
    assert.match(text, /  sha: abc123/);
  });

  test("hides debug messages until verbose logging is enabled", () => {
    logger.debug("hidden");
    assert.strictEqual(lines.length, 0);

    logger.setVerbose(true);
    logger.debug("visible", { cache: "hit" });

    const text = lines.join("\n");
    assert.match(text, /DEBUG: visible/);
    assert.match(text, /  cache: hit/);
  });

  test("truncates very long detail values", () => {
    logger.info("large output", { stdout: "x".repeat(5_000) });

    const text = lines.join("\n");
    assert.ok(text.includes("... (truncated)"));
    assert.ok(text.length < 5_000);
  });

  test("formats object and bigint details", () => {
    logger.info("values", { object: { a: 1 }, big: 1n, empty: undefined });

    const text = lines.join("\n");
    assert.match(text, /  object: \{"a":1\}/);
    assert.match(text, /  big: 1/);
    assert.ok(!text.includes("empty:"));
  });
});
