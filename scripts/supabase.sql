-- Run once in the SQL editor of a new Supabase project. Save the returned
-- random password directly in Render, never in source control.
BEGIN;
CREATE ROLE mq_server LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
CREATE SCHEMA math_quest;
REVOKE ALL ON SCHEMA math_quest FROM PUBLIC;
CREATE TABLE math_quest.head (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  version integer NOT NULL,
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  records integer NOT NULL DEFAULT 0 CHECK(records>=0)
);
INSERT INTO math_quest.head(version) VALUES(9);
CREATE TABLE math_quest.records (
  bucket text NOT NULL,
  position_id bigint NOT NULL,
  payload text NOT NULL,
  PRIMARY KEY(bucket,position_id)
);
REVOKE ALL ON ALL TABLES IN SCHEMA math_quest FROM PUBLIC;
ALTER TABLE math_quest.head ENABLE ROW LEVEL SECURITY;
ALTER TABLE math_quest.records ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA math_quest TO mq_server;
GRANT SELECT, UPDATE(revision,records) ON math_quest.head TO mq_server;
GRANT SELECT,INSERT,UPDATE,DELETE ON math_quest.records TO mq_server;
CREATE POLICY app_head ON math_quest.head TO mq_server USING(true) WITH CHECK(true);
CREATE POLICY app_records ON math_quest.records TO mq_server USING(true) WITH CHECK(true);
-- Supabase projects may grant default privileges to API roles.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA math_quest FROM %I',r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA math_quest FROM %I',r);
    END IF;
  END LOOP;
END $$;
CREATE TEMP TABLE setup_password ON COMMIT DROP AS
  SELECT replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','') AS password;
DO $$
BEGIN
  EXECUTE format('ALTER ROLE mq_server PASSWORD %L',(SELECT password FROM setup_password));
END $$;
SELECT password AS render_db_password FROM setup_password;
COMMIT;
