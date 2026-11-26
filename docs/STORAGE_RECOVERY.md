# Metadata and uploaded-content recovery

This is an operator procedure, not evidence that backups exist or recovery has been exercised. Production restores, overwrites, deletions, traffic changes, and deployments require explicit authorization for the exact resources. Start with read-only inspection; rehearse writes only in an approved disposable environment.

## Preserve the linkage

D1 owns video metadata, identity links, and engagement records. R2 owns uploaded bytes. `videos.object_key` is the authoritative link: never reconstruct it from a title, filename, or video ID. Restore bytes under their recorded key; preserve video IDs and ownership. Application rollback does not roll back either data store or applied migrations.

Before a drill or incident response, record:

- Operator, incident time, affected video IDs, and observed failure.
- Exact Site, environment, D1 database, and R2 bucket identities. Manifest binding names alone do not identify physical resources.
- Deployed commit/version and actual applied migrations, not just the local checkout.
- Available metadata backup and object-copy inventories, their timestamps, integrity evidence, and access restrictions. If either is unavailable, stop short of claiming recoverability.
- Approved recovery point, acceptable data loss, and how writes will be quiesced before any live reconciliation. The app currently has no built-in maintenance switch or upload inventory; uncertain in-flight writes mean deletion is unsafe.

Do not commit production exports, account data, session material, or video bytes to Git. Keep incident evidence in an access-controlled location.

## Read-only reconciliation

For each exact candidate key, bind it as the parameter in this query against the selected database. Do not filter on publication status:

```sql
SELECT id, object_key, byte_size, content_type, status, owner_user_id
FROM videos
WHERE object_key = ?;
```

Inspect the same key in the selected bucket using a metadata-only lookup. Compare recorded byte size and content type; use a verified backup checksum when available. Matching size alone does not prove identical bytes. Record inspection time because D1 and R2 are not a shared snapshot.

| Observed state | Safe next action |
| --- | --- |
| Metadata and matching object present | Preserve both, including draft/archived records; investigate playback separately. |
| Metadata present, object absent or mismatched | Preserve metadata and any remaining bytes. Locate an independently verified object copy; do not silently replace content with a different upload. |
| Object present, no metadata reference | Treat as a candidate orphan only. Check backup timing and in-flight uploads; absence from the visible catalog is not evidence of absence from D1. |
| Either lookup fails or resource identity is uncertain | Defer action and preserve bytes. An unavailable database is not an empty database. |

Correlate `video.upload.cleanup_failed`, `video.upload.cleanup_deferred`, and `video.upload.cleanup_skipped_referenced` logs by exact object key. None authorizes bulk deletion. Before any separately approved deletion, quiesce writes, recheck the reference, confirm a recoverable copy, and record the exact key and approval. This runbook supplies no automatic cleanup operation.

## Disposable recovery drill

1. Select approved non-production targets and synthetic fixtures: published and draft videos with known keys, sizes, and checksums. Record the compatible code/schema version. Verify a metadata backup and an independent object copy before simulating loss.
2. Restore metadata and object copies independently into the disposable targets using the authorized platform mechanism. Keep all stable IDs/keys intact. Reconcile every fixture; explicitly test metadata-only and object-only recovery to demonstrate why neither alone is sufficient. Review identity/session implications before any real D1 rollback: old snapshots can revive previously revoked sessions or stale account state.
3. Run the compatible app against those targets. Verify published catalog entries, draft exclusion, full playback, HEAD, seeking/ranges, ownership, and expected engagement records. Compare bytes with fixture checksums. Record failures without opening access or deleting unresolved content.

Record drill date, operator, targets, backup/copy identifiers and timestamps, code/schema versions, elapsed recovery time, data-loss window, linkage/checksum results, and playback evidence. Keep the launch recovery gate unchecked until the drill succeeds and an operator and backup policy are assigned. No recovery-time or recovery-point objective is established by this document.

See [launch readiness](LAUNCH_CHECKLIST.md) and [architecture](ARCHITECTURE.md).
