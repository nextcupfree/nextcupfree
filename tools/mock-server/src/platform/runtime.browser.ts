// `#runtime` for the in-browser mock (`src/browser.ts`): one visitor, one tab, nothing to protect.
import { toBase64Url } from "./bytes.ts";

export const randomBytes = (size: number): Uint8Array => crypto.getRandomValues(new Uint8Array(size));

export const randomInt = (min: number, max: number): number => min + Math.floor(Math.random() * (max - min));

/** Only a key within the tab's memory: the value itself is as good as its hash (Web Crypto hashes are async). */
export const digest = (value: string | Uint8Array): string => (typeof value === "string" ? value : toBase64Url(value));

export const sameText = (a: string, b: string): boolean => a === b;

/** Shaped like a P-256 public key; nothing in the tab subscribes to a real push service. */
export const generateVapidPublicKey = (): string => toBase64Url(Uint8Array.from({ length: 65 }, (_, i) => (i === 0 ? 4 : i)));
