import { stubChromeIntl } from "@nextcupfree/ui/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { relativeTime } from "./relative-time.ts";

// Chrome has no Kazakh and Uzbek texts: «-5 min».
let restore: () => void;
beforeEach(() => {
  restore = stubChromeIntl();
});
afterEach(() => restore());

describe("relativeTime", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();

  it.each([
    ["kk", "осы минут", "5 минут бұрын", "2 минуттан кейін"],
    ["uz", "shu daqiqada", "5 daqiqa oldin", "2 daqiqadan keyin"],
    ["ru", "в эту минуту", "5 минут назад", "через 2 минуты"],
    ["en", "this minute", "5 minutes ago", "in 2 minutes"],
  ] as const)("%s: under a minute, minutes, and a server clock ahead of the device", (locale, justNow, minutes, ahead) => {
    expect(relativeTime(ago(59), now, locale)).toBe(justNow);
    expect(relativeTime(ago(-20), now, locale)).toBe(justNow);
    expect(relativeTime(ago(300), now, locale)).toBe(minutes);
    expect(relativeTime(ago(-120), now, locale)).toBe(ahead);
  });
});
