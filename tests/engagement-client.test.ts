import assert from "node:assert/strict";
import test from "node:test";

test("tracking survives blocked browser storage and reuses a page-local session", async (t) => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { get localStorage() { throw new Error("Storage access denied"); } },
  });
  t.after(() => {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  });
  const requests: RequestInit[] = [];
  t.mock.method(globalThis, "fetch", async (_url: unknown, options: RequestInit) => {
    requests.push(options);
    return new Response(null, { status: 204 });
  });
  const { trackEngagement } = await import("../modules/engagement/client.ts");
  assert.doesNotThrow(() => trackEngagement("video-1", "play"));
  assert.doesNotThrow(() => trackEngagement("video-1", "complete", 42));
  assert.equal(requests.length, 2);
  const first = JSON.parse(String(requests[0].body));
  const second = JSON.parse(String(requests[1].body));
  assert.match(first.sessionId, /^[a-zA-Z0-9_-]{16,80}$/u);
  assert.equal(second.sessionId, first.sessionId);
  assert.equal(second.watchSeconds, 42);

  t.mock.method(globalThis, "fetch", () => { throw new Error("Synchronous transport failure"); });
  assert.doesNotThrow(() => trackEngagement("video-1", "upload_published"));
  t.mock.method(globalThis, "fetch", async () => { throw new Error("Offline"); });
  assert.doesNotThrow(() => trackEngagement("video-1", "save"));
  await new Promise((resolve) => setImmediate(resolve));
});

test("tracking survives a storage write quota error", async (t) => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: { getItem: () => null, setItem: () => { throw new Error("Quota exceeded"); } } },
  });
  t.after(() => {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  });
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  // A fresh module instance starts without the previous test's cached session.
  const { trackEngagement } = await import(new URL("../modules/engagement/client.ts?quota", import.meta.url).href);
  assert.doesNotThrow(() => trackEngagement("video-2", "upload_published"));
  assert.equal(fetchMock.mock.callCount(), 1);
});
