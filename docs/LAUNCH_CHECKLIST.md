# Launch readiness

This is a release gate, not a claim that the current hosted version passed these checks. Record the candidate commit, environment, date, and evidence for each completed item. Local tests do not establish hosted readiness. Production deployment requires the owner's confirmed launch window; audience changes require explicit approval.

## Candidate preparation

- [x] Run `npm run verify` on the exact release candidate and record its commit SHA and results. Application baseline `5a41020`, 2026-11-26: TypeScript, ESLint, 67 tests, and production build passed. Re-run for any subsequent application change before publication; this does not certify a deployment artifact.
- [ ] Review pending migrations, including `0003_striped_taskmaster.sql` (catalog index). Test upgrades on a disposable local database with representative existing records. Never rewrite deployed migration history.

  Local evidence: `tests/migration-history.test.ts` upgrades an in-memory SQLite database from migrations 0000–0002 to 0003 with existing published/draft videos, stable object keys, engagement events, users, identities, sessions, and OAuth transactions. It verifies unchanged rows and ownership linkage. This does not replace verification against the target D1 environment or validate R2 content recovery.
- [ ] Confirm the candidate is pushed and the deployment artifact corresponds to that commit before any approved publication.
- [ ] Record the previous deployable version and the recovery procedure. Application rollback does not undo D1 migrations.

## Engineering gaps before enabling external sign-in

- [ ] Bind OAuth transactions to the browser that initiated sign-in. Current state, nonce, and PKCE values are stored server-side, but the start route does not establish a browser-bound transaction cookie and the callback does not check one. Cover cross-browser rejection and Apple's cross-site POST callback.
- [ ] Verify concurrent first sign-ins in the hosted environment: returned sessions and uploaded ownership must use the persisted identity's user ID. Local fix resolves the user and reads the persisted identity within one D1 batch; migrated SQLite regression tests cover competing candidate IDs without orphan users, profile retention, provider/subject isolation, and rollback. Real provider callbacks and hosted D1 concurrency still require acceptance testing.
- [ ] Configure runtime secrets and register exact HTTPS callback URLs for each enabled provider. Verify successful sign-in, cancellation, expiry, replay rejection, and sign-out against the chosen host. Do not mark a provider ready based only on credential presence.

Evidence: [identity repository](../modules/identity/repository.ts), [start route](../app/api/auth/[provider]/start/route.ts), and [callback route](../app/api/auth/[provider]/callback/route.ts).

## Hosted acceptance after an approved deployment

- [ ] Verify the configured audience with an owner session and a separate anonymous session. While private, anonymous access must remain denied, including direct API and stream URLs.
- [ ] Upload a disposable MP4, reload the catalog, play it, seek forward and backward, and replay it on desktop and a mobile browser. Check WebM/MOV files intended for launch separately; MIME validation does not guarantee codec support.
- [ ] Confirm full GET, HEAD, a two-byte range, suffix range, and invalid range behavior (200, bodyless HEAD, 206, 206, and 416 respectively). Check that missing files and storage failures remain non-cacheable.
- [ ] Verify one D1 metadata row links to the uploaded R2 object through `object_key`, with the actual stored size. Confirm D1 and R2 are separately provisioned and production is not using local development data.
- [ ] Verify failed uploads stay out of the catalog. Exercise cleanup failures only in a disposable environment; confirm `video.upload.cleanup_failed` identifies the object for reconciliation. Before deleting any candidate orphan, check its key against D1 and active uploads.
- [ ] Confirm views begin with actual playback, repeated play/completion events do not inflate session totals, and blocked browser storage does not interrupt playback.

## Public-launch and operating decisions

- [ ] Implement upload and engagement abuse limits before opening public traffic. The upload size check after R2 storage is not an in-flight transfer limit.
- [ ] Establish moderation, reporting, and takedown handling for public uploads.
- [ ] Decide engagement retention and implement the corresponding cleanup. Current browser session identifiers persist across visits; watch seconds measure maximum reported position, not time actually spent watching.
- [ ] Validate reaction totals before relying on them: current likes/saves subtract removal-event counts, so duplicate events can distort totals.
- [ ] Exercise the [storage recovery procedure](STORAGE_RECOVERY.md) for D1 and R2 separately, preserving stable object-key linkage. The procedure is documented; backup availability and a successful restore drill are not yet verified. Assign an operator to review publication/cleanup failures and sign-in outages.
- [ ] Confirm the intended domain and audience, and obtain the owner's launch-window approval.

See [architecture](ARCHITECTURE.md) for current module behavior and [strategy](../STRATEGY.md) for implementation history. Leave unresolved items unchecked; a successful build does not waive them.
