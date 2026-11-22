import type { Video } from "./types.ts";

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
