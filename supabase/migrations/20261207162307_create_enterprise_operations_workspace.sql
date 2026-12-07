/*
# Create enterprise operations workspace data

1. New Tables
- `services` stores the shared service catalog, ownership, lifecycle, maturity, and reliability summary used by Catalog and Reliability.
- `checks` stores technical insight checks, their current status, evidence, category, and observation time.
- `service_relations` stores directional service dependencies used by Catalog Graph.
- `experiments` stores controlled Chaos Lab runs, selected scenarios, durations, results, and recovery evidence.

2. Columns
- `services.id`, `name`, `slug`, `team`, `owner`, `type`, `lifecycle`, `description`, `maturity`, `score`, `availability`, `budget_used`, `gold_gates`, `slo_target`, `slo_met`, `created_at`, and `updated_at`.
- `checks.id`, `service_id`, `name`, `category`, `status`, `evidence`, `detail`, `last_observed`, and `created_at`.
- `service_relations.id`, `source_service_id`, `target_service_id`, `relation_type`, and `created_at`.
- `experiments.id`, `service_id`, `scenario`, `duration_seconds`, `status`, `result`, `success_rate`, `baseline_p95`, `fault_p95`, `recovery_p95`, `created_at`, and `finished_at`.

3. Security
- Row level security is enabled on every new table.
- The workspace is intentionally single-tenant and has no sign-in screen, so anonymous and authenticated application sessions can use the shared demo dataset.
- Separate SELECT, INSERT, UPDATE, and DELETE policies are created for every table.
- Data API grants are limited to the verbs used by the application.

4. Seed data
- Six representative banking platform services, dependency relationships, technical checks, and recent experiment history are inserted with stable seed identifiers.
- Seed inserts are idempotent and can be safely applied again without duplicating rows.

5. Important notes
- Chaos Lab writes only experiment records; it does not execute real infrastructure changes.
- The seeded data is shared operational demo data and is intentionally readable by the application without authentication.
*/

CREATE TABLE IF NOT EXISTS public.services (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  team text NOT NULL,
  owner text NOT NULL,
  type text NOT NULL,
  lifecycle text NOT NULL,
  description text NOT NULL,
  maturity text NOT NULL,
  score numeric(5,1) NOT NULL DEFAULT 0,
  availability numeric(5,2),
  budget_used numeric(5,1),
  gold_gates integer NOT NULL DEFAULT 0,
  slo_target numeric(5,2) NOT NULL DEFAULT 99.90,
  slo_met boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.checks (
  id uuid PRIMARY KEY,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL,
  status text NOT NULL,
  evidence text NOT NULL,
  detail text NOT NULL,
  last_observed timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_relations (
  id uuid PRIMARY KEY,
  source_service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  target_service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  relation_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_service_id, target_service_id, relation_type)
);

CREATE TABLE IF NOT EXISTS public.experiments (
  id uuid PRIMARY KEY,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  scenario text NOT NULL,
  duration_seconds integer NOT NULL,
  status text NOT NULL,
  result text NOT NULL,
  success_rate numeric(5,2) NOT NULL,
  baseline_p95 integer NOT NULL,
  fault_p95 integer NOT NULL,
  recovery_p95 integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_relations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.experiments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.services TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.checks TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_relations TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.experiments TO anon, authenticated;

DROP POLICY IF EXISTS "Shared services are readable" ON public.services;
CREATE POLICY "Shared services are readable" ON public.services FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Shared services are insertable" ON public.services;
CREATE POLICY "Shared services are insertable" ON public.services FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Shared services are updateable" ON public.services;
CREATE POLICY "Shared services are updateable" ON public.services FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Shared services are deletable" ON public.services;
CREATE POLICY "Shared services are deletable" ON public.services FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Shared checks are readable" ON public.checks;
CREATE POLICY "Shared checks are readable" ON public.checks FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Shared checks are insertable" ON public.checks;
CREATE POLICY "Shared checks are insertable" ON public.checks FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Shared checks are updateable" ON public.checks;
CREATE POLICY "Shared checks are updateable" ON public.checks FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Shared checks are deletable" ON public.checks;
CREATE POLICY "Shared checks are deletable" ON public.checks FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Shared relations are readable" ON public.service_relations;
CREATE POLICY "Shared relations are readable" ON public.service_relations FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Shared relations are insertable" ON public.service_relations;
CREATE POLICY "Shared relations are insertable" ON public.service_relations FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Shared relations are updateable" ON public.service_relations;
CREATE POLICY "Shared relations are updateable" ON public.service_relations FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Shared relations are deletable" ON public.service_relations;
CREATE POLICY "Shared relations are deletable" ON public.service_relations FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Shared experiments are readable" ON public.experiments;
CREATE POLICY "Shared experiments are readable" ON public.experiments FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Shared experiments are insertable" ON public.experiments;
CREATE POLICY "Shared experiments are insertable" ON public.experiments FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Shared experiments are updateable" ON public.experiments;
CREATE POLICY "Shared experiments are updateable" ON public.experiments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Shared experiments are deletable" ON public.experiments;
CREATE POLICY "Shared experiments are deletable" ON public.experiments FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.services (id, name, slug, team, owner, type, lifecycle, description, maturity, score, availability, budget_used, gold_gates, slo_target, slo_met)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'authentication-service', 'authentication-service', 'identity-platform', 'Identity Platform', 'service', 'production', 'Handles customer identity, token issuance, and session lifecycle.', 'Gold', 100.0, 100.00, 0.0, 0, 99.95, true),
  ('00000000-0000-0000-0000-000000000002', 'customer-service', 'customer-service', 'customer-platform', 'Customer Platform', 'service', 'production', 'Provides customer profile and account relationship data.', 'Bronze', 52.0, 100.00, null, 5, 99.90, true),
  ('00000000-0000-0000-0000-000000000003', 'legacy-integration-service', 'legacy-integration-service', 'integration-platform', 'Integration Platform', 'service', 'production', 'Bridges legacy banking workflows with the modern platform.', 'Critical', 13.0, null, null, 7, 99.90, false),
  ('00000000-0000-0000-0000-000000000004', 'notification-service', 'notification-service', 'communication-platform', 'Communication Platform', 'service', 'production', 'Delivers transactional notifications across customer channels.', 'Bronze', 72.0, 100.00, 0.0, 2, 99.90, true),
  ('00000000-0000-0000-0000-000000000005', 'order-service', 'order-service', 'transaction-platform', 'Transaction Platform', 'service', 'production', 'Orchestrates order state and downstream fulfillment events.', 'Silver', 91.0, 99.40, 20.4, 2, 99.90, true),
  ('00000000-0000-0000-0000-000000000006', 'payment-service', 'payment-service', 'payment-platform', 'Payment Platform', 'service', 'production', 'Authorizes and settles payments for the digital banking platform.', 'Gold', 100.0, 100.00, 0.0, 0, 99.95, true)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  team = EXCLUDED.team,
  owner = EXCLUDED.owner,
  type = EXCLUDED.type,
  lifecycle = EXCLUDED.lifecycle,
  description = EXCLUDED.description,
  maturity = EXCLUDED.maturity,
  score = EXCLUDED.score,
  availability = EXCLUDED.availability,
  budget_used = EXCLUDED.budget_used,
  gold_gates = EXCLUDED.gold_gates,
  slo_target = EXCLUDED.slo_target,
  slo_met = EXCLUDED.slo_met,
  updated_at = now();

INSERT INTO public.checks (id, service_id, name, category, status, evidence, detail, last_observed)
VALUES
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000006', 'Prometheus endpoint', 'Observability', 'passing', 'GET /metrics returns a Prometheus exposition.', 'Metrics include business latency and request volume.', now() - interval '2 minutes'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000005', 'Prometheus endpoint', 'Observability', 'passing', 'GET /metrics returns a Prometheus exposition.', 'Metrics include business latency and request volume.', now() - interval '2 minutes'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Prometheus endpoint', 'Observability', 'passing', 'GET /metrics returns a Prometheus exposition.', 'Metrics include business latency and request volume.', now() - interval '2 minutes'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004', 'Prometheus endpoint', 'Observability', 'passing', 'GET /metrics returns a Prometheus exposition.', 'Metrics include business latency and request volume.', now() - interval '2 minutes'),
  ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000002', 'Healthy scrape target', 'Observability', 'warning', 'Scrape target is reachable but has incomplete labels.', 'Add ownership and environment labels to improve evidence coverage.', now() - interval '9 minutes'),
  ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000003', 'Error fraction', 'Performance', 'failing', 'No current error budget evidence was observed.', 'Legacy integration has no active availability signal.', now() - interval '18 minutes'),
  ('10000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000003', 'Structured request logs', 'Observability', 'warning', 'Logs do not include a stable correlation identifier.', 'Add a request id to improve incident investigation.', now() - interval '24 minutes'),
  ('10000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000005', 'Request rate', 'Performance', 'passing', 'Request volume is within the expected range.', 'No elevated traffic pattern detected.', now() - interval '6 minutes')
ON CONFLICT (id) DO UPDATE SET
  service_id = EXCLUDED.service_id,
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  status = EXCLUDED.status,
  evidence = EXCLUDED.evidence,
  detail = EXCLUDED.detail,
  last_observed = EXCLUDED.last_observed;

INSERT INTO public.service_relations (id, source_service_id, target_service_id, relation_type)
VALUES
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000006', 'consumes'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000002', 'consumes'),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'consumes'),
  ('20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000002', 'consumes'),
  ('20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000005', 'provides')
ON CONFLICT (source_service_id, target_service_id, relation_type) DO NOTHING;

INSERT INTO public.experiments (id, service_id, scenario, duration_seconds, status, result, success_rate, baseline_p95, fault_p95, recovery_p95, created_at, finished_at)
VALUES
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000006', 'HTTP 500 response', 30, 'completed', 'recovered', 99.20, 180, 640, 310, now() - interval '2 days', now() - interval '2 days' + interval '30 seconds'),
  ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000005', 'Dependency latency', 12, 'completed', 'recovered', 99.60, 120, 410, 205, now() - interval '4 days', now() - interval '4 days' + interval '12 seconds'),
  ('30000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004', 'Increased traffic', 60, 'completed', 'passed', 99.90, 130, 220, 145, now() - interval '7 days', now() - interval '7 days' + interval '60 seconds')
ON CONFLICT (id) DO UPDATE SET
  service_id = EXCLUDED.service_id,
  scenario = EXCLUDED.scenario,
  duration_seconds = EXCLUDED.duration_seconds,
  status = EXCLUDED.status,
  result = EXCLUDED.result,
  success_rate = EXCLUDED.success_rate,
  baseline_p95 = EXCLUDED.baseline_p95,
  fault_p95 = EXCLUDED.fault_p95,
  recovery_p95 = EXCLUDED.recovery_p95,
  created_at = EXCLUDED.created_at,
  finished_at = EXCLUDED.finished_at;

CREATE INDEX IF NOT EXISTS checks_service_id_idx ON public.checks(service_id);
CREATE INDEX IF NOT EXISTS checks_status_idx ON public.checks(status);
CREATE INDEX IF NOT EXISTS service_relations_source_idx ON public.service_relations(source_service_id);
CREATE INDEX IF NOT EXISTS service_relations_target_idx ON public.service_relations(target_service_id);
CREATE INDEX IF NOT EXISTS experiments_service_id_idx ON public.experiments(service_id);
