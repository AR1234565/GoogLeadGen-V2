CREATE TABLE companies (
 id uuid PRIMARY KEY, identity_key text UNIQUE NOT NULL, name text NOT NULL,
 normalized_name text NOT NULL, domain text UNIQUE, website text,
 country text, city text, industry text, company_type text NOT NULL DEFAULT 'UNKNOWN',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE company_locations (
 id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies(id), location_key text NOT NULL,
 address text, city text, country text, phone text, source text,
 UNIQUE(company_id, location_key)
);
CREATE TABLE discovery_sources (
 id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies(id),
 provider text NOT NULL, query text NOT NULL DEFAULT '', source_url text NOT NULL DEFAULT '',
 source_key text UNIQUE NOT NULL, raw_reference jsonb NOT NULL,
 discovered_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE contacts (
 id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies(id),
 contact_key text NOT NULL, first_name text, last_name text, title text, source text NOT NULL,
 confidence real NOT NULL DEFAULT 0 CHECK(confidence BETWEEN 0 AND 1),
 UNIQUE(company_id, contact_key)
);
CREATE TABLE contact_channels (
 id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies(id), contact_id uuid REFERENCES contacts(id),
 type text NOT NULL, value text NOT NULL, classification text NOT NULL DEFAULT 'UNKNOWN',
 verification_status text NOT NULL DEFAULT 'UNVERIFIED', source text NOT NULL,
 UNIQUE(company_id, type, value)
);
CREATE TABLE pipeline_jobs (
 id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies(id), stage text NOT NULL,
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','RUNNING','SUCCEEDED','FAILED','RETRY_WAIT','SKIPPED','MANUAL_REVIEW')),
 priority integer NOT NULL DEFAULT 0, attempt_count integer NOT NULL DEFAULT 0,
 locked_by text, locked_at timestamptz, next_retry_at timestamptz, last_error text,
 started_at timestamptz, completed_at timestamptz, result_json jsonb,
 UNIQUE(company_id, stage)
);
CREATE TABLE campaign_progress (
 campaign_id text NOT NULL, keyword text NOT NULL, output_dir text,
 completed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(campaign_id, keyword)
);
CREATE INDEX companies_geography_idx ON companies(country, city);
CREATE INDEX companies_updated_idx ON companies(updated_at);
CREATE INDEX locations_company_idx ON company_locations(company_id);
CREATE INDEX sources_company_idx ON discovery_sources(company_id);
CREATE INDEX contacts_company_idx ON contacts(company_id);
CREATE INDEX channels_value_idx ON contact_channels(value);
CREATE INDEX jobs_ready_idx ON pipeline_jobs(status, next_retry_at, priority);
