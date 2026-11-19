import assert from "node:assert/strict";
import test from "node:test";
import { planVideoResponse } from "../modules/storage/stream-response.ts";

const metadata = { size: 100, httpEtag: '"version-one"', uploaded: new Date("2026-11-19T00:00:00Z") };
const url = "https://app.local/api/videos/video/stream";
function plan(method = "GET", headers: HeadersInit = {}) {
  return planVideoResponse(new Request(url, { method, headers }), metadata, "video/mp4");
}

test("full video and HEAD plans retain metadata, privacy, and body-read policy", () => {
  const full = plan();
  assert.equal(full.status, 200);
  assert.equal(full.readBody, true);
  assert.equal(full.range, undefined);
  assert.equal(full.headers.get("content-length"), "100");
  assert.equal(full.headers.get("content-type"), "video/mp4");
  assert.equal(full.headers.get("cache-control"), "private, no-store");
  assert.equal(full.headers.get("accept-ranges"), "bytes");
  assert.equal(full.headers.get("etag"), metadata.httpEtag);
  assert.equal(full.headers.get("last-modified"), metadata.uploaded.toUTCString());
  assert.equal(full.headers.get("content-range"), null);
  const head = plan("HEAD", { range: "bytes=0-1" });
  assert.equal(head.status, 200);
  assert.equal(head.readBody, false);
  assert.equal(head.range, undefined);
  assert.deepEqual([...head.headers], [...full.headers]);
});

test("range plans align R2 offsets with HTTP lengths and content ranges", () => {
  for (const [header, offset, length] of [["bytes=0-1", 0, 2], ["bytes=90-", 90, 10], ["bytes=-20", 80, 20]] as const) {
    const result = plan("GET", { range: header });
    assert.equal(result.status, 206);
    assert.equal(result.readBody, true);
    assert.deepEqual(result.range, { offset, length });
    assert.equal(result.headers.get("content-length"), String(length));
    assert.equal(result.headers.get("content-range"), `bytes ${offset}-${offset + length - 1}/100`);
    assert.equal(result.headers.get("cache-control"), "private, no-store");
  }
  const rejected = plan("GET", { range: "bytes=100-" });
  assert.equal(rejected.status, 416);
  assert.equal(rejected.readBody, false);
  assert.equal(rejected.headers.get("content-length"), "0");
  assert.equal(rejected.headers.get("content-range"), "bytes */100");
  assert.equal(rejected.headers.get("cache-control"), "private, no-store");
});

test("If-Range matches allow seeking and mismatches fall back to the whole video", () => {
  for (const validator of [metadata.httpEtag, metadata.uploaded.toUTCString()]) {
    assert.equal(plan("GET", { range: "bytes=0-1", "if-range": validator }).status, 206);
  }
  for (const validator of ['"old-version"', `W/${metadata.httpEtag}`, "invalid-date"]) {
    for (const range of ["bytes=0-1", "bytes=100-"]) {
      const result = plan("GET", { range, "if-range": validator });
      assert.equal(result.status, 200);
      assert.equal(result.readBody, true);
      assert.equal(result.range, undefined);
      assert.equal(result.headers.get("content-length"), "100");
      assert.equal(result.headers.get("content-range"), null);
    }
  }
});
