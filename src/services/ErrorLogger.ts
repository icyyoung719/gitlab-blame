import * as vscode from "vscode";

const GIT_ERROR_DETAIL_KEYS = [
  "gitCommand",
  "gitArgs",
  "exitCode",
  "gitErrorCode",
  "stderr",
  "stdout",
] as const;

const MAX_DETAIL_LENGTH = 4_000;

export type LogDetails = Record<string, unknown>;

/**
 * Centralized logging service
 * Provides consistent log format and VS Code Output Channel integration
 */
export class ErrorLogger {
  private static instance: ErrorLogger | undefined;
  private outputChannel: vscode.OutputChannel | undefined;
  private verbose = false;

  private constructor() {}

  static getInstance(): ErrorLogger {
    if (!ErrorLogger.instance) {
      ErrorLogger.instance = new ErrorLogger();
    }
    return ErrorLogger.instance;
  }

  /**
   * Reset the singleton instance (for testing only)
   * @internal
   */
  static reset(): void {
    ErrorLogger.instance = undefined;
  }

  initialize(outputChannel: vscode.OutputChannel): void {
    this.outputChannel = outputChannel;
  }

  /**
   * Enable or disable DEBUG messages in the output channel.
   */
  setVerbose(enabled: boolean): void {
    this.verbose = enabled;
  }

  /**
   * Log error with consistent format: [Provider] Context: Message
   * Includes structured details (file/repository/HEAD) and GitError fields such
   * as stderr, exitCode and the command that failed.
   */
  error(
    provider: string,
    context: string,
    error: unknown,
    details?: LogDetails,
  ): void {
    this.write(
      "ERROR",
      `[${provider}] ${context}: ${error instanceof Error ? error.message : String(error)}`,
    );
    this.writeError(error);
    this.writeDetails(details);
  }

  /**
   * Log warning message
   */
  warn(
    provider: string,
    context: string,
    message: string,
    details?: LogDetails,
  ): void {
    this.write("WARN", `[${provider}] ${context}: ${message}`);
    this.writeDetails(details);
  }

  /**
   * Log info message
   */
  info(message: string, details?: LogDetails): void {
    this.write("INFO", message);
    this.writeDetails(details);
  }

  /**
   * Log debug message only when verbose logging is enabled.
   */
  debug(message: string, details?: LogDetails): void {
    if (!this.verbose) {
      return;
    }
    this.write("DEBUG", message);
    this.writeDetails(details);
  }

  private write(level: "ERROR" | "WARN" | "INFO" | "DEBUG", message: string): void {
    const time = new Date().toTimeString().split(" ")[0];
    this.outputChannel?.appendLine(`[${time}] ${level}: ${message}`);
  }

  private writeError(error: unknown): void {
    if (!(error instanceof Error)) {
      this.writeDetails({ error: String(error) });
      return;
    }

    const record = error as unknown as Record<string, unknown>;
    for (const key of GIT_ERROR_DETAIL_KEYS) {
      const value = record[key];
      if (value !== undefined && value !== "") {
        this.writeDetail(key, value);
      }
    }

    if (error.stack) {
      for (const line of error.stack.split("\n").slice(1)) {
        this.outputChannel?.appendLine(`    ${line.trim()}`);
      }
    }
  }

  private writeDetails(details?: LogDetails): void {
    if (!details) {
      return;
    }
    for (const [key, value] of Object.entries(details)) {
      if (value !== undefined) {
        this.writeDetail(key, value);
      }
    }
  }

  private writeDetail(key: string, value: unknown): void {
    const lines = this.truncate(this.formatValue(value)).split(/\r?\n/);
    this.outputChannel?.appendLine(
      `  ${key}: ${lines[0] ?? ""}${lines.length > 1 ? `\n${lines.slice(1).map((line) => `    ${line}`).join("\n")}` : ""}`,
    );
  }

  private formatValue(value: unknown): string {
    if (typeof value === "string") {
      return value;
    }
    if (
      typeof value === "number" ||
      typeof value === "boolean" ||
      typeof value === "bigint"
    ) {
      return String(value);
    }
    try {
      return JSON.stringify(value) || String(value);
    } catch {
      return String(value);
    }
  }

  private truncate(text: string): string {
    if (text.length <= MAX_DETAIL_LENGTH) {
      return text;
    }
    return `${text.slice(0, MAX_DETAIL_LENGTH)}... (truncated)`;
  }
}

export const logger = ErrorLogger.getInstance();
