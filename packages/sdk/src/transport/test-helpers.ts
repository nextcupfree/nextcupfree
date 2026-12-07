// Fake fetch for transport tests: records calls and replays scripted responses.
export type Call = { url: string; init: RequestInit };

export type Step = Response | Error | ((call: Call) => Response | Promise<Response>);

export function fakeFetch(steps: Step[]): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const call = { url: String(input), init };
    calls.push(call);
    const step = steps.shift();
    if (step === undefined) throw new Error(`unexpected request ${call.url}`);
    if (step instanceof Error) throw step;
    if (typeof step === "function") return step(call);
    return step;
  };
  return { fetch: fetchImpl as typeof fetch, calls };
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function header(call: Call | undefined, name: string): string | null {
  return new Headers(call?.init.headers).get(name);
}

/** An SSE response whose body is the given chunks, then end of stream. */
export function sse(chunks: string[]): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}
