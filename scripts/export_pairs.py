#!/usr/bin/env python3
"""
Export the translator agent's English -> spoken-Sinhala lines as training pairs for fine-tuning
NLLB (or MADLAD-400).

  python -I scripts/export_pairs.py [--out D:\\nllb\\train-data] [--test-lines sample.json]

Reads scripts/.cache/translate-cache-claude.json and writes train.jsonl / dev.jsonl / test.jsonl
({"en": ..., "si": ...} per line) and stats.json. The Sinhala gets the same spoken-style fixes the
published files get (translate_subs.finish steps), so the model learns what users actually see.
Dropped: no Sinhala, English words left in the Sinhala, blocklist words, odd length, no real text.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import translate_subs as ts  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

CACHE = HERE / ".cache" / "translate-cache-claude.json"
SINHALA = re.compile(r"[඀-෿]")
LATIN_WORD = re.compile(r"[A-Za-z]{3,}")
BLOCK = re.compile("|".join(
    l.strip() for l in (HERE / "sinhala-blocklist.txt").read_text("utf-8").splitlines()
    if l.strip() and not l.startswith("#")))


def clean_target(en: str, si: str) -> str:
    if not en.lstrip().startswith(("-", "–")):
        si = re.sub(r"^\s*[-–—]+\s*", "", si)
    return ts.colloquial(ts.fix_zwj(ts.tidy(si))).strip()


def check(en: str, si: str) -> str | None:
    """-> reason to drop, or None to keep."""
    if not re.search(r"[A-Za-z]", en):
        return "no English text"
    if not si or not SINHALA.search(si):
        return "no Sinhala"
    if LATIN_WORD.search(si):
        return "English left in Sinhala"
    if BLOCK.search(si):
        return "blocklist word"
    if len(en) >= 12 and not (0.3 <= len(si) / len(en) <= 3.0):
        return "odd length"
    return None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=r"D:\nllb\train-data")
    ap.add_argument("--test-lines", help="sample.json from a comparison run: its English lines go to test")
    ap.add_argument("--dev", type=float, default=0.01)
    ap.add_argument("--test", type=float, default=0.01)
    ap.add_argument("--seed", type=int, default=13)
    a = ap.parse_args()

    cache: dict[str, str] = json.loads(CACHE.read_text("utf-8"))
    forced_test = set()
    if a.test_lines:
        forced_test = {r["en"].strip() for r in json.loads(Path(a.test_lines).read_text("utf-8"))["rows"]}

    kept, dropped = [], Counter()
    for en, si in cache.items():
        en = " ".join(en.split())
        si = clean_target(en, " ".join(str(si).split()))
        why = check(en, si)
        if why:
            dropped[why] += 1
        else:
            kept.append({"en": en, "si": si})

    rng = random.Random(a.seed)
    rng.shuffle(kept)
    split = {"train": [], "dev": [], "test": []}
    for p in kept:
        if p["en"] in forced_test:
            split["test"].append(p)
            continue
        r = rng.random()
        split["dev" if r < a.dev else "test" if r < a.dev + a.test else "train"].append(p)

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    for name, rows in split.items():
        with open(out / f"{name}.jsonl", "w", encoding="utf-8", newline="\n") as f:
            for p in rows:
                f.write(json.dumps(p, ensure_ascii=False) + "\n")
    words = sum(len(p["en"].split()) for p in kept)
    stats = {
        "cache_lines": len(cache), "kept": len(kept), "dropped": dict(dropped.most_common()),
        "train": len(split["train"]), "dev": len(split["dev"]), "test": len(split["test"]),
        "forced_test_found": sum(1 for p in split["test"] if p["en"] in forced_test),
        "english_words": words, "avg_words_per_line": round(words / max(1, len(kept)), 1),
    }
    (out / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=1), "utf-8")
    print(json.dumps(stats, ensure_ascii=False, indent=1))
    print(f"Written to {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
