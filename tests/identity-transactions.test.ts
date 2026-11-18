import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { CONSUME_OAUTH_TRANSACTION_SQL } from "../modules/identity/queries.ts";

test("OAuth transaction consumption enforces provider, expiry, and single use", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of readdirSync(new URL("../drizzle/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
      db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    }
    const insert = db.prepare(`INSERT INTO oauth_transactions
      (state_hash, provider, code_verifier, nonce, return_to, created_at, expires_at)
      VALUES (?, ?, ?, 'nonce', '/watch?v=one', 100, 200)`);
    const consume = db.prepare(CONSUME_OAUTH_TRANSACTION_SQL);
    for (const provider of ["apple", "google", "zoho"]) {
      const verifier = provider === "apple" ? null : "verifier";
      insert.run(provider, provider, verifier);
      assert.equal(consume.get("unknown", provider, 199), undefined);
      assert.equal(consume.get(provider, provider === "apple" ? "google" : "apple", 199), undefined);
      assert.deepEqual({ ...consume.get(provider, provider, 199) }, {
        provider, code_verifier: verifier, nonce: "nonce", return_to: "/watch?v=one",
      });
      assert.equal(consume.get(provider, provider, 199), undefined, "the same state cannot be consumed twice");
      assert.equal(db.prepare("SELECT state_hash FROM oauth_transactions WHERE state_hash = ?").get(provider), undefined);
    }
    for (const now of [200, 201]) {
      const state = `expired-${now}`;
      insert.run(state, "google", "verifier");
      assert.equal(consume.get(state, "google", now), undefined, "expiry is exclusive, including the exact deadline");
    }
  } finally { db.close(); }
});
