#!/usr/bin/env -S node --import tsx
// Open a URL for the user: an Orca browser tab in this checkout's worktree when
// running inside Orca, the platform opener otherwise.
//
//   ./scripts/open-url.ts "http://localhost:4010/tasks"
//   ./scripts/open-url.ts --focus "<pr-url>"   # also make the Orca tab active
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  options: { focus: { type: "boolean", default: false } },
  allowPositionals: true,
});
const url = positionals[0];
if (!url) {
  console.error("Usage: ./scripts/open-url.ts [--focus] <url>");
  process.exit(1);
}

function run(cmd: string, args: string[], capture = false): string {
  const res = spawnSync(cmd, args, { encoding: "utf-8", stdio: capture ? "pipe" : "inherit" });
  if (res.error) {
    console.error(`open-url: could not run ${cmd}: ${res.error.message}`);
    process.exit(1);
  }
  if (res.status !== 0) {
    if (capture) process.stderr.write(res.stdout + res.stderr);
    process.exit(res.status ?? 1);
  }
  return res.stdout;
}

// ORCA_CLI_COMMAND: set in every Orca session, chat sessions included, which have no
// ORCA_TAB_ID. Inside Orca a failed `orca tab create` (e.g. browser_use_disabled) exits
// non-zero with Orca's error; never fall back to the platform opener, which is the
// wrong browser.
if (!process.env.ORCA_TAB_ID && !process.env.ORCA_CLI_COMMAND) {
  run(process.platform === "darwin" ? "open" : "xdg-open", [url]);
  process.exit(0);
}

const worktree = ["--worktree", `path:${process.cwd()}`];
const created: unknown = JSON.parse(run("orca", ["tab", "create", "--url", url, ...worktree, "--json"], true));
const result = typeof created === "object" && created !== null && "result" in created ? created.result : null;
const browserPageId =
  typeof result === "object" && result !== null && "browserPageId" in result ? result.browserPageId : null;
const pageId = typeof browserPageId === "string" ? browserPageId : null;
if (values.focus && pageId) run("orca", ["tab", "switch", "--page", pageId, ...worktree, "--focus", "--json"], true);
