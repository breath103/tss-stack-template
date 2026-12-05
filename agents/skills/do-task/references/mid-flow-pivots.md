# Mid-flow pivots

The user asks for a different change mid-session ("also fix X", "rename Z"). Scope it:

```
AskUserQuestion({
  question: "You're asking for <X>. How should I handle it?",
  header: "Pivot scope",
  options: [
    "Add to current PR — Implement → Verify → [Result gate] → Polish → push",
    "Land current PR first, then a new lifecycle for <X>",
    "Drop current, switch to <X>",
  ]
})
```

- TASKS FIRST: TaskCreate the new Implement, Verify, Polish and push tasks before editing. Completed Polish tasks don't carry over.
- NEW AREA (e.g. backend after frontend-only) → run Guides again for it.
- CODEBASE-WIDE GATE or SWEEP (lint rule, codemod) → rebase onto `origin/main` before measuring the blast radius.
- A visual nit is a code change: Polish runs unless it is a pure CSS value tweak.
- Auto mode: the PR may already be merged → the pivot starts a fresh lifecycle.
