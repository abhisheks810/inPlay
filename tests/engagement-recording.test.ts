import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { RECORD_ENGAGEMENT_SQL } from "../modules/engagement/queries.ts";

test("engagement is recorded only while the referenced video is published", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of readdirSync(new URL("../drizzle/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
      db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    }
    const insertVideo = db.prepare(`INSERT INTO videos
      (id, title, creator, category, object_key, content_type, byte_size, owner_user_id, created_at, status)
      VALUES (?, 'Title', 'Creator', 'Culture', ?, 'video/mp4', 100, 'owner', 1, ?)`);
    insertVideo.run("published", "videos/published/file.mp4", "published");
    insertVideo.run("draft", "videos/draft/file.mp4", "draft");
    const record = (id: string, videoId: string, userId: string | null = null) =>
      db.prepare(RECORD_ENGAGEMENT_SQL).run(id, videoId, "play", "session", userId, 0, 2, videoId);

    assert.equal(record("missing-event", "missing").changes, 0);
    assert.equal(record("draft-event", "draft").changes, 0);
    assert.equal(record("anonymous-event", "published").changes, 1);
    assert.equal(record("signed-in-event", "published", "viewer").changes, 1);
    db.prepare("UPDATE videos SET status = 'draft' WHERE id = ?").run("published");
    assert.equal(record("late-event", "published").changes, 0);
    const rows = db.prepare("SELECT id, video_id, viewer_user_id FROM video_engagement_events ORDER BY id").all();
    assert.deepEqual(rows.map((row) => ({ ...row })), [
      { id: "anonymous-event", video_id: "published", viewer_user_id: null },
      { id: "signed-in-event", video_id: "published", viewer_user_id: "viewer" },
    ]);
  } finally { db.close(); }
});
