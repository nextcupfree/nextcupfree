import { useLocale, useT } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import { mechanicsMessages } from "./messages.ts";
import type { HappyHoursWindowLike, ProgramLike } from "./types.ts";
import "./happy-hours.css";

/** The time zone of happy hours when the program view gives none (docs/protocol.md «Счастливые часы»). */
const defaultTimeZone = "Europe/Moscow";
const minuteMs = 60_000;
const weekdayIndex: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const dayNames = { ru: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"], en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] } as const;
const everyDay = { ru: "Каждый день", en: "Every day" } as const;

const minutesOf = (time: string) => {
  const [h = "0", m = "0"] = time.split(":");
  return Number(h) * 60 + Number(m);
};

/** The local ISO weekday and minute of `now` in a time zone. */
function localTime(now: number, timeZone: string): { weekday: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { weekday: weekdayIndex[get("weekday")] ?? 1, minute: (Number(get("hour")) % 24) * 60 + Number(get("minute")) };
}

/**
 * The happy hours window active at `now`: the one with the largest bonus among those covering the
 * local weekday and minute (`from` inclusive, `to` exclusive) in `timeZone`, else the program's zone,
 * else Moscow; undefined outside every window or without happy hours.
 */
export function activeWindow(program: Pick<ProgramLike, "happyHours">, now: number, timeZone?: string): HappyHoursWindowLike | undefined {
  const h = program.happyHours;
  if (!h) return undefined;
  const local = localTime(now, timeZone ?? h.timeZone ?? defaultTimeZone);
  let best: HappyHoursWindowLike | undefined;
  for (const w of h.windows) {
    if (!w.days.includes(local.weekday) || local.minute < minutesOf(w.from) || local.minute >= minutesOf(w.to)) continue;
    if (!best || w.bonusPercent > best.bonusPercent) best = w;
  }
  return best;
}

/** ISO weekdays as short names with consecutive runs of three or more joined: «Пн–Пт», «Сб, Вс». */
export function formatDays(days: readonly number[], locale: "ru" | "en"): string {
  const sorted = [...new Set(days)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (sorted.length === 7) return everyDay[locale];
  const names = dayNames[locale];
  const runs: number[][] = [];
  for (const d of sorted) {
    const run = runs.at(-1);
    if (run && run.at(-1) === d - 1) run.push(d);
    else runs.push([d]);
  }
  return runs
    .flatMap((run) => (run.length >= 3 ? [`${names[(run[0] ?? 1) - 1]}–${names[(run.at(-1) ?? 1) - 1]}`] : run.map((d) => names[d - 1])))
    .join(", ");
}

/** The clock, ticking each minute while mounted, unless `now` is given. */
function useNow(now: number | undefined): number {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    if (now !== undefined) return;
    const id = setInterval(() => setTick(Date.now()), minuteMs);
    return () => clearInterval(id);
  }, [now]);
  return now ?? tick;
}

/**
 * «Пн–Пт 15:00–17:00 · +100 %» per window and «Сейчас счастливые часы: +100 % до 17:00» while one is
 * active; nothing when the program has no happy hours.
 */
export function HappyHoursLine({ program, now, className }: { program: ProgramLike; now?: number; className?: string }) {
  const t = useT(mechanicsMessages);
  const { locale } = useLocale();
  const current = useNow(now);
  const h = program.happyHours;
  if (!h || h.windows.length === 0) return null;
  const lang = locale === "en" ? "en" : "ru";
  const active = activeWindow(program, current);
  return (
    <div className={className ?? "ncf-happy-hours"}>
      {active ? <p className="ncf-happy-hours__now">{t("happyHours.now", { percent: active.bonusPercent, to: active.to })}</p> : null}
      {h.windows.map((w, i) => (
        <p key={i} className="ncf-happy-hours__window">
          {t("happyHours.window", { days: formatDays(w.days, lang), from: w.from, to: w.to, percent: w.bonusPercent })}
        </p>
      ))}
    </div>
  );
}
