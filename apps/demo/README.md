# @nextcupfree/demo

The live demo and the payback calculator, `demo.nextcupfree.com`: the real guest app and the real Register page side by side on a mock server that runs in the visitor's tab. No sign-up, no server, nothing stored ([ADR-0019](../../docs/adr/0019-live-demo.md)).

```sh
pnpm --filter @nextcupfree/demo dev      # http://localhost:5175
pnpm --filter @nextcupfree/demo test
pnpm e2e specs/demo.spec.ts              # the whole path on the production build
```

| Path | What |
|---|---|
| `src/demo/session.ts` | one run: the made-up coffee shop, a `fetch` for the phone and one for the register, what completes a step; loaded on "Start" |
| `src/demo/DemoSection.tsx` | steps, the two frames, the notification over the phone |
| `src/frames/` | the pages inside the frames; `device.ts` makes the phone an Android with notifications in any browser and keeps `localStorage` in memory |
| `src/calculator/payback.ts` | the formula, a pure function; money in kopecks |

The host must send `frame-ancestors 'self'` for this site: the page frames its own `phone.html` and `register.html`.
