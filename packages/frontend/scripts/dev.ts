#!/usr/bin/env -S node --import tsx
process.title = "dev:frontend";

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { config as dotenvConfig } from "dotenv";
import { loadConfig } from "shared/config";
import { StaticAssets } from "shared/static-assets";

const { values } = parseArgs({
  options: { env: { type: "string", short: "e", default: "development" } },
  strict: false,
});

const ROOT = path.resolve(import.meta.dirname, "..");
const envFile = `.env.${values.env}`;
dotenvConfig({ path: path.join(ROOT, envFile), override: true });
console.log(`Loaded environment from ${envFile}`);

if (loadConfig().dev.prodBuild) {
  // Emptied once here, not on every rebuild: a page still open keeps loading the previous
  // build's hashed chunks, and an emptied directory answers 503 until the rebuild finishes.
  fs.rmSync(StaticAssets.DEV_BUILD_DIR, { recursive: true, force: true });
  execSync(`npx vite build --watch --outDir "${StaticAssets.DEV_BUILD_DIR}" --emptyOutDir=false`, {
    cwd: ROOT,
    stdio: "inherit",
  });
} else {
  execSync("npx vite", { cwd: ROOT, stdio: "inherit" });
}
