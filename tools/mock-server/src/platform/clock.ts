// Server clock: real time shifted by the test offset (`POST /_test/clock`).
import { logger } from "./log.ts";

const log = logger("clock");

export class Clock {
  private offsetMs = 0;

  now(): number {
    return Date.now() + this.offsetMs;
  }

  iso(ms: number = this.now()): string {
    return new Date(ms).toISOString();
  }

  get offsetSeconds(): number {
    return Math.round(this.offsetMs / 1000);
  }

  setOffset(seconds: number): void {
    log.info("offset changed", { from: this.offsetSeconds, to: seconds });
    this.offsetMs = seconds * 1000;
  }
}
