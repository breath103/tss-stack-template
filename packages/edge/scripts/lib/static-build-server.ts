import fs from "node:fs";
import type http from "node:http";
import path from "node:path";

import { StaticAssets } from "shared/static-assets";

/**
 * Serves a `vite build` output directory the way the deployed CDN does (`dev.prodBuild`): hashed
 * assets immutable, HTML revalidated (`StaticAssets`), and any other path falls back to
 * index.html for the SPA router.
 */
export class StaticBuildServer {
  constructor(private readonly root: string) {}

  serve(req: http.IncomingMessage, res: http.ServerResponse): void {
    const file = this.resolve(req.url ?? "/");
    if (file === null) {
      res.writeHead(404).end();
      return;
    }
    const absolute = path.join(this.root, file);
    if (!fs.existsSync(absolute)) {
      res.writeHead(503, { "Retry-After": "2" }).end("The frontend build is still running.");
      return;
    }

    const { mtime, size } = fs.statSync(absolute);
    const lastModified = mtime.toUTCString();
    const headers = {
      "Cache-Control": StaticAssets.cacheControl(file),
      "Content-Type": StaticAssets.contentType(file),
      "Last-Modified": lastModified,
    };
    if (req.headers["if-modified-since"] === lastModified) {
      res.writeHead(304, headers).end();
      return;
    }
    res.writeHead(200, { ...headers, "Content-Length": size });
    if (req.method === "HEAD") res.end();
    else fs.createReadStream(absolute).pipe(res);
  }

  /** The build-relative file to send, or null for a missing asset. Never escapes `root`. */
  private resolve(url: string): string | null {
    let relative: string;
    try {
      relative = decodeURIComponent(new URL(url, "http://x").pathname).replace(/^\/+/, "");
    } catch {
      return null;
    }
    if (path.isAbsolute(relative)) return null;
    const absolute = path.resolve(this.root, relative);
    if (absolute !== this.root && !absolute.startsWith(this.root + path.sep)) return null;

    if (fs.existsSync(absolute) && fs.statSync(absolute).isFile()) {
      const inside = fs.realpathSync(absolute).startsWith(fs.realpathSync(this.root) + path.sep);
      return inside ? path.relative(this.root, absolute) : null;
    }
    // A missing hashed asset is a 404, not the SPA shell: HTML under a .js URL breaks the page.
    return path.extname(relative) === "" ? "index.html" : null;
  }
}
