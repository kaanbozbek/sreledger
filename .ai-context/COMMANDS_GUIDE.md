# Commands & Usage Guide

| Command | Purpose | When to Use | Output |
|---|---|---|---|
| `ctxp init` | Creates `.ai-context/`, AGENTS.md, CLAUDE.md, ignore files, default context maps. | Once per project. | Base context structure. |
| `ctxp refresh` | Full refresh: latest-impact, runtime/integration maps, token report, (optionally) Graphify/Repomix. | After structural changes, before a long work session. | `.ai-context/latest-impact.md` + friends. |
| `ctxp refresh --quick` | Updates latest-impact + classification only, skips expensive tools. | Before every task, cheaply. | `.ai-context/latest-impact.md` |
| `ctxp watch` | Foreground watcher, auto-refreshes on file change. | While actively coding. | Continuously updated `latest-impact.md`. |
| `ctxp status` | Shows current `.ai-context` state. | Quick sanity check. | Printed summary. |
| `ctxp task "<task>"` | Generates a profile-scoped starting point for a specific task. | Before starting any task. | `.ai-context/current-task.md` |
| `ctxp task "<task>" --profile fullstack` | Same, scoped to a named profile. | When the task spans frontend+backend. | `.ai-context/current-task.md` |
| `ctxp symbols` | Extracts function/class/import/export/route metadata. | After code structure changes. | `.ai-context/symbol-map.md`, `.ai-context/symbols.json` |
| `ctxp search "<query>"` | Bounded, ignore-aware search (prefers `rg`). | Instead of a broad grep. | `.ai-context/search-results.md` |
| `ctxp bundle "<task>"` | Creates one compact, paste-ready task context file. | Before giving a specific task to Claude/Codex. | `.ai-context/bundles/<task>-context.md` |
| `ctxp test-impact` | Suggests which tests/checks to run based on changed files. | After making changes, before running tests. | `.ai-context/test-impact.md` |
| `ctxp secrets-check` | Scans generated context + changed files for likely secrets. | Before finalizing/committing. | `.ai-context/secrets-report.md` |
| `ctxp drift` | Deep check: stale docs, dead references, unmatched ownership patterns. | Periodically, or when context feels stale. | `.ai-context/drift-report.md` |
| `ctxp index` | Builds the local SQLite metadata index. | After structural changes, before `explain`/`related`. | `.ai-context/index.sqlite` |
| `ctxp explain <file>` | Shows classification, tokens, symbols, imports, related files for one file. | Before opening a large/unfamiliar file. | Printed summary. |
| `ctxp related <file>` | Lists files with overlapping symbols/imports/naming. | Finding callers/consumers of a file. | Printed list. |
| `ctxp fill-todos` | Generates a task packet listing remaining TODOs, for a coding agent to fill (never calls an LLM itself). | When `.ai-context/*.md` still has TODO placeholders left. | `.ai-context/todo-task.md` |
| `ctxp doctor` | Read-only health check of the `.ai-context` package. | Anytime something feels off. | Printed OK/WARN/ERROR list. |
| `ctxp budget` | Estimates token cost of context/changed files. | Before a big task, to gauge cost. | `.ai-context/token-report.md` |
| `ctxp prune --dry-run` | Flags oversized/stale generated context (never deletes). | Periodic hygiene. | Printed report. |
| `ctxp pr-summary` | Conservative PR/commit summary draft from git + impact. | Before opening a PR. | `.ai-context/pr-summary.md` |
| `ctxp mcp` | Runs an MCP server exposing this data to MCP-compatible agents. | When your agent can call local MCP tools. | Local MCP server (stdio). |
| `ctxp dashboard` | Local read-only web dashboard over all of the above. | Browsing context/status visually. | `http://127.0.0.1:8765` |

## Multi-Agent Integration Commands

| Command | Purpose | When to Use | Output |
|---|---|---|---|
| `ctxp integrations` | Shows integration status for Codex, Claude Code, Copilot, Antigravity and MCP | After init or when setting up a new agent | Integration report |
| `ctxp integrations --apply` | Creates safe repo-level integration files | Once per project | AGENTS.md, CLAUDE.md, Copilot instructions, skills, MCP templates |
| `ctxp integrations --dry-run` | Shows what would be created without writing files | Before applying | Dry-run report |
| `ctxp integrations --tool codex` | Handles Codex-specific files | When using Codex only | AGENTS.md updates |
| `ctxp integrations --tool claude` | Handles Claude Code-specific files | When using Claude Code only | CLAUDE.md and Claude skill |
| `ctxp integrations --tool copilot` | Handles Copilot-specific files | When using GitHub Copilot | .github instructions |
| `ctxp integrations --tool antigravity` | Handles Antigravity-specific files | When using Antigravity | Antigravity skill |
| `ctxp mcp-config --print` | Prints generic MCP config | When manually configuring MCP | JSON/TOML snippet |
| `ctxp mcp-config --write-template` | Writes MCP config templates | Before MCP setup | `.ai-context/mcp/*` |

The commands above are also available as `ctxp integrations` / `ctxp mcp-config` and
`contextpilot integrations` / `contextpilot mcp-config` — all three (`ctxp`, `ctxp`,
`contextpilot`) are the same binary.

## Recommended Daily Flow

1. `ctxp status`
2. `ctxp refresh --quick`
3. `ctxp task "describe the task" --profile fullstack`
4. `ctxp symbols`
5. `ctxp bundle "describe the task" --profile fullstack`
6. Give Claude Code the generated bundle, or ask it to read `current-task.md`.
7. After changes: `ctxp test-impact`
8. Run the suggested tests.
9. `ctxp secrets-check`
10. `ctxp drift`
11. `ctxp pr-summary`

## What to Give Claude Code

For small tasks:
- `.ai-context/current-task.md`
- `.ai-context/latest-impact.md`
- the relevant module context file

For medium tasks:
- the generated bundle
- `.ai-context/test-impact.md`
- the relevant `.ai-context/symbol-map.md` section

For large refactors:
- the bundle
- `.ai-context/01_ARCHITECTURE.md`
- the relevant module maps
- `.ai-context/03_API_MAP.md` / `06_DATABASE_MAP.md` / `08_RUNTIME_MAP.md`
