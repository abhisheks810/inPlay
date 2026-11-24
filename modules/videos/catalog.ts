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

export function parseUploadResponse(value: unknown, ok: boolean): { video: Video } | { error: string } {
  const fallback = "The upload could not be confirmed. Check your library before trying again.";
  if (!value || typeof value !== "object") return { error: fallback };
  if (!ok) {
    return { error: "error" in value && typeof value.error === "string" && value.error.trim() ? value.error : fallback };
  }
  const videos = parseCatalogResponse({ videos: ["video" in value ? value.video : null] });
  return videos ? { video: videos[0] } : { error: fallback };
}

// A failed response does not prove that the server failed to publish the file.
// Invoke the transport once; retrying could create another stored upload.
export async function confirmUploadResponse(send: () => Promise<Response>): Promise<{ video: Video } | { error: string }> {
  try {
    const response = await send();
    return parseUploadResponse(await response.json(), response.ok);
  } catch {
    return parseUploadResponse(null, false);
  }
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
