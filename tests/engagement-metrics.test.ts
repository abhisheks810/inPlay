import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { ENGAGEMENT_METRICS_SQL } from "../modules/engagement/queries.ts";

test("repeated events do not inflate completed sessions or watched seconds", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync(new URL("../drizzle/0001_overrated_tarot.sql", import.meta.url), "utf8"));
    const insert = db.prepare(`INSERT INTO video_engagement_events
      (id, video_id, event_type, session_id, watch_seconds, occurred_at)
      VALUES (?, ?, ?, ?, ?, ?)`);
    function event(video: string, type: string, session: string, seconds = 0) {
      insert.run(crypto.randomUUID(), video, type, session, seconds, Date.now());
    }
    event("target", "play", "a");
    event("target", "play", "a");
    event("target", "progress", "a", 20);
    event("target", "complete", "a", 60);
    event("target", "complete", "a", 60);
    event("target", "progress", "a", 10); // Late/out-of-order event.
    event("target", "play", "b");
    event("target", "progress", "b", 30);
    event("target", "like", "a");
    event("target", "unlike", "a");
    event("target", "save", "b");
    event("other", "complete", "c", 999);
    const row = db.prepare(ENGAGEMENT_METRICS_SQL).get("target", "target", "target");
    assert.deepEqual({ ...row }, {
      video_id: "target", plays: 2, completions: 1, likes: 0, saves: 1, watch_seconds: 90,
    });

    // A separate session finishing the video still adds one completion.
    event("target", "complete", "b", 60);
    const updated = db.prepare(ENGAGEMENT_METRICS_SQL).get("target", "target", "target");
    assert.equal(updated?.completions, 2);
    assert.equal(updated?.watch_seconds, 120);
    const empty = db.prepare(ENGAGEMENT_METRICS_SQL).get("missing", "missing", "missing");
    assert.deepEqual({ ...empty }, {
      video_id: "missing", plays: 0, completions: 0, likes: 0, saves: 0, watch_seconds: 0,
    });
  } finally {
    db.close();
  }
});
