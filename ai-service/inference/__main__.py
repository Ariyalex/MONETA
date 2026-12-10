"""Jalankan satu inference cycle dari CLI (untuk debugging).

    python -m inference            # satu cycle untuk window terakhir yang sudah lengkap
    python -m inference --loop     # jalan terus mengikuti INFERENCE_INTERVAL_SECONDS
"""
import argparse
import asyncio
import json
import logging
import sys

from .config import InferenceSettings
from .runner import InferenceRunner


async def _main(loop: bool) -> int:
    s = InferenceSettings.from_env()
    if s.missing():
        print(f"Missing env: {', '.join(s.missing())}", file=sys.stderr)
        return 2
    runner = InferenceRunner(s)
    try:
        if loop:
            await runner.run_forever()
        summary = await runner.run_cycle()
        print(json.dumps(summary, indent=2))
        return 0 if not summary["errors"] else 1
    finally:
        await runner.aclose()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--loop", action="store_true")
    args = p.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    sys.exit(asyncio.run(_main(args.loop)))
