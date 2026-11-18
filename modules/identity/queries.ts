// Keep consumption atomic: a separate SELECT followed by DELETE permits replay.
export const CONSUME_OAUTH_TRANSACTION_SQL = `DELETE FROM oauth_transactions
  WHERE state_hash = ? AND provider = ? AND expires_at > ?
  RETURNING provider, code_verifier, nonce, return_to`;
