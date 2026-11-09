import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const migrations = new URL("../drizzle/", import.meta.url);
const journal = JSON.parse(readFileSync(new URL("meta/_journal.json", migrations), "utf8")) as {
  entries: { idx: number; tag: string }[];
};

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
