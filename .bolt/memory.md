# Project memory

## Product intent & audience

- Enterprise engineering operations workspace targeting site reliability engineers; primary goal is simplifying complex operational data (services, dependencies, reliability, chaos experiments) into a unified, user-friendly app.
- Five areas, all sharing one navigation and theme: Catalog, Dependency Graph, Tech Insights, Reliability, Chaos Lab.
- Chaos Lab is deliberately a bounded simulated workflow with automatic cleanup and history tracking — no real experiment execution.

## Brand personality & voice

- Professional, calm, operational tooling tone; clarity over flourish for engineering users.

## Visual design & UX direction

- Unified theme across all pages: charcoal, teal, and neutral palette.
- Responsive layouts; simplified filters replacing complex ones in each workspace.
- Clear status information surfaced; loading and error states included per view.
- Destructive/sensitive actions (experiments) use an explicit confirmation step.
- Prefer single shared navigation shell and consistent component styling across all five workspaces.

## Decisions, constraints & rationale

- Stack: Vite + React (JSX, Tailwind, lucide-react icons); UI built around a single shared operational dataset established as the project's data model.
- Service data, health checks, dependencies, and experiment history live in the shared database; Chaos Lab data is simulated only, with cleanup to bound it.
- Single-tenant demo posture; database access reviewed so the app reads only intended data without exposing more.
- Quality gates: build, type-check, and code-quality checks must pass; unused imports removed, search comparison logic tightened during validation.

## Open questions & assumptions

- Exact filter criteria and status definitions per workspace may need user refinement beyond the initial simplified versions.
- Whether Reliability/Tech Insights should eventually consume real telemetry sources (currently served from the shared demo dataset) is unresolved.
- Assumed single-tenant usage is acceptable; multi-tenancy/auth needs are unconfirmed.