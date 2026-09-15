# Changelog

## Phase 1 local implementation

- Preserve V1 baseline in Git and a source archive.
- Add default-off PostgreSQL integration, SQL migrations and repository layer.
- Deduplicate companies by normalized domain; retain locations and source queries.
- Add disk-backed database write retries, replay CLI and campaign resume state.
- Reuse successful email scans and add atomic job/lease/retry primitives.
- Add strict historical CSV import with validation and private rejection records.
- Add configurable browser mode, bounded batch retries and structured scraper logging.
- Correct email extraction truncation and ambiguous mobile classification.
- Preserve legacy export categories; retain generic emails as unverified database channels.
- Add local SQL and fixture regression tests and deployment/rollback instructions.

Server/live-browser validation remains pending. AI, scoring, dashboard, access auditing and paid enrichment are not enabled in this phase.
