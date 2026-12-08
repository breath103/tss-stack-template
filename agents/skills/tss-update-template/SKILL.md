---
name: tss-update-template
description: Merge the upstream template into the current branch to pull in template updates. Use when the user wants to sync with the template repo or mentions "update template".
---

# Instructions

## 1. Check template remote

Verify the template remote exists:

```bash
git remote -v | grep template
```

If not found, stop and tell the user to add it:
```
git remote add template git@github.com:breath103/tss-stack-template.git
```

## 2. Fetch and start merge

```bash
git fetch template
git merge --no-ff template/main
```

## 3. Handle conflicts

If merge succeeds with no conflicts, report success.

If conflicts occur, handle them:

1. Run `git status` to see conflicted files
2. For each conflicted file:
   - Read the file to see conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`)
   - **Decision logic:**
     - Project-specific customization (app name, config) → keep HEAD
     - Template improvement (bug fix, better pattern) → take template
     - Both have meaningful changes → merge intelligently
     - Unclear → ask the user
   - Edit to resolve, then `git add <file>`
3. After all conflicts resolved, `pnpm install` (the merge may change dependencies) and commit the
   merge with `pnpm-lock.yaml`
4. **Check the backend deploy lockfile.** The template's `packages/backend/package-lock.deploy.json`
   describes the *template's* backend deps, not this project's. Skipping this passes local checks
   but fails CI at "Verify packaged dependencies".
   - If the merge touched `packages/backend/package.json` or `packages/backend/package-lock.deploy.json`,
     regenerate it: `./packages/backend/scripts/pack-build.ts && ./packages/backend/scripts/pack-install.ts --update-lock`.
     Otherwise leave it alone — regenerating an unchanged lockfile only adds npm-version churn.
   - Then always run CI's own check:
     `./packages/backend/scripts/pack-build.ts && ./packages/backend/scripts/pack-install.ts && ./packages/backend/scripts/pack-verify.ts`.
     `pack-verify` reads `dist/node_modules`, which only the plain `pack-install` (`npm ci`) fills —
     `--update-lock` writes the lockfile alone, so verifying straight after it always fails.
   - Commit `packages/backend/package-lock.deploy.json` if it changed.

## 4. Common conflict patterns

| File | Resolution |
|------|------------|
| `package.json` name/description | Keep HEAD |
| `package.json` dependencies | Merge both, prefer template for shared deps |
| `packages/backend/package-lock.deploy.json` | Never hand-merge. Take either side, then regenerate it (see below) |
| `pnpm-lock.yaml` | Never hand-merge. Take either side, then `pnpm install` rewrites it from the merged manifests |
| `package-lock.json` (the project still installs with npm; the template moved to pnpm) | Before deleting it, `pnpm import` to turn the project's resolved versions into `pnpm-lock.yaml` (it replaces the template's copy). Then `git rm package-lock.json`, `pnpm install`, and commit `pnpm-lock.yaml`. The project's own dependencies usually add install scripts the template's `allowBuilds` lacks: on `ERR_PNPM_IGNORED_BUILDS`, decide each one in `pnpm-workspace.yaml` (Install packages in `AGENTS.md`). Then `grep -rn "package-lock.json" --exclude-dir=node_modules .`: project code that reads the root lockfile (a deploy-lock check, a version lookup) must read `pnpm-lock.yaml` now |
| `"*"` spec on a workspace package (`"@modules/x": "*"`, `"shared": "*"`) | Write `workspace:*`; a `"*"` makes pnpm fetch a registry package of the same name. pnpm links a workspace package only into the packages that declare it, so also declare every workspace package a package imports: under npm an undeclared one resolved, under pnpm it fails with `Cannot find module '@modules/x'` |
| `tss.json` | Keep HEAD |
| `agents/AGENTS.md` (reached through the `CLAUDE.md` symlink) | Merge, keep project-specific additions |
| Code in `packages/*` | Take template unless project customized |

## 5. Upstream lint rules and features — FIX code, never disable

When the template brings in a new or stricter lint rule, or a new feature/pattern, and the current code doesn't comply:

- **Do NOT turn the new rule "off"**, loosen it, or add per-line/per-file suppressions to make the error go away.
- **FIX the current code** to satisfy the new rule instead. The rule came from upstream on purpose — the code is what's wrong, not the rule.
- Same for feature/pattern changes: adopt the template's new pattern in the project code rather than reverting to the old one to avoid the work.

Only keep a project-side override if it's a genuine, already-established project-specific customization — not because complying is inconvenient.

## 6. If stuck

Show user both versions, explain changes, ask preference.

## 7. Abort

If user wants to abort: `git merge --abort`
