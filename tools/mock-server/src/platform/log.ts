// Leveled console logger: `[mock.<module>] message {data}`. Level from LOG_LEVEL.
// Never pass cookie values, tokens, push endpoints or email addresses as data.

const levels = { debug: 10, info: 20, warn: 30, error: 40 } as const;
export type LogLevel = keyof typeof levels;

let threshold: number | undefined;

function enabled(level: LogLevel): boolean {
  if (threshold === undefined) {
    const env = (globalThis.process?.env["LOG_LEVEL"] ?? "info").toLowerCase();
    threshold = env in levels ? levels[env as LogLevel] : levels.info;
  }
  return levels[level] >= threshold;
}

/** Overrides LOG_LEVEL (tests). */
export function setLogLevel(level: LogLevel): void {
  threshold = levels[level];
}

export type Logger = Record<LogLevel, (message: string, data?: Record<string, unknown>) => void>;

export function logger(module: string): Logger {
  const write = (level: LogLevel) => (message: string, data?: Record<string, unknown>) => {
    if (!enabled(level)) return;
    const line = `[mock.${module}] ${message}${data ? ` ${JSON.stringify(data)}` : ""}`;
    if (level === "warn" || level === "error") console.error(line);
    else console.log(line);
  };
  return { debug: write("debug"), info: write("info"), warn: write("warn"), error: write("error") };
}
