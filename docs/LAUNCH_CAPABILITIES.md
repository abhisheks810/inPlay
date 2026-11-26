# inPlay capability and launch checklist

Assessment date: 2026-11-26. Application baseline: `5a41020`. This assessment adds documentation only; it does not authorize deployment or public access.

## Executive assessment

The core modular video application is implemented locally, but public launch is **not approved or verified**. `npm run verify` passed on the application baseline: TypeScript, ESLint, 67 tests, and production build. Unit and migrated SQLite tests do not establish hosted D1/R2, identity-provider, or browser acceptance.

The last reported hosted publication in this chat (verified with Sites read tools on 2026-11-21) was private version 3 at `b26ac18`; this historical fact has not been refreshed for this assessment. A GitHub push is not a Sites deployment. All 43 previously unpushed commits through `5a41020` were pushed successfully on 2026-11-26. Local verification carries forward across this documentation-only update; rerun it on the exact future application candidate before publication.

## Capabilities gained and remaining work

Checked items below mean implemented with the stated scope, not production certification.

| Capability | Done in repository | Still needed before launch / scope decision | Evidence |
| --- | --- | --- | --- |
| Modular monolith | [x] One Worker with video, storage, identity, and engagement boundaries | [ ] Validate deployed bindings and candidate provenance | [Architecture](ARCHITECTURE.md) |
| Durable metadata/content | [x] D1 metadata and separate R2 bytes linked by stable object keys; ownership, size, MIME, status persisted | [ ] Hosted persistence/reload checks; backup policy and restore drill | [Schema](../db/schema.ts), [recovery runbook](STORAGE_RECOVERY.md) |
| Upload publication | [x] Authenticated upload; title and container validation; 250 MB and non-empty checks; confirmed stored size | [ ] In-flight transfer limits, per-user quotas/rate limits, codec/content inspection or deliberately restricted supported-media policy | [Upload route](../app/api/videos/route.ts), [validators](../modules/videos/types.ts) |
| Failure-safe upload UX | [x] Browser preflight; validated responses; preserve cards during slow catalog loading; uncertain-response guidance; no automatic resend | [ ] Browser acceptance for disconnects and retries; resumable/idempotent uploads if required by scope; real upload progress instead of staged percentages | [Browser adapters](../modules/videos/catalog.ts), [UI](../app/video-app.tsx) |
| Cross-store cleanup | [x] Reference check preserves committed/draft objects; unknown D1 outcome defers deletion; cleanup diagnostics | [ ] Operator reconciliation process exercised; approve any cleanup automation separately | [Cleanup](../modules/storage/upload-cleanup.ts) |
| Playback and seeking | [x] Published-only key lookup; GET/HEAD; byte ranges, 206/416 and If-Range; private no-store responses | [ ] Current-candidate desktop/mobile playback, reload and seeking; supported codec matrix | [Storage module](../modules/storage/stream-response.ts) |
| Catalog/discovery | [x] Latest 60 published rows, indexed selection, distinct-session views; client search/category filters; malformed-response protection | [ ] Remove or clearly label sample content/fabricated sample metrics; decide pagination and search beyond first 60; visible load/error states | [Catalog SQL](../modules/videos/queries.ts), [UI](../app/video-app.tsx) |
| Identity and sessions | [x] Apple/Google/Zoho OIDC code, provider-subject identity, nonce/state/PKCE paths, hashed sessions, expiry/revocation, atomic identity upsert; ChatGPT adapter | [ ] Browser-bind OAuth transactions; configure approved providers and callbacks; real sign-in/sign-out/replay/concurrency testing. Provider-account verification is not government-ID verification | [Identity routes](../app/api/auth), [identity module](../modules/identity) |
| Views/completions | [x] Playing-event capture; distinct session plays/completions; bounded parsing and finite watch time; published-target insertion | [ ] Hosted event acceptance; retention/cleanup; abuse controls; define analytics semantics and reporting | [Engagement module](../modules/engagement) |
| Likes and Watch later | [x] UI toggles and event capture; Watch later filters in-memory saved IDs | [ ] Persistent user reaction/save state; idempotent totals. Current event subtraction is duplicate-sensitive and UI state resets on reload | [UI](../app/video-app.tsx), [metrics SQL](../modules/engagement/queries.ts) |
| History/following/notifications | [x] Navigation and visual affordances exist | [ ] Implement or hide before launch: History/Following are not real personalized feeds; notifications and More actions only show notices; Discover reuses catalog | [UI](../app/video-app.tsx) |
| Moderation and content lifecycle | [x] Published-status filtering in reads | [ ] Reporting, takedown/admin controls, safe unpublish/delete workflow, ownership authorization for future mutations; assign moderator | [Launch gates](LAUNCH_CHECKLIST.md) |
| Observability and operations | [x] Server error logs and key-correlated cleanup diagnostics; recovery runbook | [ ] Alert routing, uptime/error dashboards, request correlation, operator ownership, storage/cost visibility, incident drills. Full observability is not implemented | [Runbook](STORAGE_RECOVERY.md), [routes](../app/api) |
| Quality and migrations | [x] Local verify command; 67 passing tests; migration history/schema and populated upgrade checks | [ ] CI enforcement, end-to-end/browser/accessibility QA, target migration review and acceptance; performance/load budget | [Tests](../tests), [scripts](../package.json) |
| Hosting and release | [x] Hosting manifest; existing private release history | [ ] Package exact pushed candidate; approved private deployment; access checks; domain decision; explicit public launch approval | [Manifest](../.openai/hosting.json), [launch gates](LAUNCH_CHECKLIST.md) |

Transcoding/adaptive bitrate, recommendations, subscriptions, comments, and large-scale search are not implemented. They are not automatic MVP blockers: explicitly exclude them or add acceptance gates if promised. Core security, abuse prevention, recovery, and truthful UI cannot be replaced by a feature-completion percentage.

## How far are we from launch? Quantified evidence

Baseline rubric: the **19 existing top-level gates** in [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md), in document order. A compound gate is complete only when all its conditions are evidenced. Unknowns count as incomplete; no fractional credit. This is release-evidence coverage, **not percentage of engineering finished or days remaining**. This is the first numerical baseline; no prior comparable percentage exists.

| Gate group | Verified / total | Remaining |
| --- | --- | --- |
| Candidate preparation | 1 / 4 (25%) | Target migration review; pushed-candidate artifact correspondence; verified previous-version recovery record |
| External sign-in readiness | 0 / 3 (0%) | Browser binding; hosted identity concurrency; provider setup and acceptance |
| Hosted acceptance | 0 / 6 (0%) | Access isolation; upload/playback; range protocol; D1/R2 linkage; failure cleanup; engagement |
| Public-launch operations | 0 / 6 (0%) | Abuse limits; moderation; retention; reaction correctness; recovery exercise/operator; domain/audience/window approval |
| Total release evidence | **1 / 19 (5.3%)** | **18 gates remain open** |

The completed gate is local full verification on the stated application baseline. The requested GitHub push closes only the source-push portion of the artifact gate, not the gate as a whole. Local implementation is substantial (see capability table), but hosted acceptance for this candidate is 0/6 and public-launch operations are 0/6. Security and operational blockers keep the release at **NO-GO** regardless of the aggregate percentage. No evidence-backed calendar estimate is available until scope, credentials, resource access, and the launch window are settled.

Maintain these 19 gate identities for future comparisons. If product scope changes (for example, explicitly omitting external providers), record the decision and denominator change rather than silently marking the affected gate done. UI truthfulness and CI recommendations above are additional readiness work, not silently added to this baseline denominator.

## Path to launch

### Missing components and sequence

1. **Agree the MVP contract:** who may view/upload, which sign-in providers ship, actual supported media, domain, and what unfinished navigation is hidden. Remove or label samples and misleading controls.
2. **Close engineering blockers:** browser-bound OAuth before enabling providers; upload/engagement abuse controls; reliable reactions or remove the promise; moderation/takedown capability; retention cleanup. Produce feature design docs and independent reviews under the updated automation policy.
3. **Prepare operations and a candidate:** configure secrets securely; provision/verify separate resource access and backups; assign operator and moderator; set alerts and budgets; exercise recovery. Review migrations and run verification on the exact candidate, then build a matching publication artifact.
4. **Approve a private deployment window:** deploy only after owner approval; retain owner-only access. Execute all six hosted acceptance gates on the exact deployed candidate, including mobile playback and anonymous denial. Fix and retest failures.
5. **Public go/no-go:** review completed gate evidence, unresolved risks, domain and audience. Obtain explicit public-access authorization. Monitor the launch and retain rollback/recovery evidence.

No step in this checklist authorizes production writes, buying resources, changing access, or deploying.

## Support and external resources needed

| Missing component / decision | Exact help or resource required | Owner | Why it matters | Next action / status |
| --- | --- | --- | --- | --- |
| MVP audience and upload policy | Decide public viewing vs invited users and who can upload | User | Determines abuse/moderation and access acceptance | Decision needed |
| Launch sign-in providers | Choose Apple/Google/Zoho/ChatGPT scope; provider app access and approved runtime-secret setup, never secrets in chat or Git | User + provider + engineering | Code alone does not activate or verify sign-in | Scope and access needed; browser-binding fix first |
| Domain | Rented domain name and authorized DNS access, or approve existing Sites address | User + DNS provider | Needed for callbacks and intended public address | Custom domain optional if existing address accepted |
| Storage recovery | Approved D1/R2 resource access, verified backups/object copies, recovery objectives | User + hosting provider + engineering | Missing backups or untested recovery risks content loss | Runbook ready; availability/drill unverified |
| Abuse and cost budget | Expected traffic/upload volume, per-user quotas and acceptable spend; hosting limits access | User + engineering | Required to size/enforce controls and alarms | Decision/configuration needed |
| Moderation and support | Named moderator/operator, reporting channel and takedown rules | User + engineering | Public uploads need accountable handling | Not established |
| Privacy/content policy | Retention decision and review of privacy, terms, rights/reporting and deletion expectations | User + appropriate advisor + engineering | Product policy must match collected data and uploaded content | Review/implementation pending; not legal advice |
| Acceptance fixtures/devices | Disposable representative MP4/WebM/MOV clips; desktop/mobile browser coverage; provider test accounts | User + engineering | Establishes actual codec, identity and playback support | Tests not yet executed on new hosted candidate |
| Launch authorization | Private validation window, then separate public-access approval | User | Production changes remain gated | Awaiting approval; Git push does not supply it |

Engineering can continue local fixes and tests without these resources; none should be requested as plaintext credentials.

## Independent review

Reviewer: separate read-only sub-agent `/root/launch_review`, not the document author. Reviewed on 2026-11-26: application baseline `5a41020`, the launch checklist change, capability claims and the assessment draft. Verdict: approved, no material blocking findings. Gate arithmetic and evidence limitations confirmed.

| Finding | Severity | Disposition |
| --- | --- | --- |
| Make the age/source of hosted publication evidence explicit | Minor | Resolved: identified the historical report and read-tool date; no claim of a new live check |
| Explain why local verification remains applicable after this update | Minor | Resolved: documentation-only scope stated, with mandatory verification of any later application candidate |

The reviewer did not certify hosted functionality or waive any of the 18 open gates.
