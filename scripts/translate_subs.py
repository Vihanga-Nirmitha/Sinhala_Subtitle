#!/usr/bin/env python3
"""
Translate English .srt subtitles into Sinhala, keeping every timestamp exactly as it is.

Engines (tried in order per line, default "nllb,google"):
  nllb    Meta NLLB-200 running locally with CTranslate2 (free, offline, no limits).
          Model: D:\\nllb\\nllb-600M-subs-int8, NLLB-600M fine-tuned on the translator agent's spoken Sinhala
          (scripts/modal_finetune.py; ~1.8 lines/s). Meta's originals: nllb-1.3B-int8, nllb-600M-int8.
          Setup: python -m pip install ctranslate2 sentencepiece
          Lines are split into sentences first (NLLB drops the 2nd sentence otherwise).
  modal   The same NLLB model on Modal.com cloud machines (scripts/modal_nllb.py; CPU, or GPU with NLLB_MODAL_GPU).
          Use "--engine modal,nllb": if Modal is unavailable the local nllb engine takes over.
  claude  Claude, through the "translator" Claude Code agent (.claude/agents/translator.md): best quality,
          paid for by the Claude subscription, no API key. The script can't call Claude itself, so it runs
          in three steps: "--engine claude" collects the lines still to do (the file waits in english\\),
          the agent translates them (scripts/claude_batches.py export / import), then "--engine claude"
          again builds the files from the cache. Use it on its own, not mixed with other engines.
  google  Free Google Translate endpoint (fast; blocks the connection after big batches).
  NOTE: NLLB-200 weights are licensed CC-BY-NC 4.0 (non-commercial use).

Usage
  # one file
  python scripts/translate_subs.py "C:\\path\\Movie.2024.1080p.English.srt"
  python scripts/translate_subs.py in.srt -o out.srt

  # every English file waiting in Documents\\subtitle\\english\\<Folder>\\ -> Documents\\subtitle\\new\\<Folder>\\subs\\
  python scripts/translate_subs.py --scan

Options
  --scan               batch mode (see folders below)
  --english DIR        default C:\\Users\\PC\\Documents\\subtitle\\english
  --new DIR            default C:\\Users\\PC\\Documents\\subtitle\\new
  --old DIR            default C:\\Users\\PC\\Documents\\subtitle\\old (files already there are skipped)
  --archive DIR        default C:\\Users\\PC\\Documents\\subtitle\\english-done: after a successful conversion the
                       English file is moved here, so english\\ only holds work still to do.
                       A new title's poster / film.json move from english\\<Folder>\\ to new\\<Folder>\\.
  --keep-source        leave the English files where they are
  --log-only           only rebuild english\\log.json (one line per title: type, imdb, year,
                       done / failed episodes or releases, date) - read by /scan-skill
  --no-clean           don't strip non-dialogue (input is already clean)
  --force              overwrite an existing output file
  --engine LIST        engine priority, e.g. nllb,google (default) / modal,nllb / claude / google
  --nllb-model DIR     NLLB CTranslate2 model folder
  --nllb-beam N        1 fastest ... 4 best (default 2)
  --nllb-threads N     CPU threads (default all)
  --batch-chars N      google: characters per request (default 3500)
  --delay SECONDS      google: pause between requests (default 0.8)

What it does
  1. Reads the file (UTF-8 / UTF-16 / Windows-1252).
  2. Removes everything that is not dialogue: ads and site credits, <i>/<font> tags, {\\an8} codes,
     [MUSIC], (SIGHS), NAME: speaker labels, song lyrics. Empty cues are dropped, the rest renumbered.
  3. Translates the text in batches (cached in scripts/.cache so re-runs are fast and free).
     A sentence spread over several cues ("I'll catch" / "you later.") is translated as one sentence,
     so idioms keep their meaning, then split back over the same cues at natural pauses.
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
CACHE_FILE = ROOT / ".cache" / "translate-cache-en-si.json"  # google
CLAUDE_CACHE = ROOT / ".cache" / "translate-cache-claude.json"  # English line -> Sinhala, filled by claude_batches.py import
CLAUDE_PENDING = ROOT / ".cache" / "claude-pending.json"  # lines still to translate, read by claude_batches.py export
DEFAULT_NLLB_MODEL = r"D:\nllb\nllb-600M-subs-int8"  # fine-tuned 600M; originals: nllb-1.3B-int8, nllb-600M-int8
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
    # Invisible text-direction marks (Disney+ files start every line with one) hide "(sound)" cues and "NAME:" labels.
    text = re.sub("[\u200e\u200f\u202a-\u202e\u2066-\u2069]", "", text)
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
        r"synced by", r"sync by", r"resync", r"corrected by", r"sync(ed|hronized)? (corrections?|fix)",
        r"corrections? by", r"(re-?)?timed by", r"timing by",
        r"episode (title|name)\s*:", r"aired on\s*:", r"original air ?date",  # on-screen episode cards
        r"\bplaying\s*(\.\.\.|…)\s*$",  # '"Que Sera, Sera" playing...' song notes r"ripped by", r"encoded by", r"translated by",
        r"captioning", r"captions? by", r"advertise your product", r"support us and become vip",
        r"remove all ads", r"@\w{3,}",
    ]),
    re.I,
)


# Sound cues written in capitals without brackets ("DOOR CLOSES", "PHONE RINGS", "VAN DOOR CLOSES,"):
# a whole line of capitals, no sentence-ending punctuation, and at least one sound / action word.
# Without that word it stays: capitals are also on-screen text that needs translating (signs, name
# cards, episode titles, "THANK YOU") and shouted dialogue. Only used when most of the file is in
# mixed case (in an all-caps file every line looks like this).
_BARE_CAPS = re.compile(r"-?\s*[A-Z][A-Z0-9 ,'’&-]*[A-Z0-9,]")
_SOUND_WORDS = frozenset("""
    ALARM APPLAUSE APPROACHES APPROACHING BARKING BARKS BEEP BEEPING BEEPS BLIPS BREATHES BREATHING
    BUZZES BUZZING CHAINSAW CHATTER CHATTERING CHEERING CHIMES CHIMING CHIRPING CHIRPS CHOKES CHOKING
    CHUCKLES CHUCKLING CLATTERS CLEARS CLICKING CLICKS CLOSES CLUNKS COUGHING COUGHS CRASHES CREAKING
    CREAKS CRIES CROAKILY CRYING DING DINGS DISTANTLY DOORBELL EXHALES EXPLOSION GASPING GASPS GIGGLES
    GIGGLING GROANING GROANS GROWLING GROWLS GRUNTING GRUNTS GULPS GUNFIRE GUNSHOT GUNSHOTS HEAVILY
    HELICOPTER HISSES HONKING HONKS HOWLS HUMMING HUMS INHALES KNOCK KNOCKING KNOCKS LAUGHING LAUGHS
    LAUGHTER MEOWING MEOWS MOOS MUMBLES MUMBLING MUTTERING MUTTERS OVERHEAD PANTING PANTS PIPS
    REVS RINGING RINGS RUMBLES RUMBLING RUSTLING SCOFFS SCREAMING SCREAMS SCREECHES SHAKILY SHATTERS SHOUTING SHOUTS
    SIGHING SIGHS SIREN SIRENS SLAMMING SLAMS SLURPS SMACKS SNARLS SNIFFING SNIFFLES SNIFFS SNORES
    SNORING SOBBING SOBS SPEAKS SPLASHING OPENS SQUEAKS STAMMERS STATIC STIRS STUTTERS SWALLOWS THUD THUDS
    THUNDER TICKING TONE CONTINUES TINKLING VIBRATES VIBRATING WAILING WAILS WHINES WHINING WHIRRING WHIRRS WHISPERING
    WHISPERS WHISTLES WHISTLING WHOOPS YAWNS YELLING YELLS
""".split())
_SOUND_PHRASES = ("ENGINE STARTS", "OVER PHONE", "WATER RUNNING", "CHILDREN PLAYING", "MUSIC PLAYING", "PULLS AWAY")


def is_bare_caps_cue(line: str) -> bool:
    s = line.strip()
    if not _BARE_CAPS.fullmatch(s):
        return False
    words = re.split(r"[ ,]+", s.lstrip("- ").strip(" ,"))
    return bool(_SOUND_WORDS.intersection(words)) or any(p in " ".join(words) for p in _SOUND_PHRASES)


def clean_line(line: str, bare_caps: bool = False) -> str:
    if bare_caps and is_bare_caps_cue(re.sub(r"<[^>]+>|\{[^}]*\}", "", line)):
        return ""
    s = re.sub(r"\{[^}]*\}", "", line)  # {\an8}
    s = re.sub(r"<[^>]+>", "", s)  # <i> <font>
    s = re.sub(r"\b[0-9C]X(?:BET)?\b", "", s)  # betting-site watermark burnt into theatre-copy OCR ("1XBET")
    s = re.sub(r"\[[^\]]*\]", "", s)  # [music]
    s = re.sub(r"\([A-Z0-9 ,.'!?-]+\)", "", s)  # (LAUGHS)
    s = re.sub(r"\(\s*[A-Z][A-Z0-9 ,.'!?-]+$", "", s)  # "(ROCK MUSIC PLAYING" split over two lines
    s = re.sub(r"^\s*[A-Z][A-Z0-9 ,.'!?-]+\)", "", s)  # ... and its closing "LOUDLY)"
    s = re.sub(r"^\s*(-?)\s*[A-Z][A-Z0-9 .'&-]{1,30}:\s*", lambda m: "- " if m.group(1) else "", s)  # JOHN:
    s = re.sub(r"^\s*:\s*", "", s)  # ": text" left over from a "[Name]: text" label
    if re.fullmatch(r"\s*\(.*\)\s*", s):
        s = ""
    if re.search(r"[♪♫#]", s):
        s = ""  # lyrics / music
    s = re.sub(r"\s+", " ", s).strip()
    return "" if s == "-" else s


_LABEL = re.compile(r"\[[^\]\n]{1,40}\]\s*:\s*")


def split_speakers(line: str) -> str:
    """SDH speaker labels: "[Munna]: Ajju. [Ajju]: Yes?" -> "- Ajju.\\n- Yes?" (two speakers), and
    "[Munna]: Ajju." -> "Ajju.". Removing the brackets alone lost the 2nd speaker (audit D16)."""
    if not _LABEL.search(line):
        return line
    parts = [p.strip() for p in _LABEL.split(line) if p.strip()]
    if len(_LABEL.findall(line)) >= 2 and len(parts) >= 2:
        return "\n".join("- " + p for p in parts)
    return " ".join(parts)


def clean_cues(cues: list[Cue]) -> tuple[list[Cue], dict]:
    stats = {"input": len(cues), "ads": 0, "empty": 0}
    out: list[Cue] = []
    # Bare capital sound cues are only removed when most lines with letters have lowercase in them.
    texts = [re.sub(r"<[^>]+>|\{[^}]*\}", "", l) for c in cues for l in c.lines]
    with_letters = [t for t in texts if re.search(r"[A-Za-z]", t)]
    bare_caps = bool(with_letters) and sum(bool(re.search(r"[a-z]", t)) for t in with_letters) / len(with_letters) >= 0.7
    for c in cues:
        # Tags stripped first: "<font>Sync corrections</font> by <font>name</font>" must still match.
        if AD.search(re.sub(r"<[^>]+>|\{[^}]*\}", "", " ".join(c.lines))):
            stats["ads"] += 1
            continue
        joined = "\n".join(split_speakers(l) for l in c.lines)
        joined = re.sub(r"\[[^\]]*\]", "", joined)  # brackets spanning lines
        joined = re.sub(r"(?m)\[[^\]\n]*$", "", joined)  # unclosed "[music"
        joined = re.sub(r"(?m)^[^\[\n]*\]", "", joined)  # orphan "continues]"
        lines = [l for l in (clean_line(x, bare_caps) for x in joined.split("\n")) if l]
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
class EngineUnavailable(Exception):
    """The engine can't run on this machine (package or model missing) - try the next one."""


def _load_cache(path: Path) -> dict[str, str]:
    if path.exists():
        try:
            return json.loads(path.read_text("utf-8"))
        except Exception:
            pass
    return {}


def _save_cache(path: Path, cache: dict[str, str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(cache, ensure_ascii=False), "utf-8")
    tmp.replace(path)


class NLLBTranslator:
    """Meta NLLB-200 running locally with CTranslate2 (int8, CPU). Free, offline, no rate limits."""

    name = "nllb"

    def __init__(self, model_dir: str, beam: int = 2, threads: int = 0, batch: int = 16):
        self.dir = Path(model_dir)
        self.beam, self.threads, self.batch = beam, threads, batch
        self.cache_file = ROOT / ".cache" / f"translate-cache-nllb-{self.dir.name}.json"
        stored = _load_cache(self.cache_file)
        self.cache: dict[str, str] = stored.get("lines", {})  # whole subtitle line -> Sinhala
        self.seg_cache: dict[str, str] = stored.get("sentences", {})  # single sentence -> Sinhala
        self._tr = None
        self._sp = None

    def _load(self) -> None:
        if self._tr is not None:
            return
        try:
            import ctranslate2
            import sentencepiece as spm
        except ImportError:
            raise EngineUnavailable("packages missing: python -m pip install ctranslate2 sentencepiece")
        if not (self.dir / "model.bin").is_file():
            raise EngineUnavailable(f"NLLB model not found in {self.dir}")
        sp_file = next(iter(sorted(self.dir.glob("*.model"))), None)
        if sp_file is None:
            raise EngineUnavailable(f"sentencepiece .model file missing in {self.dir}")
        self._sp = spm.SentencePieceProcessor(model_file=str(sp_file))
        import os
        threads = self.threads or os.cpu_count() or 4
        print(f"    loading NLLB model {self.dir.name} ({threads} threads)...", flush=True)
        self._tr = ctranslate2.Translator(str(self.dir), device="cpu", compute_type="int8", intra_threads=threads)

    # NLLB is trained on single sentences and silently drops the 2nd sentence of a line
    # ("He's not breathing. Go get that doctor." -> only the first part), so translate each
    # sentence / speaker part separately and join them again.
    _SPLIT = re.compile(r"(?<=[.!?…])\s+(?=[\"'¿¡(\[-]?[A-Z0-9])|\s+(?=-\s)")
    _ABBR = re.compile(r"(?i)(?:^|\s)(mr|mrs|ms|dr|st|jr|sr|prof|mt|vs|lt|sgt|capt|gen|col)\.$")

    @classmethod
    def split(cls, text: str) -> list[tuple[str, str]]:
        """-> [(prefix, sentence)]; prefix is '- ' for a speaker dash, kept out of the translation."""
        pieces: list[str] = []
        for p in cls._SPLIT.split(text):
            p = (p or "").strip()
            if not p:
                continue
            if pieces and cls._ABBR.search(pieces[-1]):  # "Mr." / "Dr." isn't a sentence end
                pieces[-1] += " " + p
            else:
                pieces.append(p)
        out = []
        for p in pieces:
            dash = p.startswith("-")
            body = p.lstrip("-").strip() or p
            out.append(("- " if dash else "", body))
        return out or [("", text)]

    def translate(self, texts: list[str], progress: str = "") -> dict[str, str]:
        parts = {t: self.split(t) for t in dict.fromkeys(texts)}
        # Sentences in SHORT_LINES never go to the model (it pads them: "Yes." -> "Yes, I know.").
        todo = []
        for t, ps in parts.items():
            missing = [s for _, s in ps if short_line(s) is None and s not in self.seg_cache]
            if missing and t not in self.cache:
                todo += missing
        self._translate_segments(todo, progress)
        out: dict[str, str] = {}
        for t, ps in parts.items():
            if all(short_line(s) is not None or s in self.seg_cache for _, s in ps):
                # Rebuilt from the sentences every time, so post-processing changes reach cached lines too.
                # The speaker dash comes from the English (pre): drop any dash the model added (D12).
                out[t] = " ".join(pre + (short_line(s) or re.sub(r"^[-–—]+\s*", "", self.seg_cache[s]))
                                  for pre, s in ps).strip()
                self.cache[t] = out[t]
            else:  # an old cached line whose sentences weren't stored: keep it
                out[t] = self.cache[t]
        if todo:
            self.save()
        return {t: out[t] for t in texts}

    def _translate_segments(self, segments: list[str], progress: str) -> None:
        todo = [s for s in dict.fromkeys(segments) if s not in self.seg_cache]
        if todo:
            self._load()
            order = sorted(todo, key=len)  # similar lengths per batch = faster
            started, done = time.time(), 0
            for i in range(0, len(order), self.batch):
                chunk = order[i:i + self.batch]
                source = [["eng_Latn"] + self._sp.encode(t, out_type=str) + ["</s>"] for t in chunk]
                results = self._tr.translate_batch(
                    source, target_prefix=[["sin_Sinh"]] * len(chunk), beam_size=self.beam,
                    max_decoding_length=256, repetition_penalty=1.1,
                )
                for t, r in zip(chunk, results):
                    tokens = r.hypotheses[0]
                    if tokens and tokens[0] == "sin_Sinh":
                        tokens = tokens[1:]
                    self.seg_cache[t] = self._sp.decode(tokens).strip()
                done += len(chunk)
                rate = done / max(time.time() - started, 1e-6)
                eta = (len(order) - done) / rate if rate else 0
                print(f"    {progress} [nllb] {done}/{len(order)} sentences ({rate:.1f}/s, ~{eta / 60:.0f} min left)", flush=True)
                if (i // self.batch) % 10 == 9:
                    self.save()
            self.save()

    def save(self) -> None:
        if self.cache or self.seg_cache:  # don't create cache files for a model that never ran
            _save_cache(self.cache_file, {"lines": self.cache, "sentences": self.seg_cache})


class ModalNLLBTranslator(NLLBTranslator):
    """The same NLLB model and settings, run on Modal.com (scripts/modal_nllb.py).

    Upload the model once: python scripts/modal_nllb.py upload-model D:\\nllb\\nllb-1.3B-int8
    Raises EngineUnavailable / errors when Modal can't be used, so the local "nllb" engine
    (listed after it) translates the rest."""

    name = "modal"
    CHUNK = 1024  # sentences per cloud call (one progress line each)

    def __init__(self, model_dir: str, beam: int = 2):
        super().__init__(model_dir, beam)
        # Its own cache file: both engines may run in one conversion, and must not overwrite each other.
        self.cache_file = ROOT / ".cache" / f"translate-cache-modal-{self.dir.name}.json"
        stored = _load_cache(self.cache_file)
        self.cache, self.seg_cache = stored.get("lines", {}), stored.get("sentences", {})
        self._remote = None
        self._run = None
        self._failed = ""

    def _load(self) -> None:
        if self._remote is not None:
            return
        try:
            import importlib.util
            spec = importlib.util.spec_from_file_location("modal_nllb", Path(__file__).with_name("modal_nllb.py"))
            mod = importlib.util.module_from_spec(spec)
            sys.modules["modal_nllb"] = mod
            spec.loader.exec_module(mod)
        except ImportError:
            raise EngineUnavailable("package missing: python -m pip install modal")
        import os
        if not (Path.home() / ".modal.toml").exists() and not os.environ.get("MODAL_TOKEN_ID"):
            raise EngineUnavailable("not logged in to Modal (python -m modal token new)")
        print(f"    starting Modal ({mod.GPU or str(mod.CPU_CORES) + ' CPU cores'}) with model {self.dir.name}...", flush=True)
        self._run = mod.app.run()
        self._run.__enter__()
        self._remote = mod.NLLB(model=self.dir.name)

    def _translate_segments(self, segments: list[str], progress: str) -> None:
        todo = [s for s in dict.fromkeys(segments) if s not in self.seg_cache]
        if not todo:
            return
        if self._failed:  # don't retry the cloud for every file once it failed in this run
            raise EngineUnavailable(f"Modal failed earlier in this run ({self._failed})")
        try:
            self._load()
            order = sorted(todo, key=len)
            started, done = time.time(), 0
            for i in range(0, len(order), self.CHUNK):
                chunk = order[i:i + self.CHUNK]
                for t, si in zip(chunk, self._remote.translate.remote(chunk, beam=self.beam)):
                    self.seg_cache[t] = si
                done += len(chunk)
                rate = done / max(time.time() - started, 1e-6)
                eta = (len(order) - done) / rate if rate else 0
                print(f"    {progress} [modal] {done}/{len(order)} sentences ({rate:.1f}/s, ~{eta / 60:.0f} min left)", flush=True)
                self.save()
        except Exception as e:
            self._failed = str(e)[:200] or type(e).__name__
            self.save()
            self.close()
            raise

    def close(self) -> None:
        if self._run is not None:
            try:
                self._run.__exit__(None, None, None)
            except Exception:
                pass
            finally:
                self._run, self._remote = None, None


class ClaudeTranslator:
    """Lines translated by the "translator" Claude Code agent, read from its cache.

    Missing lines are written to CLAUDE_PENDING (per file, in subtitle order, so the agent sees the
    dialogue in context) and the file fails, staying in english\\ until the agent has translated them.
    Whole cues only: Claude reads the lines in order, so sentences split over cues need no joined copy
    (that would double the cost).
    """

    name = "claude"
    joins = False

    def __init__(self):
        self.cache: dict[str, str] = _load_cache(CLAUDE_CACHE)
        self.pending: dict[str, list[str]] = {}

    def translate(self, texts: list[str], progress: str = "") -> dict[str, str]:
        missing = [t for t in dict.fromkeys(texts) if t not in self.cache]
        if missing:
            self.pending.setdefault(progress or "subtitle", []).extend(missing)
            raise EngineUnavailable(f"{len(missing)} line(s) waiting for the translator agent "
                                    "(python scripts/claude_batches.py export)")
        return {t: self.cache[t] for t in texts}

    def save(self) -> None:
        if self.pending:
            _save_cache(CLAUDE_PENDING, self.pending)
        elif CLAUDE_PENDING.exists():
            CLAUDE_PENDING.unlink()


def _usable(src: str, out: str | None) -> bool:
    """Engine output we accept: non-empty and actually Sinhala (or the source had no real words)."""
    if not out or not out.strip():
        return False
    return bool(SINHALA.search(out)) or len(re.findall(r"[A-Za-z]{2,}", src)) < 4


class Translator:
    """Tries engines in order (default: NLLB first, then Google) per line; caches each engine."""

    def __init__(self, engines: list):
        self.engines = engines
        self.used: dict[str, int] = {}

    @property
    def joins(self) -> bool:
        """False when an engine translates cue by cue only (claude)."""
        return all(getattr(e, "joins", True) for e in self.engines)

    @property
    def requests(self) -> int:
        return sum(getattr(e, "requests", 0) for e in self.engines)

    def save(self) -> None:
        for e in self.engines:
            e.save()

    def close(self) -> None:
        """Stops cloud engines (the Modal machine shuts down)."""
        for e in self.engines:
            if hasattr(e, "close"):
                e.close()

    def translate(self, texts: list[str], progress: str = "") -> list[str]:
        result: dict[str, str] = {}
        fallback: dict[str, str] = {}
        remaining = list(dict.fromkeys(texts))
        errors = []
        for engine in self.engines:
            if not remaining:
                break
            try:
                out = engine.translate(remaining, progress)
            except EngineUnavailable as e:
                errors.append(f"{engine.name}: {e}")
                print(f"    {engine.name} not available ({e}) - using the next engine", flush=True)
                continue
            except Exception as e:  # rate limits, network errors, model errors: try the next engine
                errors.append(f"{engine.name}: {e}")
                print(f"    {engine.name} failed ({e}) - using the next engine", flush=True)
                continue
            for t in remaining:
                o = out.get(t)
                if _usable(t, o):
                    result[t] = o
                    self.used[engine.name] = self.used.get(engine.name, 0) + 1
                elif o and t not in fallback:
                    fallback[t] = o
            remaining = [t for t in remaining if t not in result]
        for t in remaining:  # nothing better: keep what an engine gave (e.g. a name it left in English)
            if t in fallback:
                result[t] = fallback[t]
        missing = [t for t in dict.fromkeys(texts) if t not in result]
        if missing:
            raise RuntimeError(f"no engine could translate {len(missing)} line(s): " + "; ".join(errors or ["unknown error"]))
        return [result[t] for t in texts]


class GoogleTranslator:
    """Free Google Translate endpoint. Fast, but blocks the connection after large batches."""

    name = "google"
    URL = "https://translate.googleapis.com/translate_a/single"

    def __init__(self, delay: float, batch_chars: int):
        self.delay = delay
        self.batch_chars = batch_chars
        self.requests = 0
        self.cache: dict[str, str] = _load_cache(CACHE_FILE)

    def save(self) -> None:
        _save_cache(CACHE_FILE, self.cache)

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

    def translate(self, texts: list[str], progress: str = "") -> dict[str, str]:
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
                print(f"    {progress} [google] translated {done}/{len(todo)} lines", flush=True)
                if self.requests % 10 == 0:
                    self.save()
                batch, size = [], 0

        try:
            for t in todo:
                if size + len(t) + 1 > self.batch_chars:
                    flush()
                batch.append(t)
                size += len(t) + 1
            flush()
        finally:
            self.save()  # keep whatever was finished, even when Google starts refusing
        return {t: self.cache[t] for t in texts if t in self.cache}


# ----------------------------------------------------------------- post-process
ZWJ = "‍"
CONSONANT = "[ක-ෆ]"


# NLLB writes many conjuncts with a space instead of a ZWJ: "සාමාන් ය", "රාත් රියක්", "ක් රියාත්මක"
# (~1,500 cues in the Dec 2026 audit, nllb-defects/sinhala-defects.md D3). Not every "...් ය/ර..." is
# broken: "දැන් යන්න", "මෙහෙන් යමු", "කලින් රෑ" are two real words. A split is rejoined when
#  - the left part is one letter ("ක්", "ට්", "ව්"): never a word on its own;
#  - the left part is a stem that isn't a word without its ය / ර (SPLIT_STEMS); or
#  - the right part is only a word ending ("ය", "රය", "රියක්"...), never a word on its own (SPLIT_TAIL).
SPLIT_STEMS = {
    "සාමාන්", "රාත්", "චිත්", "ඊර්ෂ්", "උපක්", "අනුක්", "ආක්", "ශල්", "නීත්", "ජාත්", "සත්", "මනුෂ්",
    "මිත්", "මාත්", "ශුන්", "නාට්", "වික්", "මන්ත්", "යන්ත්", "තන්ත්", "ස්ත්", "ක්ෂේත්", "අයිස්ක්",
    "ප්\u200dරතික්", "ඉන්ද්", "වෛද්", "විද්", "අවශ්", "මූල්", "සෞඛ්", "ආරෝග්", "භාග්", "වාක්", "ධෛර්",
    "ද්\u200dරව්", "මත්ද්\u200dරව්", "වාණිජ්", "නිත්", "අත්\u200dයවශ්", "යාත්", "පුත්", "මංගල්", "අනන්",
    "දිව්", "ශිෂ්", "ප්\u200dරතිව්", "ඉලෙක්ට්", "ශුක්", "අක්",
}
_STEMS = {x.replace(ZWJ, "") for x in SPLIT_STEMS}
_LONG_STEMS = tuple(x for x in _STEMS if len(x) >= 5)  # also at a word's end: "අසාමාන්" ends in "සාමාන්"
SPLIT_TAIL = re.compile(
    r"(?:ය|යේ|යෙන්|යයෙන්|යක්|යකට|යකින්|යකි|ර|රය|රයේ|රයක්|රයට|රයෙන්|රී|රියක්|රියේ|රියට|රියෙන්|රියේදී)$"
)
_SPLIT = re.compile(r"(?<![\w\u0D80-\u0DFF\u200d])([\u0D80-\u0DFF\u200d]+\u0DCA) +(?=([\u0DBA\u0DBB][\u0D80-\u0DFF\u200d]*))")


def _rejoin(m: re.Match) -> str:
    left, right = m.group(1), m.group(2)
    bare = left.replace(ZWJ, "")
    if re.fullmatch(f"{CONSONANT}\u0DCA", left) or bare in _STEMS or bare.endswith(_LONG_STEMS) \
            or SPLIT_TAIL.fullmatch(right):
        return left + ZWJ  # ZWJ: it is a conjunct for sure (also word-final: "සාමාන්‍ය")
    return m.group(0)


def fix_zwj(s: str) -> str:
    """Google drops the zero-width joiner, so ප්‍ර / ක්‍ය render as broken 'ප්ර' / 'ක්ය' on many devices."""
    s = s.replace(ZWJ, "")
    s = re.sub(r"(?<=[ක-ෆ])\s+\u0DCA", "\u0DCA", s)  # "වික ් රන්ට්": a space before the hal sign
    # NLLB sometimes splits a conjunct with a space ("ධ් රැවය" for ධ්‍රැවය). After these consonants
    # practically no Sinhala word ends, so always rejoin; after the others (ත් / න් / ක් ...) see _rejoin.
    s = re.sub(r"([පධබදශගඩභඛඵෆ])\u0DCA\s+(?=[\u0DBA\u0DBB])", "\\1\u0DCA", s)
    s = _SPLIT.sub(_rejoin, s)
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
    # forms with a suffix (audit D6: "ඔහුත් එක්ක", "ඇයත් එක්ක" were left formal)
    "ඔහුත්": "එයත්", "ඇයත්": "එයත්", "ඔහුටත්": "එයාටත්", "ඇයටත්": "එයාටත්", "ඔහුවත්": "එයාවත්",
    "ඇයවත්": "එයාවත්", "ඔබටත්": "ඔයාටත්", "ඔබවත්": "ඔයාවත්", "ඔවුන්ත්": "එයාලත්", "ඔවුන්ටත්": "එයාලටත්",
    # written-only words
    "නමුත්": "ඒත්", "එම": "ඒ", "මෙම": "මේ", "කුමක්ද": "මොකක්ද", "කුමක්": "මොකක්",
    "සිටියා": "හිටියා", "සිටියේ": "හිටියේ", "සිටිනවා": "ඉන්නවා",
    "කිරීමට": "කරන්න", "ගැනීමට": "ගන්න", "යාමට": "යන්න", "වීමට": "වෙන්න", "දීමට": "දෙන්න",
    "ඒමට": "එන්න", "බැලීමට": "බලන්න", "කීමට": "කියන්න",
}
_COLLOQ_RE = re.compile(
    r"(?<![඀-෿‍])(" + "|".join(sorted(map(re.escape, COLLOQUIAL), key=len, reverse=True)) + r")(?![඀-෿‍])"
)
_W = r"(?![඀-෿‍])"  # end of a Sinhala word
# Written verb forms -> spoken (audit D6). Applied before the word table, in this order.
SPOKEN_PHRASES = [
    (r"ලෙස හැඳින්වේ" + _W, "කියලා කියනවා"), (r"හැඳින්වේ" + _W, "කියනවා"),
    (r"විය හැකි(?:යි|ය)?" + _W, "වෙන්න පුළුවන්"), (r"හැකි විය" + _W, "පුළුවන් වුණා"),
    (r"(?:කළ|කල) යුතු(?:යි|ය)" + _W, "කරන්න ඕනේ"), (r"විය යුතු(?:යි|ය)" + _W, "වෙන්න ඕනේ"),
    (r"දිය යුතු(?:යි|ය)" + _W, "දෙන්න ඕනේ"), (r"ගත යුතු(?:යි|ය)" + _W, "ගන්න ඕනේ"),
    (r"යා යුතු(?:යි|ය)" + _W, "යන්න ඕනේ"), (r"යුතුය" + _W, "යුතුයි"),
    (r"(?:සිදු ?)?කරන ලද" + _W, "කරපු"), (r"කියන ලද" + _W, "කියපු"), (r"ලියන ලද" + _W, "ලියපු"),
    (r"හදන ලද" + _W, "හදපු"),
    (r"(?<![඀-෿‍])විය" + _W, "වුණා"),
    # common misspelling: හොදයි, හොදින්, හොදට -> හොඳයි, හොඳින්, හොඳට (not හොදි, the curry)
    (r"(?<![඀-෿‍])හොද(?=යි|ින්|ට|ම|ක්|" + _W + ")", "හොඳ"),
]
SPOKEN_PHRASES = [(re.compile(p), r) for p, r in SPOKEN_PHRASES]
# Kinship / endearment words used to call someone (audit D7): only when the word stands alone
# between punctuation, e.g. "හේයි, සහෝදරයා!" -> "හේයි, අයියේ!"; "තාත්තා කොහෙද, අම්මා?" -> "..., අම්මේ?"
_ADDR = r"(^|[,!?.]\s*|(?:ඔව්|හරි|නෑ|නැහැ|හේයි|ඒයි|අනේ),?\s+)({})(?=\s*(?:[,!?.…]|$))"
ADDRESS = [
    (re.compile(_ADDR.format("සහෝදරයා|සහෝදරයෝ")), "අයියේ"),
    (re.compile(_ADDR.format("සහෝදරිය|සහෝදරියනි")), "අක්කේ"),
    (re.compile(_ADDR.format(r"(?:මගේ )?ආදරණීය(?:යා|යිය|යනි)?")), "ඩියර්"),
    (re.compile(r"([,!?]\s*)අම්මා(?=\s*(?:[!?.…]|$))"), "අම්මේ"),
    (re.compile(r"([,!?]\s*)තාත්තා(?=\s*(?:[!?.…]|$))"), "තාත්තේ"),
]


def colloquial(s: str) -> str:
    for pat, rep in SPOKEN_PHRASES:
        s = pat.sub(rep, s)
    s = _COLLOQ_RE.sub(lambda m: COLLOQUIAL[m.group(1)], s)
    for pat, word in ADDRESS:
        s = pat.sub(lambda m: m.group(1) + word, s)
    return s


# Short lines NLLB pads with words that were never said ("Yes." -> "ඔව්, මම දන්නවා." = "Yes, I know.",
# "Okay." -> "හරි, මම යනවා." = "Okay, I'm leaving") or turns from a command into a statement
# ("Go." -> "යනවා."): audit D1 / D8, ~2,500 cues in 50 films. A sentence made only of these words
# (one, or several separated by commas: "Okay, okay.") is taken from this table and never sent to the
# model. A value is the Sinhala, or {end punctuation: Sinhala} when "!" / "?" change the meaning.
SHORT_LINES: dict[str, str | dict[str, str]] = {
    "yes": "ඔව්", "yeah": "ඔව්", "yep": "ඔව්", "yup": "ඔව්", "yea": "ඔව්",
    "no": {"": "නෑ", "!": "එපා", "?": "නැද්ද"}, "nope": "නෑ",
    "okay": {"": "හරි", "?": "හරිද"}, "ok": {"": "හරි", "?": "හරිද"}, "all right": {"": "හරි", "?": "හරිද"},
    "alright": {"": "හරි", "?": "හරිද"}, "right": {"": "හරි", "?": "නේද"},
    "fine": "හරි", "good": "හොඳයි", "great": "නියමයි", "nice": "නියමයි", "cool": "නියමයි",
    "awesome": "නියමයි", "perfect": "නියමයි", "sure": "හා", "really": {"": "ඇත්තටම", "?": "ඇත්තද"},
    "deal": "හරි, ඩීල්", "cheers": "චියර්ස්",
    "wait": "ඉන්න", "hang on": "පොඩ්ඩක් ඉන්න", "hold on": "පොඩ්ඩක් ඉන්න", "wait a minute": "පොඩ්ඩක් ඉන්න",
    "wait a second": "පොඩ්ඩක් ඉන්න", "come on": "එන්න", "come": "එන්න", "come here": "මෙහාට එන්න",
    "go": "යන්න", "get out": "එළියට යන්න", "get out of here": "මෙතනින් යන්න", "shut up": "කට වහගන්න",
    "run": "දුවන්න", "hurry": "ඉක්මන් කරන්න", "hurry up": "ඉක්මන් කරන්න", "sit": "වාඩි වෙන්න",
    "sit down": "වාඩි වෙන්න", "stop": "නවතින්න", "look": "බලන්න", "listen": "අහන්න",
    "mm": "හ්ම්", "mmm": "හ්ම්", "hmm": "හ්ම්", "hm": "හ්ම්", "mm-hmm": "හ්ම්", "uh-huh": "හ්ම්", "mhm": "හ්ම්",
    "huh": "ආ", "eh": "ආ", "ugh": "අහ්", "um": "අ", "uh": "අ", "er": "අ", "erm": "අ",
    "oh": "ඔහ්", "ah": "ආ", "whoa": "අම්මෝ", "wow": "වාව්", "oops": "අයියෝ", "ouch": "අයියෝ", "ow": "අයියෝ",
    "oh my god": "අනේ දෙයියනේ", "my god": "දෙයියනේ", "oh god": "අනේ දෙයියනේ", "god": {"!": "දෙයියනේ"},
    "oh my gosh": "අනේ දෙයියනේ", "my gosh": "දෙයියනේ", "gosh": "දෙයියනේ", "jeez": "දෙයියනේ", "geez": "දෙයියනේ",
    "shit": "ඡෑ", "damn": "ඡෑ", "damn it": "ඡෑ", "dammit": "ඡෑ",
    "hello": "හලෝ", "hi": "හායි", "bye": "බායි", "thanks": "ස්තුතියි", "thank you": "ස්තුතියි", "sorry": "සමාවෙන්න",
}


def short_line(sentence: str) -> str | None:
    """Sinhala for a sentence made only of SHORT_LINES words, keeping its end punctuation; else None."""
    s = sentence.strip().replace("’", "'")
    m = re.fullmatch(r"(.*?)\s*([.!?…]*)", s)
    body, end = m.group(1), m.group(2)
    parts = [p.strip().strip(".…").strip().lower() for p in body.split(",")]
    if not parts or not all(parts):
        return None
    key = "?" if "?" in end else "!" if "!" in end else ""
    out = []
    for i, p in enumerate(parts):
        v = SHORT_LINES.get(p)
        if isinstance(v, dict):
            v = v.get(key if i == len(parts) - 1 else "", v.get(""))
        if v is None:
            return None
        out.append(v)
    return ", ".join(out) + end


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


def _ms(t: str) -> int:
    hms, ms = t.split(",")
    h, m, s = hms.split(":")
    return ((int(h) * 60 + int(m)) * 60 + int(s)) * 1000 + int(ms)


ELLIPSIS = re.compile(r"(\.\.\.|…)$")
LEAD_ELLIPSIS = re.compile(r"^(\.\.\.|…)\s*")
SENTENCE_END = re.compile(r"[.!?♪\"'”)\]:;]$")
MAX_GROUP_CUES, MAX_GROUP_CHARS, MAX_GAP_MS = 3, 160, 2000
# NLLB sometimes drops a clause of a long sentence. If the joined translation is clearly shorter than
# the cue-by-cue one, something was lost: use the cue-by-cue translation for that group instead.
MIN_JOINED_RATIO = 0.8


def continues(a: Cue, b: Cue) -> bool:
    """True when cue a's sentence carries on into cue b ("I'll catch" / "you later.")."""
    ia, ib = to_items(a), to_items(b)
    if len(ia) != 1 or len(ib) != 1:  # two-speaker cues stay on their own
        return False
    ta, tb = ia[0].strip(), ib[0].strip()
    if not ta or not tb or tb.startswith("-") or _ms(b.start) - _ms(a.end) > MAX_GAP_MS:
        return False
    if ELLIPSIS.search(ta):  # "I was going to..." + "...tell you." / "tell you."
        return bool(LEAD_ELLIPSIS.match(tb)) or tb[0].islower()
    return not SENTENCE_END.search(ta)


def group_cues(cues: list[Cue]) -> list[list[int]]:
    """Consecutive cue indexes that form one sentence, so the engine sees the whole sentence."""
    groups: list[list[int]] = []
    for i, c in enumerate(cues):
        if groups:
            g = groups[-1]
            size = sum(len(" ".join(cues[j].lines)) for j in g) + len(" ".join(c.lines))
            if len(g) < MAX_GROUP_CUES and size <= MAX_GROUP_CHARS and continues(cues[g[-1]], c):
                g.append(i)
                continue
        groups.append([i])
    return groups


def join_group(texts: list[str]) -> str:
    out = texts[0]
    for t in texts[1:]:
        out = ELLIPSIS.sub("", out).rstrip() + " " + LEAD_ELLIPSIS.sub("", t)
    return out


def split_proportional(s: str, weights: list[int]) -> list[str] | None:
    """Split a translated sentence back over its cues, in proportion to the English length of each cue.
    Breaks go on word boundaries, preferably right after a comma. None if there are too few words."""
    words = s.split()
    n = len(weights)
    if len(words) < n:
        return None
    ends = []  # character offset where each word ends
    pos = 0
    for w in words:
        pos += len(w) + (1 if ends else 0)
        ends.append(pos)
    total_w, total_c = sum(weights) or 1, ends[-1]
    # Sinhala word order differs from English, so a natural pause beats an exact length match.
    comma_bonus = max(8, 0.35 * total_c / n)
    cuts, cum, prev = [], 0, 0  # cut k = number of words in the pieces before break k
    for k in range(n - 1):
        cum += weights[k]
        target = cum / total_w * total_c
        lo, hi = prev + 1, len(words) - (n - 1 - k)
        best = min(range(lo, hi + 1),
                   key=lambda c: abs(ends[c - 1] - target) - (comma_bonus if words[c - 1].endswith((",", ";", ":")) else 0))
        cuts.append(best)
        prev = best
    bounds = [0] + cuts + [len(words)]
    return [" ".join(words[a:b]) for a, b in zip(bounds, bounds[1:])]


def translate_cues(cues: list[Cue], tr: Translator, label: str, spoken: bool = True) -> tuple[list[Cue], list[int]]:
    def finish(src: str, raw: str) -> str:
        if not src.lstrip().startswith(("-", "–")):  # a dash the model added (audit D12)
            raw = re.sub(r"^\s*[-–—]+\s*", "", raw)
        s = fix_zwj(tidy(raw))
        return colloquial(s) if spoken else s

    items = [to_items(c) for c in cues]
    groups = group_cues(cues) if getattr(tr, "joins", True) else [[i] for i in range(len(cues))]
    # One engine call: every cue's own items, plus the whole sentence for multi-cue groups
    # (the cue-by-cue version is the fallback when the joined one loses words or can't be split).
    texts: list[str] = [t for group in items for t in group]
    texts += [join_group([items[j][0] for j in g]) for g in groups if len(g) > 1]
    pairs = iter(zip(texts, tr.translate(texts, label)))

    si_per_cue: dict[int, list[str]] = {i: [finish(*next(pairs)) for _ in items[i]] for i in range(len(cues))}
    for g in groups:
        if len(g) == 1:
            continue
        joined = finish(*next(pairs))
        per_cue = sum(len(si_per_cue[j][0]) for j in g)
        if len(joined) < MIN_JOINED_RATIO * per_cue:
            continue
        pieces = split_proportional(joined, [len(items[j][0]) for j in g])
        if pieces is not None:
            for j, p in zip(g, pieces):
                si_per_cue[j] = [p]

    out: list[Cue] = []
    untranslated: list[int] = []
    for i, c in enumerate(cues):
        si = si_per_cue[i]
        if len(items[i]) > 1:
            lines = ["- " + re.sub(r"^[-–\s]+", "", s) for s in si]  # engines sometimes add their own dash
        else:
            lines = wrap(si[0])
        if looks_untranslated(" ".join(lines)):
            untranslated.append(i + 1)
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
    print(f"Done: {translated} translated, {failed} failed. Lines by engine: {tr.used or '-'} (google requests: {tr.requests})")
    print("SUMMARY " + json.dumps(results, ensure_ascii=False))
    return 1 if failed else 0


# ------------------------------------------------------------------------ main
def convert(src: Path, dst: Path, tr: Translator, do_clean: bool, spoken: bool = True) -> dict:
    cues = parse_srt(decode(src.read_bytes()))
    if not cues:
        raise ValueError("no subtitle cues found - is this an SRT file?")
    # A subtitle in another language saved in the wrong encoding (an Arabic one read as cp1252:
    # "ÇáÈÏÇíå...") turns into nonsense loops in NLLB (audit D16: Basic Instinct). Refuse it.
    text = " ".join(" ".join(c.lines) for c in cues)
    letters = re.findall(r"[^\W\d_]", text)
    if letters and sum(1 for ch in letters if "a" <= ch.lower() <= "z") < 0.7 * len(letters):
        raise ValueError("this doesn't look like an English subtitle (another language, or a wrong text "
                         "encoding) - download an English one")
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
    ap.add_argument("--english", default=r"C:\Users\PC\Documents\subtitle\english")
    ap.add_argument("--new", default=r"C:\Users\PC\Documents\subtitle\new")
    ap.add_argument("--old", default=r"C:\Users\PC\Documents\subtitle\old")
    ap.add_argument("--archive", default=r"C:\Users\PC\Documents\subtitle\english-done",
                    help="--scan: converted English files are moved here (so they are never converted twice)")
    ap.add_argument("--keep-source", action="store_true", help="--scan: leave English files in place")
    ap.add_argument("--log-only", action="store_true",
                    help="rebuild english\\log.json from the english, new and old folders (no translation)")
    ap.add_argument("--no-clean", action="store_true")
    ap.add_argument("--formal", action="store_true", help="keep Google's formal Sinhala (no ඔබ->ඔයා etc.)")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--engine", default="nllb,google",
                    help="engines in priority order, comma separated: modal (NLLB on Modal.com), "
                         "nllb (NLLB on this PC), claude (the translator agent), google (default nllb,google)")
    ap.add_argument("--nllb-model", default=DEFAULT_NLLB_MODEL, help=f"CTranslate2 NLLB model folder (default {DEFAULT_NLLB_MODEL})")
    ap.add_argument("--nllb-beam", type=int, default=2, help="NLLB beam size: 1 fastest, 4 best (default 2)")
    ap.add_argument("--nllb-threads", type=int, default=0, help="CPU threads for NLLB (default: all)")
    ap.add_argument("--batch-chars", type=int, default=3500, help="google: characters per request")
    ap.add_argument("--delay", type=float, default=0.8, help="google: pause between requests")
    a = ap.parse_args()

    if a.log_only:
        p = update_log(Path(a.english), Path(a.new), Path(a.old))
        print(p.read_text("utf-8"))
        return 0

    engines = []
    for name in [n.strip().lower() for n in a.engine.split(",") if n.strip()]:
        if name == "nllb":
            engines.append(NLLBTranslator(a.nllb_model, a.nllb_beam, a.nllb_threads))
        elif name == "modal":
            engines.append(ModalNLLBTranslator(a.nllb_model, a.nllb_beam))
        elif name == "google":
            engines.append(GoogleTranslator(a.delay, a.batch_chars))
        elif name == "claude":
            engines.append(ClaudeTranslator())
        else:
            print(f"Unknown engine: {name} (use modal, nllb, claude, google)")
            return 1
    tr = Translator(engines)
    print("Engines: " + " → ".join(e.name for e in engines))
    try:
        return run(a, tr)
    finally:
        tr.close()


def run(a, tr: "Translator") -> int:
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
    print(f"\nDone: {len(jobs) - failed} translated, {failed} failed. Lines by engine: {tr.used or '-'} (google requests: {tr.requests})")
    print("SUMMARY " + json.dumps(results, ensure_ascii=False))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
