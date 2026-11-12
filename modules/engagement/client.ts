import { isEngagementSessionId, type EngagementEventType } from "./types.ts";

const SESSION_KEY = "streamline.engagement.session";
let sessionId: string | null = null;

function getSessionId(): string {
  if (sessionId) return sessionId;
  try {
    const existing = window.localStorage.getItem(SESSION_KEY);
    if (isEngagementSessionId(existing)) return (sessionId = existing);
  } catch {
    // Storage may be disabled; a page-local session still groups events.
  }
  sessionId = crypto.randomUUID();
  try {
    window.localStorage.setItem(SESSION_KEY, sessionId);
  } catch {
    // Keep the in-memory session when storage is blocked or full.
  }
  return sessionId;
}

export function trackEngagement(
  videoId: string,
  eventType: EngagementEventType,
  watchSeconds = 0,
): void {
  try {
    const body = JSON.stringify({ videoId, eventType, watchSeconds, sessionId: getSessionId() });
    void fetch("/api/engagement", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Analytics must never interrupt playback, reactions, or upload completion.
  }
}
