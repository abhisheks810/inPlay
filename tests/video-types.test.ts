import assert from "node:assert/strict";
import test from "node:test";
import { formatViewCount, MAX_UPLOAD_BYTES, parseVideoContentType, sanitizeFilename, storedUploadSizeError } from "../modules/videos/types.ts";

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
