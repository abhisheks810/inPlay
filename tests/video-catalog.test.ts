import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { PUBLISHED_VIDEOS_SQL } from "../modules/videos/queries.ts";

test("catalog limits published videos before counting distinct play sessions", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of readdirSync(new URL("../drizzle/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
      db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    }
    const insertVideo = db.prepare(`INSERT INTO videos
      (id, title, creator, category, object_key, content_type, byte_size, owner_user_id, created_at, status)
      VALUES (?, ?, 'Creator', 'Culture', ?, 'video/mp4', 100, 'owner', ?, ?)`);
    for (const [id, time, status] of [
      ["old", 1, "published"], ["a", 2, "published"], ["b", 2, "published"],
      ["draft", 3, "draft"],
    ] as const) insertVideo.run(id, id, `videos/${id}/file.mp4`, time, status);
    const insertEvent = db.prepare(`INSERT INTO video_engagement_events
      (id, video_id, event_type, session_id, occurred_at) VALUES (?, ?, ?, ?, 1)`);
    for (const [video, type, session] of [
      ["a", "play", "one"], ["a", "play", "one"], ["a", "play", "two"],
      ["a", "complete", "three"], ["old", "play", "four"], ["draft", "play", "five"],
    ]) insertEvent.run(crypto.randomUUID(), video, type, session);
    const query = db.prepare(PUBLISHED_VIDEOS_SQL);
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${PUBLISHED_VIDEOS_SQL}`).all("published", 2);
    assert.ok(plan.some((step) => String(step.detail).includes("USING INDEX videos_status_created_id_idx")),
      "catalog selection should use the status/creation/id index");
    const rows = query.all("published", 2);
    assert.deepEqual(rows.map((row) => [row.id, row.view_count]), [["b", 0], ["a", 2]]);
    assert.deepEqual({ ...rows[1] }, {
      id: "a", title: "a", creator: "Creator", category: "Culture", created_at: 2, view_count: 2,
    });
    assert.deepEqual(query.all("published", 1).map((row) => row.id), ["b"]);
    assert.deepEqual(query.all("published", 0), []);
    assert.deepEqual(query.all("missing-status", 60), []);
  } finally {
    db.close();
  }
});
