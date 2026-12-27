---
topic: Errors and fallbacks
order: 20
---

# When you catch an exception (something unexpected), call warning.send if the caller can continue, otherwise rethrow; never swallow it.

Whatever goes wrong is one of two kinds. Decide which before you write the `try`/`catch`.

- **Exception** — something we do **not** expect to happen in production, cannot
  meaningfully recover from at runtime, and would have to *debug* if it ever
  fired (an IAM denial, a malformed internal payload, a "this can't
  happen" invariant break). You might *technically* be able to catch it, but
  there is no sensible recovery. This guide.
- **Failure** — something we **know** will happen in production; it is returned as a
  `Result`: `backend/error-vs-exception-handling`.

An exception has no recovery, so the only question is whether the surrounding
procedure can carry on without the part that failed:

**If it CAN continue** (the failed step was best-effort — a realtime publish, a
runtime notify, an optional cache write) — swallow it, but make the swallow
**observable** with `warning.send` from
`packages/backend/src/lib/developer-warning.ts` (it logs *and* fires a
`developer_warning` PostHog event). A swallowed error that only prints is
invisible in production — no alert, no metric — so a *permanent* failure looks
identical to success (exactly how a prod job submit can return 200 with no result
while every worker invoke is being IAM-denied and `.catch(console.error)`'d).

Use a `try`/`catch` block, **not** a promise `.catch()` callback — the handling
is scoped and explicit, and it reads identically for sync and async code.

```ts
// ✅ best-effort: request must still succeed, but the failure must be visible
import { warning } from "../../lib/developer-warning.js";

try {
  await jobRunner.notify({ jobId });
} catch (err) {
  warning.send("job-notify-failed", () => ({
    jobId,
    error: err instanceof Error ? err.message : String(err),
  }));
}
```

**If it CANNOT continue** (the parent relies on the errored step — its result
feeds the rest of the procedure) — don't half-handle it. Just `throw` (or don't
catch at all), so the side effects stay consistent: the whole operation fails as
a unit instead of limping on with a hole in its state. The global
`app.onError` handler already `warning.send`s and returns a 500.

```ts
// ✅ can't continue without it → let it throw; onError logs + 500s
const creds = await assumeWorkerRole(userId); // throws on sts:AssumeRole denial
await post(handle);                            // never reached with a bad handle
```

## `console.error` is banned in `packages/backend/src`

There is no third option. Swallow → `warning.send`. Can't recover → `throw`. A
bare `console.error` is a swallow with no metric — the worst of both. The only
file allowed to call it is `developer-warning.ts` itself (the one real log
line). Lint enforces this.

```ts
// ❌ the failure vanishes: no metric fires, a permanent failure reads as success
try {
  await jobRunner.notify({ jobId });
} catch (err) {
  console.error("[jobs] notify failed:", err);
}
```
