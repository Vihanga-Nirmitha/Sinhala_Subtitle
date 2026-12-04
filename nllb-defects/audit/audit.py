"""Sinhala subtitle review: compare converted Sinhala subtitles with their English originals.

Used by /review-skill. Run from the repo root (C:\\Users\\PC\\Desktop\\subs):

  python -I -X utf8 nllb-defects/audit/audit.py pairs   <run dir> [--titles 50] [--seed 1] [--since YYYY-MM-DD]
      pair Sinhala cues (old\\<Folder>\\subs\\*.srt) with the English original (english-done\\<Folder>\\)
      by timestamp -> <run dir>\\pairs.jsonl (one title = one file, random sample of titles)
  python -I -X utf8 nllb-defects/audit/audit.py report  <run dir>
      automatic checks -> counts.json (defect counts) + report.txt (examples) + sample.txt (random
      cues to read) + context.txt (short replies with the line before them) + senses.txt (words with
      several meanings) + splits.txt (space-split conjuncts left)
  python -I -X utf8 nllb-defects/audit/audit.py apply   <run dir>
      re-apply the CURRENT post-processing of scripts/translate_subs.py to the existing output
      (no model needed) -> pairs_new.jsonl, counts_new.json, changes.txt (a sample to check by eye)
  python -I -X utf8 nllb-defects/audit/audit.py test
      unit checks of the post-processing (cases below + nllb-defects/testset.jsonl short lines)
  python -I -X utf8 nllb-defects/audit/audit.py compare <run dir A> <run dir B>
      counts side by side (B's counts_new.json is used when it has one)

"apply" is an approximation of converting again: it only swaps whole lines made of SHORT_LINES
sentences; a real conversion also fixes short sentences inside longer lines.
"""
import argparse
import collections
import datetime
import importlib.util
import json
import random
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SUBS = Path(r"C:\Users\PC\Documents\subtitle")
SIN = re.compile(r"[\u0D80-\u0DFF]")
LAT = re.compile(r"[A-Za-z]{3,}")
SW = r"[\u0D80-\u0DFF\u200d]"  # a Sinhala word character
SPLIT_RE = re.compile(SW + r"+\u0DCA [\u0DBA\u0DBB]" + SW + "*")


def load_ts():
    spec = importlib.util.spec_from_file_location("translate_subs", REPO / "scripts" / "translate_subs.py")
    ts = importlib.util.module_from_spec(spec)
    sys.modules["translate_subs"] = ts
    spec.loader.exec_module(ts)
    return ts


def read_rows(path: Path) -> list[dict]:
    return [json.loads(l) for l in open(path, encoding="utf-8")]


def write_rows(path: Path, rows: list[dict]) -> None:
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


# ------------------------------------------------------------------------------------- pairs
def cmd_pairs(a) -> None:
    ts = load_ts()
    out = Path(a.run)
    out.mkdir(parents=True, exist_ok=True)
    since = datetime.datetime.fromisoformat(a.since).timestamp() if a.since else 0
    pairs = []
    for folder in sorted((SUBS / "old").iterdir()):
        subs = folder / "subs"
        if not subs.is_dir():
            continue
        for si in sorted(subs.glob("*.srt")):
            en = SUBS / "english-done" / folder.name / si.name
            if en.exists() and si.stat().st_mtime >= since:
                pairs.append((folder.name, si, en))
                break  # one file per title
    random.seed(a.seed)
    if len(pairs) > a.titles:
        pairs = sorted(random.sample(pairs, a.titles))
    rows, skipped = [], []
    tag = re.compile(r"<[^>]+>|\{[^}]+\}")
    for folder, si, en in pairs:
        S = {c.start: " ".join(tag.sub("", l).strip() for l in c.lines) for c in ts.parse_srt(ts.decode(si.read_bytes()))}
        E = {c.start: " ".join(tag.sub("", l).strip() for l in c.lines) for c in ts.parse_srt(ts.decode(en.read_bytes()))}
        n = 0
        for t, s in S.items():
            if t in E:
                rows.append({"film": folder, "t": t, "en": E[t].strip(), "si": s.strip()})
                n += 1
        if n == 0:
            skipped.append(folder)
    write_rows(out / "pairs.jsonl", rows)
    (out / "titles.txt").write_text("\n".join(f"{f} | {s.name}" for f, s, _ in pairs), "utf-8")
    print(f"{len(pairs)} titles, {len(rows)} aligned cues -> {out / 'pairs.jsonl'}")
    if skipped:
        print("no cue matched (check these by hand):", ", ".join(skipped))


# ------------------------------------------------------------------------------------ checks
def is_bad_source(r) -> bool:
    """English that isn't English (mis-encoded Arabic etc.): counted apart, not as model errors."""
    letters = re.findall(r"[^\W\d_]", r["en"])
    return bool(letters) and sum(1 for ch in letters if "a" <= ch.lower() <= "z") < 0.5 * len(letters)


LOOP = re.compile(r"(?:^| )([^ ]+ )\1{3,}")


def words(s: str) -> str:
    """lower case, punctuation removed: 'No, no! NO.' -> 'no no no ' (Sinhala vowel signs kept in the word)"""
    ws = (re.sub(r"[^\w඀-෿‍]", "", t) for t in s.lower().split())
    return " ".join(w for w in ws if w) + " "


def spoken(en: str) -> str:
    """English without sound descriptions and speaker labels: (siren wailing), [Komal]:"""
    return re.sub(r"\([^)]*\)|\[[^\]]*\]\s*:?", "", en).strip()


def checks() -> dict:
    E = lambda r: r["en"].lower()
    S = lambda r: r["si"]
    return {
        "D1 added 'මම දන්නවා' (I know)": lambda r: "මම දන්නවා" in S(r) and "know" not in E(r),
        "D1 added 'මම යනවා' (I'm going)": lambda r: "මම යනවා" in S(r) and not re.search(r"\b(go|going|leav|off|head)", E(r)),
        "D1 added 'අපි යමු' (let's go)": lambda r: "අපි යමු" in S(r) and not re.search(r"\b(go|let's|leave|move)", E(r)),
        "D1 added 'මම එන්නම්' (I'll come)": lambda r: "මම එන්නම්" in S(r) and not re.search(r"\b(com|be (right )?back|be there)", E(r)),
        "D1 added 'ඔයා දන්නවද' (do you know)": lambda r: "ඔයා දන්නවද" in S(r) and "know" not in E(r),
        "D3 space-split conjunct (any, incl. real word pairs)": lambda r: SPLIT_RE.search(S(r)),
        "D3 space before hal sign": lambda r: re.search(r"\s\u0DCA", S(r)),
        "D6 formal pronoun (ඔහු/ඔබ/ඇය forms)": lambda r: re.search(r"(?<!" + SW + r")(ඔබ|ඔහු|ඇය|ඔහුත්|ඇයත්|ඔබගේ|ඔහුගේ|ඇයගේ|ඇයට|ඔහුට)(?!" + SW + ")", S(r)),
        "D6 written verb form (විය/යුතුය/හැඳින්වේ/ලද)": lambda r: re.search(r"(?<!" + SW + r")(විය|යුතුය|හැඳින්වේ|ලද|කිරීමට|ගැනීමට)(?!" + SW + ")", S(r)),
        "D7 formal kinship (සහෝදරයා/සහෝදරිය)": lambda r: re.search(r"සහෝදරි|සහෝදරයා", S(r)),
        "D9 'the hell/fuck' intensity dropped": lambda r: re.search(r"the (hell|fuck)", E(r)) and not re.search("මගුල|කෙහෙල්|හුත්|කෙලව|යකෝ|යකා|පිස්සු", S(r)),
        "D11 output < 40% of a 40+ char line": lambda r: len(spoken(r["en"])) >= 40 and len(S(r)) < 0.4 * len(spoken(r["en"])),
        "D11 numbers changed/lost": lambda r: re.search(r"\d", r["en"]) and sorted(re.findall(r"\d+", r["en"].replace(",", ""))) != sorted(re.findall(r"\d+", S(r).replace(",", ""))),
        "D12 stray leading dash": lambda r: S(r).startswith("-") and not r["en"].lstrip().startswith("-") and S(r).count("-") == 1,
        "D13 Latin words left": lambda r: LAT.search(S(r)),
        "D14 question mark lost": lambda r: r["en"].rstrip().endswith("?") and "?" not in S(r),
        # a word repeated 4+ times that the English doesn't repeat ("Go, go, go, go!" is fine)
        "D15 repetition loop": lambda r: LOOP.search(words(S(r))) and not LOOP.search(words(r["en"])),
        "D16 speaker labels [Name]: in English": lambda r: re.search(r"\[[^\]]+\]\s*:", r["en"]),
        "D16 watermark (1XBET)": lambda r: re.search(r"\b[0-9C]XBET\b", r["en"]),
    }


SHORT = ["no.", "no!", "no?", "yes.", "yes?", "yeah.", "yeah?", "okay.", "okay?", "what?", "come on.", "come on!",
         "wait.", "hey.", "hey!", "sorry.", "thank you.", "please.", "let's go.", "stop!", "really?", "right.",
         "right?", "fine.", "sure.", "oh, my god.", "go.", "get out!", "shut up!", "excuse me.", "hello.", "good.",
         "great.", "shit.", "fuck.", "damn it.", "mm.", "huh?", "uh...", "of course.", "deal.", "cheers!"]


def count_rows(rows) -> dict:
    good = [r for r in rows if not is_bad_source(r)]
    per = collections.Counter(r["film"] for r in rows)
    bad = collections.Counter(r["film"] for r in rows if is_bad_source(r))
    out = {"cues": len(good), "titles": len({r["film"] for r in good}),
           "bad_source_cues": len(rows) - len(good),
           # titles whose English file is mostly not English: their Sinhala must be redone
           "bad_source_titles": sorted(f for f, n in bad.items() if n > 0.5 * per[f])}
    for name, f in checks().items():
        hits = [r for r in good if f(r)]
        out[name] = {"cues": len(hits), "titles": len({r["film"] for r in hits})}
    return out


def cmd_report(a) -> None:
    run = Path(a.run)
    rows = read_rows(run / "pairs.jsonl")
    counts = count_rows(rows)
    (run / "counts.json").write_text(json.dumps(counts, ensure_ascii=False, indent=1), "utf-8")
    good = [r for r in rows if not is_bad_source(r)]
    rnd = random.Random(7)
    with open(run / "report.txt", "w", encoding="utf-8") as f:
        P = lambda *x: print(*x, file=f)
        P(f"{counts['titles']} titles, {counts['cues']} cues")
        if counts["bad_source_titles"]:
            P(f"BAD SOURCE (English file isn't English - redo these titles): {counts['bad_source_titles']}")
        P("\n=== how common short lines were translated (count per variant) ===")
        by = collections.defaultdict(collections.Counter)
        for r in good:
            by[re.sub(r"^[-\s]+", "", r["en"]).strip().lower()][r["si"].lstrip("- ").strip()] += 1
        for s in SHORT:
            if s in by:
                c = by[s]
                P(f"[{s}] x{sum(c.values())}: " + " | ".join(f"{k} ({v})" for k, v in c.most_common(6)))
        P("\n=== one Sinhala output used for many different English lines ===")
        inv = collections.defaultdict(collections.Counter)
        for r in good:
            inv[r["si"].lstrip("- ").strip()][r["en"].lower()] += 1
        for si, c in sorted(inv.items(), key=lambda x: -len(x[1]))[:25]:
            P(f"  {si}  <= {len(c)} different: " + " | ".join(k for k, _ in c.most_common(8)))
        for name, fn in checks().items():
            hits = [r for r in good if fn(r)]
            P(f"\n=== {name}: {len(hits)} cues in {len({r['film'] for r in hits})} titles ===")
            for r in rnd.sample(hits, min(12, len(hits))):
                P(f"  {r['film'][:24]:24} | {r['en'][:80]} => {r['si'][:100]}")
    with open(run / "sample.txt", "w", encoding="utf-8") as f:
        for r in rnd.sample(good, min(600, len(good))):
            if len(r["en"]) > 12:
                f.write(f"{r['film'][:20]} | {r['en']} => {r['si']}\n")
    with open(run / "context.txt", "w", encoding="utf-8") as f:
        pat = re.compile(r"^(-\s*)?(no|yes|yeah|right|okay|come on|hey|what|sorry|please|really|sure|fine)[.!?,]", re.I)
        idx = [i for i, r in enumerate(rows) if i and pat.match(r["en"]) and not is_bad_source(r) and rows[i - 1]["film"] == r["film"]]
        for i in rnd.sample(idx, min(300, len(idx))):
            f.write(f"PREV: {rows[i - 1]['en']}\n  {rows[i]['en']} => {rows[i]['si']}\n")
    with open(run / "senses.txt", "w", encoding="utf-8") as f:
        for w in ["strike", "hit", "fired", "case", "charge", "shot", "date", "cool", "miss", "fine", "left", "play",
                  "deal", "break", "handle", "catch", "run", "save", "sick", "kidding", "bank", "match", "port", "wire"]:
            hits = [r for r in good if re.search(r"\b" + w + r"\b", r["en"].lower())]
            random.Random(w).shuffle(hits)
            f.write(f"\n## {w} ({len(hits)})\n")
            for r in hits[:6]:
                f.write(f"  {r['en'][:90]} => {r['si'][:100]}\n")
    c = collections.Counter(m for r in good for m in SPLIT_RE.findall(r["si"]))
    (run / "splits.txt").write_text("\n".join(f"{n}\t{w}" for w, n in c.most_common()), "utf-8")
    print_counts(counts)
    print(f"\nfiles in {run}: counts.json report.txt sample.txt context.txt senses.txt splits.txt")


def print_counts(c, other=None) -> None:
    for k, v in c.items():
        if isinstance(v, dict):
            extra = f"  ->  {other[k]['cues']:6}" if other and k in other else ""
            print(f"  {k:55} {v['cues']:6}{extra}")


# ------------------------------------------------------------------------------------- apply
def postprocess(ts, en: str, si: str) -> str:
    pieces = ts.NLLBTranslator.split(en)
    if all(ts.short_line(s) for _, s in pieces):
        return " ".join(p + ts.short_line(s) for p, s in pieces)
    if not en.lstrip().startswith(("-", "–")):
        si = re.sub(r"^\s*[-–—]+\s*", "", si)
    return ts.colloquial(ts.fix_zwj(si))


def cmd_apply(a) -> None:
    ts = load_ts()
    run = Path(a.run)
    rows = read_rows(run / "pairs.jsonl")
    new = [{**r, "si": r["si"] if is_bad_source(r) else postprocess(ts, r["en"], r["si"])} for r in rows]
    write_rows(run / "pairs_new.jsonl", new)
    before, after = count_rows(rows), count_rows(new)
    (run / "counts_new.json").write_text(json.dumps(after, ensure_ascii=False, indent=1), "utf-8")
    norm = lambda s: s.replace("\u200d", "").replace(" ", "")
    changed = [(o, n) for o, n in zip(rows, new) if o["si"] != n["si"]]
    wording = [(o, n) for o, n in changed if norm(o["si"]) != norm(n["si"])]
    with open(run / "changes.txt", "w", encoding="utf-8") as f:
        for o, n in random.Random(4).sample(wording, min(150, len(wording))):
            f.write(f"{o['en'][:70]}\n   OLD {o['si']}\n   NEW {n['si']}\n")
        f.write("\n=== words joined from space-split conjuncts (check none are two real words) ===\n")
        joined = collections.Counter()
        for o, n in changed:
            for m in SPLIT_RE.findall(o["si"]):
                if m not in n["si"] and m.replace(" ", "") in norm(n["si"]):
                    joined[m] += 1
        f.write("\n".join(f"{c}\t{w}" for w, c in joined.most_common()))
    print(f"{len(changed)} of {len(rows)} cues change ({len(wording)} beyond spacing/ZWJ). Counts before -> after:")
    print_counts(before, after)
    print(f"\ncheck by eye: {run / 'changes.txt'}")


def cmd_compare(a) -> None:
    def load(d):
        d = Path(d)
        return json.loads(((d / "counts_new.json") if (d / "counts_new.json").exists() else (d / "counts.json")).read_text("utf-8"))
    A, B = load(a.a), load(a.b)
    print(f"{'':57}{Path(a.a).name:>10} {Path(a.b).name:>10}   (per 10k cues: A / B)")
    for k, v in A.items():
        if isinstance(v, dict) and k in B:
            pa, pb = v["cues"] / max(A["cues"], 1) * 1e4, B[k]["cues"] / max(B["cues"], 1) * 1e4
            print(f"  {k:55} {v['cues']:9} {B[k]['cues']:10}   {pa:6.1f} / {pb:6.1f}")


# -------------------------------------------------------------------------------------- test
# (function, input, expected). Add a case here for every rule added to translate_subs.py.
CASES = [
    ("short_line", "Yes.", "ඔව්."), ("short_line", "Yeah!", "ඔව්!"), ("short_line", "Okay.", "හරි."),
    ("short_line", "Okay?", "හරිද?"), ("short_line", "Okay, okay.", "හරි, හරි."), ("short_line", "No.", "නෑ."),
    ("short_line", "No!", "එපා!"), ("short_line", "No?", "නැද්ද?"), ("short_line", "No, no, no.", "නෑ, නෑ, නෑ."),
    ("short_line", "Come on!", "එන්න!"), ("short_line", "Wait...", "ඉන්න..."), ("short_line", "Mm-hmm.", "හ්ම්."),
    ("short_line", "huh?", "ආ?"), ("short_line", "Go.", "යන්න."), ("short_line", "Get out!", "එළියට යන්න!"),
    ("short_line", "Shut up!", "කට වහගන්න!"), ("short_line", "Oh, my God.", "ඔහ්, දෙයියනේ."), ("short_line", "Yes?", "ඔව්?"),
    ("short_line", "Sure.", "හා."), ("short_line", "Right?", "නේද?"), ("short_line", "Uh...", "අ..."),
    ("short_line", "Uh, yeah.", "අ, ඔව්."),
    ("short_line", "Yes, sir.", None), ("short_line", "God.", None), ("short_line", "No, I want rice.", None),
    ("short_line", "What?", None), ("short_line", "Hey.", None),
    ("fix_zwj", "සාමාන් ය දෙයක්", "සාමාන්\u200dය දෙයක්"), ("fix_zwj", "රාත් රියක්", "රාත්\u200dරියක්"),
    ("fix_zwj", "ක් රියාත්මක", "ක්\u200dරියාත්මක"), ("fix_zwj", "ට් රක් එක", "ට්\u200dරක් එක"),
    ("fix_zwj", "චිත් රපටය", "චිත්\u200dරපටය"), ("fix_zwj", "ශල් යකර්මය", "ශල්\u200dයකර්මය"),
    ("fix_zwj", "වික ් රන්ට්ගේ", "වික්\u200dරන්ට්ගේ"), ("fix_zwj", "රහස් ය තොරතුරු", "රහස්\u200dය තොරතුරු"),
    ("fix_zwj", "ඊර්ෂ් යා", "ඊර්ෂ්\u200dයා"), ("fix_zwj", "අසාමාන් යයි", "අසාමාන්\u200dයයි"),
    ("fix_zwj", "ප්‍රශ්නය", "ප්\u200dරශ්නය"),
    ("fix_zwj", "මෙහෙන් යන්න", "මෙහෙන් යන්න"), ("fix_zwj", "දැන් යමු", "දැන් යමු"), ("fix_zwj", "කලින් රෑ", "කලින් රෑ"),
    ("fix_zwj", "ඒත් රාජු", "ඒත් රාජු"), ("fix_zwj", "ගුවන් යානය", "ගුවන් යානය"), ("fix_zwj", "කාලයක් යයි", "කාලයක් යයි"),
    ("fix_zwj", "5ක් රුපියල්", "5ක් රුපියල්"), ("fix_zwj", "ගිලන් රථය", "ගිලන් රථය"),
    ("colloquial", "මම ඔහුත් එක්ක හිටියා.", "මම එයත් එක්ක හිටියා."), ("colloquial", "එයාලා ඉක්මන් විය.", "එයාලා ඉක්මන් වුණා."),
    ("colloquial", "ඒක සොරකම ලෙස හැඳින්වේ.", "ඒක සොරකම කියලා කියනවා."), ("colloquial", "ඔයා ඒක කළ යුතුයි.", "ඔයා ඒක කරන්න ඕනේ."),
    ("colloquial", "හොදයි.", "හොඳයි."), ("colloquial", "හොදි", "හොදි"), ("colloquial", "හා.", "හා."),
    ("colloquial", "ඩොලෝ එකක් ගන්න, සහෝදරයා!", "ඩොලෝ එකක් ගන්න, අයියේ!"),
    ("colloquial", "මම හැමතැනම හෙව්වා, සහෝදරිය.", "මම හැමතැනම හෙව්වා, අක්කේ."),
    ("colloquial", "තාත්තා කොහෙද, අම්මා?", "තාත්තා කොහෙද, අම්මේ?"), ("colloquial", "- තත්පරයක්, මගේ ආදරණීය.", "- තත්පරයක්, ඩියර්."),
    ("colloquial", "- ඔව් සහෝදරයා.", "- ඔව් අයියේ."), ("colloquial", "එයා මගේ සහෝදරයා.", "එයා මගේ සහෝදරයා."),
    ("colloquial", "නමුත් මම", "ඒත් මම"), ("colloquial", "ලේ පරීක්ෂණ සඳහා", "ලේ පරීක්ෂණ සඳහා"),
    ("split_speakers", "[Munna]: Ajju. [Ajju]: Yes?", "- Ajju.\n- Yes?"), ("split_speakers", "[Dr D'Silva]: RT-PCR?", "RT-PCR?"),
    ("clean_line", "1XBET Maya, I have to say this", "Maya, I have to say this"),
]


def cmd_test(a) -> int:
    ts = load_ts()
    ok = bad = 0
    for fn, arg, want in CASES:
        got = getattr(ts, fn)(arg)
        if got == want:
            ok += 1
        else:
            bad += 1
            print(f"FAIL {fn}({arg!r}): got {got!r}, want {want!r}")
    # testset.jsonl: short lines must give exactly the corrected text
    ts_file = REPO / "nllb-defects" / "testset.jsonl"
    for r in read_rows(ts_file) if ts_file.exists() else []:
        if r["defect"] in ("D1", "D8", "D12") and ts.short_line(r["en"]) is not None:
            got = ts.short_line(r["en"])
            if got == r["good"]:
                ok += 1
            else:
                print(f"note {r['id']}: short_line({r['en']!r}) = {got!r}, testset says {r['good']!r}")
    print(f"{ok} ok, {bad} failed")
    return 1 if bad else 0


def main() -> int:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("pairs"); p.add_argument("run"); p.add_argument("--titles", type=int, default=50)
    p.add_argument("--seed", type=int, default=1); p.add_argument("--since")
    p = sub.add_parser("report"); p.add_argument("run")
    p = sub.add_parser("apply"); p.add_argument("run")
    p = sub.add_parser("compare"); p.add_argument("a"); p.add_argument("b")
    sub.add_parser("test")
    a = ap.parse_args()
    return {"pairs": cmd_pairs, "report": cmd_report, "apply": cmd_apply, "compare": cmd_compare, "test": cmd_test}[a.cmd](a) or 0


if __name__ == "__main__":
    sys.exit(main())
