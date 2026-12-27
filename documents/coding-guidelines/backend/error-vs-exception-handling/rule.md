---
topic: Errors and fallbacks
order: 10
---

# When a failure is expected (bad input, missing row, upstream refusal), return it as a Result; only the route throws, as a typed ApiError.

Whatever goes wrong is one of two kinds. Decide which before you write a `throw` or a `catch`.

- **Failure** — something we **know** will happen in production (record not
  found, unauthorized, invalid input, a third-party "not found" response, a
  unique-constraint hit). It's a normal branch of the control flow. This guide.
- **Exception** — something we do **not** expect to happen in production and would
  have to *debug* if it ever fired: `backend/unexpected-failures-warn-or-rethrow`.

**Return a failure as a `Result` from `@kurtlee/result.ts`.** The return type then
lists every way the function can fail, and a caller that misses one does not compile.
A method whose only failure is "no such row" returns `null` instead
(`backend/repo-miss-returns-null-route-throws-404`).

```ts
// ✅ scripts, services, clients: the caller sees each failure in the type
import { Result } from "@kurtlee/result.ts";

if (value.length === 0) return Result.failure({ code: "no_value_entered" });
return Result.success(value);
```

```ts
// ❌ the signature says nothing, and the caller's catch also receives every bug
if (value.length === 0) throw new Error("no value entered");
```

**At the HTTP boundary, throw `ApiError` with the right status and a typed code.**
A plain `Error` becomes a 500 and loses the status; an expected condition is not a
500. Use `c.get("requireUser")()` for auth rather than hand-checking `c.get("user")`.

```ts
// ✅
import { ApiError } from "../../lib/api-error.js";

const user = c.get("requireUser")();
const thread = requireOrThrow(await threadsRepo.find(id), () => new ApiError(404, { type: "thread_not_found" }));
if (thread.locked) throw new ApiError(409, { type: "thread_locked" });
```

```ts
// ❌ becomes a 500, no status info
const user = c.get("user");
if (!user) throw new Error("Unauthorized");
if (!thread) throw new Error("Not found");
```

**When catching to branch on a specific expected failure, discriminate with
`instanceof` on a typed error class** — never duck-type `error.name` /
`error.code`. And **rethrow anything you didn't expect**: a `catch` that matches
one known failure must not silently absorb the exceptions alongside it.

```ts
// ✅ handle the known failure; rethrow the rest (which are exceptions)
import { ParameterNotFound } from "@aws-sdk/client-ssm";

try {
  return await client.send(new GetParameterCommand({ Name: path }));
} catch (error) {
  if (error instanceof ParameterNotFound) return undefined; // expected: not set yet
  throw error;                                              // unexpected → exception
}
```

```ts
// ❌ duck-typed, AND swallows every other error under the same branch
try {
  return await client.send(new GetParameterCommand({ Name: path }));
} catch (error) {
  if (error instanceof Error && error.name === "ParameterNotFound") return undefined;
  // …every exception falls through and is lost
}
```
