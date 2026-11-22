import assert from "node:assert/strict";
import test from "node:test";
import { mergeInitialCatalog } from "../modules/videos/catalog.ts";
import { toPublicVideo } from "../modules/videos/types.ts";

const video = (id: string) => toPublicVideo({ id, title: id, creator: "Creator", category: "Culture", created_at: 0 });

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
