# Agent Integrations

## Status Summary

| Tool | Auto-created files | Manual verification required | Status |
|---|---|---|---|
| Codex | AGENTS.md | Start Codex in this repository and verify it reads AGENTS.md. | Ready |
| Claude Code | CLAUDE.md, .claude/skills/contextpilot/SKILL.md | Run `/memory` in Claude Code and verify CLAUDE.md is loaded. | Partial |
| GitHub Copilot | .github/copilot-instructions.md, .github/instructions/contextpilot.instructions.md | Verify GitHub Copilot custom instructions are enabled for this repository or workspace. | Partial |
| Antigravity | .agents/skills/contextpilot/SKILL.md | Verify Antigravity recognizes project skills from `.agents/skills/`. | Manual Required |
| MCP | .ai-context/mcp/contextpilot-mcp.example.json, .ai-context/mcp/claude-code.example.json, .ai-context/mcp/codex.example.toml, .ai-context/mcp/copilot.example.json, .ai-context/mcp/antigravity.example.json | Run `ctxp mcp` to start the server. | Template Ready |

## Recommended Universal Workflow

1. `ctxp refresh --quick`
2. `ctxp task "<task>" --profile fullstack`
3. `ctxp symbols`
4. `ctxp bundle "<task>" --profile fullstack`
5. Open your AI coding agent.
6. Ask it to follow ContextPilot instructions.
7. After changes, run `ctxp test-impact`.
8. Run suggested tests.
9. Run `ctxp secrets-check`.
10. Run `ctxp pr-summary`.

## What To Tell Each Agent

### Codex
Use:
"Follow AGENTS.md. Start from `.ai-context/current-task.md`, `.ai-context/latest-impact.md`, and `.ai-context/current-bundle.md`. Use `ctxp search` instead of broad grep."

### Claude Code
Use:
"Follow CLAUDE.md. Verify memory with `/memory` if needed. Use ContextPilot files before reading source."

### GitHub Copilot
Use:
"Follow `.github/copilot-instructions.md`. Use ContextPilot current task, latest impact, bundle and symbol map."

### Antigravity
Use:
"Use the ContextPilot skill. Start with `.ai-context/current-task.md`, then latest impact and bundle."

## MCP Setup

ContextPilot can run as an MCP server:

```bash
ctxp mcp
```

Example MCP config files are under:

```
.ai-context/mcp/
```

Copy the relevant template into your target tool's MCP configuration location if needed.
