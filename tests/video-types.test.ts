import assert from "node:assert/strict";
import test from "node:test";
import { formatViewCount, MAX_UPLOAD_BYTES, parseVideoContentType, sanitizeFilename, storedUploadSizeError, toPublicVideo, uploadFileError } from "../modules/videos/types.ts";

test("catalog projection exposes presentation fields without leaking internal metadata", (t) => {
  const now = 1_800_000_000_000;
  t.mock.method(Date, "now", () => now);
  const row = {
    id: "video-1", title: "Launch", creator: "Creator", category: "Culture",
    created_at: now - 86_400_000, view_count: 1200,
    object_key: "videos/private-storage-id/original.mov", owner_user_id: "private-owner",
    byte_size: 123456, content_type: "video/quicktime", status: "published",
  };
  assert.deepEqual(toPublicVideo(row), {
    id: "video-1", title: "Launch", creator: "Creator", category: "Culture",
    duration: "New", views: "1.2K", age: "1 day ago",
    streamUrl: "/api/videos/video-1/stream", accent: "uploaded", label: "Culture",
  });
  assert.equal(row.object_key, "videos/private-storage-id/original.mov", "projection must not mutate stored linkage");
});

test("catalog projection handles new uploads and exact age boundaries", (t) => {
  const now = 1_800_000_000_000;
  t.mock.method(Date, "now", () => now);
  const row = { id: "video-1", title: "Launch", creator: "Creator", category: "Culture" };
  for (const [elapsed, age] of [
    [-1, "just now"], [0, "just now"], [86_399_999, "just now"],
    [86_400_000, "1 day ago"], [172_800_000, "2 days ago"],
  ] as const) {
    const video = toPublicVideo({ ...row, created_at: now - elapsed });
    assert.equal(video.age, age);
    assert.equal(video.views, "0", "upload response without aggregate counts defaults to zero");
  }
});

test("browser upload preflight shares server size and container rules", () => {
  for (const type of ["video/mp4", "video/webm", "video/quicktime"]) {
    for (const size of [1, MAX_UPLOAD_BYTES]) assert.equal(uploadFileError({ type, size }), null);
  }
  for (const size of [0, -1, NaN, Infinity, MAX_UPLOAD_BYTES + 1]) {
    assert.equal(uploadFileError({ type: "video/mp4", size }), storedUploadSizeError(size)?.error);
  }
  for (const type of ["", "text/html", "video/x-msvideo", "application/octet-stream"]) {
    assert.equal(uploadFileError({ type, size: 1 }), "Please upload an MP4, WebM, or MOV video.");
  }
});

test("upload content types match the supported containers and normalize metadata", () => {
  for (const type of ["video/mp4", "video/webm", "video/quicktime"]) {
    assert.equal(parseVideoContentType(type), type);
  }
  assert.equal(parseVideoContentType(' VIDEO/MP4 ; codecs="avc1.42E01E"'), "video/mp4");
  for (const type of [null, "", "video/", "video/x-msvideo", "video/mp4evil", "application/octet-stream", "text/html", "video/mp4, video/webm"]) {
    assert.equal(parseVideoContentType(type), null);
  }
});

test("sanitizes an uploaded filename without losing its extension", () => {
  assert.equal(sanitizeFilename("my launch video!.mp4"), "my-launch-video-.mp4");
});

test("formats compact view counts", () => {
  assert.equal(formatViewCount(12), "12");
  assert.equal(formatViewCount(1_200), "1.2K");
  assert.equal(formatViewCount(2_000_000), "2M");
});

test("accepts only non-empty stored uploads within the size limit", () => {
  assert.equal(storedUploadSizeError(1), null);
  assert.equal(storedUploadSizeError(MAX_UPLOAD_BYTES), null);
  assert.equal(storedUploadSizeError(MAX_UPLOAD_BYTES + 1)?.status, 413);
  for (const invalid of [0, -1, 0.5, NaN, Infinity]) {
    assert.equal(storedUploadSizeError(invalid)?.status, 400);
  }
});
