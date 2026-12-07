// Usage: pnpm conformance --server <url> [vitest args]
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
let server = process.env.SERVER_URL ?? "";
const rest: string[] = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i] ?? "";
  if (a === "--server") server = args[++i] ?? "";
  else if (a.startsWith("--server=")) server = a.slice("--server=".length);
  else rest.push(a);
}
if (!server) {
  console.error("usage: pnpm conformance --server <url>   (or SERVER_URL=<url>)");
  process.exit(2);
}
const res = spawnSync("vitest", ["run", ...rest], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, SERVER_URL: server.replace(/\/+$/, "") },
});
process.exit(res.status ?? 1);
