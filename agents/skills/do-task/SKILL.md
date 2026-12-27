---
name: do-task
description: "Manage GitHub Project board issues and full lifecycle task execution. ALWAYS use this skill when the user mentions /do-task, says 'consider this a project task', describes a feature or bug to create as an issue, asks to create/list/move issues, pick an issue, start working on an issue, manage project board items, or provides a GitHub Project issue URL. Even if the user's message is long or contains other context, if /do-task appears anywhere in it, invoke this skill first."
---

# /do-task: issue → branch → design → code → verify → polish → PR → land → cleanup

**Mode** (first arg): `manual` (default) gates on DESIGN (substantive only), RESULT, LAND. `auto`: no gates; CI is the only gate.

**(supabase)** steps run only when `tss.json` `uses` has `"supabase"`. Otherwise delete their tasks.

## Hard rules

1. **TASK LIST = MEMORY.** TaskCreate every task below before touching code. No action without a task. A NEW ASK at any point (feedback, "also…", a tweak, a fix after the PR or after land) → TaskCreate it FIRST, then work.
2. **DONE = ZERO OPEN TASKS.** Mark a task `completed` the moment its command returns, never later and never in a batch. BEFORE EVERY FINAL MESSAGE: TaskList → each open task is done (complete it), n/a (delete it), or the reason you are not finished. A final message with open tasks is a bug. Only exception: HOLD (rule 7).
3. **GATE = AskUserQuestion** with options, never prose. No "should I continue?" between other steps.
4. **DOCS FIRST.** `ls ./documents/features/` + `grep -ril <keywords> ./documents/features/` before any code search. Opening with an Explore agent is a defect.
5. **OPEN, DON'T LINK.** Anything the user should look at (doc, page, PR) → `cli.ts open-file` / `cli.ts open-url` right before you mention it. EXACT DEEP LINK (real route, id, tab), never the bare origin. Never bash `open`, never Chrome MCP.
6. **FRESH BASE.** `git fetch origin` first. Existing branch → `cli.ts check-main`; behind → `git rebase origin/main`, `pnpm install`. Never `git checkout main` (worktrees), never merge main into the branch. Dirty tree on arrival → ask.
7. **HOLD = PAUSE.** "Hold" / "don't land yet" → stop with Land + Cleanup tasks open and dev running.
8. **LOOK BEFORE CLAIMING OR ASKING.** UI is verified only by a screenshot you read and critiqued (`references/e2e.md`). The user looks at the ORCA tab, not your headless Chrome: a different profile, cache and cookies. After every `open-url`, READ the Orca screenshot it prints. Never say "works", and never ask the user to look or judge, before that screenshot shows the right page. Exit 1, an error page, a login wall or a wrong page → it is YOUR bug: find the cause, fix it, open it again. Never use the user as the tester.
9. **ONE PR** unless asked. **YOU START IT, YOU KILL IT**: every background task you launch.

No TaskCreate / AskUserQuestion (Kiro, …)? Say so; keep the list as a `- [ ]` checklist in `.tmp/do-task-<issue>.md`; ask gates as numbered options in chat and end the turn.

## Tasks (create at start)

```
Pick up: issue, In progress, branch from origin/main, pnpm install
Design: doc (substantive) → open-file
Design gate                                   (manual + substantive)
Guides: list_guides → show_guides <ids>
Implement: <file> — <change>                  (one per unit)
Recheck guides: recheck_guides.ts
Verify: Loop A screenshots, critiqued
Result gate: open-url page → read its Orca screenshot → ask   (ask in manual only)
Polish 1: /rethink-and-simplify
Polish 2: /enforce-coding-guideline
Open PR → open-url PR
Land gate: open-url PR → ask                  (manual)
Land: cli.ts land-pr → issue to Done
DB push                                       (supabase + migration; before/after Land per references/db-migrations.md)
Cleanup: e2e stop, dev stop (if you started it), db:stop (supabase), background tasks
```

Auto: delete the gate tasks at once. Trivial design: delete Design + Design gate.

## CLI

`agents/skills/do-task/scripts/cli.ts <cmd>` (shebang; JSON out). Never `gh` for PR/project ops. Settings in `github-project.json` (missing → `cli.ts setup`).
`create-issue`, `view-issue`, `update-issue`, `list-items`, `move-item`, `check-main`, `create-pr`, `link-pr`, `land-pr` (uses the CURRENT branch), `open-url`, `open-file`.

## Steps

**Pick up.** No issue → `create-issue --title … --body "…" --column Ready` (context, requirements, key files; inline string, never a temp file). `view-issue --issue <n>` → `move-item --item <projectItemId> --column "In progress"` → `git checkout -b <short-slug> origin/main` → `pnpm install`. Project URL `…&issue=owner%7Crepo%7C<n>` → `n`. ALREADY DONE / NO CODE NEEDED → move to Done, no branch.

**Design.** TRIVIAL (mechanical refactor, ≤5-line fix, cleanup, the issue already explains it; when in doubt) → one chat line "implementing: …", no doc, no gate. SUBSTANTIVE → read `references/design-doc.md` + `references/design-doc-example.md`, write it, `open-file` it, then manual: AskUserQuestion approve / needs changes, loop; auto: proceed. Code proves the doc wrong → fix the doc, one line in chat, continue.

**Guides.** `./scripts/list_guides.ts` → pick every title whose "When…" matches the feature OR a line you will type (form, skeleton, text size, repo method; when unsure, pick it) → `./scripts/show_guides.ts <ids>` → follow; a neighbour file is not a guide. After code: `./scripts/recheck_guides.ts`, show what matches, fix (`ci_local.ts` and `create-pr` fail until it ran). READ-ONLY: never write a guide here; a missing standard is one line to the user.

**Implement.** `./scripts/ci_local.ts --only typecheck` before `./scripts/lint.ts <tree> --fix`. Stage by name. Commit at coherent points.

**Verify.** `references/e2e.md`. Loop A (live) for everything; Loop B (one scenario, once) only when it says so. One critique line per screenshot.

**Result gate.** `open-url` the exact page on an example that shows every case (both modes), then Read the Orca screenshot it prints (rule 8). Not right → fix and reopen; do not ask yet. "Make it look like Y" → diff against Y yourself first. Manual: AskUserQuestion works / tweaks → fix → Loop A → ask again.

**Polish.** Inline via Skill, in order, two tasks: `/rethink-and-simplify`, then `/enforce-coding-guideline`. Commit after each. Skip for pure CSS value tweaks, docs-only, test-only. Visible change → Loop A.

**Open PR.** Title names the thing, under ~50 chars. Body: `Closes #<n>.` / `## AS-IS` / `## TO-BE` / `## CHANGES` (design, trade-offs, verification). `create-pr --title … --issue <n> --body "…"` pushes; the pre-push hook runs `ci_local.ts`, so don't run it first. Behind → rebase, `pnpm install`, `git push --force-with-lease`, retry. `open-url` the PR. `move-item … "In review"`.

**Land.** Manual: `open-url` the PR, `gh pr checks <n>`, AskUserQuestion "PR #n, CI: <status>. Land now or hold?". `cli.ts land-pr` bare (no `tail`, no `2>&1`); behind → rebase and retry. Linked issue → `move-item … Done`.

**DB push (supabase).** Only with a migration. `references/db-migrations.md`.

**Cleanup.** `./scripts/e2e.ts stop`; `./scripts/dev.ts stop` only if this session started it; (supabase) `npm run -w backend db:stop` unless HOLD; kill your background tasks. Then rule 2.

## After the PR

- **PIVOT** mid-flow → `references/mid-flow-pivots.md`.
- **FEEDBACK ON AN OPEN PR** → TaskCreate (fix, Loop A, commit, push, land), work them, rule 2.
- **PR ALREADY MERGED** (`gh pr view <n> --json state`) → the next change is a new PR from `origin/main` with its own task list.
