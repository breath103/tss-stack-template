#!/usr/bin/env -S node --import tsx
// List the item names in development.keychain-db. Never prints a value.
//
//   ./scripts/keychain_list.ts
import { DevKeychain } from "./keychain/dev-keychain.js";

function main(): void {
  const names = new DevKeychain().names();
  if (names.failure) {
    console.error(DevKeychain.failureMessage(names.failure));
    process.exit(1);
  }
  console.log(names.success.join("\n"));
}

main();
