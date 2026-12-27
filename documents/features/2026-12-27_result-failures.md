# Expected failures are returned as `Result`

Issue #175.

## Goal

A failure (known to happen, a caller handles it) is returned as a typed `Result` from
[`@kurtlee/result.ts`](https://github.com/breath103/result.ts). `throw` is left for exceptions (a bug, a
broken invariant, infrastructure being down).

## Requirements

1. The repo depends on `@kurtlee/result.ts`; there is no `Result` of our own.
2. Every function that threw a failure returns a `Result`, and its callers handle each failure code.
3. A `throw` that signals an exception stays.
4. The coding guides describe this library: its import, its API, and its words "failure" and "exception".
5. What a user sees on screen or in the terminal for a failure stays the same or gets clearer.

## Design

**1. A throw is a failure when some caller does something other than die with it.** Shows a message, takes
another path, or tells the person which command to run.

| Function | Success | Failure |
|---|---|---|
| `ApiClient.fetch` | the route's response | `ApiErrorBody \| { type: "network_error" }` |
| `validateEnv`, `loadAndValidateEnv` | the env vars | `{ code: "env_vars_missing", missing }` |
| `DevKeychain.set` | `null` | `invalid_name`, `keychain_missing`, `no_value_entered` |
| `DevKeychain.store`, `.secrets` | `null`, the values | `invalid_name`, `keychain_missing` |
| `DevKeychain.names` | the names | `keychain_missing` |
| `Guides.pick` | the guides | `{ code: "unknown_guides", numbers, count }` |
| `DevProcess.waitForStdout` | the matched text | `{ message }`: it timed out or exited early |
| `waitForCdp` (e2e Chrome) | the endpoint | `cdp_timed_out` |

`LocalStoredValue.load` throws only to reach its own `catch`. That becomes a plain branch, with no `Result`.

**2. `api.fetch` never rejects for a failed request.**

```ts
type ApiFailure = ApiErrorBody | { type: "network_error" };

const result = await api.fetch("/api/hello", "GET", { query: { name } });
if (result.failure) return setFailure(result.failure);
setMessage(result.success.message);
```

| What happened | Failure |
|---|---|
| Non-2xx with `{ error: ApiErrorBody }` | that body |
| Non-2xx with anything else (a gateway's HTML page) | `{ type: "http_error" }` |
| `fetch` rejected (offline, server down) | `{ type: "network_error" }` |

`ApiRequestError` is deleted. `useApiErrorMessage()` returns `(failure: ApiFailure) => string`, so its
`unknown` text goes and `network_error` gets one, in `en` and `ko`.

**3. Scripts turn a failure into a message and exit code 1 in `main`.** No stack trace, since nothing is
broken.

**4. `dev.ts` still stops at the first process that is not ready.** Each `waitForStdout` failure calls
`shutdown` itself, because `Promise.all` over `Result`s would wait for the slowest one.

**5. These stay `throw`.**

| Where | Why |
|---|---|
| `ApiError` in `hono-adapter.ts` | The HTTP edge: Hono's `onError` turns it into the response |
| `vite.config.ts` | Vite's config has no other way to refuse. It uses `throwFailure` |
| `ensure-deps.ts`, `resolveBin` | They run when packages are missing, so they can't import one |
| `parseEnvDts`, `Guides.parse`, `ci_local.ts` | A malformed file in the repo: fix the file |
| `useSession`, `useLocale`, `Missing param` | A bug in the calling code |
| `catch` blocks that rethrow (AWS scripts), `useModal().confirm` | They pass on an exception they did not expect |
| `e2e/` | A failed step is how a test fails |

**6. Guides.** `error-vs-exception-handling` and `unexpected-failures-warn-or-rethrow` use the library's
words (today "exception" means the expected kind). `lib/result.js` and `.throwOr(f)` become
`@kurtlee/result.ts` and `.throwFailure(f).success`. Snippets that read `api.fetch`'s return value read
`.success`. No guide is added.

## Rollout

Projects made from this template get a type error at each `api.fetch` call that uses its response when they
merge this. A call that ignores the response still compiles and no longer rejects, so its `catch` goes dead:
search for `api.fetch` when merging.
