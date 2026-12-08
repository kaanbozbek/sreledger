"""Fixed local destinations, one paced worker per synthetic business API."""

import asyncio
import json
import os
from pathlib import Path

import httpx


async def worker(client, profile):
    url = f"http://{profile['name']}:8000/v1/{profile['route']}"
    interval = max(0.2, min(10, float(os.getenv("TRAFFIC_INTERVAL", "0.7"))))
    while True:
        try:
            await client.get(url)
        except httpx.HTTPError:
            pass
        await asyncio.sleep(interval)


async def main():
    async with httpx.AsyncClient(timeout=4, trust_env=False) as client:
        await asyncio.gather(
            *(worker(client, json.loads(p.read_text())) for p in Path("services").glob("*/profile.json"))
        )


if __name__ == "__main__":
    asyncio.run(main())
