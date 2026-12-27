import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { Result } from "@kurtlee/result.ts";
import { chromium } from "playwright";
import { z } from "zod";

import { Command } from "../command.js";
import { TMP_DIR } from "../constants.js";
import * as status from "../status.js";

const PROFILE_DIR = path.join(TMP_DIR, `e2e-chrome-profile-${status.NAMESPACE}`);

async function waitForCdp(port: number, timeoutMs = 10_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      const data = (await res.json()) as { webSocketDebuggerUrl: string };
      return Result.success(data.webSocketDebuggerUrl);
    } catch {
      await new Promise(r => setTimeout(r, 200));
    }
  }
  return Result.failure("cdp_timed_out");
}

export const start = new Command("Start headless Chrome (stores CDP endpoint)", z.tuple([]), async () => {
  const existing = status.read();
  if (existing) {
    try {
      process.kill(existing.pid, 0);
      console.log(`already running | pid:${existing.pid} | ${existing.cdpEndpoint}`);
      return;
    } catch {
      status.remove();
    }
  }

  const chrome = spawn(
    chromium.executablePath(),
    [
      "--headless=new",
      `--remote-debugging-port=${status.CDP_PORT}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-sync",
      "--window-size=1280,800",
      `--user-data-dir=${PROFILE_DIR}`,
    ],
    { stdio: "ignore", detached: true }
  );
  chrome.unref();

  if (!chrome.pid) {
    console.error("Failed to start Chrome");
    process.exit(1);
  }

  const endpoint = await waitForCdp(status.CDP_PORT);
  if (endpoint.failure) {
    console.error(`Timed out waiting for CDP on port ${status.CDP_PORT}`);
    process.exit(1);
  }
  status.write({ cdpEndpoint: endpoint.success, pid: chrome.pid });
  console.log(`started | pid:${chrome.pid} | ${endpoint.success}`);
});

export const stop = new Command("Stop headless Chrome", z.tuple([]), () => {
  const s = status.read();
  if (!s) {
    console.log("not running");
    return;
  }
  try {
    process.kill(s.pid, "SIGTERM");
  } catch {
    /* already dead */
  }
  status.remove();
  console.log("stopped");
});

export const reset = new Command(
  "Kill headless Chrome, delete its profile entirely, and start it fresh",
  z.tuple([]),
  async () => {
    // Matches on the profile path so a hung Chrome the status file lost track of dies too.
    spawnSync("pkill", ["-9", "-f", PROFILE_DIR]);
    status.remove();
    fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
    await start.run("start", []);
  }
);
