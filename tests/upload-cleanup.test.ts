import assert from "node:assert/strict";
import test from "node:test";
import { cleanupFailedPublication, cleanupUnpublishedVideo } from "../modules/storage/upload-cleanup.ts";

test("publication cleanup preserves objects referenced by committed metadata", async (t) => {
  const logs = t.mock.method(console, "warn", () => undefined);
  const key = "videos/committed/clip.mp4";
  let deletions = 0;
  assert.equal(await cleanupFailedPublication(key, async (checked) => {
    assert.equal(checked, key);
    return true;
  }, async () => { deletions++; }), false);
  assert.equal(deletions, 0);
  assert.deepEqual(logs.mock.calls[0].arguments, ["video.upload.cleanup_skipped_referenced", { objectKey: key }]);
});

test("publication cleanup defers deletion when metadata status is unknown", async (t) => {
  const logs = t.mock.method(console, "error", () => undefined);
  const failure = new Error("D1 unavailable");
  const key = "videos/uncertain/clip.mp4";
  let deletions = 0;
  assert.equal(await cleanupFailedPublication(key, async () => { throw failure; }, async () => { deletions++; }), false);
  assert.equal(deletions, 0);
  assert.deepEqual(logs.mock.calls[0].arguments, ["video.upload.cleanup_deferred", { objectKey: key, error: failure }]);
});

test("publication cleanup deletes only after metadata confirms no reference", async () => {
  const calls: string[] = [];
  const key = "videos/unreferenced/clip.mp4";
  assert.equal(await cleanupFailedPublication(key, async (checked) => {
    calls.push(`check:${checked}`);
    return false;
  }, async (deleted) => { calls.push(`delete:${deleted}`); }), true);
  assert.deepEqual(calls, [`check:${key}`, `delete:${key}`]);
});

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
