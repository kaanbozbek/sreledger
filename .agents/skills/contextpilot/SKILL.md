---
name: contextpilot
description: Use ContextPilot to reduce context usage and select relevant files before coding.
---

# ContextPilot Skill

Use this skill when working in this repository.

## First Reads
1. `.ai-context/current-task.md`
2. `.ai-context/latest-impact.md`
3. `.ai-context/current-bundle.md` if present
4. `.ai-context/00_PROJECT_OVERVIEW.md`

## Recommended Commands
- `ctxp refresh --quick`
- `ctxp task "<task>" --profile fullstack`
- `ctxp bundle "<task>" --profile fullstack`
- `ctxp symbols`
- `ctxp search "<query>"`
- `ctxp explain <file>`
- `ctxp related <file>`
- `ctxp test-impact`

## Rule
Small context first. Full source only when necessary.