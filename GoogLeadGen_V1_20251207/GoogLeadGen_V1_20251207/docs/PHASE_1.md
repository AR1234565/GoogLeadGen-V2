# Phase 1 setup and acceptance

Work from the nested directory containing package.json. Requires Node.js 22.16 or newer and PostgreSQL 14+ (server integration is tested during deployment). The PM2 configuration now resolves its working directory from the project location.

## Local validation

```sh
npm ci
npm test
npm run db:import -- --dry-run /absolute/path/to/master_leads.csv
```

Tests use PGlite locally and fixture browser adapters, not live Google Maps or your server. No paid services are needed. Syntax/regression tests do not establish that today's Google Maps selectors work; a controlled live sample remains required before production acceptance.

## Database setup

Create a dedicated googleadgen_v2 database and login on the existing PostgreSQL server. Use a migration owner for migrations and a restricted runtime user with SELECT/INSERT/UPDATE/DELETE on the application tables. Keep PostgreSQL bound to localhost when scraper and database share the host. Do not expose port 5432 through the dashboard tunnel.

Copy .env.example to .env. Set DATABASE_URL locally; never commit it. With migration credentials set, run:

```sh
npm run db:migrate
```

Switch DATABASE_URL to the runtime login afterwards. Set ENABLE_POSTGRES=true only after migration and validation. Set PLAYWRIGHT_HEADLESS=true for a server without a display, and install Chromium with `npx playwright install chromium`; Linux browser libraries may require administrator installation.

```sh
node pipeline.js "custom furniture manufacturer Austin Texas USA" 5
npm run db:replay
```

Confirm five or fewer discovered rows in leads.csv match discoveries in PostgreSQL; actual Maps availability may return fewer. Restart the same query and confirm stable company identity and retained locations. Stop PostgreSQL for a controlled sample and confirm CSVs/outbox survive; restart it and run db:replay until pending is zero.

## Historical imports

The importer accepts raw V1 leads and enriched master CSV columns. Start with dry-run. Malformed CSV structure stops the file; already committed preceding records are safe to import again. Invalid identities are reported and, during real imports, stored privately under .state/import-rejections. Exit code 2 indicates rejected records; 1 indicates a failed import. Do not blindly import malformed historical files.

```sh
npm run db:import -- /absolute/path/to/validated_leads.csv
npm run db:import -- /absolute/path/to/validated_emails_found.csv
```

Imports never launch browsers. Generic email channels remain available and UNVERIFIED. Importing enriched data does not mark websites recently crawled.

## Batch resume

The supplied 145 keywords are already recorded in the supplied progress.log. A normal legacy batch therefore has no pending work. For a new campaign, use a new CAMPAIGN_ID instead of deleting history. Batch completion uses PostgreSQL plus local fallback. Preserve .state and progress.log across deployments. Run one batch controller at a time in Phase 1.

## Logs and disk

Structured scraper log messages include timestamp, process, severity and available stage context. PostgreSQL URLs and email addresses are redacted. Logs are operational logs, not dashboard user-access logs. Configure PM2 log rotation on the server. With 10 GB free, monitor Chromium installation, exports, database growth, backups and .state/outbox; archive exported CSVs deliberately. Do not rotate away pending outbox events.

## Rollback

Stop the current process, set ENABLE_POSTGRES=false, and restart. CSV scraping remains available; retain the database and outbox for later replay. No destructive down-migration is supplied. The v1-baseline tag and docs/baseline/v1-source.tar.gz preserve the supplied implementation. Do not reset a working checkout containing unsaved changes. For a full baseline rollback, deploy that tag in a separate checkout.

## Remaining production acceptance

- Actual PostgreSQL server connection, permissions, migrations and backup/restore.
- A controlled live Google Maps and website sample.
- Crash/restart and database outage smoke tests on Linux.
- PM2 display/headless configuration and measured resource usage.
- User acceptance before marking the weekly checkpoint production-ready.

Phase 2 adds bounded website intelligence and initial evidence-backed qualification. Dashboard login and Cloudflare-aware access auditing follow in the dashboard phase.

## Local checkpoint results

- 14 tests passed, including SQL migrations, identity promotion/merging, expired job leases, replay, email-cache reuse, import validation, merge safety, bounded batch retries and fixture CSV regression.
- The supplied keyword/progress files report 145 keywords and zero pending work.
- Dry-run accepted all 1,105 records in master_emails_found.csv.
- Dry-run correctly stopped master_leads.csv on mismatched field counts. That file was not modified or imported.
- Website fetch errors are not cached as successful scans. Full retryable website worker execution is introduced in the later crawler phase.
