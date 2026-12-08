"""Cross-platform entry point. Requires Python 3.9+ and Docker Compose v2."""

import argparse
import os
import re
import secrets
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
UI_DIR = Path(os.environ.get("SRELEDGER_UI_DIR", ROOT / "ui")).resolve()
if hasattr(os, "getuid"):
    # The collector writes services added in the portal; files stay owned by you.
    os.environ.setdefault("SRELEDGER_UID", str(os.getuid()))
    os.environ.setdefault("SRELEDGER_GID", str(os.getgid()))


def compose(*args, stdin=None):
    subprocess.run(["docker", "compose", *args], input=stdin, check=True)


def baseline():
    compose("exec", "-T", "control", "python", "-u", "-", stdin=Path("scripts/baseline.py").read_bytes())


def read_env(path: Path) -> dict:
    values = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            m = re.match(r"\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)", line)
            if m and not line.lstrip().startswith("#"):
                values[m[1]] = m[2].strip().strip('"').strip("'")
    return values


def own(argv):
    """Own-environment mode: portal, read-only collector and UI for your services."""
    p = argparse.ArgumentParser(prog="lab.py own")
    p.add_argument("action", choices="init up down status logs validate".split())
    p.add_argument("--env", required=True, help="environment directory, e.g. environments/acme")
    p.add_argument("--project", help="Compose project name (default sreledger-<env folder name>)")
    args = p.parse_args(argv)
    env = Path(args.env).resolve()
    if args.action == "init":
        if env.exists() and any(env.iterdir()):
            sys.exit(f"{env} already exists and is not empty; nothing was changed.")
        shutil.copytree(ROOT / "environments" / "template", env, dirs_exist_ok=True)
        text = (env / ".env.example").read_text(encoding="utf-8")
        text = text.replace("POSTGRES_PASSWORD=change-me", f"POSTGRES_PASSWORD={secrets.token_urlsafe(18)}")
        (env / ".env").write_text(text, encoding="utf-8")
        print(f"Created {env}. Next: edit platform.yaml, then add services/<name>/ (docs/FIRST_SERVICE.md).")
        return
    if not (env / "platform.yaml").exists():
        sys.exit(f"{env / 'platform.yaml'} not found. Create one with: python scripts/lab.py own init --env {args.env}")
    meta = re.search(r"^metadata:\s*\n\s+name:\s*([\w.-]+)",(env / "platform.yaml").read_text(encoding="utf-8"), re.M)
    label = meta[1] if meta else env.name
    project = args.project or "sreledger-" + re.sub(r"[^a-z0-9-]", "-", label.lower())
    if project == "banking-reliability-lab":
        sys.exit("That project name belongs to the demo.")
    if not (env / ".env").exists():
        if not (env / ".env.example").exists():
            sys.exit(f"{env / '.env'} is missing.")
        text = (env / ".env.example").read_text(encoding="utf-8")
        text = text.replace("POSTGRES_PASSWORD=change-me", f"POSTGRES_PASSWORD={secrets.token_urlsafe(18)}")
        (env / ".env").write_text(text, encoding="utf-8")
        print(f"Created {env / '.env'} from .env.example with a generated database password.")
    values = read_env(env / ".env")
    os.environ["SRELEDGER_ENV_DIR"] = str(env)
    os.environ["SRELEDGER_UI_DIR"] = str(UI_DIR)
    files = ["-f", "compose.own.yaml"]
    override = None
    if values.get("SRELEDGER_NETWORK"):
        files += ["-f", "-"]
        # Joins the collector to the Docker network that reaches your services and Prometheus.
        override = "\n".join([
            "services:",
            "  collector:",
            "    networks: [default, services]",
            "networks:",
            "  services:",
            "    external: true",
            f"    name: {values['SRELEDGER_NETWORK']}",
            "",
        ]).encode()
    profiles = []
    if not values.get("POSTGRES_HOST"):
        profiles += ["--profile", "bundled-db"]
    if (UI_DIR / "Dockerfile").exists():
        profiles += ["--profile", "ui"]
    base = ["-p", project, "--env-file", str(env / ".env"), *files, *profiles]
    if args.action == "validate":
        compose(*base, "build", "collector", stdin=override)
        compose(*base, "run", "--rm", "--no-deps", "collector", "python", "-m", "reliability.validate", stdin=override)
    elif args.action == "up":
        compose(*base, "build", stdin=override)
        compose(*base, "up", "-d", "--no-build", "--wait", "--wait-timeout", "300", stdin=override)
        if "ui" in profiles:
            print(f"Open http://localhost:{values.get('UI_PORT', '18080')}  (project {project}, read-only)")
        else:
            port = values.get("PORTAL_PORT", "18007")
            print(f"Portal http://localhost:{port}/reliability  (project {project}, read-only)")
    else:
        compose(*base, *{"status": ["ps"], "logs": ["logs", "--tail=100", "-f"], "down": ["down"]}[args.action],
                stdin=override)


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "own":
        return own(sys.argv[2:])
    p = argparse.ArgumentParser()
    p.add_argument("command", choices="up down status logs test demo chaos reset".split())
    p.add_argument("--confirm-delete-lab-data", action="store_true")
    args = p.parse_args()
    if args.command == "up":
        ui = ["--profile", "ui"] if (UI_DIR / "Dockerfile").exists() else []
        os.environ["SRELEDGER_UI_DIR"] = str(UI_DIR)
        compose(*ui, "build", "control", "collector", "backstage", *(["ui"] if ui else []))
        compose(*ui, "up", "-d", "--no-build", "--wait", "--wait-timeout", "240")
        print("Open http://localhost:17080" if ui else "Portal http://localhost:17007/reliability")
    elif args.command == "test":
        compose("exec", "-T", "backstage", "node_modules/.bin/eslint", "packages", "--ext", ".ts,.tsx")
        compose("exec", "-T", "backstage", "node_modules/.bin/tsc", "--noEmit")
        compose(
            "exec",
            "-T",
            "backstage",
            "node",
            "--import",
            "tsx",
            "--test",
            "packages/backend/src/model.test.ts",
        )
        compose("exec", "-T", "control", "python", "-m", "unittest", "discover", "-s", "tests")
        compose("exec", "-T", "collector", "python", "-m", "unittest", "tests.test_platform")
        subprocess.run([sys.executable, "tests/smoke.py"], check=True)
    elif args.command == "demo":
        baseline()
        subprocess.run([sys.executable, "tests/feedback.py"], check=True)
    elif args.command == "chaos":
        baseline()
    elif args.command == "reset":
        if (
            not args.confirm_delete_lab_data
            and input("Type DELETE LAB DATA to remove this project's local volumes: ") != "DELETE LAB DATA"
        ):
            sys.exit("Reset cancelled.")
        compose("down", "--volumes")
    else:
        compose(*{"status": ["ps"], "logs": ["logs", "--tail=100", "-f"], "down": ["down"]}[args.command])


if __name__ == "__main__":
    main()
