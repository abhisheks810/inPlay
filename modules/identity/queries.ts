// Keep consumption atomic: a separate SELECT followed by DELETE permits replay.
export const CONSUME_OAUTH_TRANSACTION_SQL = `DELETE FROM oauth_transactions
  WHERE state_hash = ? AND provider = ? AND expires_at > ?
  RETURNING provider, code_verifier, nonce, return_to`;

export const SESSION_USER_SQL = `SELECT u.id, u.display_name, u.email, i.provider, i.email_verified
  FROM auth_sessions s
  JOIN users u ON u.id = s.user_id
  JOIN external_identities i ON i.user_id = u.id
  WHERE s.token_hash = ? AND s.expires_at > ?
  ORDER BY i.last_signed_in_at DESC
  LIMIT 1`;

export const REVOKE_SESSION_SQL = "DELETE FROM auth_sessions WHERE token_hash = ?";
