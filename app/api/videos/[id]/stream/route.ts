import {
  getVideoObject,
  headVideoObject,
  VideoStorageUnavailableError,
} from "@/modules/storage/video-object-store";
import { findPublishedVideo } from "@/modules/videos/repository";
import { planVideoResponse } from "@/modules/storage/stream-response";
import { videoErrorResponse } from "@/modules/storage/http";

export const dynamic = "force-dynamic";

async function streamVideo(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  try {
    const video = await findPublishedVideo(id);
    if (!video) return videoErrorResponse(request.method, 404, "Video not found");

    const metadata = await headVideoObject(video.object_key);
    if (!metadata) return videoErrorResponse(request.method, 404, "Video not found");
    const { headers, status, readBody, range } = planVideoResponse(request, metadata, video.content_type);
    if (!readBody) return new Response(null, { status, headers });
    const object = await getVideoObject(video.object_key, range);
    if (!object) return videoErrorResponse(request.method, 404, "Video not found");
    return new Response(object.body, { status, headers });
  } catch (error) {
    console.error("Unable to stream video", error);
    const message =
      error instanceof VideoStorageUnavailableError
        ? "Video storage unavailable"
        : "Video temporarily unavailable";
    return videoErrorResponse(request.method, 503, message);
  }
}

export const GET = streamVideo;
export const HEAD = streamVideo;
