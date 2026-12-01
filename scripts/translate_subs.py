#!/usr/bin/env python3
"""
Translate English .srt subtitles into Sinhala with Google Translate (free endpoint),
keeping every timestamp exactly as it is.

Usage
  # one file
  python scripts/translate_subs.py "C:\\path\\Movie.2024.1080p.English.srt"
  python scripts/translate_subs.py in.srt -o out.srt

  # every English file waiting in Documents\\english\\<Folder>\\ -> Documents\\new\\<Folder>\\subs\\
  python scripts/translate_subs.py --scan

Options
  --scan               batch mode (see folders below)
  --english DIR        default C:\\Users\\PC\\Documents\\english
  --new DIR            default C:\\Users\\PC\\Documents\\new
  --old DIR            default C:\\Users\\PC\\Documents\\old (files already there are skipped)
  --archive DIR        default C:\\Users\\PC\\Documents\\english-done: after a successful conversion the
                       English file is moved here, so english\\ only holds work still to do.
                       A new title's poster / film.json move from english\\<Folder>\\ to new\\<Folder>\\.
  --keep-source        leave the English files where they are
  --log-only           only rebuild english\\log.json (one line per title: type, imdb, year,
                       done / failed episodes or releases, date) - read by /scan-skill
  --no-clean           don't strip non-dialogue (input is already clean)
  --force              overwrite an existing output file
  --batch-chars N      characters per request (default 3500)
  --delay SECONDS      pause between requests (default 0.8)

What it does
  1. Reads the file (UTF-8 / UTF-16 / Windows-1252).
  2. Removes everything that is not dialogue: ads and site credits, <i>/<font> tags, {\\an8} codes,
     [MUSIC], (SIGHS), NAME: speaker labels, song lyrics. Empty cues are dropped, the rest renumbered.
  3. Translates the text in batches (cached in scripts/.cache so re-runs are fast and free).
  4. Writes the Sinhala file with the original timestamps, max 2 lines of ~42 characters per cue.
  5. Checks cue count and timestamps match the cleaned English, and reports untranslated lines.
  Output name = original name with the language tag removed (Movie.English.srt -> Movie.srt).
"""
from __future__ import annotations

import argparse
import json
import random
import re
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

try:  # Windows consoles default to cp1252, which can't print Sinhala
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = Path(__file__).resolve().parent
CACHE_FILE = ROOT / ".cache" / "translate-cache-en-si.json"
SINHALA = re.compile(r"[\u0D80-\u0DFF]")
SUB_EXT = {".srt"}

# --------------------------------------------------------------------------- SRT
TIME = re.compile(r"^\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})")


@dataclass
class Cue:
    start: str
    end: str
    lines: list[str] = field(default_factory=list)


def decode(data: bytes) -> str:
    if data[:2] == b"\xff\xfe":
        return data.decode("utf-16-le")
    if data[:2] == b"\xfe\xff":
        return data.decode("utf-16-be")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def norm_time(t: str) -> str:
    hms, ms = t.replace(".", ",").split(",")
    h, m, s = hms.split(":")
    return f"{h.zfill(2)}:{m}:{s},{ms.ljust(3, '0')[:3]}"


def parse_srt(text: str) -> list[Cue]:
    cues: list[Cue] = []
    cur: Cue | None = None
    for row in text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        m = TIME.match(row)
        if m:
            if cur and cur.lines and cur.lines[-1].strip().isdigit():
                cur.lines.pop()  # that number was the next cue's index
            cur = Cue(norm_time(m.group(1)), norm_time(m.group(2)))
            cues.append(cur)
        elif cur is not None and row.strip():
            cur.lines.append(row.strip())
    for c in cues:
        while c.lines and c.lines[-1].isdigit():
            c.lines.pop()
    return cues


def format_srt(cues: list[Cue]) -> str:
    return "\n".join(f"{i}\n{c.start} --> {c.end}\n" + "\n".join(c.lines) + "\n" for i, c in enumerate(cues, 1))


# ------------------------------------------------------------------------- clean
AD = re.compile(
    "|".join([
        r"opensubtitles", r"subscene", r"yify", r"yts\.", r"addic7ed", r"podnapisi", r"subdl", r"subtitlecat",
        r"www\.", r"https?:", r"\.(com|org|net|io|tv)\b",
        r"subtitles? (by|from|created|downloaded|ripped|synced|edited)", r"sync(ed|hronized)? (and|&) correct",
        r"synced by", r"sync by", r"resync", r"corrected by", r"ripped by", r"encoded by", r"translated by",
        r"captioning", r"captions? by", r"advertise your product", r"support us and become vip",
        r"remove all ads", r"@\w{3,}",
    ]),
    re.I,
)


def clean_line(line: str) -> str:
    s = re.sub(r"\{[^}]*\}", "", line)  # {\an8}
    s = re.sub(r"<[^>]+>", "", s)  # <i> <font>
    s = re.sub(r"\[[^\]]*\]", "", s)  # [music]
    s = re.sub(r"\([A-Z0-9 ,.'!?-]+\)", "", s)  # (LAUGHS)
    s = re.sub(r"^\s*(-?)\s*[A-Z][A-Z0-9 .'&-]{1,30}:\s*", lambda m: "- " if m.group(1) else "", s)  # JOHN:
    if re.fullmatch(r"\s*\(.*\)\s*", s):
        s = ""
    if re.search(r"[♪♫#]", s):
        s = ""  # lyrics / music
    s = re.sub(r"\s+", " ", s).strip()
    return "" if s == "-" else s


def clean_cues(cues: list[Cue]) -> tuple[list[Cue], dict]:
    stats = {"input": len(cues), "ads": 0, "empty": 0}
    out: list[Cue] = []
    for c in cues:
        if AD.search(" ".join(c.lines)):
            stats["ads"] += 1
            continue
        joined = "\n".join(c.lines)
        joined = re.sub(r"\[[^\]]*\]", "", joined)  # brackets spanning lines
        joined = re.sub(r"(?m)\[[^\]\n]*$", "", joined)  # unclosed "[music"
        joined = re.sub(r"(?m)^[^\[\n]*\]", "", joined)  # orphan "continues]"
        lines = [l for l in (clean_line(x) for x in joined.split("\n")) if l]
        if len(lines) == 1 and len(c.lines) == 1:
            lines[0] = re.sub(r"^-\s+(?=\S)", "", lines[0])
        if not lines:
            stats["empty"] += 1
            continue
        out.append(Cue(c.start, c.end, lines))
    stats["output"] = len(out)
    return out, stats


# ------------------------------------------------------------------------ naming
TAG = r"(english|en[-_](?:us|gb|uk)|eng|en|sdh|cc)"


def strip_lang_tag(name: str) -> str:
    p = Path(name)
    base, ext = p.stem, (p.suffix or ".srt")
    base = re.sub(r"([._\s-])(english|eng|en)[._\s-]hi(?=[._\s-]|$)", r"\1\2", base, flags=re.I)
    base = re.sub(rf"\s*[\[(]\s*{TAG}\s*[\])]", "", base, flags=re.I)
    base = re.sub(rf"([._\s-]){TAG}(?=([._\s-]|$))", r"\1", base, flags=re.I)
    base = re.sub(r"([._\s-])\1+", r"\1", base)
    base = re.sub(r"[._\s-]+$", "", base)
    return base + ext.lower()


# --------------------------------------------------------------------- translate
class Translator:
    URL = "https://translate.googleapis.com/translate_a/single"

    def __init__(self, delay: float, batch_chars: int):
        self.delay = delay
        self.batch_chars = batch_chars
        self.requests = 0
        self.cache: dict[str, str] = {}
        if CACHE_FILE.exists():
            try:
                self.cache = json.loads(CACHE_FILE.read_text("utf-8"))
            except Exception:
                self.cache = {}

    def save(self) -> None:
        CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        CACHE_FILE.write_text(json.dumps(self.cache, ensure_ascii=False), "utf-8")

    def _request(self, text: str) -> str:
        params = urllib.parse.urlencode({"client": "gtx", "sl": "en", "tl": "si", "dt": "t"})
        body = urllib.parse.urlencode({"q": text}).encode("utf-8")
        for attempt in range(6):
            try:
                req = urllib.request.Request(
                    f"{self.URL}?{params}", data=body,
                    headers={"User-Agent": "Mozilla/5.0", "Content-Type": "application/x-www-form-urlencoded;charset=utf-8"},
                )
                with urllib.request.urlopen(req, timeout=30) as r:
                    data = json.loads(r.read().decode("utf-8"))
                self.requests += 1
                time.sleep(self.delay + random.random() * 0.4)
                return "".join(seg[0] for seg in data[0] if seg and seg[0])
            except urllib.error.HTTPError as e:
                if e.code not in (429, 500, 502, 503, 504):
                    raise
                wait = min(120, 5 * 2 ** attempt)
                print(f"    rate limited ({e.code}), waiting {wait}s...", flush=True)
                time.sleep(wait)
            except (urllib.error.URLError, TimeoutError) as e:
                wait = min(60, 3 * 2 ** attempt)
                print(f"    network error ({e}), retrying in {wait}s...", flush=True)
                time.sleep(wait)
        raise RuntimeError("Google Translate keeps refusing requests - try again later")

    def _batch(self, texts: list[str]) -> list[str]:
        out = self._request("\n".join(texts)).split("\n")
        if len(out) == len(texts):
            return [o.strip() for o in out]
        if len(texts) == 1:
            return [" ".join(o.strip() for o in out)]
        mid = len(texts) // 2  # line count changed: split and retry smaller
        return self._batch(texts[:mid]) + self._batch(texts[mid:])

    def translate(self, texts: list[str], progress: str = "") -> list[str]:
        todo = [t for t in dict.fromkeys(texts) if t not in self.cache]
        batch: list[str] = []
        size = 0
        done = 0

        def flush():
            nonlocal batch, size, done
            if batch:
                for src, dst in zip(batch, self._batch(batch)):
                    self.cache[src] = dst
                done += len(batch)
                print(f"    {progress} translated {done}/{len(todo)} lines", flush=True)
                if self.requests % 10 == 0:
                    self.save()
                batch, size = [], 0

        for t in todo:
            if size + len(t) + 1 > self.batch_chars:
                flush()
            batch.append(t)
            size += len(t) + 1
        flush()
        self.save()
        return [self.cache.get(t, t) for t in texts]


# ----------------------------------------------------------------- post-process
ZWJ = "‍"
CONSONANT = "[ක-ෆ]"


def fix_zwj(s: str) -> str:
    """Google drops the zero-width joiner, so ප්‍ර / ක්‍ය render as broken 'ප්ර' / 'ක්ය' on many devices."""
    s = s.replace(ZWJ, "")
    # rakaransaya (ප්‍ර): always. Not after ර (ර්ර doesn't occur; ර් + C is a repaya).
    s = re.sub(rf"((?!ර){CONSONANT})්(?=ර)", rf"\1්{ZWJ}", s)
    # yansaya (ව්‍යා, විද්‍යා): only inside a word. A word-final "ත්ය" is the copula ending
    # ("ප්‍රමාණවත්ය") and must stay unjoined.
    return re.sub(rf"((?!ර){CONSONANT})්(?=ය[඀-෿])", rf"\1්{ZWJ}", s)


# Formal (written) -> spoken Sinhala, applied to whole words only.
COLLOQUIAL = {
    "ඔබ": "ඔයා", "ඔබට": "ඔයාට", "ඔබව": "ඔයාව", "ඔබේ": "ඔයාගේ", "ඔබගේ": "ඔයාගේ", "ඔබත්": "ඔයාත්",
    "ඔබෙන්": "ඔයාගෙන්", "ඔබ සමඟ": "ඔයා එක්ක",
    "ඔහු": "එයා", "ඔහුට": "එයාට", "ඔහුව": "එයාව", "ඔහුගේ": "එයාගේ", "ඔහුගෙන්": "එයාගෙන්",
    "ඇය": "එයා", "ඇයට": "එයාට", "ඇයව": "එයාව", "ඇයගේ": "එයාගේ", "ඇයගෙන්": "එයාගෙන්",
    "ඔවුන්": "එයාලා", "ඔවුන්ට": "එයාලට", "ඔවුන්ව": "එයාලව", "ඔවුන්ගේ": "එයාලගේ", "ඔවුන්ගෙන්": "එයාලගෙන්",
    "එය": "ඒක", "එයට": "ඒකට", "එයින්": "ඒකෙන්", "මෙය": "මේක", "මෙයට": "මේකට",
    "නොවේ": "නෙවෙයි", "නැත": "නෑ", "ඔව්": "ඔව්", "සමඟ": "එක්ක",
}
_COLLOQ_RE = re.compile(
    r"(?<![඀-෿‍])(" + "|".join(sorted(map(re.escape, COLLOQUIAL), key=len, reverse=True)) + r")(?![඀-෿‍])"
)


def colloquial(s: str) -> str:
    return _COLLOQ_RE.sub(lambda m: COLLOQUIAL[m.group(1)], s)


def looks_untranslated(text: str) -> bool:
    """English left in a cue. Short chants / names ('Hukkum!', 'Ved!') are fine to keep."""
    return not SINHALA.search(text) and len(re.findall(r"[A-Za-z]{2,}", text)) >= 4


def tidy(s: str) -> str:
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\s+([?!.,])", r"\1", s)
    s = re.sub(r"^-\s*", "- ", s)
    return s


def wrap(s: str, width: int = 42) -> list[str]:
    if len(s) <= width or " " not in s:
        return [s]
    mid = len(s) // 2
    spaces = [i for i, ch in enumerate(s) if ch == " "]
    cut = min(spaces, key=lambda i: abs(i - mid))
    return [s[:cut].strip(), s[cut + 1:].strip()]


def to_items(cue: Cue) -> list[str]:
    """Two-speaker cues ('- a' / '- b') stay as separate lines; others are joined into one sentence."""
    if len(cue.lines) > 1 and all(l.startswith("-") for l in cue.lines):
        return [l.lstrip("- ").strip() for l in cue.lines]
    return [" ".join(cue.lines)]


def translate_cues(cues: list[Cue], tr: Translator, label: str, spoken: bool = True) -> tuple[list[Cue], list[int]]:
    items = [to_items(c) for c in cues]
    flat = [t for group in items for t in group]
    translated = iter(tr.translate(flat, label))
    out: list[Cue] = []
    untranslated: list[int] = []
    for i, (c, group) in enumerate(zip(cues, items), 1):
        si = []
        for _ in group:
            s = fix_zwj(tidy(next(translated)))
            si.append(colloquial(s) if spoken else s)
        if len(group) > 1:
            lines = [f"- {s}" for s in si]
        else:
            lines = wrap(si[0])
        if looks_untranslated(" ".join(lines)):
            untranslated.append(i)
        out.append(Cue(c.start, c.end, lines))
    return out, untranslated


# ------------------------------------------------------------------------ files
IMG_EXT = {".jpg", ".jpeg", ".png", ".webp"}


def move_into(src: Path, dst_dir: Path) -> Path:
    """Move a file into dst_dir without overwriting anything there."""
    dst_dir.mkdir(parents=True, exist_ok=True)
    dst = dst_dir / src.name
    i = 2
    while dst.exists():
        dst = dst_dir / f"{src.stem} ({i}){src.suffix}"
        i += 1
    shutil.move(str(src), str(dst))
    return dst


def remove_empty_dirs(root: Path) -> None:
    for d in sorted((p for p in root.rglob("*") if p.is_dir()), key=lambda p: len(p.parts), reverse=True):
        if not any(d.iterdir()):
            d.rmdir()
    if root.is_dir() and not any(root.iterdir()):
        root.rmdir()


# --------------------------------------------------------------------------- log
# english\log.json - one compact line per title, read by /scan-skill to find missing / next episodes.
EP_RE = re.compile(r"S(\d{1,2})[ ._-]*E(\d{1,3})", re.I)


def episode_ranges(eps: set[tuple[int, int]]) -> str:
    """{(1,1),(1,2),(1,3),(1,5)} -> 'S01E01-E03,S01E05'"""
    out, items = [], sorted(eps)
    i = 0
    while i < len(items):
        s, start = items[i]
        end = start
        while i + 1 < len(items) and items[i + 1] == (s, end + 1):
            i += 1
            end += 1
        out.append(f"S{s:02d}E{start:02d}" + (f"-E{end:02d}" if end != start else ""))
        i += 1
    return ",".join(out)


def _subs(d: Path) -> list[Path]:
    return [p for p in d.glob("*") if p.is_file() and p.suffix.lower() in SUB_EXT] if d.is_dir() else []


def log_entry(name: str, eng: Path, new: Path, old: Path) -> dict | None:
    done_files = _subs(new / name / "subs") + _subs(old / name / "subs")
    done_names = {p.name.lower() for p in done_files}
    # pending = English files still in english\ with no Sinhala output yet (not converted / failed)
    failed_files = [
        p for p in ((eng / name).rglob("*") if (eng / name).is_dir() else [])
        if p.is_file() and p.suffix.lower() in SUB_EXT and strip_lang_tag(p.name).lower() not in done_names
    ]
    if not done_files and not failed_files:
        return None
    meta: dict = {}
    for d in (eng / name, new / name, old / name):
        f = d / "film.json"
        if f.is_file():
            try:
                meta = json.loads(f.read_text("utf-8-sig"))
                break
            except Exception:
                pass

    def eps(files):
        return {(int(m.group(1)), int(m.group(2))) for p in files if (m := EP_RE.search(p.name))}

    is_tv = meta.get("type") == "tv" or bool(eps(done_files + failed_files))
    e: dict = {"type": "tv" if is_tv else "movie"}
    if meta.get("imdbId"):
        e["imdb"] = meta["imdbId"]
    if meta.get("year"):
        e["year"] = meta["year"]
    if is_tv:
        if done_files:
            e["done"] = episode_ranges(eps(done_files))
        if failed_files:
            e["pending"] = episode_ranges(eps(failed_files))
    else:
        if done_files:
            e["done"] = ",".join(sorted(p.stem for p in done_files))
        if failed_files:
            e["pending"] = ",".join(sorted(p.stem for p in failed_files))
    # date = when the newest Sinhala file was converted (or the newest waiting file was downloaded)
    newest = max(p.stat().st_mtime for p in (done_files or failed_files))
    e["date"] = time.strftime("%Y-%m-%d", time.localtime(newest))
    return e


def update_log(eng: Path, new: Path, old: Path, names: set[str] | None = None) -> Path:
    """Refresh english\\log.json for `names` (default: every folder in english, new and old)."""
    path = eng / "log.json"
    today = time.strftime("%Y-%m-%d")
    log = {"updated": today, "titles": {}}
    if path.is_file():
        try:
            log = json.loads(path.read_text("utf-8-sig"))
        except Exception:
            pass
    titles: dict = log.get("titles", {})
    if names is None:
        names = {p.name for root in (eng, new, old) if root.is_dir() for p in root.iterdir() if p.is_dir()}
        names |= set(titles)
    for name in names:
        e = log_entry(name, eng, new, old)
        if e is None:
            titles.pop(name, None)
        else:
            titles[name] = e
    # Compact: one line per title, newest first
    order = sorted(titles, key=lambda n: (titles[n].get("date", ""), n), reverse=True)
    lines = [f"  {json.dumps(n, ensure_ascii=False)}: {json.dumps(titles[n], ensure_ascii=False, separators=(',', ':'))}" for n in order]
    eng.mkdir(parents=True, exist_ok=True)
    path.write_text('{\n"updated": "' + today + '",\n"titles": {\n' + ",\n".join(lines) + "\n}\n}\n", "utf-8")
    return path


def scan(a, tr: "Translator", results: list[dict]) -> int:
    """english\\<Folder>\\*.srt -> new\\<Folder>\\subs\\. Converted sources move to the archive folder;
    the folder's poster / film.json move to new\\<Folder>\\ when it is a new title."""
    eng, new, old, archive = Path(a.english), Path(a.new), Path(a.old), Path(a.archive)
    if not eng.is_dir():
        print(f"English folder not found: {eng}")
        return 1
    failed = translated = 0
    touched: set[str] = set()
    for folder in sorted(p for p in eng.iterdir() if p.is_dir()):
        print(f"\n■ {folder.name}")
        touched.add(folder.name)
        done_any = False
        for src in sorted(p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in SUB_EXT):
            name = strip_lang_tag(src.name)
            dst = new / folder.name / "subs" / name
            done_old = old / folder.name / "subs" / name
            r: dict = {"folder": folder.name, "file": src.name}
            if not a.force and (dst.exists() or done_old.exists()):
                r.update(status="already translated", out=str(dst if dst.exists() else done_old))
                print(f"  - {src.name}: already translated")
            else:
                print(f"▶ {src.name}")
                try:
                    r.update(convert(src, dst, tr, not a.no_clean, not a.formal), status="translated")
                    translated += 1
                    print(f"  ✓ {r['cues']} cues → {dst}  (untranslated: {r['untranslated']})")
                except Exception as e:  # keep going with the other files
                    failed += 1
                    r.update(status="failed", error=str(e))
                    print(f"  ✗ {e}")
                    results.append(r)
                    continue
            done_any = True
            if not a.keep_source:
                r["archived"] = str(move_into(src, archive / folder.name / src.parent.relative_to(folder)))
            results.append(r)

        # poster / film.json saved by /scan-skill
        meta = [p for p in folder.iterdir() if p.is_file() and (p.name.lower() == "film.json" or p.suffix.lower() in IMG_EXT)]
        if meta and done_any and not a.keep_source:
            new_title = not (old / folder.name).is_dir() and (new / folder.name).is_dir()
            for m in meta:
                if new_title and not (new / folder.name / m.name).exists():
                    move_into(m, new / folder.name)
                    print(f"  → {m.name} moved to {new / folder.name}")
                else:
                    move_into(m, archive / folder.name)
        if not a.keep_source:
            remove_empty_dirs(folder)
    tr.save()
    log = update_log(eng, new, old, touched)
    print(f"\nLog updated: {log}")
    print(f"Done: {translated} translated, {failed} failed, {tr.requests} requests.")
    print("SUMMARY " + json.dumps(results, ensure_ascii=False))
    return 1 if failed else 0


# ------------------------------------------------------------------------ main
def convert(src: Path, dst: Path, tr: Translator, do_clean: bool, spoken: bool = True) -> dict:
    cues = parse_srt(decode(src.read_bytes()))
    if not cues:
        raise ValueError("no subtitle cues found - is this an SRT file?")
    stats = {"input": len(cues)}
    if do_clean:
        cues, stats = clean_cues(cues)
    si, untranslated = translate_cues(cues, tr, src.name[:40], spoken)
    # verify: same cues, same timestamps
    assert len(si) == len(cues) and all(a.start == b.start and a.end == b.end for a, b in zip(si, cues)), "timing mismatch"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(format_srt(si), "utf-8")
    return {"file": src.name, "out": str(dst), "cues": len(si), "removed": stats.get("input", 0) - len(si),
            "untranslated": len(untranslated), "untranslated_cues": untranslated[:20]}


def main() -> int:
    ap = argparse.ArgumentParser(description="Translate English SRT subtitles to Sinhala (Google Translate).")
    ap.add_argument("input", nargs="?", help="English .srt file")
    ap.add_argument("-o", "--output", help="output .srt (default: same folder, language tag removed, .si suffix avoided)")
    ap.add_argument("--scan", action="store_true", help="translate everything in --english into --new")
    ap.add_argument("--english", default=r"C:\Users\PC\Documents\english")
    ap.add_argument("--new", default=r"C:\Users\PC\Documents\new")
    ap.add_argument("--old", default=r"C:\Users\PC\Documents\old")
    ap.add_argument("--archive", default=r"C:\Users\PC\Documents\english-done",
                    help="--scan: converted English files are moved here (so they are never converted twice)")
    ap.add_argument("--keep-source", action="store_true", help="--scan: leave English files in place")
    ap.add_argument("--log-only", action="store_true",
                    help="rebuild english\\log.json from the english, new and old folders (no translation)")
    ap.add_argument("--no-clean", action="store_true")
    ap.add_argument("--formal", action="store_true", help="keep Google's formal Sinhala (no ඔබ->ඔයා etc.)")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--batch-chars", type=int, default=3500)
    ap.add_argument("--delay", type=float, default=0.8)
    a = ap.parse_args()

    if a.log_only:
        p = update_log(Path(a.english), Path(a.new), Path(a.old))
        print(p.read_text("utf-8"))
        return 0

    tr = Translator(a.delay, a.batch_chars)
    results: list[dict] = []

    if a.scan:
        return scan(a, tr, results)

    # single file
    if not a.input:
        ap.print_help()
        return 1
    src = Path(a.input)
    dst = Path(a.output) if a.output else src.with_name(strip_lang_tag(src.name))
    if dst.resolve() == src.resolve():
        dst = src.with_name(src.stem + ".si" + src.suffix)
    if dst.exists() and not a.force:
        print(f"Output exists (use --force): {dst}")
        return 1
    jobs: list[tuple[Path, Path]] = [(src, dst)]

    print(f"{len(jobs)} file(s) to translate")
    failed = 0
    for src, dst in jobs:
        print(f"▶ {src}")
        try:
            r = convert(src, dst, tr, not a.no_clean, not a.formal)
            r["status"] = "translated"
            print(f"  ✓ {r['cues']} cues → {dst}  (untranslated: {r['untranslated']})")
        except Exception as e:  # keep going with the other files
            failed += 1
            r = {"file": src.name, "status": "failed", "error": str(e)}
            print(f"  ✗ {e}")
        results.append(r)
    tr.save()
    print(f"\nDone: {len(jobs) - failed} translated, {failed} failed, {tr.requests} requests.")
    print("SUMMARY " + json.dumps(results, ensure_ascii=False))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
