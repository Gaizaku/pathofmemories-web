-- Apply only to REDEEM_DB. All timestamps are ISO 8601 UTC strings.
CREATE TABLE IF NOT EXISTS pom_sources (
  source_id TEXT PRIMARY KEY NOT NULL,
  attempted_at TEXT,
  succeeded_at TEXT,
  failures INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  last_count INTEGER
) STRICT;

CREATE TABLE IF NOT EXISTS pom_evidence (
  code TEXT NOT NULL CHECK (length(code) BETWEEN 3 AND 50 AND code NOT GLOB '*[^A-Z0-9]*'),
  source_id TEXT NOT NULL REFERENCES pom_sources(source_id),
  ref TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('candidate','active','expired')),
  listed_at TEXT NOT NULL,
  expires_at TEXT,
  first_seen TEXT NOT NULL,
  last_changed TEXT NOT NULL,
  baseline INTEGER NOT NULL CHECK (baseline IN (0,1)),
  PRIMARY KEY (code, source_id, ref)
) STRICT;
