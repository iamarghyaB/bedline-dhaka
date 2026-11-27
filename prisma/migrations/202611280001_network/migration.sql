CREATE SCHEMA IF NOT EXISTS care;
REVOKE ALL ON SCHEMA care FROM PUBLIC;
CREATE TABLE care."Hospital" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."Branch" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."ServiceUnit" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."Membership" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."AuditEntry" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."PartnerKey" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."IncomingEvent" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."Forecast" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."BedRequest" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."CapacityHold" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."Subscription" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."Verification" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."Outbox" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."Report" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."Claim" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."DirectoryImport" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."SeoEntry" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
CREATE TABLE care."Redirect" (id text PRIMARY KEY, data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data ->> 'id' IS NOT NULL AND id = data ->> 'id'));
ALTER TABLE care."Branch" ADD COLUMN hospital_id text GENERATED ALWAYS AS (data->>'hospitalId') STORED NOT NULL REFERENCES care."Hospital"(id), ADD UNIQUE (id,hospital_id);
ALTER TABLE care."ServiceUnit" ADD COLUMN hospital_id text GENERATED ALWAYS AS (data->>'hospitalId') STORED NOT NULL REFERENCES care."Hospital"(id),
 ADD COLUMN branch_id text GENERATED ALWAYS AS (data->>'branchId') STORED NOT NULL, ADD FOREIGN KEY(branch_id,hospital_id) REFERENCES care."Branch"(id,hospital_id),
 ADD UNIQUE(id,hospital_id), ADD CHECK ((data->>'operational')::int >= 0 AND (data->>'installed')::int >= (data->>'operational')::int),
 ADD CHECK ((data->>'installed')::int >= 0 AND (data->>'dailyTariff')::int >= 0 AND (data->>'deposit')::int >= 0),
 ADD CHECK ((data->'manual'->>'ready')::int BETWEEN 0 AND (data->>'operational')::int AND (data->'api'->>'ready')::int BETWEEN 0 AND (data->>'operational')::int),
 ADD CHECK (data->>'source' IN ('API','MANUAL','MANUAL_OVERRIDE'));
CREATE UNIQUE INDEX unit_external_source ON care."ServiceUnit"(hospital_id,(data->>'externalUnitId'));
CREATE INDEX public_directory ON care."ServiceUnit"((data->>'approved'),(data->>'area'),(data->>'type'));
ALTER TABLE care."Forecast" ADD COLUMN unit_id text GENERATED ALWAYS AS (data->>'unitId') STORED NOT NULL REFERENCES care."ServiceUnit"(id);
CREATE INDEX "Forecast_unit" ON care."Forecast" (unit_id);
ALTER TABLE care."IncomingEvent" ADD COLUMN unit_id text GENERATED ALWAYS AS (data->>'unitId') STORED NOT NULL REFERENCES care."ServiceUnit"(id);
CREATE INDEX "IncomingEvent_unit" ON care."IncomingEvent" (unit_id);
ALTER TABLE care."PartnerKey" ADD COLUMN unit_id text GENERATED ALWAYS AS (data->>'unitId') STORED NOT NULL REFERENCES care."ServiceUnit"(id);
CREATE INDEX "PartnerKey_unit" ON care."PartnerKey" (unit_id);
ALTER TABLE care."BedRequest" ADD COLUMN unit_id text GENERATED ALWAYS AS (data->>'unitId') STORED NOT NULL REFERENCES care."ServiceUnit"(id);
CREATE INDEX "BedRequest_unit" ON care."BedRequest" (unit_id);
ALTER TABLE care."CapacityHold" ADD COLUMN unit_id text GENERATED ALWAYS AS (data->>'unitId') STORED NOT NULL REFERENCES care."ServiceUnit"(id);
CREATE INDEX "CapacityHold_unit" ON care."CapacityHold" (unit_id);
ALTER TABLE care."Report" ADD COLUMN unit_id text GENERATED ALWAYS AS (data->>'unitId') STORED NOT NULL REFERENCES care."ServiceUnit"(id);
CREATE INDEX "Report_unit" ON care."Report" (unit_id);
ALTER TABLE care."Membership" ADD COLUMN hospital_id text GENERATED ALWAYS AS (data->>'hospitalId') STORED REFERENCES care."Hospital"(id),
 ADD CHECK (data->>'role' IN ('platform_admin','hospital_admin','unit_staff')), ADD CHECK ((data->>'role' = 'platform_admin') = (hospital_id IS NULL));
CREATE UNIQUE INDEX user_membership ON care."Membership" ((data->>'userId'));
ALTER TABLE care."PartnerKey" ADD COLUMN hospital_id text GENERATED ALWAYS AS (data->>'hospitalId') STORED NOT NULL, ADD FOREIGN KEY(unit_id,hospital_id) REFERENCES care."ServiceUnit"(id,hospital_id);
CREATE UNIQUE INDEX key_prefix ON care."PartnerKey"((data->>'prefix'));
CREATE UNIQUE INDEX incoming_event ON care."IncomingEvent"(unit_id,(data->>'eventId'));
CREATE UNIQUE INDEX snapshot_version ON care."IncomingEvent"(unit_id,(data->>'source'),((data->>'version')::integer)) WHERE data->>'kind'='availability';
CREATE UNIQUE INDEX request_by_unit ON care."BedRequest"(id,unit_id);
ALTER TABLE care."CapacityHold" ADD COLUMN request_id text GENERATED ALWAYS AS (data->>'requestId') STORED NOT NULL, ADD FOREIGN KEY(request_id,unit_id) REFERENCES care."BedRequest"(id,unit_id), ADD UNIQUE(request_id);
ALTER TABLE care."Forecast" ADD CHECK ((data->>'estimate')::int >= 0 AND (data->>'version')::int > 0);
CREATE INDEX pending_jobs ON care."Outbox"((data->>'status'),(data->>'nextAt'));
CREATE UNIQUE INDEX verification_token ON care."Verification"((data->>'tokenHash'));
CREATE INDEX subscription_filter ON care."Subscription"((data->>'active'),(data->>'area'),(data->>'type'));
CREATE INDEX tenant_audit ON care."AuditEntry"((data->>'hospitalId'),(data->>'at') DESC);
CREATE INDEX seo_locale_slug ON care."SeoEntry"((data->>'locale'),(data->>'slug'));
REVOKE ALL ON ALL TABLES IN SCHEMA care FROM PUBLIC;
-- The migration owner grants runtime access to a separately provisioned application role.
-- Keep care excluded from Supabase Data API exposed schemas.
