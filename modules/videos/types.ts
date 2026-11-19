export const MAX_UPLOAD_BYTES = 250 * 1024 * 1024;

// Validate the declared container type; this does not inspect codecs or bytes.
export function parseVideoContentType(value: string | null): string | null {
  const mediaType = value?.split(";", 1)[0].trim().toLowerCase();
  return mediaType && ["video/mp4", "video/webm", "video/quicktime"].includes(mediaType)
    ? mediaType
    : null;
}

export function storedUploadSizeError(byteSize: number): { status: 400 | 413; error: string } | null {
  if (!Number.isSafeInteger(byteSize) || byteSize <= 0) {
    return { status: 400, error: "The uploaded video file is empty or has an invalid size." };
  }
  if (byteSize > MAX_UPLOAD_BYTES) {
    return { status: 413, error: "Videos must be 250 MB or smaller." };
  }
  return null;
}

// Browser preflight only; server validation remains authoritative.
export function uploadFileError(file: { size: number; type: string }): string | null {
  const sizeError = storedUploadSizeError(file.size);
  if (sizeError) return sizeError.error;
  if (!parseVideoContentType(file.type)) return "Please upload an MP4, WebM, or MOV video.";
  return null;
}

export type Video = {
  id: string;
  title: string;
  creator: string;
  category: string;
  duration: string;
  views: string;
  age: string;
  streamUrl: string;
  accent: string;
  label: string;
  progress?: number;
};

export type VideoRow = {
  id: string;
  title: string;
  creator: string;
  category: string;
  created_at: number;
  view_count?: number;
};

export type StoredVideo = {
  object_key: string;
  content_type: string;
};

export type PublishedVideoInput = {
  id: string;
  title: string;
  creator: string;
  category: string;
  objectKey: string;
  contentType: string;
  byteSize: number;
  ownerUserId: string;
  createdAt: number;
};

export function toPublicVideo(row: VideoRow): Video {
  const days = Math.max(0, Math.floor((Date.now() - row.created_at) / 86_400_000));
  return {
    id: row.id,
    title: row.title,
    creator: row.creator,
    category: row.category,
    duration: "New",
    views: formatViewCount(row.view_count ?? 0),
    age: days === 0 ? "just now" : `${days} day${days === 1 ? "" : "s"} ago`,
    streamUrl: `/api/videos/${row.id}/stream`,
    accent: "uploaded",
    label: row.category,
  };
}

export function sanitizeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-120) || "video";
}

export function formatViewCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(".0", "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(".0", "")}K`;
  return String(value);
}
