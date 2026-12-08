"""Optional Playwright UI acceptance and screenshot capture."""

import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

OUTPUT = Path("screenshots")
OUTPUT.mkdir(exist_ok=True)
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel=os.getenv("LAB_BROWSER_CHANNEL") or None)
    page = browser.new_page(viewport={"width": 1680, "height": 1050}, device_scale_factor=1)
    page.goto("http://localhost:17007/reliability")
    page.get_by_role("button", name=re.compile(r"^enter$", re.I)).click()
    expect(page.get_by_role("heading", name="Reliability overview")).to_be_visible(timeout=45000)
    table = page.get_by_role("region", name="Services", exact=True).get_by_role("table")
    expect(table.get_by_role("link")).to_have_count(6, timeout=60000)
    if os.getenv("LAB_CAPTURE_BASELINE"):
        # Wait for real baselined measurements before capturing the portfolio image.
        page.get_by_role("button", name="Reassess services").click()
        expect(table.get_by_text("Gold", exact=True)).to_have_count(2, timeout=150000)
        expect(table.get_by_text("Bronze", exact=True)).to_have_count(2, timeout=150000)
    critical = (
        page.get_by_role("complementary", name="Filters")
        .get_by_role("group", name="Maturity")
        .get_by_role("checkbox", name=re.compile(r"^Critical"))
    )
    critical.check()
    expect(table.get_by_role("link", name="legacy-integration-service", exact=True)).to_be_visible()
    critical.uncheck()
    expect(table.get_by_role("link")).to_have_count(6)
    page.screenshot(path=str(OUTPUT / "overview.png"))
    page.get_by_role("button", name="Dark mode").click()
    expect(page.locator("main.lab")).to_have_attribute("data-theme", "dark")
    page.get_by_role("button", name="Light mode").click()
    table.get_by_role("link", name="payment-service", exact=True).click()
    expect(page.get_by_role("heading", name="payment-service", level=1)).to_be_visible()
    page.screenshot(path=str(OUTPUT / "payment.png"))
    page.get_by_role("tab", name=re.compile(r"^Scorecard")).click()
    expect(page.get_by_role("heading", name="Assessment evidence")).to_be_visible()
    page.get_by_role("navigation", name="Reliability lab").get_by_role("link", name="Chaos Lab").click()
    expect(page.get_by_role("heading", name="Run an experiment")).to_be_visible()
    expect(page.get_by_label("Target service").locator("option")).to_have_count(6)
    page.screenshot(path=str(OUTPUT / "chaos.png"))
    page.goto("http://localhost:13001/d/bank-platform")
    expect(page.get_by_text("Throughput", exact=True).first).to_be_visible(timeout=30000)
    page.wait_for_selector("canvas", timeout=30000)
    page.screenshot(path=str(OUTPUT / "grafana.png"))
    browser.close()
    print(
        "PASS portal navigation, maturity filter, theme, evidence detail, chaos controls and Grafana panels"
    )
