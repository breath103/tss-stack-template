# Design doc

`/write-document` into `./documents/features/`. About 100 lines. First read the
`documents/features/` docs of every subsystem the change extends.

Sections, top-down, no others:

1. **Goal**: what and why, in plain sentences someone outside the task understands. No table, column or function names.
2. **Today → After**: one table of behavior now vs after, per person involved: each state, who moves it, what each person sees.
3. **Result**: what exists when done. A today/after sketch of each changed screen, naming the existing component that draws each changed part (`./scripts/find_existing.ts`). No screen → the API response, data or output. If a person does something, it is a screen, not a script.
4. **Key decisions**: the few choices that shape the change, each with its reason in a sentence, plus a few lines of core code where code says it best.
5. **Open questions**: what the user must answer, each with your proposed answer. A request that conflicts with how the product works goes here. Auto mode takes the proposed answers.
6. **Implementation**: one today/after table by layer (repository/service per table, routes, frontend pieces, the library behind anything non-trivial). New names come from existing vocabulary. Last line: `Builds on:` + the feature docs read.
7. **Rollout**: only when a migration or deploy order matters. (supabase) A migration's Rollout MUST name its ordering vs land, per `db-migrations.md`.

Goal, Today → After, Result and Key decisions are required; while one is missing or vague the design is not ready.

Leave out: risk lists, rejected alternatives, "not in this change", verification steps, file lists, what stays the same.
