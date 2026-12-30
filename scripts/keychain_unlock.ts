#!/usr/bin/env -S node --import tsx
// Unlock development.keychain-db by typing its password in the terminal instead of the macOS dialog.
//
//   ./scripts/keychain_unlock.ts
import { DevKeychain } from "./keychain/dev-keychain.js";

function main(): void {
  const { failure } = new DevKeychain().unlock();
  if (failure) {
    console.error(DevKeychain.failureMessage(failure));
    process.exit(1);
  }
  console.log("unlocked development.keychain-db");
}

main();
