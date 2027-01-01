import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { Result, type ResultOf } from "@kurtlee/result.ts";
import { findProjectRoot, loadConfig } from "shared/config";

/**
 * `development.keychain-db`: the macOS keychain file committed at the repo root, holding
 * development-side secrets. Every read and write goes through `/usr/bin/security`, which on
 * a locked keychain opens a macOS password dialog: a method that needs it unlocked calls
 * `unlock()` first. `security` reads the password from the terminal itself, so it never
 * reaches this process. No method returns a secret to a caller that would print it:
 * `secrets()` exists to become a child process's environment or an SDK client's credentials.
 */
export class DevKeychain {
  private static readonly NAME = /^[A-Z][A-Z0-9_]*$/;

  // Located from the tss.json root, not `import.meta`: package scripts that import this class
  // typecheck it as CommonJS, where `import.meta` is TS1470.
  private readonly file = path.join(findProjectRoot(), "development.keychain-db");
  // Every item's account is `<tss.json project>-dev`: renaming `project` orphans every stored item.
  private readonly account = `${loadConfig().project}-dev`;

  /** `-P`: the new keychain's password is asked for by macOS, not by this process. */
  create() {
    execFileSync("security", ["create-keychain", "-P", this.file], { stdio: "inherit" });
    // A new keychain defaults to lock-on-sleep and a 5-minute idle lock. Stored in the file.
    execFileSync("security", ["set-keychain-settings", "-u", "-t", String(7 * 24 * 60 * 60), this.file], {
      stdio: "inherit",
    });
  }

  /** Asks for the password in the terminal when the keychain is locked. */
  unlock() {
    const problem = this.problemWith([]);
    if (problem) return Result.failure(problem);
    if (!this.isLocked()) return Result.success(null);
    if (!process.stdin.isTTY) return Result.failure({ code: "locked" });
    const { status, error } = spawnSync("security", ["unlock-keychain", this.file], { stdio: "inherit" });
    if (error) throw error;
    return status === 0 ? Result.success(null) : Result.failure({ code: "unlock_failed" });
  }

  /** Stores the value typed into a macOS hidden-input dialog, replacing an existing item. */
  set(name: string) {
    const problem = this.problemWith([name]);
    if (problem) return Result.failure(problem);
    const { failure } = this.unlock();
    if (failure) return Result.failure(failure);
    const value = execFileSync(
      "osascript",
      [
        "-e",
        `text returned of (display dialog "Value for ${name}" default answer "" with hidden answer with title "Development keychain")`,
      ],
      { encoding: "utf8" }
    ).trim();
    if (value.length === 0) return Result.failure({ code: "no_value_entered" });
    return this.store(name, value);
  }

  /** Stores a value this process generated (a minted access key), replacing an existing item. */
  store(name: string, value: string) {
    const problem = this.problemWith([name]);
    if (problem) return Result.failure(problem);
    const { failure } = this.unlock();
    if (failure) return Result.failure(failure);
    // `security -i` reads the command from stdin, which keeps the value out of `ps`;
    // `-X` takes it as hex, so nothing in it needs quoting.
    execFileSync("security", ["-i"], {
      input: `add-generic-password -U -a ${this.account} -s ${name} -X ${Buffer.from(value).toString("hex")} "${this.file}"\n`,
      stdio: ["pipe", "inherit", "inherit"],
    });
    return Result.success(null);
  }

  /** Item names. Attributes are readable while the keychain is locked. */
  names() {
    const problem = this.problemWith([]);
    if (problem) return Result.failure(problem);
    return Result.success(
      Array.from(
        execFileSync("security", ["dump-keychain", this.file], { encoding: "utf8" }).matchAll(
          /^\s*"svce"<blob>="(.+)"$/gm
        ),
        match => match[1]
      )
    );
  }

  secrets(names: string[]) {
    const problem = this.problemWith(names);
    if (problem) return Result.failure(problem);
    const { failure } = this.unlock();
    if (failure) return Result.failure(failure);
    return Result.success(
      Object.fromEntries(
        names.map(name => [
          name,
          execFileSync("security", ["find-generic-password", "-a", this.account, "-s", name, "-w", this.file], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "inherit"],
          }).trimEnd(),
        ])
      )
    );
  }

  static failureMessage(failure: ResultOf<DevKeychain["set"]>["failure"]): string {
    switch (failure.code) {
      case "invalid_name":
        return `"${failure.name}" is not an item name: use the environment variable it becomes, e.g. ANALYTICS_API_KEY`;
      case "keychain_missing":
        return "development.keychain-db does not exist: create it once with ./scripts/keychain_create.ts";
      case "no_value_entered":
        return "no value entered";
      case "locked":
        return "development.keychain-db is locked and there is no terminal here to type its password in. Run ./scripts/keychain_unlock.ts (inside Orca it opens a terminal tab that asks for the password; elsewhere the user runs it in their own terminal window), then run this command again";
      case "unlock_failed":
        return "development.keychain-db was not unlocked: use the team's keychain password, not your Mac login password";
    }
  }

  // SecKeychainGetStatus through osascript: no `security` subcommand reports the lock state
  // (`unlock-keychain -p ''` fails the same way locked or not). 1 is kSecUnlockStateStatus.
  private isLocked() {
    const status = execFileSync(
      "osascript",
      [
        "-l",
        "JavaScript",
        "-e",
        `ObjC.import("Security");
        function run([file]) {
          const keychain = Ref();
          const status = Ref();
          const error = $.SecKeychainOpen(file, keychain) || $.SecKeychainGetStatus(keychain[0], status);
          if (error) throw new Error("SecKeychainGetStatus: OSStatus " + error);
          return status[0];
        }`,
        this.file,
      ],
      { encoding: "utf8" }
    );
    return (Number(status) & 1) === 0;
  }

  // `security` reads a missing keychain file as an empty one: `dump-keychain` exits 0 with
  // no items and `find-generic-password` fails "item could not be found".
  private problemWith(names: string[]): { code: "invalid_name"; name: string } | { code: "keychain_missing" } | null {
    const invalid = names.find(name => !DevKeychain.NAME.test(name));
    if (invalid !== undefined) return { code: "invalid_name", name: invalid };
    return fs.existsSync(this.file) ? null : { code: "keychain_missing" };
  }
}
