# SRELedger project memory

Source: existing .bolt/memory.md and repository structure. These are design decisions, not proof of production readiness.

- Enterprise engineering operations workspace for SREs: Catalog, Dependency Graph, Tech Insights, Reliability, Chaos Lab.
- Preserve shared navigation, charcoal/teal/neutral theme, responsive layouts, simplified filters, loading and error states.
- Chaos Lab is a bounded simulation with explicit confirmation, cleanup and history; do not trigger real faults or imply real execution.
- Stack: React/TypeScript, Vite, Tailwind, lucide-react, Supabase. Existing code: src/App.tsx, src/data.ts, src/types.ts, src/lib/supabase.ts, and supabase/migrations/.
- Shared dataset includes services, health checks, dependencies and experiment history. Verify schema before changes; do not weaken database access or apply migrations automatically to a live environment.
- Current single-tenant demo posture is an assumption, not a production security guarantee. Real telemetry, multi-tenancy and authentication requirements are unconfirmed.
- Quality commands: npm run typecheck; npm run lint; npm run build. Re-run for actual changes; historical claims are not current evidence.
