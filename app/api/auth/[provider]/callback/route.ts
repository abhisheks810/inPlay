import {
  consumeOAuthTransaction,
  createSession,
  sessionCookie,
  upsertProviderIdentity,
} from "@/modules/identity/repository";
import { canonicalOrigin, exchangeAndVerifyIdentity } from "@/modules/identity/providers";
import { isIdentityProvider, safeReturnPath } from "@/modules/identity/types";
import { sessionRedirect } from "@/modules/identity/http";
import { readCallbackRequest } from "@/modules/identity/callback-request";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  return handleCallback(request, context);
}

export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) {
  return handleCallback(request, context);
}

async function handleCallback(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  if (!isIdentityProvider(provider)) return Response.json({ error: "Unknown identity provider." }, { status: 404 });

  const input = await readCallbackRequest(request);
  if (!("params" in input)) {
    return Response.json({ error: input.error }, { status: input.status, headers: { "cache-control": "no-store" } });
  }
  const { params } = input;
  const state = params.get("state");
  const code = params.get("code");
  if (!state || !code || params.get("error")) return redirectWithError(request, "provider_rejected");

  try {
    const transaction = await consumeOAuthTransaction(state, provider);
    if (!transaction) return redirectWithError(request, "invalid_state");
    const identity = await exchangeAndVerifyIdentity({
      provider,
      code,
      request,
      nonce: transaction.nonce,
      codeVerifier: transaction.codeVerifier,
      appleUser: params.get("user"),
    });
    const user = await upsertProviderIdentity(identity);
    const session = await createSession(user.userId);
    const destination = new URL(safeReturnPath(transaction.returnTo), canonicalOrigin(request));
    return sessionRedirect(destination, sessionCookie(session, destination.protocol === "https:"));
  } catch (error) {
    console.error(`Unable to complete ${provider} sign-in`, error);
    return redirectWithError(request, "verification_failed");
  }
}

function redirectWithError(request: Request, code: string): Response {
  const destination = new URL("/", canonicalOrigin(request));
  destination.searchParams.set("auth_error", code);
  return Response.redirect(destination, 303);
}
