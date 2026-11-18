import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { REVOKE_SESSION_SQL, SESSION_USER_SQL } from "../modules/identity/queries.ts";
import { randomToken, sha256 } from "../modules/identity/crypto.ts";

test("session lookup requires a live hashed token and revocation affects only that session", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of readdirSync(new URL("../drizzle/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
      db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    }
    db.exec(`INSERT INTO users VALUES ('user', 'Creator', 'creator@example.com', 1, 1);
      INSERT INTO external_identities VALUES ('google', 'subject', 'user', 'creator@example.com', 1, 'Creator', 1, 1)`);
    const token = randomToken();
    const hash = await sha256(token);
    const otherHash = await sha256(randomToken());
    const unknownHash = await sha256(randomToken());
    const insert = db.prepare("INSERT INTO auth_sessions VALUES (?, ?, 100, 200)");
    insert.run(hash, "user");
    insert.run(otherHash, "user");
    const lookup = db.prepare(SESSION_USER_SQL);
    assert.deepEqual({ ...lookup.get(hash, 199) }, {
      id: "user", display_name: "Creator", email: "creator@example.com", provider: "google", email_verified: 1,
    });
    assert.equal(lookup.get(token, 199), undefined, "raw tokens are not database lookup keys");
    assert.equal(lookup.get(unknownHash, 199), undefined);
    assert.equal(lookup.get(hash, 200), undefined, "expiry rejects the exact deadline");
    assert.equal(lookup.get(hash, 201), undefined);
    const revoke = db.prepare(REVOKE_SESSION_SQL);
    assert.equal(revoke.run(unknownHash).changes, 0);
    assert.equal(revoke.run(hash).changes, 1);
    assert.equal(revoke.run(hash).changes, 0, "repeated revocation is harmless");
    assert.equal(lookup.get(hash, 199), undefined);
    assert.equal(lookup.get(otherHash, 199)?.id, "user", "another session survives revocation");
    insert.run("orphan-session", "missing-user");
    assert.equal(lookup.get("orphan-session", 199), undefined);
    db.exec("DELETE FROM external_identities WHERE user_id = 'user'");
    assert.equal(lookup.get(otherHash, 199), undefined, "a missing provider link cannot authenticate");
  } finally { db.close(); }
});
