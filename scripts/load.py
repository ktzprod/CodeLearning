"""Lets many learners use a server at the same time, and measures how long they wait.

It starts a server and a database of its own, so nobody's progress changes.
Usage:  uv run --directory server python ../scripts/load.py [--learners 30]
"""

import argparse
import asyncio
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
PORT = 8126


async def learner(number, address, waits, start):
    async with httpx.AsyncClient(base_url=address, timeout=30) as client:
        async def ask(kind, method, path, **options):
            began = time.perf_counter()
            answer = await client.request(method, path, **options)
            waits.setdefault(kind, []).append(time.perf_counter() - began)
            answer.raise_for_status()
            return answer

        await start.wait()  # a class starts all at once
        await ask("sign up", "POST", "/api/signup",
                  json={"username": f"load{number}", "password": "purple-otter-train", "consent": "self"})
        for _ in range(8):
            chapters = (await ask("map", "GET", "/api/me")).json()["chapters"]
            exercise = next(e["id"] for c in chapters if c["unlocked"] for e in c["exercises"] if not e["stars"])
            await ask("open", "GET", f"/api/exercises/{exercise}")
            for step in range(3):
                await asyncio.sleep(0.4)  # much faster than a person
                await ask("save", "PUT", f"/api/exercises/{exercise}/code", json={"code": f"print({step})\n" * 40})
            await ask("solve", "POST", f"/api/exercises/{exercise}/complete", json={"code": "print(1)"})


async def everybody(count, address, waits):
    start = asyncio.Event()
    tasks = [asyncio.create_task(learner(i, address, waits, start)) for i in range(count)]
    began = time.perf_counter()
    start.set()
    await asyncio.gather(*tasks)
    return time.perf_counter() - began


def wait_for(address):
    for _ in range(100):
        try:
            httpx.get(f"{address}/api/health").raise_for_status()
            return
        except httpx.HTTPError:
            time.sleep(0.2)
    raise RuntimeError("The server did not start")


def main(count):
    waits = {}
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        server = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(PORT), "--log-level", "error"],
            cwd=ROOT / "server",
            env={**os.environ, "CODELEARNING_DB": str(Path(folder) / "load.db"),
                 "CODELEARNING_SIGNUPS_PER_HOUR": "100000", "CODELEARNING_INVITES": "0"})
        address = f"http://127.0.0.1:{PORT}"
        try:
            wait_for(address)
            seconds = asyncio.run(everybody(count, address, waits))
        finally:
            server.terminate()
            server.wait()
    print(f"{count} learners, {sum(map(len, waits.values()))} requests in {seconds:.1f} s, no errors")
    for kind, times in waits.items():
        times.sort()
        print(f"{kind:8} usual {times[len(times) // 2] * 1000:5.0f} ms   slowest {times[-1] * 1000:5.0f} ms")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--learners", type=int, default=30)
    main(parser.parse_args().learners)
