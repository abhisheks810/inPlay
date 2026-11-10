import { getRawDb } from "@/db";
import { ENGAGEMENT_METRICS_SQL } from "./queries";
import type { EngagementEventInput, EngagementMetrics } from "./types";

export async function recordEngagementEvent(
  event: EngagementEventInput,
  viewerUserId: string | null,
): Promise<void> {
  await getRawDb()
    .prepare(
      `INSERT INTO video_engagement_events
       (id, video_id, event_type, session_id, viewer_user_id, watch_seconds, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      event.videoId,
      event.eventType,
      event.sessionId,
      viewerUserId,
      event.watchSeconds,
      Date.now(),
    )
    .run();
}

type MetricsRow = {
  video_id: string;
  plays: number;
  completions: number;
  likes: number;
  saves: number;
  watch_seconds: number;
};

export async function getEngagementMetrics(videoId: string): Promise<EngagementMetrics> {
  const row = await getRawDb()
    .prepare(ENGAGEMENT_METRICS_SQL)
    .bind(videoId, videoId, videoId)
    .first<MetricsRow>();

  return {
    videoId,
    plays: Number(row?.plays ?? 0),
    completions: Number(row?.completions ?? 0),
    likes: Math.max(0, Number(row?.likes ?? 0)),
    saves: Math.max(0, Number(row?.saves ?? 0)),
    watchSeconds: Number(row?.watch_seconds ?? 0),
  };
}
