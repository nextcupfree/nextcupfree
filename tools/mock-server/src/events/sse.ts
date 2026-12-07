// Server-Sent Events writer over the hub.
import type { ServerResponse } from "node:http";
import type { StreamReply } from "../platform/http.ts";
import type { Hub, HubEvent } from "./hub.ts";

const pingMs = 15_000;

function format(ev: HubEvent): string {
  return `id: ${ev.id}\nevent: ${ev.type}\ndata: ${JSON.stringify(ev.data)}\n\n`;
}

export function sseStream(hub: Hub, channel: string, lastEventId: string | undefined): StreamReply {
  return {
    stream(res: ServerResponse) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.write(": connected\n\n");
      const unsubscribe = hub.subscribe(channel, lastEventId, {
        send: (ev) => res.write(format(ev)),
        close: () => res.end(),
      });
      const ping = setInterval(() => res.write(": ping\n\n"), pingMs);
      res.on("close", () => {
        clearInterval(ping);
        unsubscribe();
      });
    },
  };
}
