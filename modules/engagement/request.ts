import { parseEngagementEvent, type EngagementEventInput } from "./types.ts";

export const MAX_ENGAGEMENT_BODY_BYTES = 4096;

type EventRequestResult =
  | { event: EngagementEventInput }
  | { status: 400 | 413; error: string };

export async function readEngagementRequest(request: Request): Promise<EventRequestResult> {
  const tooLarge = { status: 413, error: "Engagement events must be 4 KB or smaller." } as const;
  if (Number(request.headers.get("content-length")) > MAX_ENGAGEMENT_BODY_BYTES) {
    void request.body?.cancel().catch(() => undefined);
    return tooLarge;
  }
  if (!request.body) return { status: 400, error: "Invalid engagement event." };

  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_ENGAGEMENT_BODY_BYTES);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > bytes.length - size) {
        void reader.cancel().catch(() => undefined);
        return tooLarge;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    const event = parseEngagementEvent(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size))));
    if (event) return { event };
  } catch {
    // Malformed JSON, invalid UTF-8, and interrupted uploads are bad requests.
  } finally {
    reader.releaseLock();
  }
  return { status: 400, error: "Invalid engagement event." };
}
