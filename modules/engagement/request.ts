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
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ENGAGEMENT_BODY_BYTES) {
        void reader.cancel().catch(() => undefined);
        return tooLarge;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const event = parseEngagementEvent(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    if (event) return { event };
  } catch {
    // Malformed JSON, invalid UTF-8, and interrupted uploads are bad requests.
  } finally {
    reader.releaseLock();
  }
  return { status: 400, error: "Invalid engagement event." };
}
