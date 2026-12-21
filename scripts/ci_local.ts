#!/usr/bin/env -S node --import tsx
// The whole CI suite in one command: one pass/FAIL line per step, output of failed steps only.
//
//   ./scripts/ci_local.ts                  # typecheck + lint + test
//   ./scripts/ci_local.ts --only test      # one job: typecheck | lint | test
//   ./scripts/ci_local.ts --force          # rerun steps the cache says already passed
//
// Every run also has the local-only `guides` step (GUIDES_STEP), never cached.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";

const ROOT = path.resolve(import.meta.dirname, "..");

// Imports no package.json declares: frontend's tsconfig `@backend/*` path reads backend/dist.
const UNDECLARED_DEPENDENCIES: Record<string, string[]> = { "packages/frontend": ["packages/backend"] };

// The `typecheck` and `test` jobs of `.github/workflows/deploy.yml` run this script with
// `--only`, so their steps live here and nowhere else. `lint` mirrors that workflow's sharded
// lint job (a step added there is added here in the same PR) and runs unsharded.
// `needsBackendTypes` is the leading `build-types.ts` step.
const JOBS = {
  typecheck: {
    needsBackendTypes: true,
    steps: [
      ["./packages/frontend/scripts/build-types.ts"],
      ["./scripts/build_types.ts"],
      ["./scripts/e2e_build_types.ts"],
      ["npm", "run", "-w", "@modules/ui", "typecheck"],
    ],
  },
  lint: {
    needsBackendTypes: true,
    steps: [["./scripts/lint.ts"], ["./scripts/knip.ts"]],
  },
  test: {
    needsBackendTypes: false,
    steps: [
      ["npm", "test", "-w", "backend"],
      ["npm", "test", "-w", "shared"],
    ],
  },
} satisfies Record<string, { needsBackendTypes: boolean; steps: string[][] }>;

// Local only, absent from deploy.yml, and run whatever `--only` says: fails for an agent whose
// source diff has had no `./scripts/recheck_guides.ts`. Passes at once for a person.
const GUIDES_STEP = ["./scripts/recheck_guides.ts", "--check"];

const JOB_NAMES = Object.keys(JOBS) as (keyof typeof JOBS)[];

// Step cache: each step's latest passing key, per worktree; a step whose key matches is skipped.
// A key hashes the step's inputs. A workspace step's inputs are the
// git tree ids of its workspace, its transitive `workspace:*` dependencies (and the root
// package's), and the root-level files other than *.md; any other step keys on the whole tree.
// The tree is the working tree as `git add -A` would stage it, so uncommitted edits count.
class CiStepCache {
  private readonly oids = new Map<string, string>();
  private readonly rootFiles: string[] = [];
  private readonly workspaceDirs: string[] = [];
  private readonly workspaceDirsByName = new Map<string, string>();
  private readonly dependencies = new Map<string, string[]>();
  private readonly rootTree: string;
  private readonly passed: Record<string, string>;
  private readonly cacheFile: string;

  constructor() {
    this.cacheFile = path.resolve(ROOT, this.git(["rev-parse", "--git-path", "ci_local-cache.json"]));
    this.rootTree = this.workingTree();
    this.readTree();
    this.readWorkspaces();
    this.passed = this.load();
  }

  keyFor(command: string[]): string {
    return createHash("sha256").update(this.inputsOf(command).join("\0")).digest("hex");
  }

  hasPassed(command: string[], key: string): boolean {
    return this.passed[command.join(" ")] === key;
  }

  recordPassed(steps: { command: string[]; key: string }[]): void {
    for (const { command, key } of steps) this.passed[command.join(" ")] = key;
    const temp = `${this.cacheFile}.${process.pid}`;
    writeFileSync(temp, JSON.stringify(this.passed, null, 2));
    renameSync(temp, this.cacheFile);
  }

  private inputsOf(command: string[]): string[] {
    const workspace = this.workspaceOf(command);
    if (workspace === null) return [this.rootTree];
    const entries = new Set([...this.closure(workspace), ...this.closure("."), ...this.rootFiles]);
    entries.delete(".");
    return [...entries]
      .sort()
      .map(entry => `${entry}=${this.oids.get(entry) ?? this.fail(`ci_local cache: ${entry} is not in the tree`)}`);
  }

  // `npm … -w <name>` → that workspace; `./packages/<x>/scripts/…` → packages/<x>; anything else
  // (lint.ts, knip.ts, build_types.ts) reads the whole tree.
  private workspaceOf(command: string[]): string | null {
    const flag = command.indexOf("-w");
    if (flag !== -1) {
      const name = command[flag + 1];
      return this.workspaceDirsByName.get(name) ?? this.fail(`ci_local step names unknown workspace "${name}"`);
    }
    const match = /^\.\/((?:packages|modules)\/[^/]+)\//.exec(command[0]);
    return match === null ? null : match[1];
  }

  private closure(start: string, seen = new Set<string>()): Set<string> {
    if (seen.has(start)) return seen;
    seen.add(start);
    const dependencies = this.dependencies.get(start) ?? this.fail(`ci_local cache: no package.json read for ${start}`);
    for (const dependency of dependencies) this.closure(dependency, seen);
    return seen;
  }

  private readWorkspaces(): void {
    const manifests = [".", ...this.workspaceDirs].map(dir => ({
      dir,
      manifest: z
        .object({
          name: z.string(),
          dependencies: z.record(z.string(), z.string()).optional(),
          devDependencies: z.record(z.string(), z.string()).optional(),
        })
        .parse(JSON.parse(readFileSync(path.join(ROOT, dir, "package.json"), "utf8"))),
    }));
    for (const { dir, manifest } of manifests) this.workspaceDirsByName.set(manifest.name, dir);
    for (const { dir, manifest } of manifests) {
      const declared = Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })
        .filter(([, version]) => version.startsWith("workspace:"))
        .map(
          ([name]) =>
            this.workspaceDirsByName.get(name) ?? this.fail(`${dir}/package.json depends on unknown workspace ${name}`)
        );
      this.dependencies.set(dir, [...declared, ...(UNDECLARED_DEPENDENCIES[dir] ?? [])]);
    }
  }

  private load(): Record<string, string> {
    if (!existsSync(this.cacheFile)) return {};
    return z.record(z.string(), z.string()).parse(JSON.parse(readFileSync(this.cacheFile, "utf8")));
  }

  // A copy of the index keeps git's stat cache, so `add -A` rehashes only changed files. The copy
  // keeps the original's mtime: git's racy-clean check compares entries against it.
  private workingTree(): string {
    const temp = mkdtempSync(path.join(os.tmpdir(), "ci-local-index-"));
    try {
      const index = path.join(temp, "index");
      const original = path.resolve(ROOT, this.git(["rev-parse", "--git-path", "index"]));
      copyFileSync(original, index);
      const { atime, mtime } = statSync(original);
      utimesSync(index, atime, mtime);
      const env = { ...process.env, GIT_INDEX_FILE: index };
      this.git(["add", "-A"], env);
      return this.git(["write-tree"], env);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }

  private readTree(): void {
    const listing = this.git(["ls-tree", this.rootTree, "--", ".", "packages/", "modules/"]);
    for (const line of listing.split("\n")) {
      const [meta, entry] = line.split("\t");
      const [, type, oid] = meta.split(" ");
      this.oids.set(entry, oid);
      if (!entry.includes("/") && type === "blob" && !entry.endsWith(".md")) this.rootFiles.push(entry);
      if (entry.includes("/") && type === "tree") this.workspaceDirs.push(entry);
    }
  }

  private fail(message: string): never {
    throw new Error(message);
  }

  private git(args: string[], env: NodeJS.ProcessEnv = process.env): string {
    return execFileSync("git", args, { cwd: ROOT, env, encoding: "utf8" }).trim();
  }
}

interface StepResult {
  label: string;
  ok: boolean;
  output: string;
}

function runStep(job: string, command: string[]): Promise<StepResult> {
  const label = `${job.padEnd(9)} ${command.join(" ")}`;
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const [bin, ...args] = command;
    const child = spawn(bin, args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", chunk => (output += String(chunk)));
    child.stderr.on("data", chunk => (output += String(chunk)));
    child.on("error", reject);
    child.on("close", code => {
      const ok = code === 0;
      console.log(`${ok ? "pass" : "FAIL"}  ${label}  ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
      resolve({ label, ok, output });
    });
  });
}

function report(results: StepResult[], startedAt: number): never {
  const failed = results.filter(result => !result.ok);
  for (const { label, output } of failed) console.log(`\n── FAIL ${label}\n${output.trim()}`);
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`\n${failed.length === 0 ? "ci green" : `ci FAILED (${failed.length} step(s))`} in ${seconds}s`);
  process.exit(failed.length === 0 ? 0 : 1);
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { only: { type: "string" }, force: { type: "boolean" } } });
  const names = JOB_NAMES.filter(name => values.only === undefined || name === values.only);
  if (names.length === 0) {
    console.error(
      `Unknown job "${values.only}". Usage: ./scripts/ci_local.ts [--only ${JOB_NAMES.join("|")}] [--force]`
    );
    process.exit(2);
  }
  const startedAt = Date.now();

  const cache = new CiStepCache();
  const steps = names.flatMap(name =>
    JOBS[name].steps.map(command => ({ job: name, command, key: cache.keyFor(command) }))
  );
  const pending = steps.filter(step => values.force === true || !cache.hasPassed(step.command, step.key));
  for (const step of steps) {
    if (!pending.includes(step)) console.log(`cached  ${step.job.padEnd(9)} ${step.command.join(" ")}`);
  }

  // The frontend typecheck and type-aware oxlint read the declarations this emits, so
  // nothing may start before it finishes, and nothing is worth running if it failed.
  if (pending.some(step => JOBS[step.job].needsBackendTypes)) {
    const prerequisite = await runStep("types", ["./packages/backend/scripts/build-types.ts"]);
    if (!prerequisite.ok) report([prerequisite], startedAt);
  }

  const [guides, ...results] = await Promise.all([
    runStep("guides", GUIDES_STEP),
    ...pending.map(step => runStep(step.job, step.command)),
  ]);
  cache.recordPassed(pending.filter((_, index) => results[index].ok));
  report([guides, ...results], startedAt);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
