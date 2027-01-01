#!/usr/bin/env -S node --import tsx
// Create development.keychain-db. Its new password is typed in the terminal.
//
//   ./scripts/keychain_create.ts
import { DevKeychain } from "./keychain/dev-keychain.js";

function main(): void {
  const { failure } = new DevKeychain().create();
  if (failure) {
    console.error(DevKeychain.failureMessage(failure));
    process.exit(1);
  }
  console.log("created development.keychain-db — add items with ./scripts/keychain_set.ts <NAME>, then commit it");
}

main();
