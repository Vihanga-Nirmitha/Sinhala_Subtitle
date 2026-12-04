# NLLB English → Sinhala: conversion defects

Audit date: 2026-12-04. 50 converted titles from `old\<Folder>\subs\` paired with their English
originals in `english-done\<Folder>\` by cue timestamp: **70,608 line pairs**. One title (Basic
Instinct) turned out to have an Arabic source file (see D16), so the counts below use the other 49
(69,412 pairs). Model: `nllb-1.3B-int8` (local / Modal), beam 2, one sentence at a time.

Counts are from automatic checks (`audit/audit.py report`), so they are lower bounds. The examples come
from reading samples. Running the model directly (`--engine nllb`, beam 2) reproduces D1 and D4,
so those are model errors, not pipeline errors.

Each defect gives: **what goes wrong → examples (English ⇒ our output ⇒ correct) → how to fix**.
`testset.jsonl` has the corrected examples in one file, for evaluation or fine-tuning.

---

## Ranking (by how many viewers notice it)

| # | Defect | Cues | Titles | Fix type |
|---|---|---|---|---|
| D1 | Made-up continuations on short lines ("Yes." ⇒ "Yes, I know.") | ~2,100 | 47 | model + override table |
| D2 | Same translation whatever the context (No / Yes / Come on / Sure / Hey) | thousands | 50 | model (context) |
| D3 | Script broken: conjunct split by a space (සාමාන් ය, රාත් රිය) | ~1,500 | 49 | post-processing |
| D4 | Meaning reversed or changed (on ⇒ off, suck ⇒ feed) | dozens seen | many | model |
| D5 | Wrong sense of a word with several meanings (strike, hit, shot, cool, port) | common | most | model + glossary |
| D6 | Written/formal Sinhala in dialogue (විය, යුතුය, ඔහුත්, සඳහා) | ~1,400 | 49 | post-processing + fine-tune |
| D7 | Kinship and address words too formal (සහෝදරයා, සහෝදරිය, ආදරණීය) | 701 | 42 | fine-tune / glossary |
| D8 | Imperative turned into a statement (Go. ⇒ යනවා.) | ~100+ | many | override + fine-tune |
| D9 | Swearing and slang flattened or mistranslated | 141+ | 29 | glossary + fine-tune |
| D10 | Idioms translated word by word | common | most | fine-tune |
| D11 | A clause or sentence dropped | 140+ | many | pipeline check (exists) + model |
| D12 | Stray leading "- " added | 389 | 44 | post-processing |
| D13 | Names translated, misread or spelt inconsistently; Latin left in | 489 | many | name list |
| D14 | Tag questions lost ("..., okay?", "right?") | ~70 | many | model |
| D15 | Words moved to the wrong cue when a sentence spans cues | common in long sentences | many | pipeline |
| D16 | Bad source files (Arabic file, OCR'd theatre copy, speaker labels) | 1 + 2 titles | 3 | pipeline |

---

## D1. Made-up continuations on short lines (worst one)

NLLB "finishes" one-word sentences with a phrase that was never said. Because the same English
line always gives the same output, the error repeats hundreds of times in every film.

| English | Our output | Means | Correct | Cues |
|---|---|---|---|---|
| Yes. / Yeah. / Yep. | ඔව්, මම දන්නවා. | "Yes, I know." | ඔව්. / හා. / ඔව් ඔව්. | 1,113 |
| Okay. | හරි, මම යනවා. | "Okay, I'm leaving." | හරි. / හා. / ඕකේ. | 340 |
| Come on. / Come on! | එන්න, අපි යමු. | "Come, let's go." | (depends on context, see D2) | 331 |
| Yes? / Yeah? | ඔව්, ඔයා දන්නවද? | "Yes, do you know?" | ඔව්? / මොකද? / ඇයි? | 303 |
| Wait. | ඉන්න, මම එන්නම්. | "Wait, I'll come." | ඉන්න. / පොඩ්ඩක් ඉන්න. | 39 |
| Mm. / Ugh. / Um... | ඔයා දන්නවද? / මම දන්නවා. | "Do you know?" | හ්ම්. / අහ්. / (leave out) | many |
| huh? | - ඔව්, මම දන්නවා. | "Yes, I know." | ආ? / මොකක්? | many |
| Oh… Oh, whoa. | ඔහ්... මම දන්නවා. ඔහ්, හේයි. | adds "I know", "hey" | ඔහ්... අම්මෝ. | |
| No! (direct test) | එපා! එපා! | doubled | එපා! | |

Real examples:
- "- Do you have the original ticket? - Yes." ⇒ "- ... - ඔව්, මම දන්නවා." ⇒ "- ... - ඔව්, තියෙනවා."
- "- Dear. - Yes?" ⇒ "- මගේ ආදරණීය. - ඔව්, ඔයා දන්නවද?" ⇒ "- පැටියෝ. - ඇයි?"
- "Keep your phone switched on. - Yes." ⇒ "...ඔව්, මම දන්නවා." ⇒ "...හරි."
- "Yeah. I'm just trying out some new tech." ⇒ "ඔව්, මම දන්නවා. මම අලුත් තාක්ෂණයක්..." ⇒ "ඔව්. මම අලුත් තාක්ෂණයක් අත්හදා බලනවා."
- "Okay. I knew this was gonna happen." ⇒ "හරි, මම යනවා. මම දැනගෙන හිටියා..." ⇒ "හරි. මම දැනගෙන හිටියා මේක වෙයි කියලා."

**Fix:**
1. Quick win: an **override table** for the ~60 commonest short lines (match after trimming spaces
   and punctuation), applied before NLLB. List of interjections: `testset.jsonl` entries tagged `D1`.
2. Split multi-sentence cues and translate interjections separately ("Yeah. I'm..." ⇒ "Yeah." +
   "I'm...") so the made-up phrase doesn't get into longer lines.
3. Fine-tuning: many short-line pairs (OpenSubtitles en-si has thousands) where the target is
   exactly as short as the source. Also add a length-ratio check: output much longer than a
   1–2-word input means it should be rejected.

## D2. Same translation whatever the context

The model translates every cue on its own, with no previous line, and results are cached by
sentence. So **punctuation, not meaning, decides the word**: "No." ⇒ always නැහැ (141 of 141),
"No!" ⇒ always එපා (39 of 39), "Come on." ⇒ always "එන්න, අපි යමු." (62 of 62).

**"No" (the owner's example):**

| Meaning in context | Sinhala | Example |
|---|---|---|
| Answering a question ("Are you a smoker?" "No.") | නෑ / නැහැ | නැහැ, කවදාවත්. |
| Stopping or forbidding an action ("Don't!", "Mom, no!") | එපා | අම්මේ, එපා! |
| Disagreeing with a statement ("You must be mistaken") | නෑ / එහෙම නෙවෙයි | නෑ නෑ! ඔයා වරදවා තේරුම් අරන්. |
| Shock or disbelief ("No! Not him!") | අනේ නෑ / බොරු! / අයියෝ! | අයියෝ නෑ! |
| Brushing off an apology ("Sorry about last night." "No.") | නෑ, කමක් නෑ | නෑ, ඒකට කමක් නෑ. |
| Tag question ("No?") | නැද්ද? / නේද? | ‑ |
| Refusing an offer ("Want some roti?" "No.") | එපා / ඕන නෑ | එපා, මට බත් ඕන. |

Wrong in our files:
- "No, no! You must be mistaken." ⇒ "එපා එපා! ඔයා වැරදියි." ⇒ "නෑ නෑ! ඔයාට වැරදිලා."
- "No, no! She's a Queen, but the husband is not a King." ⇒ "එපා එපා! ..." ⇒ "නෑ නෑ! ..."
- "No! It's time you went to the next level." ⇒ "එපා! ..." ⇒ "නෑ! ..."
- "No, it's not, but..." ⇒ "නෑ, ඒක එහෙම නෙවෙයි." ("but" dropped) ⇒ "නෑ, එහෙම නෙවෙයි, ඒත්..."

**Other words with the same problem:**

| English | Always given | In context it can mean |
|---|---|---|
| Yes / Yeah | ඔව් | ඔව් (answer), හා / හරි (agreeing to a request), ඇයි? / මොකද? (answering a call), ඔව්! (cheer) |
| Come on | එන්න, අපි යමු | ඉක්මන් කරන්න (hurry), අනේ යන්න / මොකක්ද බං (disbelief), එන්න පුළුවන් (encouraging), ප්ලීස් (pleading). "Come on, you're not a killer" ⇒ "අනේ, ඔයා මිනීමරුවෙක් නෙවෙයි" |
| Sure | අනිවාර්යෙන්ම ("definitely") | හා / ඔව් / ෂුවර් / හරි. "Sure. When I got my tattoos." ⇒ "ඔව්. මම පච්ච කොටපු වෙලාවේ." |
| Hey | හේයි (always) | ඒයි (calling or warning), අනේ (pleading), හායි (greeting), මචං (friend). "Hey, watch that tone" ⇒ "ඒයි, කට පරිස්සමෙන්" |
| Excuse me | මට සමාවෙන්න | සමාවෙන්න (getting attention), මොකක්? (offended), පොඩ්ඩක් ඉඩ දෙන්න (passing) |
| Right. | හරි | හරි (agreeing), නේද? (tag), දකුණට (direction) |
| Fine. | හොදයි | හරි (giving in), කමක් නෑ, හොඳින් (health) |
| Deal. | ගනුදෙනුවක් ("a business deal") | හරි, එකඟයි / ඩීල් |
| Cheers! | සුභ පැතුම්! | චියර්ස්! |
| Oh my God | ඔහ්, මගේ දෙවියනේ | අනේ දෙයියනේ / අම්මෝ / අයියෝ |

**Fix:** give the model context. Translate each cue with the previous 1–2 cues as a prefix and
keep only the last sentence of the output, or fine-tune on dialogue windows. Change the cache key
to (previous line + line), not just the line. For training data, label "No" pairs by their
previous line (question ⇒ නෑ, action or command ⇒ එපා).

## D3. Script broken: conjunct split by a space (renders wrongly)

NLLB often outputs a hal-kirima consonant + space + ය or ර instead of a joined conjunct with ZWJ.
The display shows a broken letter and a gap.

| Shown | Should be | Count |
|---|---|---|
| සාමාන් ය / සාමාන් යයෙන් / සාමාන් යයි | සාමාන්‍ය / සාමාන්‍යයෙන් | 143 |
| රාත් රියක් / රාත් රී / රාත් රියේ / රාත් රිය | රාත්‍රියක් ... | 144 |
| ක් රියාත්මක / ක් රියා | ක්‍රියාත්මක | 71 |
| ක් රීඩා / ක් රීඩකයා / ක් රීඩාවක් | ක්‍රීඩා ... | 87 |
| ක් රමය / ක් රමයක් / උපක් රම | ක්‍රමය ... | 56 |
| චිත් රපට / චිත් රපටියක් / චිත් ර | චිත්‍රපට ... | 54 |
| ට් රක් | ට්‍රක් | 39 |
| ක් රිකට් / ක් රිස්ටල් / ක් රිස්ටෝපර් | ක්‍රිකට් ... | 77 |
| ශල් යකර්ම(ය/යක්) / ශල් ය | ශල්‍යකර්ම ... | 43 |
| ඊර්ෂ් යා, නාට් ය, ව් යාපාරය, ව් යාජ, ශුන් ය, යන්ත් රය, නීත් යානුකූල, ක්ෂේත් රයේ, මිත් රයා, මනුෂ් යත්වය, රහස් ය, මාත් රා | joined forms | 100s |
| වික ් රන්ට් / මන්ත ් රීවරයා / ප ් රකාශ (space before ් as well) | වික්‍රන්ට් / මන්ත්‍රීවරයා / ප්‍රකාශ | 10 |
| වෛද්ය (no ZWJ) | වෛද්‍ය | some |

Total: about 1,500 cues in 49 of 49 titles.

**Cause in our code:** `fix_zwj()` in `scripts/translate_subs.py` only rejoins after
`පධබදශගඩභඛඵෆ`. The commonest cases, after **ත ක ට ව ෂ ල න ස**, are left out on purpose because
"ත් / න් / ක් ..." can end a real word ("ගියාත් යන්න", "මෙහෙන් යන්න").
**Fix:** join when the fragment after the space isn't a word on its own (ය, යයි, රිය, රියක්, රීඩා,
රමය, රපට...) or when the joined form is in a Sinhala word list (build it from the cache or a
corpus). `audit/audit.py report` lists the ones left in `splits.txt`.

## D4. Meaning reversed or changed

The output is fluent but says something different, the most dangerous error. Seen in samples (the
first is reproduced directly):

| English | Ours | Means | Correct |
|---|---|---|---|
| Keep your phone switched on. | ඔයාගේ ෆෝන් එක **ඕෆ්** කරලා තියාගන්න. | switched off | ඔයාගේ ෆෝන් එක ඕන් කරලා තියාගන්න. |
| Make sure you don't run out. | ඔයා **දුවන්නේ** නැති බවට වග බලා ගන්න. | don't run away | ඉවර වෙන්න දෙන්න එපා. |
| Could I suck your tits? | ...පියයුරු **පොවන්න** පුලුවන්ද? | breastfeed (reversed) | ...උරන්න පුළුවන්ද? |
| No adulterants. (drugs) | **කාමමිථ්‍යාචාරය** කරන්න එපා. | "don't commit adultery" | කිසිම මිශ්‍රණයක් නෑ. |
| Smash the layoffs! | **සේවකයන්ව** විනාශ කරන්න! | destroy the workers | සේවක දොට්ට දැමීම් නවත්වපල්ලා! |
| Lock him up and break his legs! | ...කකුල් දෙක **කැඩුවා**! | (already) broke | ...කකුල් දෙක කඩපල්ලා! |
| They take jobs... and strike as soon as there's money | ...**වැඩ වර්ජනය** කරනවා | go on a labour strike | ...සල්ලි තියෙනවා දැක්ක ගමන් ගහනවා / කොල්ල කනවා |
| Byeol. Kim Byeol. | **බායි**. කිම් බියෝල්. | "bye" | බියෝල්. කිම් බියෝල්. |
| Now, the Starks are feasting us at sundown. | ...අපිව **මුණගැහෙන්න හදනවා** | "trying to meet us" | ...ඉර බහින වෙලාවේ ස්ටාර්ක්ලා අපිට මංගල්‍ය භෝජනයක් දෙනවා. |

**Fix:** a regression test set of negation and polarity pairs (on/off, do/don't, give/take). Compare
the 1.3B model with nllb-3.3B or a fine-tuned 1.3B on them. An "anti-check" could back-translate
si⇒en with the same model and flag a cue where a negation word ("not", "don't", "off") appears on
only one side.

## D5. Wrong sense of a word with several meanings

| English (context) | Ours | Correct |
|---|---|---|
| massive **hit** (song) | ලොකු **පහරක්** (a blow) | සුපිරි හිට් එකක් |
| you have a **shot** to finish (film shoot) | ඉවර කරන්න **වෙඩිල්ලක්** (gunshot) | ඉවර කරන්න ෂොට් එකක් |
| the **cool** guys | **සීතල** මිනිස්සු (cold) | කූල් / නියම කොල්ලෝ |
| **Port** side (ship) | **වරාය** පැත්ත (harbour) | වම් පැත්ත |
| footage too **blurry** | ගොඩක් **අඳුරුයි** (dark) | ගොඩක් බොඳයි |
| wear a **wire** (police) | **කම්බි** එකක් (metal wire) | රහස් මයික් එකක් |
| cyber **cell** (police unit) | සයිබර් **ජංගම දුරකථන** (mobile phone) | සයිබර් අංශය |
| **strike** counsel's remarks (court) | **ප්‍රතික්ෂේප** කරනවා | වාර්තාවෙන් ඉවත් කරනවා |
| What are they, **bites**? (noun) | **දෂ්ට කරනවද**? (verb) | මොනවද ඒ, හපාපු තුවාලද? |
| **Deal.** (agreement) | ගනුදෙනුවක්. | හරි, එකඟයි. |
| the **Wanted** List | **හොයන** ලැයිස්තුව | වරෙන්තු ලැයිස්තුව |
| **cleared hot. Weapons free.** (military) | යන්න අවසරයි. ආයුධ නිදහස්. | වෙඩි තියන්න අවසර තියෙනවා. ඕනම ඉලක්කයකට ගහන්න. |
| **Hello**, sir. | **හායි** සර්. | ආයුබෝවන් සර් / හලෝ සර් |

Correct senses seen too: fired (job) ⇒ අස් කළා vs fired (gun) ⇒ වෙඩි තිබ්බා, miss ⇒ පාලුයි,
handle ⇒ බලාගන්නම්. The model gets the common sense right and fails on the rarer one.

**Fix:** a domain glossary (court, police, medical, military, film-making, sport) to check outputs
against, and fine-tuning pairs for the rare senses.

## D6. Written/formal Sinhala in dialogue

Subtitles need spoken Sinhala. NLLB was trained mostly on written text (news, Bible, Wikipedia),
so it falls back to written forms.

| Formal (ours) | Spoken (correct) | Cues |
|---|---|---|
| ...ලෙස **හැඳින්වේ** / **විය** / **හැකි විය** / **ලැබේවි** | ...කියලා කියනවා / වුණා / පුළුවන් වුණා / ලැබෙයි | 1,278 (check also counts -යි/-වේ endings, some acceptable: spoken future "එයි, කරයි" is fine) |
| **ඔහුත්** එක්ක / **ඇයත්** එක්ක / **ඔහුටත්** | එයත් එක්ක / එයාටත් | 107 |
| **යුතුය** / **යුතුයි** | ඕනේ | 115 |
| **සඳහා** | වෙනුවෙන් / ට | 144 |
| **හා** / **නමුත්** / **එම** | සහ / ඒත් / ඒ | 111+ |
| ඉක්මන් **විය** ("they were in a hurry") | එයාලා ඉක්මන් වුණා | |
| චීස්, සහ උඳුන **වෙත** | චීස් දාලා, අවන් එකට | |
| අපි ... ඉතිරි කර ගැනීමට **හැකි විය** | අපිට ... ඉතුරු කරගන්න පුළුවන් වුණා | |
| සිදුකරන **ලද** / කියන **ලද්දේ** | කරපු / කියපු | |

**Cause in our code:** `COLLOQUIAL` in `translate_subs.py` only matches whole words, so suffixed
forms (ඔහුත්, ඇයත්, ඔහුටත්, ඔවුන්ටත්) and verb endings are missed.
**Fix:** add suffix-aware rules (ඔහු|ඇය + ත්/ටත්/ගෙනුත් ⇒ එයා...), plus verb-ending rules
(විය ⇒ වුණා, හැකි විය ⇒ පුළුවන් වුණා, ලෙස හැඳින්වේ ⇒ කියලා කියනවා, යුතුයි ⇒ ඕනේ,
සඳහා ⇒ වෙනුවෙන්). For the
long term, fine-tune on spoken Sinhala: a few thousand corrected cues from our own files.

## D7. Kinship and address words too formal

Indian, Korean and Sri Lankan dialogue is full of kinship terms. NLLB uses the formal dictionary
word, which no Sinhala speaker says to a person.

| English | Ours | Correct (pick by speaker's age and relationship) |
|---|---|---|
| brother (talking to a man, Bhai, bro) | සහෝදරයා | අයියා / අයියේ (older), මල්ලි (younger), මචං / බ්‍රෝ (friend) |
| sister / didi | සහෝදරිය | අක්කා / අක්කේ, නංගී |
| my dear / dear | මගේ ආදරණීය(යා) | පැටියෝ / රත්තරං / ඩියර් / දුවේ / පුතේ |
| Mom, Dad (when calling them) | අම්මා / තාත්තා | අම්මේ / තාත්තේ ("Where's Dad, Mom?" ⇒ "තාත්තා කෝ අම්මේ?") |
| great sage | ශ්‍රේෂ්ඨ ප්‍රඥාවන්තයා | මහා ඍෂිතුමනි |
| Father (priest), Master | පියාණෙනි / ස්වාමියා | ඔබ වහන්ස / ස්වාමීනි |
| uncle / aunty (respectful, not related) | මාමා | අංකල් / ආන්ටි |
| Mr. X / Miss X | X මහත්මයා / X මෙනවිය | X මහත්තයා / මිස් X |
| Boss / chief | ලොක්කා | ලොක්කා / බොස් / සර් (fine) |

701 cues with සහෝදරයා/සහෝදරිය in 42 titles.
**Fix:** a post-edit rule when the word is used to address someone (start or end of the line next
to a comma); in fine-tuning data, label address words.

## D8. Imperative turned into a statement

| English | Ours | Means | Correct |
|---|---|---|---|
| Go. | යනවා. | "(I'm) going." | යන්න. / පලයන්. |
| Get out! | එලියට යනවා! | "Going out!" | එළියට යන්න! / එළියට පලයන්! |
| Shut up! | කට වහගන්නවා! | "Shutting my mouth" | කට වහගන්න! / කට වහපන්! |
| No, fuck off! | නෑ, කෙලවගන්නවා! | statement | නෑ, පලයන් යන්න! |
| Lock him up and break his legs! | ...කැඩුවා! | past tense | ...කඩපල්ලා! |

**Fix:** add these to the D1 override table. In fine-tuning, include short commands with their
imperative ending (-න්න / -පන් / -පල්ලා).

## D9. Swearing and slang flattened or mistranslated

- **Intensity dropped**: "Who the hell are you?" ⇒ "ඔයා කවුද?" (141 cues, 29 titles) ⇒ "උඹ කවුද යකෝ?"
- **One insult for everything**: "You whore!" and "Bloody perv!" ⇒ both "බැල්ලිගෙ පුතා!" (son of a
  bitch, which even gets the gender wrong for a woman) ⇒ "වේසි!" / "කාමුක බල්ලා!"
- "Fuck, she's my big sister." ⇒ "ෂික්, ..." (a made-up word) ⇒ "ඡෑ, එයා මගේ අක්කා." (or a stronger word, per site policy)
- "Oh, shit." ⇒ "ඔහ්, කෙලවනවා." (a verb) ⇒ "අයියෝ, ජරා වැඩේ." / "ඡෑ."
- "Shit." ⇒ කෙහෙල්මලක් (21 of 21 the same); "Fuck." ⇒ මගුලයි (13 of 13 the same)
- "you idiot" vs "you scoundrels": the insult is kept, but the pronoun stays polite (ඔයා) instead
  of the rude form (උඹ / තෝ). See D2.
- Pronouns: "you" ⇒ ඔයා almost everywhere. Use **උඹ/තෝ** for villains and fights, **ඔයා**
  between equals, and **ඔබතුමා / Sir** for judges, elders and officials.

**Fix:** a glossary of slang levels (mild ⇒ strong). In fine-tuning, include angry dialogue with
උඹ forms. Decide the site's policy first (keep strong swearing or soften it), then make it
consistent.

## D10. Idioms translated word by word

| English | Ours | Correct |
|---|---|---|
| I might be shitting bricks here | ගඩොල් කනවා | මට මෙතන බයේ මැරෙනවා |
| As in dig for dirt? | පොළොව හාරනවද? | කුණු හොයනවද? / රහස් අවුස්සනවද? |
| Give me a break | මට විවේකයක් දීලා | අනේ මට කරදර කරන්න එපා / අනේ යන්න බං |
| You make me sick | ඔයා මාව අසනීප කරනවා | ඔයා ගැන මට පිළිකුලයි |
| That's when it hit me | ඒක තමයි මට තේරුනේ (correct!) | |
| Oh my God | ඔහ්, මගේ දෙවියනේ (literal) | අනේ දෙයියනේ / අම්මෝ |
| big shot | ලොකු කෙනෙක් (correct!) | |
| You're breaking my heart | ඔයා මගේ හදවත කඩනවා (acceptable) | ඔයා මගේ හිත රිද්දනවා |

**Fix:** an idiom list in the fine-tuning set (English idiom ⇒ Sinhala idiom or plain meaning).

## D11. A clause or sentence dropped

140+ cues where the output is under 40% of the input length. NLLB tends to drop the second
clause or sentence:
- "She is in awe of your performance, as villagers were praising you." ⇒ "ගමේ අය ඔයාව අගය කරනවා."
  (first half missing)
- "The next day, the forest officials came home and seized my guns." ⇒ "මගේ ආයුධ අත්අඩංගුවට"
  (fragment)
- "Sheetal, you are alive? oh my god!" ⇒ "ශීතාල්, ඔයා පණපිටින්ද?" (exclamation dropped)
- "Coming through, coming through, coming through." ⇒ "එන්න, එන්න, යන්න." (meaning changed)
- Numbers lost in long lines: "Did you know that 29 of the last 35 champions" ⇒ no numbers;
  "the 100-crore first prize" ⇒ no amount.

The pipeline already retries cue by cue when a joined group comes out short (`MIN_JOINED_RATIO`),
but single-cue drops aren't checked. **Fix:** split on sentence ends before translating; flag
outputs under ~40% of the English length or with fewer digits than the English, and translate
those again (or with beam 4).

## D12. Stray leading "- " added

389 cues in 44 titles: a dash appears when the English cue had none ("What?" ⇒ "- මොකක්ද?",
"Yes?" ⇒ "- ඔව්..."). The model learned this from two-speaker subtitles.
**Fix (easy):** strip a leading "-" from the output when the English input didn't start with one.

## D13. Names translated, misread or spelt inconsistently; Latin left in

- Names translated as words: "Byeol" ⇒ බායි (bye), "Stark Industries" ⇒ ස්ටාක් කර්මාන්තශාලාව,
  "Middle-earth" ⇒ මධ්‍යම පෘථිවිය, "Green Light, Red Light" (game name) ⇒ හරිත එළිය, රතු එළිය.
- Inconsistent spelling in the same film: Vvaan ⇒ වවාන් / වාවන් / Vvaan; taffy ⇒ ටොෆි / චැෆි in
  one cue.
- Latin left in 489 cues: some names are written in Sinhala and others left in English in the
  same film ("Kwon Jong Uk", "Lee Yang Mi" vs ක්වොන් ජොං ඉල්). Acronyms (CCTV, DNA, MLA, ATM) are
  fine left in English.

**Fix:** a per-film name list: collect capitalised words from the English, transliterate each one
once, and swap them in consistently (or protect them with placeholders before NLLB and restore
them after).

## D14. Tag questions lost

"..., okay?", "..., all right?", "right?", "I trust?" are dropped, which turns a question or request
into a statement (about 70 of 11,256 questions, but noticeable):
- "Video-call me in ten minutes, okay?" ⇒ "...වීඩියෝ කෝල් එකක් දෙන්න." ⇒ "...දෙන්න, හරිද?"
- "Everything's going well, I assume?" ⇒ "...මම හිතනවා." ⇒ "හැමදේම හොඳින් යනවා නේද?"
- "What does it matter?" ⇒ "ඒකෙන් වෙනසක් නෑ." (acceptable rhetorical answer, keep)

**Fix:** fine-tuning pairs ending in හරිද? / නේද? / නැද්ද?

## D15. Words moved to the wrong cue when a sentence spans cues (pipeline)

Long sentences are joined across up to 3 cues, translated, then split back by English length
(`split_proportional`). Sinhala word order is SOV, so words end up under the wrong timing:
- "but if you so much as point a gun" ⇒ "ඒත් ඔයා මගේ බල්ලට" (the dog belongs to the next cue)
- "understand that" ⇒ "ගන්න උදව් කළා"
- "Though her Burra Katha lost their appeal over time..." ⇒ ends with "...එයාට කිසිදා"

The translation is right, but the cue timing feels off. **Fix:** split the Sinhala at clause
boundaries (comma, කියලා, නම්, ඒත්) and only fall back to length; or keep cues separate when each
cue is a full clause.

## D16. Bad source files (not the model's fault, but they reached the site)

- **Basic Instinct (1992)**: `english-done\Basic Instinct (1992)\Basic.Instinct.1992.1080p.BrRip.x264.YIFY.srt`
  is an **Arabic** subtitle saved in the wrong encoding (ÇáÈÏÇíå...). NLLB turned it into nonsense
  loops ("ෙවලාසන ෙවලාසන ෙවලාසන...", "⁇ ෂධීය නිෂ්පාදන සඳහා..."). **The published Sinhala subtitle is
  unusable: redo it from a real English file.** Prevention: before converting, reject a source
  with too few English words (or detect the language).
- **Scene (2026)**, HDTC: the OCR'd English has betting-site watermarks ("1XBET", "CXBET", 60 cues)
  and OCR errors ("leam", "lalled R T hoa i aa a inl") that were translated into nonsense. Remove
  `\b[0-9C]XBET\b` lines and flag OCR lines.
- **Delhi 2021 (2026)**: SDH labels "[Name]: text [Name2]: text" in one cue. The second speaker is
  lost in 215 cues and a stray ":" is left ("[Munna]: ..." ⇒ ": ..."). Fix: turn the labels into
  "- text / - text" two-speaker lines before translating.
- Song lyrics (♪) inside two-speaker cues are dropped. This looks intended; check that it is.

---

## What to do first (by effort and payoff)

1. **Post-processing (no retraining, one evening):** D1/D8 override table, D3 conjunct rejoin, D12
   dash strip, D6 suffix and verb-ending rules, D7 address words, D16 source checks. Fixes about
   5,000+ cues in the 50 films checked here.
   **Done 2026-12-04** in `scripts/translate_subs.py`: `SHORT_LINES` / `short_line()` (D1, D8),
   `fix_zwj()` + `SPLIT_STEMS` / `SPLIT_TAIL` (D3), `SPOKEN_PHRASES` + more `COLLOQUIAL` words (D6),
   `ADDRESS` (D7), dash strip in `translate_cues()` (D12), `split_speakers()`, the 1XBET watermark
   and the not-English check in `convert()` (D16). Re-applied to the audit lines: 6,158 of 69,412
   cues change. Stray dashes 389 ⇒ 0, split conjuncts 3,376 ⇒ 1,152 (the rest are mostly real word
   pairs like "මෙහෙන් යන්න"), formal brother/sister 701 ⇒ ~390. Made-up "I know / I'm leaving / let's
   go" on short sentences: all of them, once lines are converted again (each sentence is checked on
   its own). Not done: "සඳහා" ⇒ "වෙනුවෙන්" (often worse), D2/D4/D5/D9-D11/D14 (need context or
   training).
2. **Context (code change):** translate with the previous cue as context (D2, D14); cache key =
   previous line + line.
3. **Fine-tune NLLB-1.3B** on: short interjections with exact targets (D1), "No" by context (D2),
   spoken-register pairs (D6/D7/D9), idioms (D10), polarity pairs (D4). Start from
   `testset.jsonl` and add the hand-fixed lines `/convert-skill` already corrects. Measure with
   chrF++ on a held-out set of cues from 5 titles that aren't in training.
4. Re-run the review after each change: **`/review-skill`** (tool: `audit/audit.py`; runs are kept
   in `runs\<date>\`, and `runs\2026-12-04\` is the baseline before the first upgrade).
