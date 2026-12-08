"""Validate an environment: python -m reliability.validate (exit code 1 when there are issues)."""

import sys

from reliability.config import load_platform
from reliability.service import CHECKS, PLATFORM, PROFILES


def main() -> int:
    p = load_platform(PLATFORM, PROFILES, CHECKS)
    print(f"environment {p.name} ({p.mode} mode), {len(p.services)} service(s), profiles: {', '.join(sorted(p.profiles))}")
    for s in p.services.values():
        print(f"  ok  {s.name}  profile={s.profile}  file={s.file}")
    for issue in p.issues:
        print(f"  ERROR {issue}")
    return 1 if p.issues else 0


if __name__ == "__main__":
    sys.exit(main())
