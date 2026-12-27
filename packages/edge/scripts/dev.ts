#!/usr/bin/env -S node --import tsx
process.title = "dev:edge";

import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { parseArgs } from "node:util";

import httpProxy from "http-proxy";
import { loadConfig } from "shared/config";
import { StaticAssets } from "shared/static-assets";

import { StaticBuildServer } from "./lib/static-build-server.js";

parseArgs({
  options: { env: { type: "string", short: "e" } },
  strict: false,
});

const config = loadConfig();
const { edge, backend, frontend } = config;

const proxy = httpProxy.createProxyServer({ xfwd: true });
proxy.on("error", () => {});
const frontendBuild = config.dev.prodBuild ? new StaticBuildServer(StaticAssets.DEV_BUILD_DIR) : null;

function createHandler(proto: "http" | "https", expectedHost: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    // Each listener also answers to plain `localhost:<port>` and
    // `127.0.0.1:<port>`. Bounce those to the canonical devHost so cookies
    // can't quietly re-pile under `localhost` again.
    // no-store: browsers cache a 308 forever, and two projects that take turns on one
    // port then redirect to each other (ERR_TOO_MANY_REDIRECTS).
    if (req.headers.host && req.headers.host !== expectedHost) {
      res.writeHead(308, {
        Location: `${proto}://${expectedHost}${req.url ?? "/"}`,
        "Cache-Control": "no-store",
      });
      res.end();
      return;
    }

    const toBackend =
      req.url?.startsWith("/api") ||
      req.url?.startsWith("/.well-known/oauth-") ||
      req.url?.startsWith("/.well-known/openid-configuration");

    if (!toBackend && frontendBuild !== null) {
      frontendBuild.serve(req, res);
      return;
    }

    req.headers["x-forwarded-proto"] = proto;
    req.headers["x-forwarded-host"] = expectedHost;

    const port = toBackend ? backend.devPort : frontend.devPort;
    proxy.web(req, res, { target: `http://localhost:${port}` }, err => {
      // A client that went away mid-response already has its headers: just close it
      if (!res.headersSent) res.writeHead(502);
      res.end(`Proxy error: ${err.message}`);
    });
  };
}

const onUpgrade = (req: http.IncomingMessage, socket: import("node:stream").Duplex, head: Buffer) => {
  // A browser dropping its websocket (tab closed, reloaded, asleep) resets the
  // socket; http-proxy leaves that error unhandled, which kills the whole dev stack
  socket.on("error", () => socket.destroy());
  if (req.url?.startsWith("/api/")) {
    proxy.ws(req, socket, head, { target: `http://localhost:${backend.devPort}` });
  } else if (frontendBuild === null) {
    proxy.ws(req, socket, head, { target: `http://localhost:${frontend.devPort}` });
  } else {
    socket.destroy();
  }
};

const onError = (port: number) => (err: NodeJS.ErrnoException) => {
  const reason = err.code === "EADDRINUSE" ? `port ${port} already in use` : err.message;
  console.error(`Edge proxy failed to start: ${reason}`);
  process.exit(1);
};

// Bind to 127.0.0.1 explicitly. Binding to `edge.devHost` directly would
// resolve to a single address family (IPv6 ::1 on macOS) and lock out
// IPv4-only clients like headless Chromium. Cookie isolation is enforced at
// the HTTP layer by the Host-header redirect above, not by the bind address.
const server = http.createServer(createHandler("http", `${edge.devHost}:${edge.devPort}`));
server.on("upgrade", onUpgrade);
server.on("error", onError(edge.devPort));
server.listen(edge.devPort, "127.0.0.1", () => {
  console.log(`Edge proxy running on http://${edge.devHost}:${edge.devPort}`);
  console.log(`  /api/* → http://localhost:${backend.devPort}`);
  console.log(
    `  /*     → ${frontendBuild === null ? `http://localhost:${frontend.devPort}` : StaticAssets.DEV_BUILD_DIR}`
  );
});

// Optional HTTPS listener for clients that refuse plain http (MCP connectors).
// Enabled when a mkcert cert exists at .certs/ (repo root):
//   mkcert -cert-file .certs/dev.pem -key-file .certs/dev-key.pem <devHost> localhost
const certDir = path.resolve(import.meta.dirname, "../../../.certs");
const certFile = path.join(certDir, "dev.pem");
const keyFile = path.join(certDir, "dev-key.pem");
if (fs.existsSync(certFile) && fs.existsSync(keyFile)) {
  const httpsPort = edge.devPort + 3;
  const httpsServer = https.createServer(
    { cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) },
    createHandler("https", `${edge.devHost}:${httpsPort}`)
  );
  httpsServer.on("upgrade", onUpgrade);
  httpsServer.on("error", onError(httpsPort));
  httpsServer.listen(httpsPort, "127.0.0.1", () => {
    console.log(`Edge proxy also running on https://${edge.devHost}:${httpsPort}`);
  });
}
