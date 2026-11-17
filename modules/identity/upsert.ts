import type { IdentityProvider, VerifiedProviderIdentity } from "./types.ts";

export type PersistedIdentity = {
  user_id: string;
  display_name: string;
  email: string | null;
  provider: IdentityProvider;
  email_verified: number;
};

// Execute all statements in one transactional D1 batch. Resolve the user inside
// that transaction, never from a pre-read that can race another callback.
export function identityUpsertStatements(identity: VerifiedProviderIdentity, candidateId: string, now: number) {
  const { provider, subject, displayName, email, emailVerified } = identity;
  const persistedUser = "(SELECT user_id FROM external_identities WHERE provider = ? AND subject = ?)";
  return [
    {
      sql: `INSERT INTO users (id, display_name, email, created_at, updated_at)
        VALUES (COALESCE(${persistedUser}, ?),
          COALESCE(?, (SELECT u.display_name FROM users u JOIN external_identities i ON i.user_id = u.id
            WHERE i.provider = ? AND i.subject = ?), ?, ?), ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name,
          email = COALESCE(excluded.email, users.email), updated_at = excluded.updated_at`,
      params: [provider, subject, candidateId, displayName, provider, subject, email, `${provider} user`, email, now, now],
    },
    {
      sql: `INSERT INTO external_identities
        (provider, subject, user_id, email, email_verified, display_name, created_at, last_signed_in_at)
        VALUES (?, ?, COALESCE(${persistedUser}, ?), ?, ?, ?, ?, ?)
        ON CONFLICT(provider, subject) DO UPDATE SET
          email = COALESCE(excluded.email, external_identities.email),
          email_verified = excluded.email_verified,
          display_name = COALESCE(excluded.display_name, external_identities.display_name),
          last_signed_in_at = excluded.last_signed_in_at`,
      params: [provider, subject, provider, subject, candidateId, email, emailVerified ? 1 : 0, displayName, now, now],
    },
    {
      sql: `SELECT i.user_id, u.display_name, u.email, i.provider, i.email_verified
        FROM external_identities i JOIN users u ON u.id = i.user_id
        WHERE i.provider = ? AND i.subject = ?`,
      params: [provider, subject],
    },
  ];
}
