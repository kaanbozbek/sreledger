# Known Errors

## Frontend type mismatch after API change
Check:
- frontend API types
- frontend hooks
- backend response model
- API map

## Backend model/API mismatch
Check:
- database model
- response schema
- migration
- API route

## Runtime/env issue
Check:
- `.ai-context/08_RUNTIME_MAP.md`
- docker-compose
- env variable names

## Graphify not found
Try:
- `uv tool install graphify`
- `pipx install graphify`
- `python3 -m pip install --user graphify`

## Repomix / npx not found
Install Node.js or ensure `npx` is on PATH.
