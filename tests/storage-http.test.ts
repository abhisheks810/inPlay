import assert from "node:assert/strict";
import test from "node:test";
import { videoErrorResponse } from "../modules/storage/http.ts";

test("video failures are non-cacheable for both GET and HEAD", async () => {
  for (const status of [404, 503] as const) {
    const get = videoErrorResponse("GET", status, "Video unavailable");
    const head = videoErrorResponse("HEAD", status, "Video unavailable");
    assert.equal(get.status, status);
    assert.equal(head.status, status);
    assert.equal(get.headers.get("cache-control"), "private, no-store");
    assert.deepEqual([...head.headers], [...get.headers]);
    assert.equal(await get.text(), "Video unavailable");
    assert.equal(head.body, null);
    assert.equal(await head.text(), "");
  }
});
