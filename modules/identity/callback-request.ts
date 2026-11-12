export const MAX_CALLBACK_BODY_BYTES = 16 * 1024;

type CallbackRequestResult =
  | { params: URLSearchParams }
  | { status: 400 | 413; error: string };

export async function readCallbackRequest(request: Request): Promise<CallbackRequestResult> {
  if (request.method !== "POST") return { params: new URL(request.url).searchParams };
  const tooLarge = { status: 413, error: "Sign-in callback is too large." } as const;
  if (Number(request.headers.get("content-length")) > MAX_CALLBACK_BODY_BYTES) {
    void request.body?.cancel().catch(() => undefined);
    return tooLarge;
  }
  const invalid = { status: 400, error: "Invalid sign-in callback." } as const;
  if (!request.body) return invalid;

  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_CALLBACK_BODY_BYTES);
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
    const body = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size));
    return { params: new URLSearchParams(body) };
  } catch {
    // Interrupted or invalid UTF-8 bodies must not reach identity verification.
    return invalid;
  } finally {
    reader.releaseLock();
  }
}
