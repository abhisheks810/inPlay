// Keep the production aggregate query independent of the Worker binding so it
// can be exercised against the same SQLite schema in regression tests.
export const RECORD_ENGAGEMENT_SQL = `INSERT INTO video_engagement_events
  (id, video_id, event_type, session_id, viewer_user_id, watch_seconds, occurred_at)
  SELECT ?, ?, ?, ?, ?, ?, ?
  WHERE EXISTS (SELECT 1 FROM videos WHERE id = ? AND status = 'published')`;

export const ENGAGEMENT_METRICS_SQL = `WITH session_watch AS (
  SELECT session_id, MAX(watch_seconds) AS watch_seconds
  FROM video_engagement_events
  WHERE video_id = ? AND event_type IN ('progress', 'complete')
  GROUP BY session_id
)
SELECT
  ? AS video_id,
  COUNT(DISTINCT CASE WHEN event_type = 'play' THEN session_id END) AS plays,
  COUNT(DISTINCT CASE WHEN event_type = 'complete' THEN session_id END) AS completions,
  COUNT(CASE WHEN event_type = 'like' THEN 1 END) - COUNT(CASE WHEN event_type = 'unlike' THEN 1 END) AS likes,
  COUNT(CASE WHEN event_type = 'save' THEN 1 END) - COUNT(CASE WHEN event_type = 'unsave' THEN 1 END) AS saves,
  COALESCE((SELECT SUM(watch_seconds) FROM session_watch), 0) AS watch_seconds
FROM video_engagement_events
WHERE video_id = ?`;
