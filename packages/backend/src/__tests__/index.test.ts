import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gunzipSync } from "node:zlib";

import { app } from "../index.js";

describe("gzip", () => {
  it("covers every route, only for a client that accepts it, and keeps the auth cookies", async () => {
    for (const [method, path, status, setsCookies] of [
      ["GET", "/api/hello", 200, false],
      ["GET", "/api/nothing", 404, false],
      ["POST", "/api/auth/sign-out", 200, true],
    ] as const) {
      const plain = await app.request(path, { method });
      const zipped = await app.request(path, { method, headers: { "accept-encoding": "gzip, br" } });
      assert.deepEqual([plain.status, zipped.status], [status, status]);
      assert.equal(plain.headers.get("content-encoding"), null);
      assert.equal(zipped.headers.get("content-encoding"), "gzip");
      assert.equal(gunzipSync(await zipped.arrayBuffer()).toString(), await plain.text());
      assert.equal(zipped.headers.getSetCookie().length > 0, setsCookies);
      assert.deepEqual(zipped.headers.getSetCookie(), plain.headers.getSetCookie());
    }
  });
});
