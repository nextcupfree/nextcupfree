// Dev panel (filled in by Task 11).
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../app.ts";

export function devPanel(_app: App, _req: IncomingMessage, _res: ServerResponse, _path: string): boolean {
  return false;
}
