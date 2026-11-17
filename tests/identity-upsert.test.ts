import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { identityUpsertStatements } from "../modules/identity/upsert.ts";
import type { VerifiedProviderIdentity } from "../modules/identity/types.ts";

function database() {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("../drizzle/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  return db;
}

function batch(db: DatabaseSync, statements: ReturnType<typeof identityUpsertStatements>) {
  db.exec("BEGIN");
  try {
    const results = statements.map(({ sql, params }) => db.prepare(sql).all(...params));
    db.exec("COMMIT");
    return { ...results[results.length - 1][0] };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

const identity: VerifiedProviderIdentity = {
  provider: "google", subject: "subject", displayName: "Creator", email: "creator@example.com", emailVerified: true,
};

test("competing first-sign-in batches resolve one persisted user without orphan candidates", () => {
  const db = database();
  try {
    // Both callbacks choose candidates before either transaction executes.
    const first = identityUpsertStatements(identity, "candidate-a", 1);
    const second = identityUpsertStatements({ ...identity, displayName: "Updated" }, "candidate-b", 2);
    assert.equal(batch(db, first).user_id, "candidate-a");
    assert.deepEqual(batch(db, second), {
      user_id: "candidate-a", display_name: "Updated", email: identity.email, provider: "google", email_verified: 1,
    });
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users").get()?.count, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM external_identities").get()?.count, 1);
    const retained = batch(db, identityUpsertStatements({ ...identity, displayName: null, email: null }, "unused", 3));
    assert.equal(retained.display_name, "Updated");
    assert.equal(retained.email, identity.email);
    assert.equal(db.prepare("SELECT created_at FROM users").get()?.created_at, 1);
  } finally { db.close(); }
});

test("provider and subject, not email, determine identity; nameless profiles get a fallback", () => {
  const db = database();
  try {
    batch(db, identityUpsertStatements(identity, "google-one", 1));
    assert.equal(batch(db, identityUpsertStatements({ ...identity, provider: "apple" }, "apple-one", 2)).user_id, "apple-one");
    assert.equal(batch(db, identityUpsertStatements({ ...identity, subject: "other" }, "google-two", 3)).user_id, "google-two");
    const fallback = batch(db, identityUpsertStatements({ ...identity, subject: "nameless", displayName: null, email: null }, "fallback", 4));
    assert.equal(fallback.display_name, "google user");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users").get()?.count, 4);
  } finally { db.close(); }
});

test("identity batch rolls back user creation if linking fails", () => {
  const db = database();
  try {
    db.exec("CREATE TRIGGER reject_link BEFORE INSERT ON external_identities BEGIN SELECT RAISE(ABORT, 'link failed'); END");
    assert.throws(() => batch(db, identityUpsertStatements(identity, "candidate", 1)), /link failed/);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users").get()?.count, 0);
  } finally { db.close(); }
});
