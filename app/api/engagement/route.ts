import { getCurrentUser } from "@/app/auth";
import { getEngagementMetrics, recordEngagementEvent } from "@/modules/engagement/repository";
import { readEngagementRequest } from "@/modules/engagement/request";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const videoId = new URL(request.url).searchParams.get("videoId")?.trim();
  if (!videoId || videoId.length > 120) {
    return Response.json({ error: "A valid videoId is required." }, {
      status: 400, headers: { "cache-control": "private, no-store" },
    });
  }

  try {
    return Response.json({ metrics: await getEngagementMetrics(videoId) }, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    console.error("Unable to load engagement metrics", error);
    return Response.json({ error: "Engagement metrics are temporarily unavailable." }, {
      status: 503, headers: { "cache-control": "private, no-store" },
    });
  }
}

export async function POST(request: Request) {
  const input = await readEngagementRequest(request);
  if (!("event" in input)) return Response.json({ error: input.error }, { status: input.status });

  try {
    const user = await getCurrentUser();
    await recordEngagementEvent(input.event, user?.userId ?? null);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Unable to record engagement event", error);
    return Response.json({ error: "Engagement could not be recorded." }, { status: 503 });
  }
}
