import type { Video } from "./types.ts";

const VIDEO_STRING_FIELDS = ["id", "title", "creator", "category", "duration", "views", "age", "streamUrl", "accent", "label"] as const;

export function parseCatalogResponse(value: unknown): Video[] | null {
  if (!value || typeof value !== "object" || !("videos" in value) || !Array.isArray(value.videos)) return null;
  const valid = value.videos.every((video: unknown) => {
    if (!video || typeof video !== "object") return false;
    const row = video as Record<string, unknown>;
    return VIDEO_STRING_FIELDS.every((field) => typeof row[field] === "string") &&
      (row.id as string).trim().length > 0 &&
      (row.progress === undefined || (typeof row.progress === "number" && Number.isFinite(row.progress) && row.progress >= 0 && row.progress <= 100));
  });
  return valid ? value.videos as Video[] : null;
}

// Initial loading may finish after an upload has already updated local state.
export function mergeInitialCatalog(current: Video[], incoming: Video[], samples: Video[]): Video[] {
  const sampleIds = new Set(samples.map((video) => video.id));
  const seen = new Set<string>();
  return [...current.filter((video) => !sampleIds.has(video.id)), ...incoming, ...samples]
    .filter((video) => {
      if (seen.has(video.id)) return false;
      seen.add(video.id);
      return true;
    });
}
