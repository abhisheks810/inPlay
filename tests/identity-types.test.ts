import assert from "node:assert/strict";
import test from "node:test";
import { isIdentityProvider, isSessionToken, safeReturnPath } from "../modules/identity/types.ts";
import { randomToken } from "../modules/identity/crypto.ts";

test("session token validation accepts issued tokens and rejects malformed cookies", () => {
  assert.equal(isSessionToken(randomToken()), true);
  assert.equal(isSessionToken("A".repeat(41) + "_-"), true);
  for (const value of ["", "short", "a".repeat(42), "a".repeat(44), "a".repeat(4096),
    "a".repeat(42) + "=", "a".repeat(42) + "+", "a".repeat(42) + "/",
    "a".repeat(42) + " ", "a".repeat(42) + "é", "a".repeat(43) + "\n"]) {
    assert.equal(isSessionToken(value), false);
  }
});

test("recognizes supported identity providers", () => {
  assert.equal(isIdentityProvider("apple"), true);
  assert.equal(isIdentityProvider("google"), true);
  assert.equal(isIdentityProvider("zoho"), true);
  assert.equal(isIdentityProvider("github"), false);
});

test("allows only local non-auth return paths", () => {
  assert.equal(safeReturnPath("/watch?v=one#player"), "/watch?v=one#player");
  assert.equal(safeReturnPath("https://attacker.example"), "/");
  assert.equal(safeReturnPath("//attacker.example"), "/");
  assert.equal(safeReturnPath("/api/auth/google/callback"), "/");
});

test("normalized return paths stay same-origin when resolved again for redirect", () => {
  const origin = "https://streamline.example";
  for (const value of [
    "/folder/..//attacker.example", "/folder/%2e%2e//attacker.example",
    "/.//attacker.example", "/folder/..///attacker.example",
    "/\\attacker.example", "/folder/..//attacker.example?next=one#two",
    "//attacker.example", "https://attacker.example",
  ]) {
    const safe = safeReturnPath(value);
    assert.equal(safe, "/", value);
    assert.equal(new URL(safe, origin).origin, origin, value);
    assert.equal(safeReturnPath(safe), safe);
  }
  const local = safeReturnPath("/folder/../watch?v=one#player");
  assert.equal(local, "/watch?v=one#player");
  assert.equal(new URL(local, origin).origin, origin);
  assert.equal(safeReturnPath(local), local);
});
