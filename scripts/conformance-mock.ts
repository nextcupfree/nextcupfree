// Runs the conformance suite against a fresh mock server on a free port.
// Usage: `pnpm conformance:mock [-- <vitest args>]`. Exits with the suite's code.
import { type ChildProcess, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const mockDir = fileURLToPath(new URL("../tools/mock-server/", import.meta.url));
const startupTimeoutMs = 30_000;

function log(message: string): void {
  console.error(`[conformance:mock] ${message}`);
}

function startMock(): Promise<{ mock: ChildProcess; url: string }> {
  const mock = spawn(process.execPath, ["src/main.ts"], {
    cwd: mockDir,
    env: { ...process.env, PORT: "0", HOST: "127.0.0.1", LOG_LEVEL: process.env["LOG_LEVEL"] ?? "warn" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`mock server did not start within ${startupTimeoutMs} ms`)), startupTimeoutMs);
    mock.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`mock server exited with code ${code} before listening`));
    });
    createInterface({ input: mock.stdout! }).on("line", (line) => {
      const m = /listening on (\S+)/.exec(line);
      if (!m?.[1]) return;
      clearTimeout(timer);
      resolve({ mock, url: m[1] });
    });
  });
}

function run(command: string, args: string[]): Promise<number> {
  const child = spawn(command, args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  return new Promise((resolve) => child.once("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0))));
}

let mock: ChildProcess | undefined;
let code = 1;
try {
  const started = await startMock();
  mock = started.mock;
  log(`mock server at ${started.url}`);
  code = await run("pnpm", ["conformance", "--server", started.url, ...process.argv.slice(2)]);
} catch (err) {
  log(err instanceof Error ? err.message : String(err));
} finally {
  mock?.kill("SIGTERM");
}
log(`done with exit code ${code}`);
process.exit(code);
