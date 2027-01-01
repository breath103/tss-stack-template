#!/usr/bin/env -S node --import tsx
// Unlock development.keychain-db by typing its password in the terminal. Run without a
// terminal inside Orca (an agent's shell), it opens an Orca terminal tab that asks for the
// password, and waits for it.
//
//   ./scripts/keychain_unlock.ts
import { execFileSync, spawnSync } from "node:child_process";

import { z } from "zod";

import { DevKeychain } from "./keychain/dev-keychain.js";

const PASSWORD_TIMEOUT_MS = 10 * 60 * 1000;

function askInOrcaTab(): void {
  const { handle } = z
    .object({ result: z.object({ terminal: z.object({ handle: z.string() }) }) })
    .parse(
      JSON.parse(
        execFileSync(
          "orca",
          [
            "terminal",
            "create",
            "--worktree",
            `path:${process.cwd()}`,
            "--title",
            "Unlock dev keychain",
            "--command",
            "exec ./scripts/keychain_unlock.ts",
            "--focus",
            "--json",
          ],
          { encoding: "utf8" }
        )
      )
    ).result.terminal;
  console.log('waiting for the password in the Orca terminal tab "Unlock dev keychain"');
  const { error } = spawnSync(
    "orca",
    ["terminal", "wait", "--terminal", handle, "--for", "exit", "--timeout-ms", String(PASSWORD_TIMEOUT_MS)],
    { stdio: "ignore" }
  );
  if (error) throw error;
}

function main(): void {
  const keychain = new DevKeychain();
  let { failure } = keychain.unlock();
  if (failure?.code === "locked" && (process.env.ORCA_TAB_ID || process.env.ORCA_CLI_COMMAND)) {
    askInOrcaTab();
    ({ failure } = keychain.unlock());
  }
  if (failure) {
    console.error(DevKeychain.failureMessage(failure));
    process.exit(1);
  }
  console.log("unlocked development.keychain-db");
}

main();
