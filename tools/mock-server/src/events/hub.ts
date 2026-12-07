// Event hub: per-register and per-guest channels with a replay buffer for Last-Event-ID.
import { logger } from "../platform/log.ts";

const log = logger("events");
const bufferSize = 1000;

export type HubEvent = { id: string; seq: number; type: string; data: unknown };
export type Subscriber = { send: (ev: HubEvent) => void; close: () => void };

type Channel = { buffer: HubEvent[]; subscribers: Set<Subscriber> };

export const registerChannel = (registerId: string) => `register:${registerId}`;
export const guestChannel = (guestId: string) => `guest:${guestId}`;

export class Hub {
  private seq = 0;
  private readonly channels = new Map<string, Channel>();

  private channel(name: string): Channel {
    let ch = this.channels.get(name);
    if (!ch) {
      ch = { buffer: [], subscribers: new Set() };
      this.channels.set(name, ch);
    }
    return ch;
  }

  publish(channel: string, type: string, data: unknown): void {
    const ev: HubEvent = { id: String(++this.seq), seq: this.seq, type, data };
    const ch = this.channel(channel);
    ch.buffer.push(ev);
    if (ch.buffer.length > bufferSize) ch.buffer.shift();
    for (const s of ch.subscribers) s.send(ev);
    log.info("published", { channel, type, id: ev.id, subscribers: ch.subscribers.size });
  }

  /** Replays buffered events after `lastEventId`, then delivers live events. Returns unsubscribe. */
  subscribe(channel: string, lastEventId: string | undefined, sub: Subscriber): () => void {
    const ch = this.channel(channel);
    const after = lastEventId === undefined ? undefined : Number(lastEventId);
    if (after !== undefined && Number.isFinite(after)) {
      const missed = ch.buffer.filter((ev) => ev.seq > after);
      for (const ev of missed) sub.send(ev);
      log.debug("replayed", { channel, after, count: missed.length });
    }
    ch.subscribers.add(sub);
    log.debug("subscribed", { channel, subscribers: ch.subscribers.size });
    return () => {
      ch.subscribers.delete(sub);
      log.debug("unsubscribed", { channel, subscribers: ch.subscribers.size });
    };
  }

  /** Drops all buffers and closes open streams (test reset). */
  reset(): void {
    for (const ch of this.channels.values()) for (const s of ch.subscribers) s.close();
    this.channels.clear();
  }
}
