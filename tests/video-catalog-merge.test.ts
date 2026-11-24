import assert from "node:assert/strict";
import test from "node:test";
import { mergeInitialCatalog, parseCatalogResponse, parseUploadResponse } from "../modules/videos/catalog.ts";
import { toPublicVideo } from "../modules/videos/types.ts";

const video = (id: string) => toPublicVideo({ id, title: id, creator: "Creator", category: "Culture", created_at: 0 });

test("upload success requires a valid video and a successful HTTP response", () => {
  const uploaded = video("new-upload");
  assert.deepEqual(parseUploadResponse({ video: uploaded }, true), { video: uploaded });
  const fallback = { error: "The upload could not be confirmed. Check your library before trying again." };
  for (const value of [null, [], {}, { video: {} }, { video: { ...uploaded, creator: null } }]) {
    assert.deepEqual(parseUploadResponse(value, true), fallback);
  }
  assert.deepEqual(parseUploadResponse({ video: uploaded }, false), fallback);
  assert.deepEqual(parseUploadResponse({ error: { internal: "details" } }, false), fallback);
  assert.deepEqual(parseUploadResponse({ error: " " }, false), fallback);
  assert.deepEqual(parseUploadResponse({ error: "Sign in to upload." }, false), { error: "Sign in to upload." });
});

test("catalog parsing accepts valid and empty results", () => {
  assert.deepEqual(parseCatalogResponse({ videos: [] }), []);
  const videos = [video("uploaded"), { ...video("sample"), progress: 38 }];
  assert.deepEqual(parseCatalogResponse({ videos }), videos);
});

test("catalog parsing rejects malformed rows before they enter rendering state", () => {
  for (const value of [null, [], {}, { videos: null }, { videos: {} }, { videos: [null] }]) {
    assert.equal(parseCatalogResponse(value), null);
  }
  const valid = video("uploaded");
  for (const field of Object.keys(valid)) {
    assert.equal(parseCatalogResponse({ videos: [{ ...valid, [field]: null }] }), null, field);
    assert.equal(parseCatalogResponse({ videos: [{ ...valid, [field]: undefined }] }), null, field);
  }
  for (const progress of [null, "50", NaN, Infinity, -1, 101]) {
    assert.equal(parseCatalogResponse({ videos: [{ ...valid, progress }] }), null);
  }
  assert.equal(parseCatalogResponse({ videos: [{ ...valid, id: " " }] }), null);
  assert.equal(parseCatalogResponse({ videos: [valid, { ...valid, creator: 123 }] }), null);
});

test("late catalog responses preserve completed uploads ahead of fetched and sample cards", () => {
  const samples = [video("sample-1")];
  const uploaded = video("new-upload");
  const current = [uploaded, ...samples];
  const incoming = [video("older-upload")];
  const merged = mergeInitialCatalog(current, incoming, samples);
  assert.deepEqual(merged.map((item) => item.id), ["new-upload", "older-upload", "sample-1"]);
  assert.equal(merged[0], uploaded);
  assert.deepEqual(current, [uploaded, ...samples]);
  assert.deepEqual(incoming.map((item) => item.id), ["older-upload"]);
  assert.deepEqual(mergeInitialCatalog(current, [], samples), current);
});

test("initial catalog merges are idempotent and deduplicate overlapping responses", () => {
  const samples = [video("sample-1")];
  const uploaded = video("new-upload");
  const incoming = [video("new-upload"), video("older-upload"), video("older-upload")];
  const merged = mergeInitialCatalog([uploaded, ...samples], incoming, samples);
  assert.deepEqual(merged.map((item) => item.id), ["new-upload", "older-upload", "sample-1"]);
  assert.equal(merged[0], uploaded);
  assert.deepEqual(mergeInitialCatalog(merged, incoming, samples), merged);
  assert.deepEqual(mergeInitialCatalog(samples, [video("older-upload")], samples).map((item) => item.id), ["older-upload", "sample-1"]);
});
