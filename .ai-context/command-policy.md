# Command Policy

## Safe Commands
These commands may be run without explicit confirmation when relevant:
- `git status`
- `git diff --name-only`
- `git diff`
- `git branch --show-current`
- `rg ...`
- `grep ...` with targeted paths
- `npm test`
- `npm run build`
- `npm run lint`
- `pytest`
- `ruff check .`
- `docker compose ps`

## Ask Before Running
Ask before running:
- database migrations
- package upgrades
- dependency installation
- `docker compose down`
- commands that modify persistent data
- recursive chmod/chown
- production deployment commands
- commands touching secrets or credentials

## Forbidden Unless Explicitly Requested
Do not run unless explicitly requested:
- `rm -rf`
- deleting migrations
- deleting data volumes
- editing production secrets
- force pushing git branches
- rewriting git history
