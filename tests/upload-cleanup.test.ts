import assert from "node:assert/strict";
import test from "node:test";
import { cleanupUnpublishedVideo } from "../modules/storage/upload-cleanup.ts";

test("successful cleanup deletes only the unpublished object's stable key", async (t) => {
  const logs = t.mock.method(console, "error", () => undefined);
  const deleted: string[] = [];
  const key = "videos/failed-id/clip.mp4";
  assert.equal(await cleanupUnpublishedVideo(key, async (value) => { deleted.push(value); }), true);
  assert.deepEqual(deleted, [key]);
  assert.equal(logs.mock.callCount(), 0);
});

test("failed cleanup reports the object key without replacing the publication failure", async (t) => {
  const logs = t.mock.method(console, "error", () => undefined);
  const failure = new Error("R2 unavailable");
  const key = "videos/failed-id/clip.mp4";
  const result = await cleanupUnpublishedVideo(key, async () => { throw failure; });
  assert.equal(result, false);
  assert.equal(logs.mock.callCount(), 1);
  assert.deepEqual(logs.mock.calls[0].arguments, ["video.upload.cleanup_failed", { objectKey: key, error: failure }]);
});
