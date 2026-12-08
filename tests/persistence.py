"""Restart only the lab portal and require the same historical observation afterward."""

import subprocess

from client import payment, until

baseline = until(payment)
point = baseline["history"][-1]
subprocess.run(["docker", "compose", "restart", "backstage"], check=True)
until(lambda: (s := payment()) and point in s["history"])
print("PASS assessment survived portal restart", point["at"], point["score"])
