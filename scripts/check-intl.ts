// Refuses `Intl` with a UI language outside the shared formatters. Part of `pnpm lint`.
// Chrome has no Kazakh and Uzbek data and writes «2026 M03 7» without an error, and Node, where the
// tests run, knows both languages: only a look at the source finds such a call before guests do.
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const sources = ["apps/*/src/**/*.{ts,tsx}", "packages/{ui,mechanics,assets,reports}/src/**/*.{ts,tsx}"];
const allowed = new Set(["packages/ui/src/i18n/format.ts"]);

// Fine: an "en-…" literal (reading date parts) and no argument at all (the device's time zone).
const direct = /\bIntl\s*\.\s*(?:NumberFormat|DateTimeFormat|RelativeTimeFormat)\s*\((?!\s*(?:"en-[^"]*"|\)))/g;
const toLocale = /\.toLocale(?:Date|Time)?String\s*\(/g;

const files = globSync(sources, { cwd: root })
  .filter((file) => !/\.test\.tsx?$/.test(file) && !allowed.has(file))
  .sort();
if (files.length === 0) throw new Error("check-intl found no source files: the paths in this script are out of date");

const findings = files.flatMap((file) => {
  const text = readFileSync(`${root}/${file}`, "utf8");
  return [...text.matchAll(direct), ...text.matchAll(toLocale)]
    .map((match) => text.slice(0, match.index).split("\n").length)
    .sort((a, b) => a - b)
    .map((line) => `${file}:${line}`);
});

if (findings.length > 0) {
  console.error(findings.join("\n"));
  console.error(`\n${findings.length} direct Intl call(s). Use useFormatters() or formatDate, formatNumber… of @nextcupfree/ui: Chrome has no data for kk and uz.`);
  process.exitCode = 1;
}
