import path from "node:path";

import { config as dotenvConfig } from "dotenv";
import { envFailureMessage, loadAndValidateEnv } from "shared/env-parser";

const ROOT = path.resolve(import.meta.dirname, "../..");

export function loadEnv(env: string | undefined): Record<string, string> {
  const envFile = env ? `.env.${env}` : ".env";
  dotenvConfig({ path: path.join(ROOT, envFile), override: true });
  console.log(`Loaded environment from ${envFile}`);

  console.log("Validating environment variables...");
  const envVars = loadAndValidateEnv(path.join(ROOT, "src/env.d.ts"));
  if (envVars.failure) {
    console.error(envFailureMessage(envVars.failure));
    process.exit(1);
  }
  console.log("Environment variables OK\n");

  return envVars.success;
}
