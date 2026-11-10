import {
  expiredSessionCookie,
  readSessionToken,
  revokeSession,
} from "@/modules/identity/repository";
import { canonicalOrigin } from "@/modules/identity/providers";
import { safeReturnPath } from "@/modules/identity/types";
import { sessionRedirect } from "@/modules/identity/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = readSessionToken(request.headers.get("cookie"));
  if (token) await revokeSession(token).catch(() => undefined);
  const origin = canonicalOrigin(request);
  const destination = new URL(safeReturnPath(new URL(request.url).searchParams.get("return_to")), origin);
  return sessionRedirect(destination, expiredSessionCookie(destination.protocol === "https:"));
}
