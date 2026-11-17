import { getRawDb } from "@/db";
import { randomToken, sha256 } from "./crypto";
import type { IdentityProvider, IdentityUser, VerifiedProviderIdentity } from "./types";
import { isSessionToken } from "./types";
import { identityUpsertStatements, type PersistedIdentity } from "./upsert";

const OAUTH_TRANSACTION_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const SESSION_COOKIE = "streamline_session";

export type OAuthTransaction = {
  provider: IdentityProvider;
  codeVerifier: string | null;
  nonce: string;
  returnTo: string;
};

export async function createOAuthTransaction(
  provider: IdentityProvider,
  returnTo: string,
  usePkce: boolean,
): Promise<{ state: string; nonce: string; codeVerifier: string | null }> {
  const state = randomToken();
  const nonce = randomToken();
  const codeVerifier = usePkce ? randomToken(48) : null;
  const now = Date.now();
  const db = getRawDb();
  await db.prepare("DELETE FROM oauth_transactions WHERE expires_at <= ?").bind(now).run();
  await db
    .prepare(
      `INSERT INTO oauth_transactions
       (state_hash, provider, code_verifier, nonce, return_to, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(await sha256(state), provider, codeVerifier, nonce, returnTo, now, now + OAUTH_TRANSACTION_TTL_MS)
    .run();
  return { state, nonce, codeVerifier };
}

export async function consumeOAuthTransaction(
  state: string,
  provider: IdentityProvider,
): Promise<OAuthTransaction | null> {
  const stateHash = await sha256(state);
  const db = getRawDb();
  const row = await db
    .prepare(
      `DELETE FROM oauth_transactions
       WHERE state_hash = ? AND provider = ? AND expires_at > ?
       RETURNING provider, code_verifier, nonce, return_to`,
    )
    .bind(stateHash, provider, Date.now())
    .first<{ provider: IdentityProvider; code_verifier: string | null; nonce: string; return_to: string }>();
  return row
    ? { provider: row.provider, codeVerifier: row.code_verifier, nonce: row.nonce, returnTo: row.return_to }
    : null;
}

export async function upsertProviderIdentity(identity: VerifiedProviderIdentity): Promise<IdentityUser> {
  const db = getRawDb();
  const statements = identityUpsertStatements(identity, crypto.randomUUID(), Date.now());
  const results = await db.batch<PersistedIdentity>(
    statements.map(({ sql, params }) => db.prepare(sql).bind(...params)),
  );
  const persisted = results[results.length - 1].results[0];
  if (!persisted) throw new Error("Provider identity was not persisted");
  return {
    userId: persisted.user_id,
    displayName: persisted.display_name,
    email: persisted.email,
    provider: persisted.provider,
    emailVerified: Boolean(persisted.email_verified),
  };
}

export async function createSession(userId: string): Promise<string> {
  const token = randomToken();
  const now = Date.now();
  await getRawDb()
    .prepare("INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), userId, now, now + SESSION_TTL_MS)
    .run();
  return token;
}

export async function getSessionUser(token: string): Promise<IdentityUser | null> {
  if (!isSessionToken(token)) return null;
  const row = await getRawDb()
    .prepare(
      `SELECT u.id, u.display_name, u.email, i.provider, i.email_verified
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN external_identities i ON i.user_id = u.id
       WHERE s.token_hash = ? AND s.expires_at > ?
       ORDER BY i.last_signed_in_at DESC
       LIMIT 1`,
    )
    .bind(await sha256(token), Date.now())
    .first<{ id: string; display_name: string; email: string | null; provider: IdentityProvider; email_verified: number }>();
  return row
    ? {
        userId: row.id,
        displayName: row.display_name,
        email: row.email,
        provider: row.provider,
        emailVerified: Boolean(row.email_verified),
      }
    : null;
}

export async function revokeSession(token: string): Promise<void> {
  if (!isSessionToken(token)) return;
  await getRawDb().prepare("DELETE FROM auth_sessions WHERE token_hash = ?").bind(await sha256(token)).run();
}

export function sessionCookie(token: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${secure ? "; Secure" : ""}`;
}

export function expiredSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export function readSessionToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === SESSION_COOKIE) return value.join("=") || null;
  }
  return null;
}
