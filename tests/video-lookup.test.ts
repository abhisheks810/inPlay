import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { FIND_PUBLISHED_VIDEO_SQL } from "../modules/videos/queries.ts";

test("playback lookup resolves only exact published IDs to persisted object keys", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of readdirSync(new URL("../drizzle/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
      db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    }
    const insert = db.prepare(`INSERT INTO videos
      (id, title, creator, category, object_key, content_type, byte_size, owner_user_id, created_at, status)
      VALUES (?, 'Title', 'Creator', 'Culture', ?, ?, 100, 'owner', 1, ?)`);
    insert.run("published", "videos/stable-storage-id/original.mov", "video/quicktime", "published");
    insert.run("draft", "videos/draft/file.mp4", "video/mp4", "draft");
    const lookup = (id: string) => db.prepare(FIND_PUBLISHED_VIDEO_SQL).get(id, "published");
    assert.deepEqual({ ...lookup("published") }, {
      object_key: "videos/stable-storage-id/original.mov", content_type: "video/quicktime",
    });
    for (const id of ["draft", "missing", "", "Published", "published%", "' OR 1=1 --", "../published"]) {
      assert.equal(lookup(id), undefined, id);
    }
    db.prepare("UPDATE videos SET title = ? WHERE id = ?").run("Renamed", "published");
    assert.equal(lookup("published")?.object_key, "videos/stable-storage-id/original.mov");
    db.prepare("UPDATE videos SET status = ? WHERE id = ?").run("draft", "published");
    assert.equal(lookup("published"), undefined, "unpublished metadata must stop resolving for playback");
    db.prepare("UPDATE videos SET status = ? WHERE id = ?").run("published", "published");
    assert.equal(lookup("published")?.object_key, "videos/stable-storage-id/original.mov");
  } finally { db.close(); }
});
