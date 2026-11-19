import { parseByteRange, type ByteRange } from "./byte-range.ts";

type StreamMetadata = { size: number; httpEtag: string; uploaded: Date };
type StreamPlan = { headers: Headers; status: number; readBody: boolean; range?: ByteRange };

export function planVideoResponse(request: Request, metadata: StreamMetadata, contentType: string): StreamPlan {
  const headers = new Headers({
    "content-type": contentType,
    "content-length": String(metadata.size),
    "cache-control": "private, no-store",
    "accept-ranges": "bytes",
    etag: metadata.httpEtag,
    "last-modified": metadata.uploaded.toUTCString(),
  });
  if (request.method === "HEAD") return { headers, status: 200, readBody: false };
  const requestedRange = request.headers.get("range");
  const ifRange = request.headers.get("if-range");
  const canUseRange = !ifRange || ifRange === metadata.httpEtag || ifRange === metadata.uploaded.toUTCString();
  const range = requestedRange && canUseRange ? parseByteRange(requestedRange, metadata.size) : undefined;
  if (range === null) {
    headers.set("content-range", `bytes */${metadata.size}`);
    headers.set("content-length", "0");
    return { headers, status: 416, readBody: false };
  }
  if (range) {
    headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${metadata.size}`);
    headers.set("content-length", String(range.length));
  }
  return { headers, status: range ? 206 : 200, readBody: true, range };
}
