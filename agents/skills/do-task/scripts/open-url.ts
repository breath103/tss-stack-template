import { spawnSync } from "node:child_process";

export function openUrl(args: string[]): void {
  const url = args[0];
  if (!url || args.length > 1) {
    console.error("Usage: open-url <url>");
    process.exit(1);
  }
  const res = spawnSync("./scripts/open-url.ts", ["--focus", url], { stdio: "inherit" });
  if (res.status !== 0) process.exit(res.status ?? 1);
  console.log(`Opened: ${url}`);
}
