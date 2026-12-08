// Fail fast, with the exact remedy, when the workspace isn't provisioned —
// instead of letting a stale/half-installed tree surface minutes later as a
// cryptic `Cannot find module 'recharts'`, an ERR_MODULE_NOT_FOUND crash-loop,
// or a dev server that hangs the full readiness timeout.
//
// Runs at the top of `scripts/dev.ts`, so both the foreground and the
// background `start` path bail here in milliseconds before spawning anything.

import fs from "node:fs";
import path from "node:path";

export function ensureDeps(repoRoot: string = process.cwd()): void {
  const stale = stalenessReason(repoRoot);
  if (stale) throw provisioningError(stale);
}

// node_modules/.pnpm/lock.yaml: compare contents, not mtimes — a no-op pnpm install leaves its mtime unchanged.
function stalenessReason(repoRoot: string): string | null {
  const lock = path.join(repoRoot, "pnpm-lock.yaml");
  if (!fs.existsSync(lock)) return null;

  const modules = path.join(repoRoot, "node_modules");
  if (!fs.existsSync(modules)) return "node_modules is missing";

  const installed = path.join(modules, ".pnpm", "lock.yaml");
  if (!fs.existsSync(installed)) return "node_modules was never installed by pnpm (no node_modules/.pnpm/lock.yaml)";

  if (!fs.readFileSync(lock).equals(fs.readFileSync(installed))) {
    return "node_modules is out of date with pnpm-lock.yaml";
  }
  return null;
}

function provisioningError(problem: string): Error {
  return new Error(
    `\n  ✗ Dependencies not provisioned: ${problem}.\n` +
      `    This is a stale/fresh worktree, not a code bug — don't start debugging.\n` +
      `    Fix: run  pnpm install\n`
  );
}
