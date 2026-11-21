export const FIND_PUBLISHED_VIDEO_SQL =
  "SELECT object_key, content_type FROM videos WHERE id = ? AND status = ? LIMIT 1";

// Cleanup must preserve references in every publication state.
export const VIDEO_OBJECT_REFERENCE_SQL =
  "SELECT 1 AS present FROM videos WHERE object_key = ? LIMIT 1";

// Limit the catalog before joining engagement history. The LIMIT in this
// subquery prevents SQLite from flattening it into the outer aggregate.
export const PUBLISHED_VIDEOS_SQL = `SELECT
  v.id, v.title, v.creator, v.category, v.created_at,
  COUNT(DISTINCT CASE WHEN e.event_type = 'play' THEN e.session_id END) AS view_count
FROM (
  SELECT id, title, creator, category, created_at
  FROM videos
  WHERE status = ?
  ORDER BY created_at DESC, id DESC
  LIMIT ?
) v
LEFT JOIN video_engagement_events e ON e.video_id = v.id
GROUP BY v.id
ORDER BY v.created_at DESC, v.id DESC`;
