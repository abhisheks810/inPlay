import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { cleanupFailedPublication } from "../modules/storage/upload-cleanup.ts";
import { VIDEO_OBJECT_REFERENCE_SQL } from "../modules/videos/queries.ts";

test("cleanup preserves exact persisted object references regardless of publication state", async (t) => {
  t.mock.method(console, "warn", () => undefined);
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of readdirSync(new URL("../drizzle/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
      db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    }
    const key = "videos/storage-id/original.mov";
    db.prepare(`INSERT INTO videos
      (id, title, creator, category, object_key, content_type, byte_size, owner_user_id, created_at, status)
      VALUES ('video-id', 'Title', 'Creator', 'Culture', ?, 'video/quicktime', 100, 'owner', 1, 'published')`).run(key);
    const lookup = db.prepare(VIDEO_OBJECT_REFERENCE_SQL);
    // SQLite get() uses undefined for absence; D1 first() uses null.
    const isReferenced = async (candidate: string) => lookup.get(candidate) !== undefined;
    const deleted: string[] = [];
    const cleanup = (candidate: string) => cleanupFailedPublication(candidate, isReferenced, async (value) => { deleted.push(value); });

    for (const status of ["published", "draft", "archived"]) {
      db.prepare("UPDATE videos SET status = ?, title = 'Renamed' WHERE id = 'video-id'").run(status);
      assert.equal(lookup.get(key)?.present, 1, status);
      assert.equal(await cleanup(key), false, status);
    }
    assert.deepEqual(deleted, [], "metadata edits and unpublishing must preserve bytes");
    for (const candidate of ["video-id", "", "videos/missing/file.mp4", key.toUpperCase(), `${key}%`, "' OR 1=1 --"]) {
      assert.equal(await isReferenced(candidate), false, candidate);
    }
    db.prepare("DELETE FROM videos WHERE id = 'video-id'").run();
    assert.equal(await cleanup(key), true, "only absence of the reference permits deletion");
    assert.deepEqual(deleted, [key]);
  } finally { db.close(); }
});
