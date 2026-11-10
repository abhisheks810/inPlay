import assert from "node:assert/strict";
import test from "node:test";
import { sessionRedirect } from "../modules/identity/http.ts";

test("successful sign-in can redirect with its session cookie", () => {
  const destination = new URL("https://app.local/watch?id=video-1");
  const cookie = "streamline_session=random-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure";
  const response = sessionRedirect(destination, cookie);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), destination.href);
  assert.equal(response.headers.get("set-cookie"), cookie);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.body, null);
});

test("sign-out can redirect while expiring the session cookie", () => {
  const cookie = "streamline_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure";
  const response = sessionRedirect(new URL("https://app.local/"), cookie);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("set-cookie"), cookie);
  assert.equal(response.headers.get("location"), "https://app.local/");
});
