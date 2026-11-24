# Streamline architecture

## System shape

Streamline is a modular monolith: a single Vinext/Cloudflare Worker deployment with internal domain modules. The architecture favors one operational unit for launch while keeping business logic out of route handlers so a module can be extracted later without rewriting its domain contract.

## Module index

| Module | Responsibility | Durable dependency |
| --- | --- | --- |
| `app/` | React UI, authentication adapter, HTTP route adapters | Calls internal modules |
| `modules/videos/` | Video types, validation helpers, metadata reads/writes | D1 through `db/` |
| `modules/storage/` | Object-key construction and uploaded-byte operations | R2 `BUCKET` |
| `modules/engagement/` | Event contract, client capture, event writes, aggregate metrics | D1 through `db/` |
| `modules/identity/` | Federated provider adapters, identity linking, OAuth state, and sessions | D1 plus provider OIDC endpoints |
| `db/` | Cloudflare binding access and Drizzle schema | D1 `DB` |
| `drizzle/` | Immutable schema migrations | Applied locally and by Sites |

## Storage separation and linkage

D1 is the source of truth for structured records:

- video title, creator, category, ownership, content type, size, status, and object key
- append-only engagement events keyed by video and browser session

R2 is the source of truth for uploaded file bytes. An R2 object does not duplicate video metadata. `videos.object_key` is the stable link from a D1 video row to its R2 object.

Local development uses Miniflare-backed D1 and R2 persisted under `.wrangler/state/`. Hosted Sites uses separately provisioned D1 and R2 resources with the same logical bindings, so application modules do not change between environments.

## Main flows

### Catalog and playback

1. The React client requests `GET /api/videos`.
   Catalog and engagement-metrics GET responses, including errors, explicitly use `Cache-Control: private, no-store` to keep private-release metadata out of caches and avoid stale results after uploads or engagement changes.
2. The video repository selects the latest published D1 rows (60 by default) before joining engagement history to count distinct play sessions. Creation time and ID provide deterministic ordering, including timestamp ties. The production SQL in `modules/videos/queries.ts` has SQLite regression coverage for limits, visibility, and counts.
   Migration 0003 adds `videos_status_created_id_idx` on status, creation time, and ID so this initial selection can use an ordered index scan. Tests apply the migration chain and verify that the catalog query uses the index; the outer engagement aggregation still performs its own grouping and ordering.
3. Selecting an uploaded video requests `/api/videos/:id/stream`.
4. The video repository resolves the persisted R2 object key and content type from D1 using an exact ID and published-status lookup. The query in `modules/videos/queries.ts` has migrated SQLite coverage for missing/unpublished IDs, parameter isolation, and stable object-key linkage across metadata edits. It does not construct an object key from the request ID.
5. The stream route reads R2 metadata and supports HEAD plus bounded, open-ended, and suffix byte ranges. Ranged GETs read only the requested bytes from R2 and return 206 with Content-Range; unsatisfiable ranges return 416.
   Range parsing requires a positive safe-integer object size before calculating offsets and lengths, rejecting fractional, non-finite, and unsafe sizes.
   `modules/storage/stream-response.ts` plans status, headers, and optional R2 range independently of storage access. Regression tests cover full/HEAD responses, range lengths, 416 without a body read, and If-Range match/fallback behavior; real browser playback remains a hosted acceptance check.
6. Video responses use private, no-store caching so uploaded content is not stored in shared caches while the site is owner-only. Missing-video and storage-failure responses use the same policy, preventing stale failures from being cached. HEAD errors preserve the GET status and headers but omit the response body through the shared storage HTTP adapter.

### Upload publication

The browser form runs `uploadFileError` before starting a transfer, reusing the server's non-empty/250 MB size and container-type checks. This preflight provides immediate feedback; it does not replace server validation or inspect media bytes/codecs.

1. The route requires either hosted ChatGPT identity headers or a valid federated session.
2. The route validates title, content type, and the 250 MB limit. Only MP4 (`video/mp4`), WebM (`video/webm`), and MOV (`video/quicktime`) declarations are accepted, matching the file picker. Unsupported types return 415 before storage writes. The shared parser normalizes case and removes media-type parameters before recording the type in D1 and R2. This validates the declared container only; byte inspection, codec validation, and transcoding are not implemented.
3. The storage module writes bytes to R2 and returns R2's confirmed object size. The route rejects empty or oversized stored objects and deletes them before publication. Content-Length remains an early check; it is not trusted as stored metadata. This post-write check does not limit network transfer while the upload is in flight.
4. The video repository inserts the published D1 metadata row.
5. On a publication exception, cleanup first checks D1 for any reference to the object key, regardless of publication status. Referenced objects are preserved with `video.upload.cleanup_skipped_referenced`; an unavailable metadata check preserves bytes and emits `video.upload.cleanup_deferred`. Only a confirmed absence proceeds to deletion. This protects already-committed writes whose response failed; it is not a cross-store transaction or a general orphan collector. Rejected-size cleanup occurs before metadata insertion. Both paths share `modules/storage/upload-cleanup.ts`, and failed deletion emits `video.upload.cleanup_failed`. Logs include stable object keys for reconciliation. The API advises checking the library before retrying an unconfirmed upload. Cleanup remains best-effort with no automatic retry queue.

The cleanup reference SQL in `modules/videos/queries.ts` is tested against migrated SQLite for exact object-key matching and preservation across published, draft, and archived states. These tests exercise cleanup with persisted metadata, not hosted D1/R2 behavior.

Initial browser catalog loading uses `modules/videos/catalog.ts` to validate the response envelope and card fields before merging into current state rather than replacing it. Invalid responses leave existing cards unchanged. Uploads completed while the request is pending remain first; fetched rows and samples follow, deduplicated by video ID. This is an initial-load merge, not a general refresh or deletion-reconciliation policy.

Upload responses reuse the catalog card validator before success tracking or insertion into browser state. A successful HTTP status without a valid video is treated as unconfirmed publication, with a prompt to check the library before retrying. The browser response adapter applies the same guidance to transport and JSON-decoding failures and never automatically retries the upload.

### Engagement capture

1. The client creates a random device-local session identifier.
   Stored identifiers are checked against the shared server validation rule; malformed values are replaced before sending events so corrupted browser state cannot permanently disable measurement.
   If browser storage is unavailable or full, it reuses an in-memory identifier for the page lifetime. Analytics storage and transport failures are contained so playback and successful upload completion can proceed.
2. Play, milestone, completion, like/save, and upload events are sent to `POST /api/engagement`.
   Play events originate from the media element's `playing` event, not from opening the dialog. Blocked autoplay and failures before playback do not count as views. Resumes may emit another event; distinct-session aggregation prevents these from increasing the view total.
   The request adapter enforces a 4 KB body limit while streaming, independently of Content-Length. Oversized requests return 413; malformed events return 400 before any identity or D1 lookup.
   Incoming bytes are copied into one fixed 4 KB buffer instead of retaining a list of stream chunks. UTF-8 decoding happens after assembly, preserving multibyte characters split across chunks. This bounds retained payload storage, not request duration or total runtime overhead.
   Supplied watch times must be finite numbers: strings, null, booleans, arrays, objects, and JSON numeric overflow are rejected. Omitted watch times default to zero. Finite watch times remain rounded down and clamped to 0–86,400 seconds.
3. The engagement repository writes an append-only D1 event with optional signed-in user ID but no email.
   A conditional insert checks that the referenced video is published in the same SQL statement. Missing or unpublished targets are silently ignored (the API still returns 204), preventing orphan events without a separate existence-query race. Existing history remains intact if a video is later unpublished; this is not a substitute for abuse limits.
4. Aggregates calculate distinct play sessions, distinct completed sessions, and maximum watched seconds per session. Repeated completion events from one session count once; raw events remain append-only. The production aggregate query lives in `modules/engagement/queries.ts` and is exercised with the migration's SQLite schema in tests.

### Federated identity verification

1. `/api/auth/:provider/start` creates a ten-minute, one-time OAuth transaction in D1 with a hashed state token, nonce, optional PKCE verifier, and safe local return path.
   Return-path validation rejects protocol-relative paths both before and after URL normalization. The callback revalidates persisted return paths before constructing the redirect, including transactions created by older code.
2. The browser is redirected to Apple, Google, or the configured Zoho data-center authorization endpoint.
   If sign-in initialization fails, the route returns a non-cacheable 503 with a stable retry message. Exception details stay in server diagnostics instead of being returned to the browser.
3. `/api/auth/:provider/callback` consumes the transaction before exchanging the authorization code.
   The atomic consumption query in `modules/identity/queries.ts` requires matching state hash and provider plus a strictly future expiry, and deletes the row while returning it. Migrated SQLite regression coverage checks replay rejection, wrong-provider isolation, exact-deadline expiry, and nullable PKCE fields; hosted/provider acceptance and browser binding remain launch gates.
   Before identity or database work, POST callback parsing enforces a 16 KB streaming limit independently of Content-Length. Oversized bodies are cancelled with a non-cacheable 413; missing, interrupted, or invalid UTF-8 bodies return a non-cacheable 400. GET query callbacks retain their existing parsing behavior.
4. The identity module validates the provider's signed ID token, issuer, audience, and nonce against provider JWKS.
   Zoho discovery and provider token-exchange requests each have a ten-second abort deadline, including response-body reads. Timeouts use the existing sign-in failure handling; authorization codes are not automatically retried. This is a per-request limit, not an overall sign-in deadline.
5. The provider subject is linked to an internal `users` row through `external_identities`; email is descriptive and is never the identity key.
   User-ID resolution, profile upserts, and the authoritative identity read execute in one transactional D1 batch (`modules/identity/upsert.ts`). Competing callbacks resolve the existing provider-subject link inside the batch instead of returning a preselected candidate ID or creating an orphan user.
   Provider profiles may omit display names. The repository resolves a non-null app-user name from the profile, an existing user name, email, or a provider fallback before returning it to upload routes and the UI.
6. A random session token is returned in an HTTP-only cookie while only its SHA-256 hash and expiry are stored in D1.
   Session lookup and targeted revocation SQL in `modules/identity/queries.ts` have migrated SQLite coverage for exact expiry, unknown/raw token rejection, repeat revocation, independent sessions, and missing user/provider links. These tests do not replace hosted cookie and sign-out acceptance checks.
   Session lookup and revocation reject values outside the issued 43-character base64url format before hashing or accessing D1. Format validation does not authenticate a token; the stored hash and expiry remain authoritative.
   Sign-in and sign-out use a shared 303 response builder that includes Set-Cookie at construction time and disables caching. This avoids mutating the immutable headers returned by `Response.redirect()`.

The existing Sites-managed ChatGPT authentication remains a trusted platform adapter and takes precedence when its identity headers are present. External provider callbacks intentionally use `/api/auth/.../callback`; the platform-reserved `/callback` route is not reused.

## Launch constraints

- The first release remains one deployable Worker; no distributed service boundary is introduced.
- Local and hosted storage are intentionally separate.
- Production migration history is append-only.
- Every SQL migration must have a matching journal entry and schema snapshot in `drizzle/meta/`. Tests verify this chain and apply the SQL to an in-memory SQLite database to compare tables, columns, and indexes with the latest snapshot. After a schema change, `npm run db:generate` should produce only the intended new migration; unchanged schemas should produce none.
- Engagement events need a retention decision before long-term production operation.
- Provider credentials must be stored as runtime secrets, and every production callback URL must be registered before the matching sign-in option becomes active.
- Content moderation, abuse reporting, and upload rate limits remain launch-readiness work.
