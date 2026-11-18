import { getRawDb } from "@/db";
import { ENGAGEMENT_METRICS_SQL, RECORD_ENGAGEMENT_SQL } from "./queries";
import type { EngagementEventInput, EngagementMetrics } from "./types";

export async function recordEngagementEvent(
  event: EngagementEventInput,
  viewerUserId: string | null,
): Promise<void> {
  await getRawDb()
    .prepare(RECORD_ENGAGEMENT_SQL)
    .bind(
      crypto.randomUUID(),
      event.videoId,
      event.eventType,
      event.sessionId,
      viewerUserId,
      event.watchSeconds,
      Date.now(),
      event.videoId,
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
