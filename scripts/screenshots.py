#!/usr/bin/env python3
# Captures the README screenshots of the SRE Ledger UI from a running demo (17080) and the shipping-api own
# environment (18080). Usage: python scripts/screenshots.py [OUT_DIR]   (needs Python Playwright and Chromium)
import sys
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else "screenshots/ui"
shots = [
    ("http://127.0.0.1:17080/#/reliability", "reliability", 1440, 900),
    ("http://127.0.0.1:17080/#/catalog", "catalog", 1440, 900),
    ("http://127.0.0.1:17080/#/reliability/payment-service", "service", 1440, 900),
    ("http://127.0.0.1:17080/#/graph", "graph", 1440, 900),
    ("http://127.0.0.1:17080/#/insights", "insights", 1440, 900),
    ("http://127.0.0.1:17080/#/chaos", "chaos", 1440, 900),
    ("http://127.0.0.1:17080/#/environment", "environment", 1440, 900),
    ("http://127.0.0.1:17080/#/catalog/new", "service-form", 1440, 900),
    ("http://127.0.0.1:18080/#/reliability", "own-environment", 1440, 900),
    ("http://127.0.0.1:17080/#/reliability", "mobile-reliability", 390, 844),
]
errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for url, name, w, h in shots:
        ctx = b.new_context(viewport={"width": w, "height": h}, locale="en-US", timezone_id="UTC")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
        pg.goto(url); pg.wait_for_load_state("networkidle")
        pg.wait_for_function("!document.body.innerText.includes('Loading workspace')", timeout=60000)
        pg.wait_for_timeout(2500)
        pg.screenshot(path=f"{out}/{name}.png", full_page=False)
        ctx.close()
    b.close()
print("\n".join(errors) or "no page errors")
