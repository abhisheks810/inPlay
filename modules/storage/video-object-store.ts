import { env } from "cloudflare:workers";

export class VideoStorageUnavailableError extends Error {
  constructor() {
    super("Video storage is unavailable.");
    this.name = "VideoStorageUnavailableError";
  }
}

function getBucket(): R2Bucket {
  if (!env.BUCKET) throw new VideoStorageUnavailableError();
  return env.BUCKET;
}

export function buildVideoObjectKey(videoId: string, filename: string): string {
  return `videos/${videoId}/${filename}`;
}

export async function putVideoObject(
  objectKey: string,
  body: ReadableStream,
  contentType: string,
): Promise<{ byteSize: number }> {
  const object = await getBucket().put(objectKey, body, { httpMetadata: { contentType } });
  if (!object) throw new Error("Video storage did not confirm the upload.");
  return { byteSize: object.size };
}

export async function headVideoObject(objectKey: string): Promise<R2Object | null> {
  return getBucket().head(objectKey);
}

export async function getVideoObject(
  objectKey: string,
  range?: { offset: number; length: number },
): Promise<R2ObjectBody | null> {
  return getBucket().get(objectKey, range ? { range } : undefined);
}

export async function deleteVideoObject(objectKey: string): Promise<void> {
  await getBucket().delete(objectKey);
}
