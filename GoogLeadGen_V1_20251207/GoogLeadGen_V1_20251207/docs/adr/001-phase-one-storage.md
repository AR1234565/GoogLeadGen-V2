# Phase 1 storage and compatibility decisions

Status: implemented locally; server acceptance remains pending.

Use node-postgres repositories and SQL migrations. PostgreSQL is canonical when enabled. Node.js/CommonJS and existing CSV columns remain supported. New writes are parameterized and transactional. The local PGlite development dependency runs the migration and SQL tests; it is not the production storage engine.

## Identity

Registered domain (with private suffix handling) identifies companies. Locations are retained separately. When there is no domain, normalized business name plus address/locality/country identifies the record; a Maps URL disambiguates records without locality. Missing names, invalid website URLs and insufficient identity are rejected by import validation. Known shared social/directory hosts do not become company-domain keys. When a no-domain location resolves into an existing domain account, its locations, channels, discovery history and non-conflicting jobs are merged transactionally. Names inferred from emails are retained only in legacy exports, not promoted to verified people.

## Persistence and retries

The pipeline saves a lead to CSV first, then a private disk outbox, then PostgreSQL. Events are removed after database success. Database failure retains CSV and outbox; filesystem failure is fatal because durability cannot be promised. The outbox is not automatically deleted for age or size. Monitor disk space and replay it with db:replay after recovery.

Company and discovery writes are idempotent. Campaign completion is keyed by campaign ID and exact keyword. The legacy campaign retains progress.log; new campaigns use separate local progress files. A failed keyword retries at most BATCH_MAX_ATTEMPTS times per invocation. Discovery restarts for an incomplete keyword; existing company records deduplicate and successful email scans are reused for EMAIL_CACHE_HOURS. This is not an exact browser-scroll checkpoint.

Pipeline jobs support atomic claims, expired lease recovery, attempt fencing, exponential retry delays and manual-review status. Separate continuous workers are introduced in later phases. Phase 1's CLI pipeline writes discovery/email state directly.

## Deliberate changes from V1

Fix email extraction truncation for plus tags and long top-level domains. Reject malformed email syntax before pattern acceptance. Preserve ambiguous fixed-line-or-mobile numbers in the general phone column. Honor GB/AU phone regions. Snapshot Contact/About URLs before navigation so locators cannot resolve on the wrong page. Generic emails continue to use the legacy invalid-emails export policy for backward compatibility, but PostgreSQL retains them as unverified company channels. No email is marked deliverable by these heuristics.

## Scope and deployment

Feature switches default off, except retaining visible browser compatibility. Deep website/product/configurator/commerce analysis, AI, paid enrichment and the authenticated dashboard are later phases. Cloudflare Tunnel authentication and trusted client-IP audit logging remain recorded deployment requirements, not Phase 1 functionality.
