# Project Overview

**Detected stack:** node,python,docker,k8s

## Purpose
A reliability standards platform built on Backstage. Register a service in the catalog, say where its health endpoint and Prometheus metrics are, pick a scoring profile, and get an assessment that shows which checks pass, which fail and which have no evidence, with the source and time of each observation. Score, evidence coverage and measured availability are reported separately, and every assessment keeps the profile version it was scored with.

## Main files
TODO: Fill after project inspection. Typical starting points: entrypoint file(s), top-level `src/`, `app/`, or `cmd/` directories.

## Responsibilities
TODO: Fill after project inspection.

## Dependencies
See manifest file(s) for this stack (package.json / pyproject.toml / requirements.txt /
pom.xml / build.gradle / go.mod / Cargo.toml, whichever apply).

## Important rules
- Do not read `node_modules/`, `dist/`, `build/`, lock files, or logs unless the task requires it.
- Prefer this overview and the relevant `.ai-context/modules/*.md` file over scanning the full repo.

## Test/build commands
pytest

## Notes for AI agents
See `AGENTS.md` (generic) and `CLAUDE.md` (Claude Code specific) at the repo root
for the token-usage policy this context package is built around.
