# Contributing

Thanks for helping. Issues and pull requests are welcome.

## Set up

You need Docker with Compose v2 and Python 3.9 or later. Node is only needed for the separate UI repository.

```sh
python scripts/lab.py up        # demo
python scripts/lab.py test      # lint, type check, unit and smoke tests
python -m unittest tests.test_platform   # collector unit tests, needs httpx and PyYAML locally
python tests/acceptance_own.py  # own-mode acceptance test in isolated Compose projects
```

The acceptance test uses the projects `sreledger-acceptance` and `sreledger-acceptance-infra`, ports 28007 and 28080, and removes only those projects when it ends. It never touches the demo or other environments.

## Guidelines

- Keep the demo working: `lab.py test` must pass and demo scores must not change unless the change is about scoring.
- New evidence types follow [docs/EXTENDING.md](docs/EXTENDING.md): adapter, registry entry, check definition, Tech Insights rule and tests.
- Missing evidence is Unknown, never Pass. N/A needs a declared reason.
- Configuration errors must name the file, field and value.
- No credentials in examples. Use `${NAME}` references.
- Source code and documentation are in English.
- Python follows `ruff` with the settings in `pyproject.toml`; TypeScript follows the repository ESLint config.

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
