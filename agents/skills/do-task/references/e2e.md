# Verify (e2e)

Verification = screenshots you READ and CRITIQUE. Typecheck, unit tests and green assertions are not verification.

## Bring the stack up

(supabase) `npm run -w backend db:status` → down/wedged → `db:restart`. Then `./scripts/dev.ts status` → not running → `./scripts/dev.ts start`.

## Loop A — live page (default, seconds)

```bash
./scripts/e2e.ts navigate "<route>"
./scripts/e2e.ts click <selector>          # / type / wait / set-viewport 390 844 / page-text
./scripts/e2e.ts screenshot <scratchpad>/a.png
```

Read, critique, fix, screenshot again (HMR). Every CSS/spacing/copy tweak, every user tweak, every Polish change is verified HERE ONLY.

## Loop B — the scenario (once, after Loop A converged)

`npm run e2e <scenario>` ONLY when:
- the change adds a state worth keeping → add screenshots to the menu's ONE scenario (`ls e2e | grep -i <menu>`; new `e2e/<menu>.ts` only if the menu has none);
- a guarded behavior changed (permissions, login, data written in a core flow);
- that scenario failed and you fixed the cause.

NEVER for a tweak, a Polish refactor, "to double check", a menu you didn't touch, or the whole suite. A scenario may reseed the DB: build the user's example AFTER the last run.

## CRITIQUE — one written line per screenshot

- Aligned vertically and horizontally?
- Padding/gaps match neighbours? (Too big is the usual failure; mobile x-padding is waste.)
- Readable text ≥ `text-sm`, same size as surrounding pages?
- Control heights match the controls beside them?
- Anything unasked: border, collapse, toggle, extra field, duplicated data, raw id?
- Does the state show the change; does the skeleton match the loaded content?

Any problem → fix before showing anything.

## Scenarios

```ts
export default harness(async ({ page }) => {
  await page.goto("/tasks");
  await page.screenshot({ name: "0_tasks" });
  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("dialog").waitFor();
  await page.screenshot({ name: "1_add_dialog" });
});
```

- One screenshot per state that matters, incl. empty, long text, error, phone width. Numeric name prefix. Files: `e2e/fixtures/<scenario>/`, wiped each run. Default viewport; `fullPage` only below the fold.
- ASSERT ONLY the crucial: permissions/private data, login/sign-out, data lost or written wrong. Never counts, classes, styles, positions, copy, response shapes. Use `step(name, ok)`.
- LOGIN: every scenario starts logged out. Sign in through `request` (shares cookies with `page`; `api()` in `_helpers.ts`). Relative `page.goto()` paths. A login page in a screenshot = cookie not set.
- TEST DATA: create via API at the top, unique titles (`Date.now()`). No direct DB writes, no hardcoded ids or counts.
- Helpers: `e2e/_helpers.ts` (`harness`, `api`, `readError`). Plain Playwright only.

## SPEED — local dev

API < 100ms, UI update < 1s, `e2e.ts reset` ~1s, a scenario seconds. A scenario is capped at 3s unless `timeoutMs` says otherwise. TIMEOUT = BROKEN (wrong selector, never-reached state, hung browser). Never raise a timeout, add `waitForTimeout`, or re-run hoping.

HUNG or strange → `./scripts/e2e.ts reset`. Run it before each run. Scenarios run in the foreground, one at a time. Don't restart a healthy dev server.

## FAILED run

1. Read the last screenshot; `failure.log` beside it has the stack and console.
2. Fix the app or selector; unclear → add one screenshot there.
3. Non-crucial assertion failed → delete it.
4. Failing files untouched by your diff (`git diff --name-only origin/main..HEAD`) → PRE-EXISTING: one line in the PR, move on.

## No browser surface

- Backend HTTP: curl the edge proxy, check status and body.
- Agent skill/prompt: `POST /api/chat`, poll `GET /api/chat/:id` until `current_run_id == null`, confirm the turn changed.
- (supabase) Migration: reset, regenerate types, exercise the column with realistic data.
- Script/CLI: run it as a user would; check exit code and side effect.
- Library/util: exercise the nearest real consumer.
- Nothing observable (docs, types only): say so in the Verify task.

## Commits

Never commit fixture churn: `git checkout -- e2e/fixtures/` unless the screenshots ARE the change (fixed/new scenario, intentionally changed surface). Stage by name, never `git add -A`. Default: zero images; paste screenshots in chat.
