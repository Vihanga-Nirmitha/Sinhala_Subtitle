# Review 2026-12-04 (baseline)

- 50 titles (random, seed 1; list in `titles.txt`), 70,608 cues paired; ~2,000 read by hand.
- First review: all findings are in `../../sinhala-defects.md` (D1-D16), with 88 corrected examples
  in `../../testset.jsonl`.
- **Must redo:** Basic Instinct (1992). Its English source is an Arabic subtitle in the wrong encoding,
  so the published Sinhala is nonsense.
- `counts.json` = output as published (before any upgrade): this is the baseline for later reviews.

## Upgrade done the same day (scripts/translate_subs.py)

Short-line table (D1/D8), conjunct rejoin (D3), spoken-Sinhala rules (D6), address words (D7),
dash strip (D12), speaker labels, 1XBET watermark and not-English check (D16).
`apply` on this run (`counts_new.json`): 6,158 of 70,608 cues change. Stray dash 389 ⇒ 0, split
conjuncts 3,207 ⇒ 1,134 (the rest are mostly real word pairs), formal pronouns 107 ⇒ 0, written
verb forms 181 ⇒ 14, formal kinship 701 ⇒ 360. Made-up "I know / I'm leaving / let's go" 2,126 ⇒
1,197 in `apply`, which only swaps whole short lines. A real re-conversion also fixes the short
sentences inside longer lines.
Rejected: "සඳහා" ⇒ "වෙනුවෙන්" (often worse: "ලේ පරීක්ෂණ වෙනුවෙන්").
Left for model work: D2, D4, D5, D9, D10, D11, D14.
