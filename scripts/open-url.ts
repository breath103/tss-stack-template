#!/usr/bin/env -S node --import tsx
// Open a URL for the user: an Orca browser tab in this checkout's worktree when
// running inside Orca, the platform opener otherwise. A tab of the worktree already
// on that URL is brought to the front and reloaded; no second tab is made.
// A bare GitHub PR URL opens on its /changes tab; a deeper PR link opens as given.
// In Orca it prints where the tab landed and a screenshot of it, and exits 1 on a load
// error (ERR_TOO_MANY_REDIRECTS, refused connection).
//
//   ./scripts/open-url.ts "http://localhost:4010/tasks"
//   ./scripts/open-url.ts --focus "<pr-url>"   # also bring a new Orca tab to the front
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

import { z } from "zod";

const SETTLE_MS = 2000;

const { values, positionals } = parseArgs({
  options: { focus: { type: "boolean", default: false } },
  allowPositionals: true,
});
if (!positionals[0]) {
  console.error("Usage: ./scripts/open-url.ts [--focus] <url>");
  process.exit(1);
}
const url = positionals[0].replace(/^(https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+)\/?$/, "$1/changes");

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
// ORCA_TAB_ID. Inside Orca a failed `orca` call (e.g. browser_use_disabled) exits
// non-zero with Orca's error; never fall back to the platform opener, which is the
// wrong browser.
if (!process.env.ORCA_TAB_ID && !process.env.ORCA_CLI_COMMAND) {
  run(process.platform === "darwin" ? "open" : "xdg-open", [url]);
  process.exit(0);
}

const orca = (...args: string[]) =>
  z
    .object({ result: z.unknown() })
    .parse(JSON.parse(run("orca", [...args, "--worktree", `path:${process.cwd()}`, "--json"], true))).result;
const show = (pageId: string) => orca("tab", "switch", "--page", pageId, "--focus");

// `orca tab list` urls are WHATWG-serialized: "https://example.com" is listed as
// "https://example.com/", so compare against URL.parse(url).href, never the raw argument.
const tabs = () =>
  z
    .object({
      tabs: z.array(
        z.object({
          browserPageId: z.string(),
          url: z.string(),
          loadError: z.object({ description: z.string() }).nullable(),
        })
      ),
    })
    .parse(orca("tab", "list")).tabs;
function openTab(): string {
  const open = tabs().find(tab => tab.url === URL.parse(url)?.href);
  if (open) {
    show(open.browserPageId);
    orca("reload", "--page", open.browserPageId);
    return open.browserPageId;
  }
  const { browserPageId } = z.object({ browserPageId: z.string() }).parse(orca("tab", "create", "--url", url));
  if (values.focus) show(browserPageId);
  return browserPageId;
}

const pageId = openTab();
orca("wait", "--timeout", String(SETTLE_MS), "--page", pageId);
const landed = tabs().find(tab => tab.browserPageId === pageId);
if (!landed || landed.loadError) {
  console.error(`open-url: ${url} did NOT load in Orca: ${landed?.loadError?.description ?? "the tab is gone"}`);
  if (landed) console.error(`It ended on ${landed.url}`);
  process.exit(1);
}
const { path: screenshot } = z.object({ path: z.string() }).parse(orca("screenshot", "--page", pageId));
console.log(
  `Landed on ${landed.url}\nRead this screenshot before telling the user anything about the page: ${screenshot}`
);
