import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { Writable } from "node:stream";

import { Result, type ResultOf } from "@kurtlee/result.ts";
import { findProjectRoot, loadConfig } from "shared/config";
import { z } from "zod";

/**
 * `development.keychain-db`: the macOS keychain file committed at the repo root, holding
 * development-side secrets. Every read and write goes through `/usr/bin/security`, which
 * answers a locked keychain with a macOS password dialog, so each one calls `open()` first:
 * it has `security` ask in a terminal, and the password never reaches this process. No
 * method returns a secret to a caller that would print it: `secrets()` exists to become a
 * child process's environment or an SDK client's credentials.
 */
export class DevKeychain {
  private static readonly NAME = /^[A-Z][A-Z0-9_]*$/;

  // Located from the tss.json root, not `import.meta`: package scripts that import this class
  // typecheck it as CommonJS, where `import.meta` is TS1470.
  private readonly root = findProjectRoot();
  private readonly committed = path.join(this.root, "development.keychain-db");
  // macOS unlocks a keychain by path. Every worktree opens this one copy in the shared git
  // directory, which stays unlocked when `open()` replaces it with another branch's version.
  private readonly shared = path.join(
    execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
      cwd: this.root,
      encoding: "utf8",
    }).trim(),
    "development.keychain-db"
  );
  // Every item's account is `<tss.json project>-dev`: renaming `project` orphans every stored item.
  private readonly account = `${loadConfig().project}-dev`;

  create() {
    if (fs.existsSync(this.committed)) return Result.failure({ code: "keychain_exists" });
    if (process.stdin.isTTY) {
      console.error("Choose the dev keychain's password. Make it long: the encrypted file is committed to git.");
      fs.rmSync(this.shared, { force: true });
      const { status } = spawnSync("security", ["create-keychain", this.shared], { stdio: "inherit" });
      if (status !== 0) return Result.failure({ code: "not_created" });
      // A new keychain defaults to lock-on-sleep and a 5-minute idle lock. Stored in the file.
      execFileSync("security", ["set-keychain-settings", "-u", "-t", String(7 * 24 * 60 * 60), this.shared]);
      this.replace(this.committed, this.shared);
    } else {
      const { failure } = this.runInOrcaTab("keychain_create.ts");
      if (failure) return Result.failure(failure);
    }
    return fs.existsSync(this.committed) ? Result.success(null) : Result.failure({ code: "not_created" });
  }

  unlock() {
    return this.open([]);
  }

  /** Stores the value typed at a hidden terminal prompt, replacing an existing item. */
  async set(name: string) {
    const problem = this.problemWith([name]);
    if (problem) return Result.failure(problem);
    if (!process.stdin.isTTY) {
      const before = fs.readFileSync(this.committed);
      const { failure } = this.runInOrcaTab(`keychain_set.ts ${name}`);
      if (failure) return Result.failure(failure);
      return fs.readFileSync(this.committed).equals(before)
        ? Result.failure({ code: "no_value_entered" })
        : Result.success(null);
    }
    const { failure } = this.open([name]);
    if (failure) return Result.failure(failure);
    const value = await this.readHidden(`Value for ${name} (hidden): `);
    return value.length === 0 ? Result.failure({ code: "no_value_entered" }) : this.store(name, value);
  }

  /** Stores a value this process generated (a minted access key), replacing an existing item. */
  store(name: string, value: string) {
    const { failure } = this.open([name]);
    if (failure) return Result.failure(failure);
    // `security -i` reads the command from stdin, which keeps the value out of `ps`;
    // `-X` takes it as hex, so nothing in it needs quoting.
    execFileSync("security", ["-i"], {
      input: `add-generic-password -U -a ${this.account} -s ${name} -X ${Buffer.from(value).toString("hex")} "${this.shared}"\n`,
      stdio: ["pipe", "inherit", "inherit"],
    });
    this.replace(this.committed, this.shared);
    return Result.success(null);
  }

  /** Item names. Attributes are readable while the keychain is locked. */
  names() {
    const problem = this.problemWith([]);
    if (problem) return Result.failure(problem);
    return Result.success(
      Array.from(
        execFileSync("security", ["dump-keychain", this.committed], { encoding: "utf8" }).matchAll(
          /^\s*"svce"<blob>="(.+)"$/gm
        ),
        match => match[1]
      )
    );
  }

  secrets(names: string[]) {
    const { failure } = this.open(names);
    if (failure) return Result.failure(failure);
    return Result.success(
      Object.fromEntries(
        names.map(name => [
          name,
          execFileSync("security", ["find-generic-password", "-a", this.account, "-s", name, "-w", this.shared], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "inherit"],
          }).trimEnd(),
        ])
      )
    );
  }

  static failureMessage(failure: ResultOf<DevKeychain["set"] | DevKeychain["create"]>["failure"]): string {
    switch (failure.code) {
      case "invalid_name":
        return `"${failure.name}" is not an item name: use the environment variable it becomes, e.g. ANALYTICS_API_KEY`;
      case "keychain_missing":
        return "development.keychain-db does not exist: create it once with ./scripts/keychain_create.ts";
      case "keychain_exists":
        return "development.keychain-db already exists: add items with ./scripts/keychain_set.ts <NAME>";
      case "not_created":
        return "development.keychain-db was not created: the two passwords must match";
      case "no_value_entered":
        return "no value entered";
      case "no_terminal":
        return `nowhere to type the dev keychain's answer: run ./scripts/${failure.script} in a terminal`;
      case "unlock_failed":
        return "development.keychain-db is still locked: nobody typed the right password";
    }
  }

  private open(names: string[]) {
    const problem = this.problemWith(names);
    if (problem) return Result.failure(problem);
    if (!fs.existsSync(this.shared) || !fs.readFileSync(this.shared).equals(fs.readFileSync(this.committed))) {
      this.replace(this.shared, this.committed);
    }
    if (!this.isLocked()) return Result.success(null);
    if (process.stdin.isTTY) {
      console.error("The dev keychain is locked. Type the team's keychain password, not your Mac login password.");
      for (let attempt = 0; attempt < 3 && this.isLocked(); attempt++) {
        spawnSync("security", ["unlock-keychain", this.shared], { stdio: "inherit" });
      }
    } else {
      const { failure } = this.runInOrcaTab("keychain_unlock.ts");
      if (failure) return Result.failure(failure);
    }
    return this.isLocked() ? Result.failure({ code: "unlock_failed" }) : Result.success(null);
  }

  /** Renamed into place: another worktree's command may be reading `target`. */
  private replace(target: string, source: string) {
    const copy = `${target}.${process.pid}`;
    fs.copyFileSync(source, copy);
    fs.renameSync(copy, target);
  }

  /** An agent's shell has no terminal: run the script in one the user can type in, and wait until it closes. */
  private runInOrcaTab(script: string) {
    if (!process.env.ORCA_TAB_ID && !process.env.ORCA_CLI_COMMAND) {
      return Result.failure({ code: "no_terminal", script });
    }
    const command = `cd '${this.root}' && clear && exec ./scripts/${script}`;
    const created = execFileSync(
      "orca",
      ["terminal", "create", "--title", "Dev keychain", "--command", command, "--focus", "--json"],
      { encoding: "utf8" }
    );
    const { handle } = z
      .object({ result: z.object({ terminal: z.object({ handle: z.string() }) }) })
      .parse(JSON.parse(created)).result.terminal;
    console.error('Waiting for the user in the Orca tab "Dev keychain"');
    // Its exitCode is 0 whatever the script returned: callers check the keychain instead.
    spawnSync("orca", ["terminal", "wait", "--terminal", handle, "--for", "exit", "--timeout-ms", "600000"]);
    return Result.success(null);
  }

  private async readHidden(prompt: string) {
    process.stderr.write(prompt);
    const input = readline.createInterface({
      input: process.stdin,
      output: new Writable({ write: (_chunk, _encoding, done) => done() }),
      terminal: true,
    });
    const value = await input.question("");
    input.close();
    process.stderr.write("\n");
    return value.trim();
  }

  // SecKeychainGetStatus: the only lock check that opens no dialog and needs no password.
  // Bit 1 is kSecUnlockStateStatus.
  private isLocked() {
    const script = `
      ObjC.import("Security");
      function run([file]) {
        const keychain = Ref(), status = Ref();
        $.SecKeychainOpen(file, keychain);
        $.SecKeychainGetStatus(keychain[0], status);
        return (status[0] & 1) === 0;
      }`;
    return (
      execFileSync("osascript", ["-l", "JavaScript", "-e", script, this.shared], { encoding: "utf8" }).trim() === "true"
    );
  }

  // `security` reads a missing keychain file as an empty one: `dump-keychain` exits 0 with
  // no items and `find-generic-password` fails "item could not be found".
  private problemWith(names: string[]): { code: "invalid_name"; name: string } | { code: "keychain_missing" } | null {
    const invalid = names.find(name => !DevKeychain.NAME.test(name));
    if (invalid !== undefined) return { code: "invalid_name", name: invalid };
    return fs.existsSync(this.committed) ? null : { code: "keychain_missing" };
  }
}
