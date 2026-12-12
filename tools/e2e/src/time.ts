// Clock helpers for specs that move the server clock.

/** Moscow local parts of `at`. */
export function moscow(at: Date): { seconds: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { seconds: part("hour") * 3600 + part("minute") * 60 + part("second"), month: part("month"), day: part("day") };
}
