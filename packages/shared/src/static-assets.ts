import path from "node:path";

/**
 * Response headers for the frontend's `vite build` output, shared by the S3 deploy and the dev
 * edge's static server (`dev.prodBuild`). Everything but HTML and robots.txt has a content hash
 * in its name, so it is immutable; a change ships under a new URL.
 */
export class StaticAssets {
  /** `vite build --watch` output that the dev edge serves when `dev.prodBuild` is on. */
  static readonly DEV_BUILD_DIR = path.resolve(import.meta.dirname, "../../frontend/dist-dev");

  private static readonly CACHE_RULES: { pattern: RegExp; cacheControl: string }[] = [
    { pattern: /\.html$/, cacheControl: "public, max-age=30, must-revalidate" },
    { pattern: /^robots\.txt$/, cacheControl: "public, max-age=86400, must-revalidate" },
  ];
  private static readonly IMMUTABLE = "public, max-age=31536000, immutable";

  private static readonly MIME_TYPES: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".eot": "application/vnd.ms-fontobject",
    ".txt": "text/plain",
    ".xml": "application/xml",
  };

  /** `relativePath` is relative to the build root, e.g. `assets/index-3f9a.js`. */
  static cacheControl(relativePath: string): string {
    return StaticAssets.CACHE_RULES.find(r => r.pattern.test(relativePath))?.cacheControl ?? StaticAssets.IMMUTABLE;
  }

  static contentType(relativePath: string): string {
    return StaticAssets.MIME_TYPES[path.extname(relativePath).toLowerCase()] ?? "application/octet-stream";
  }
}
