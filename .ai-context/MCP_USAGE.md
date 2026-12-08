# MCP Usage

## Running the server
```
ctxp mcp
```
Requires the optional `mcp` extra: `pip install 'contextpilot[mcp]'`. Runs over stdio —
register it in your MCP client config (e.g. Claude Code's `.mcp.json`) pointing at
`ctxp mcp` as the command.

## Available Tools
- `contextpilot_bootstrap` — set up/refresh the `.ai-context` package.
- `contextpilot_refresh` — update latest-impact (and optionally Graphify/Repomix).
- `contextpilot_status` — current `.ai-context` state.
- `contextpilot_get_doc` — one scoped doc (overview/architecture/module-map/api-map/infra-map/frontend/backend/infra/ai-analysis/latest-impact).
- `contextpilot_get_graph` — the Graphify dependency graph, if generated.
- `contextpilot_get_token_report` — token comparison: raw repo vs Repomix vs `.ai-context`.
- `contextpilot_get_current_task` — contents of `current-task.md`.
- `contextpilot_get_module_context` — one module's context file by name.
- `contextpilot_get_symbol_map` — contents of `symbol-map.md` (or a JSON summary).
- `contextpilot_search_project` — bounded project search (same engine as `ctxp search`).
- `contextpilot_get_bundle` — generate or return a task-scoped context bundle.
- `contextpilot_get_test_impact` — suggested tests/checks for the current changes.
- `contextpilot_get_command_policy` — safe/ask-first/forbidden command tiers.
- `contextpilot_explain_file` — classification/tokens/symbols/imports for one file (SQLite index).
- `contextpilot_get_related_files` — files with overlapping symbols/imports.
- `contextpilot_check_drift` — run the drift detector and return the report.
- `contextpilot_check_secrets` — run the secrets scanner and return the report (never returns raw values).

## What Each Tool Returns
All tools return a small JSON object (`{"ok": bool, ...}`). File-reading tools return `content`, a
markdown/text string; the rest return structured summaries. Nothing returns raw secret values —
`contextpilot_check_secrets` returns redacted previews only, same as the CLI.

## Limitations
- No LLM API calls are made by this server — every tool is deterministic/local.
- Large full-source files are never returned in full; use `contextpilot_explain_file` first.
- The SQLite index (`.ai-context/index.sqlite`) must be built once with `ctxp index`
  before `explain_file`/`get_related_files` return anything useful.
