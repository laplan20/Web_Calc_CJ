-- Separate append-only journal. The owner database and rate records never enter it.
CREATE TABLE production_fact_events (
  tenant_id TEXT NOT NULL,
  fact_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision IN (1,2)),
  submitted_by TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((revision=1 AND submitted_by=actor_id) OR (revision=2 AND submitted_by<>actor_id)),
  PRIMARY KEY (tenant_id, fact_id, revision)
);
--> statement-breakpoint
CREATE INDEX production_fact_by_operator ON production_fact_events (tenant_id, submitted_by, revision);
