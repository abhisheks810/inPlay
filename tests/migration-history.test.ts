import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const migrations = new URL("../drizzle/", import.meta.url);
const journal = JSON.parse(readFileSync(new URL("meta/_journal.json", migrations), "utf8")) as {
  entries: { idx: number; tag: string }[];
};

test("catalog index upgrade preserves existing content links, engagement, and identities", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const entry of journal.entries.filter(({ idx }) => idx < 3)) {
      db.exec(readFileSync(new URL(`${entry.tag}.sql`, migrations), "utf8"));
    }
    db.exec(`
      INSERT INTO videos VALUES
        ('video-1', 'Existing upload', 'Creator', 'Culture', 'videos/video-1/original.mp4', 'video/mp4', 1024, 'user-1', 1000, 'published'),
        ('video-2', 'Unpublished upload', 'Creator', 'Culture', 'videos/video-2/original.webm', 'video/webm', 2048, 'user-1', 2000, 'draft');
      INSERT INTO video_engagement_events VALUES ('event-1', 'video-1', 'play', 'session-1', 'user-1', 0, 3000);
      INSERT INTO users VALUES ('user-1', 'Creator', 'creator@example.test', 1000, 1000);
      INSERT INTO external_identities VALUES ('google', 'provider-subject', 'user-1', 'creator@example.test', 1, 'Creator', 1000, 2000);
      INSERT INTO auth_sessions VALUES ('token-hash', 'user-1', 2000, 9000);
      INSERT INTO oauth_transactions VALUES ('state-hash', 'google', 'verifier', 'nonce', '/', 2000, 8000);
    `);
    const tables = ["videos", "video_engagement_events", "users", "external_identities", "auth_sessions", "oauth_transactions"];
    const before = tables.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all());
    const upgrade = journal.entries.find(({ idx }) => idx === 3);
    assert.ok(upgrade, "catalog index migration must remain in history");
    db.exec(readFileSync(new URL(`${upgrade.tag}.sql`, migrations), "utf8"));
    const after = tables.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all());
    assert.deepEqual(after, before, "the index migration must not change stored rows or object keys");
    assert.deepEqual(
      db.prepare("SELECT name FROM pragma_index_info('videos_status_created_id_idx') ORDER BY seqno").all().map((row) => row.name),
      ["status", "created_at", "id"],
    );
    const linked = db.prepare(`SELECT v.object_key FROM auth_sessions s
      JOIN external_identities i ON i.user_id = s.user_id
      JOIN videos v ON v.owner_user_id = i.user_id
      WHERE s.token_hash = ? AND v.status = 'published'`).get("token-hash");
    assert.equal(linked?.object_key, "videos/video-1/original.mp4");
  } finally {
    db.close();
  }
});

test("every immutable SQL migration has one ordered journal entry and snapshot", () => {
  const sqlFiles = readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort();
  assert.deepEqual(journal.entries.map(({ tag }) => `${tag}.sql`), sqlFiles);
  let previousId = "00000000-0000-0000-0000-000000000000";
  journal.entries.forEach((entry, index) => {
    assert.equal(entry.idx, index);
    assert.ok(entry.tag.startsWith(`${String(index).padStart(4, "0")}_`));
    const snapshot = JSON.parse(readFileSync(new URL(`meta/${String(index).padStart(4, "0")}_snapshot.json`, migrations), "utf8"));
    assert.equal(snapshot.prevId, previousId);
    previousId = snapshot.id;
  });
});

test("all migrations apply cleanly and match the latest snapshot's tables and indexes", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const { tag } of journal.entries) {
      db.exec(readFileSync(new URL(`${tag}.sql`, migrations), "utf8"));
    }
    const latest = journal.entries.at(-1)!;
    const snapshot = JSON.parse(readFileSync(new URL(`meta/${String(latest.idx).padStart(4, "0")}_snapshot.json`, migrations), "utf8")) as {
      tables: Record<string, {
        columns: Record<string, { name: string; type: string; notNull: boolean }>;
        indexes: Record<string, { name: string; columns: string[]; isUnique: boolean }>;
      }>;
    };
    const actualTables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all();
    assert.deepEqual(actualTables.map((row) => row.name), Object.keys(snapshot.tables).sort());
    for (const [name, table] of Object.entries(snapshot.tables)) {
      const columns = db.prepare("SELECT name, type, [notnull] FROM pragma_table_info(?)").all(name);
      assert.deepEqual(columns.map((column) => ({
        name: column.name,
        type: String(column.type).toLowerCase(),
        notNull: Boolean(column.notnull),
      })), Object.values(table.columns).map(({ name, type, notNull }) => ({ name, type, notNull })));
      const indexes = db.prepare("SELECT name, [unique] FROM pragma_index_list(?) WHERE origin = 'c'").all(name);
      assert.deepEqual(indexes.map((index) => index.name).sort(), Object.keys(table.indexes).sort());
      for (const index of indexes) {
        const expected = table.indexes[String(index.name)];
        assert.equal(Boolean(index.unique), expected.isUnique);
        const indexedColumns = db.prepare("SELECT name FROM pragma_index_info(?) ORDER BY seqno").all(index.name);
        assert.deepEqual(indexedColumns.map((column) => column.name), expected.columns);
      }
    }
  } finally {
    db.close();
  }
});
