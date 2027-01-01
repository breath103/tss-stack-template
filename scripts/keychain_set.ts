#!/usr/bin/env -S node --import tsx
// Store one item in development.keychain-db. The value is typed at a hidden terminal prompt.
//
//   ./scripts/keychain_set.ts ANALYTICS_API_KEY
import { parseArgs } from "node:util";

import { DevKeychain } from "./keychain/dev-keychain.js";

async function main(): Promise<void> {
  const { positionals } = parseArgs({ allowPositionals: true });
  if (positionals.length !== 1) {
    console.error("Usage: ./scripts/keychain_set.ts <NAME>");
    process.exit(2);
  }
  const { failure } = await new DevKeychain().set(positionals[0]);
  if (failure) {
    console.error(DevKeychain.failureMessage(failure));
    process.exit(1);
  }
  console.log(`stored ${positionals[0]} — commit development.keychain-db`);
}

void main();
