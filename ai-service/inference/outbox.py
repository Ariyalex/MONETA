"""Outbox: penyimpanan lokal batch yang gagal dikirim.

Batch yang gagal setelah semua retry disimpan apa adanya (runId + payload identik)
lalu dicoba lagi di awal setiap inference cycle berikutnya. Karena backend
idempoten per `runId:targetId`, kiriman ulang aman walaupun ternyata request
sebelumnya sudah sempat diproses backend.
"""
from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path
from typing import Any

log = logging.getLogger("moneta.inference.outbox")


class Outbox:
    def __init__(self, directory: Path, clock=time.time):
        self.dir = Path(directory)
        self.dead_dir = self.dir / "dead"
        self.clock = clock

    def _ensure(self) -> None:
        self.dir.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def _write(path: Path, data: dict[str, Any]) -> None:
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, path)

    def save(self, payload: dict[str, Any], batch_index: int, error: str, attempts: int) -> Path:
        self._ensure()
        path = self.dir / f"{payload['runId']}-{batch_index:03d}.json"
        entry = {
            "createdAt": self.clock(),
            "attempts": attempts,
            "lastError": error,
            "batchIndex": batch_index,
            "payload": payload,
        }
        if path.exists():  # entry lama untuk batch yang sama: pertahankan createdAt
            try:
                old = json.loads(path.read_text(encoding="utf-8"))
                entry["createdAt"] = old.get("createdAt", entry["createdAt"])
                entry["attempts"] = int(old.get("attempts", 0)) + attempts
            except (OSError, ValueError):
                pass
        self._write(path, entry)
        return path

    def pending(self) -> list[Path]:
        if not self.dir.exists():
            return []
        return sorted(self.dir.glob("*.json"), key=lambda p: p.stat().st_mtime)

    def load(self, path: Path) -> dict[str, Any]:
        return json.loads(path.read_text(encoding="utf-8"))

    def remove(self, path: Path) -> None:
        path.unlink(missing_ok=True)

    def dead_letter(self, path: Path | None, entry: dict[str, Any], reason: str) -> Path:
        self.dead_dir.mkdir(parents=True, exist_ok=True)
        entry = dict(entry, deadReason=reason, deadAt=self.clock())
        name = path.name if path else f"{entry['payload']['runId']}-{entry.get('batchIndex', 0):03d}.json"
        target = self.dead_dir / name
        self._write(target, entry)
        if path:
            self.remove(path)
        log.error("Batch moved to dead-letter (%s): %s", reason, target)
        return target
