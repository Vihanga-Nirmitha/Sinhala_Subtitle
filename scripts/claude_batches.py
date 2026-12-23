#!/usr/bin/env python3
"""
Hand subtitle lines to the "translator" Claude Code agent and bring its Sinhala back.

The third conversion method (after local NLLB and NLLB on Modal). translate_subs.py can't call
Claude itself, so:

  1. python -I scripts/translate_subs.py --scan --engine claude
       collects the lines still to translate in scripts/.cache/claude-pending.json
       (the files stay in english\\ for now)
  2. python -I scripts/claude_batches.py export [--size 250]
       writes scripts/.cache/claude-work/batch-001.txt ... (one "id| English" line each, in subtitle
       order, with "# File:" headers so the agent sees the dialogue in context)
  3. the translator agent writes batch-001.si.txt ... next to each batch ("id| Sinhala")
  4. python -I scripts/claude_batches.py import
       checks every answer (all ids present, Sinhala script) and adds it to
       scripts/.cache/translate-cache-claude.json; bad or missing lines are listed and stay pending
  5. python -I scripts/translate_subs.py --scan --engine claude
       builds the Sinhala files from the cache (timings, spoken-Sinhala fixes, moves, log.json)

  python -I scripts/claude_batches.py status   what is pending / exported / answered
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

CACHE_DIR = Path(__file__).resolve().parent / ".cache"
PENDING = CACHE_DIR / "claude-pending.json"
CACHE = CACHE_DIR / "translate-cache-claude.json"
WORK = CACHE_DIR / "claude-work"
INDEX = WORK / "index.json"
SINHALA = re.compile(r"[඀-෿]")
LINE = re.compile(r"^\s*(\d+)\s*\|\s?(.*)$")
# Crude sexual slurs that must never be published: an answer containing one is rejected, so it
# goes back to the agent on the next export.
BLOCKLIST = re.compile("|".join(
    l.strip() for l in (Path(__file__).resolve().parent / "sinhala-blocklist.txt").read_text("utf-8").splitlines()
    if l.strip() and not l.startswith("#")))


def load(path: Path, default):
    if path.exists():
        return json.loads(path.read_text("utf-8"))
    return default


def save(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=0), "utf-8")
    tmp.replace(path)


def problem(en: str, si: str) -> str | None:
    """Why an answer can't be used, or None. Needs Sinhala unless the source had hardly any words
    (a name, "Hm.", "Okay!"), and no blocked word."""
    if not si.strip():
        return "empty"
    if not SINHALA.search(si) and len(re.findall(r"[A-Za-z]{2,}", en)) >= 2:
        return "no Sinhala"
    if BLOCKLIST.search(si):
        return "blocked word (sinhala-blocklist.txt)"
    return None


def export(size: int, only: list[str] | None = None, max_batches: int = 0) -> int:
    pending: dict[str, list[str]] = load(PENDING, {})
    cache: dict[str, str] = load(CACHE, {})
    if WORK.exists() and any(WORK.glob("batch-*.si.txt")):
        print(f"{WORK} still has answers that were not imported: run 'import' first.")
        return 1
    shutil.rmtree(WORK, ignore_errors=True)
    seen: set[str] = set()
    files: list[tuple[str, list[str]]] = []
    for label, lines in pending.items():
        todo = [t for t in lines if t not in cache and t not in seen]
        seen.update(todo)
        if todo and (not only or any(o.lower() in label.lower() for o in only)):
            files.append((label, todo))
    if not files:
        print("Nothing to translate: no pending lines (run translate_subs.py --scan --engine claude first).")
        return 0
    if max_batches > 0:
        # Whole files only, in order, until they would need more than max_batches batches: a file
        # cut in half can't be built, and its finished part would wait for another 5-hour window.
        # At least the first file is always taken.
        kept, lines_total = [], 0
        for label, todo in files:
            if kept and -(-(lines_total + len(todo)) // size) > max_batches:
                break
            kept.append((label, todo))
            lines_total += len(todo)
        if len(kept) < len(files):
            print(f"--max-batches {max_batches}: {len(kept)} of {len(files)} file(s) this time; "
                  f"the rest stay pending for a later run.")
        files = kept

    index: dict[str, str] = {}
    batches: list[list[str]] = [[]]
    count = 0
    n = 0
    for label, lines in files:
        for i, t in enumerate(lines):
            if count >= size:
                batches.append([])
                count = 0
            if count == 0 or i == 0:
                batches[-1].append(f"# File: {label}" + (" (continued)" if i else ""))
            n += 1
            index[str(n)] = t
            batches[-1].append(f"{n}| {' '.join(t.split())}")
            count += 1
    WORK.mkdir(parents=True, exist_ok=True)
    save(INDEX, index)
    for k, b in enumerate(batches, 1):
        (WORK / f"batch-{k:03d}.txt").write_text("\n".join(b) + "\n", "utf-8")
    chars = sum(len(t) for t in index.values())
    print(f"{n} lines in {len(batches)} batch(es) of up to {size} lines ({chars} characters) in {WORK}")
    for k in range(1, len(batches) + 1):
        print(f"  {WORK / f'batch-{k:03d}.txt'}")
    return 0


def do_import() -> int:
    index: dict[str, str] = load(INDEX, {})
    if not index:
        print("No exported batches (run 'export' first).")
        return 1
    cache: dict[str, str] = load(CACHE, {})
    added, bad, missing_files = 0, [], []
    answered: set[str] = set()
    for batch in sorted(WORK.glob("batch-[0-9][0-9][0-9].txt")):
        ids = [m.group(1) for line in batch.read_text("utf-8").splitlines() if (m := LINE.match(line))]
        answer = batch.with_name(batch.stem + ".si.txt")
        if not answer.exists():
            missing_files.append(batch.name)
            continue
        got: dict[str, str] = {}
        for line in answer.read_text("utf-8-sig").splitlines():
            if m := LINE.match(line):
                got[m.group(1)] = m.group(2).strip()
        for i in ids:
            en, si = index.get(i), got.get(i, "")
            if en is None:
                continue
            why = problem(en, si)
            if why is None:
                cache[en] = si
                answered.add(i)
                added += 1
            else:
                bad.append((batch.name, i, en, si, why))
    save(CACHE, cache)
    left = {i: t for i, t in index.items() if i not in answered}
    print(f"Imported {added} line(s) into {CACHE.name}.")
    if missing_files:
        print("No answer file for: " + ", ".join(missing_files))
    for name, i, en, si, why in bad[:30]:
        print(f"  ✗ {name} #{i} ({why}): {en!r} -> {si!r}")
    if len(bad) > 30:
        print(f"  ... and {len(bad) - 30} more")
    # Answered lines are in the cache now; the rest are still in claude-pending.json, so a new
    # 'export' writes batches with only those.
    shutil.rmtree(WORK, ignore_errors=True)
    if left:
        print(f"{len(left)} line(s) still need a translation: run 'export' again and give the agent "
              "the new (smaller) batches.")
        return 1
    print("All lines answered. Now run: python -I scripts/translate_subs.py --scan --engine claude")
    return 0


def status() -> int:
    pending: dict[str, list[str]] = load(PENDING, {})
    cache: dict[str, str] = load(CACHE, {})
    todo = {t for lines in pending.values() for t in lines if t not in cache}
    print(f"Cache: {len(cache)} line(s). Pending (not exported or not yet imported): {len(todo)} line(s) "
          f"from {len(pending)} file(s).")
    for label, lines in pending.items():
        print(f"  {label}: {sum(1 for t in dict.fromkeys(lines) if t not in cache)} line(s)")
    if WORK.exists():
        b = sorted(WORK.glob("batch-[0-9][0-9][0-9].txt"))
        a = sorted(WORK.glob("batch-*.si.txt"))
        print(f"Exported: {len(b)} batch(es), {len(a)} answered, in {WORK}")
        for x in b:
            print(f"  {x.name}{'  (answered)' if x.with_name(x.stem + '.si.txt').exists() else ''}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Batches for the translator agent (Claude engine).")
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export", help="write the pending lines as batch files for the agent")
    e.add_argument("--size", type=int, default=250, help="lines per batch (default 250)")
    e.add_argument("--only", action="append", metavar="TEXT",
                   help="only files whose name contains TEXT (case ignored; repeat for more)")
    e.add_argument("--max-batches", type=int, default=0, metavar="N",
                   help="only as many whole files as fit in N batches (0 = all), e.g. what is left of "
                        "the Claude plan's 5-hour limit (auto-run.ps1 works it out)")
    sub.add_parser("import", help="check the agent's answers and add them to the cache")
    sub.add_parser("status", help="show pending, exported and answered work")
    a = ap.parse_args()
    if a.cmd == "export":
        return export(a.size, a.only, a.max_batches)
    if a.cmd == "import":
        return do_import()
    return status()


if __name__ == "__main__":
    sys.exit(main())
