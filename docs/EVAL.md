# Accuracy and checks

What we measured, how to re-run it, and what we have not measured yet.
All numbers below were produced on 27 Nov 2026 by the commands in "How to
re-run". Nothing here is estimated.

## Read this first

The phrase corpus measures our **parser on typed transcripts that the team
wrote by hand**. It does **not** measure speech recognition on real voices.
Real voices go through the browser's speech service first (Chrome, te-IN),
and we have not measured that part. No real SHG member has used the app yet.

## Summary

| Check | Result | Source |
|---|---|---|
| All tests | 313 passed, 0 failed, 23 files (measured 27 Nov, after the Sarvam and UI work) | `npx vitest run` |
| Phrase corpus (parser on typed text) | 705 of 705 understood (100.0%) | `tests/corpus.test.ts` |
| Tamper tests | 9 (all caught) | `tests/receipts.test.ts`, block "tamper tests" |
| Receipt tests | 6 | `tests/receipts.test.ts` |
| Money logic tests | 8 (plus 2 meeting-replay tests) | `tests/ledger.test.ts` |
| Speech on real voices | NOT VERIFIED YET | see table below |

## Phrase corpus

The files in `tests/corpus/` list what a speaker means and the words she might
say. The test runs each one through the parser and compares. The test fails if
the score drops under 95%. Every miss is printed.

| Set | Phrases | Understood |
|---|---|---|
| numbers (words and digits, Telugu, Hindi, English) | 175 | 175 |
| turns (savings, instalment, interest, corrections) | 102 | 102 |
| commands (start, present, absent, pause, yes, close and so on) | 161 | 161 |
| loans (amount, purpose, months, rate) | 93 | 93 |
| names (spoken name to member, sound-alikes) | 49 | 49 |
| noisy variants (numbers 44, turns 28, commands 16, loans 11, names 26) | 125 | 125 |
| **Total** | **705** | **705 (100.0%)** |

By language of the phrase: Telugu script 272 of 272, Telugu in English letters
132 of 132, Hindi 119 of 119, English 95 of 95, mixed 12 of 12, names 75 of 75.

What this means and what it does not:

- It checks that the parser reads what we expect from the words we thought of.
  Misses were treated as parser bugs and fixed, so 100% is a regression guard.
  It is not a score on phrases we had never seen.
- The "noisy" set holds typed misspellings and wrong-sounding spellings, the kind
  of text a recogniser may return. It is not recorded audio.
- A real recogniser may return different words, drop words or hear a different
  language. That is the open row in the table below.

## Held-out set 1 (now dev data)

This set is no longer called unseen. Its fixes went into the parser and its misses
were seen, and 51 of its 181 phrases also occur literally in the corpus, so it
overlaps what the parser was built on. We keep it as dev and regression data. The
honest accuracy numbers are in "Held-out set 2" below. The first-run score of this
set (75.3% on the test half) is kept here as history.

The 705-phrase corpus above was written next to the parser, so a high score there
proves little. To check for that, a second set was written first, before any parser
fix in this round, and kept separate so the 705 number keeps its meaning.

**How it was written.** 181 phrases in `tests/heldout/heldout.json`, taken from the
review's failure list and from what a Telugu SHG secretary or member might say:
Telugu script, romanised Telugu (Prakasam / Ongole forms), Hindi, English and mixed.
The expected meaning was written from what a person means, without reading the
parser code. It is not a recording of real voices; it is still typed text.

**Split rule.** Inside each category, the 1st, 3rd, 5th... phrase is "dev" (used to
find and fix bugs), the 2nd, 4th, 6th... is "test" (meant only for scoring; see the
note below on why it is not fully independent).
`tests/heldout.test.ts` prints both scores. Its floor on the test half is the
measured score rounded down to 5% (100%), so a later regression fails the build.

| Category | Dev | Test | Total |
|---|---|---|---|
| Numbers (and, zero, half forms, lakh, repeats, digits) | 23 | 22 | 45 |
| Turns (fields, asked field, correction) | 13 | 13 | 26 |
| Present / absent / next / yes / no / cancel | 21 | 20 | 41 |
| Loan requests (amount followed by months) | 11 | 11 | 22 |
| Months only | 4 | 4 | 8 |
| Member names (sample group, honorifics, strangers) | 20 | 19 | 39 |
| **Total** | **92** | **89** | **181** |

| | Dev | Test |
|---|---|---|
| Before fixes | 67 of 92 (72.8%) | 67 of 89 (75.3%) |
| After fixes | 92 of 92 (100.0%) | 89 of 89 (100.0%) |

Remaining misses in the test half: none.

**The honest number is the first run: 75.3% on the test half (67 of 89).** That
run came before any fix. The 100% after fixes is a regression guard, not an
accuracy score, because the test-half misses were seen before the fixes.

**Read the 100% with care.**
- The baseline run printed the test-half misses once, before the harness was changed to hide them. Fixes were then made from the dev misses and the review list only, but several test phrases (for example "she is not here", "kamalamma", "zero", "vanda vanda") are the same kinds of case the review named, so the fixes cover them. The test half is therefore less independent than a set written by someone else.
- Three expectations were adjusted after the baseline, all on dev items except the shared rule: spoken corrections ("hundred, no, two hundred") arrive as a correction object, so the harness applies it before comparing; "vaddu" and "వద్దు" accept `refuse` as well as `no`, because the app already uses `refuse` for them.
- "vanda vanda" is scored as 100: a repeated hundred is a stutter or a recogniser echo, and nobody says ten thousand that way.
- The set is small and typed. The real test is the speech test with real speakers below.

## Held-out set 2

**How it was written.** 125 phrases in `tests/heldout2/heldout2.json`, written by a
separate pass before any parser change in this round, then frozen by checksum
(sha256 `b0e184578d3015921e829dc29aa5d335ef2f7ec91f0e191c79685949f195c30d`). The
parser author did not read it. It is typed text (Telugu script 44, romanised Telugu
34, Hindi 26, English 18, digits 3), not microphone audio. It is never used to tune
the parser. `HELDOUT_SHOW=1 npx vitest run tests/heldout2.test.ts` lists the misses.

| Run | All 125 | The 121 phrases that appear in no other set |
|---|---|---|
| First run, before any parser change | 112 of 125 (89.6%) | 109 of 121 (90.1%) |
| After one parser round | 117 of 125 (93.6%) | 113 of 121 (93.4%) |

Four phrases also occur in the corpus, held-out set 1 or dev set 3, which is why the
121 line is the cleaner one. Misses still left: "kantu" (కంతు) is not known as an
instalment (4 phrases), "iravai yedu" (27), "vacchindi akka", the Hindi "आई नहीं है"
and the romanised "dobara boliye". The set stays frozen so the number stays honest.
This is still typed text. Accuracy on real Telugu voices on real phones is NOT
VERIFIED YET.

## Dev set 3

`tests/dev3/dev3.json`, 248 phrases (numbers, turns, commands, loans, months, rates,
names in Telugu, romanised Telugu, Hindi and English), written from meaning before
the parser round and used to fix it. Dev data, not an accuracy claim.

| Set | Before the parser round | After |
|---|---|---|
| Dev set 3 (248 phrases) | 232 of 248 (93.5%) | 247 of 248 (99.6%) |

## Tamper and receipt checks

"Tamper test" means one test inside the `tamper tests` block of
`tests/receipts.test.ts`. There are 9, all pass, and `tests/about.test.ts`
counts them so the About screen cannot drift:

| File | Tests | What they do |
|---|---|---|
| `tests/receipts.test.ts` | 9 | amount edited after the meeting; edit to a later entry; edit with the whole chain re-hashed (chain valid, member code gone); deleted turn; last entries cut off; two entries swapped; turn moved to another meeting; forged entry slipped in; changed time stamp, link or close entry |

What the chain covers: every saved entry, and the group setup (members, opening
balances, rate) for meetings that carry a group fingerprint, which is every meeting
made with this version and the sample meeting. Books made before that still load,
marked "group setup not covered", and a group edit made before the first
fingerprinted meeting is not detected. An overpaid instalment is saved and flagged,
and the loan goes down only by what was owed.

Two more groups of tests also attack the record but are not counted above:

| File | Tests | What they do |
|---|---|---|
| `tests/ledger.test.ts` | 2 | hand-edited entry and removed entry break the chain |
| `tests/reports.test.ts` | 2 | backup with a changed amount, and with a removed entry, is refused on restore |

6 receipt tests in `tests/receipts.test.ts` cover the receipt code itself: format and stability, typed-back
forms (any case, spaces, no dash, O for 0), one code per paying member, a good
code, an unknown code, and the code of a corrected turn.

Not covered: someone with the phone can delete the whole database. Nothing on
one device stops that.

## Money logic

`tests/ledger.test.ts` has 14 tests: 5 on the money rules (a worked example with
exact numbers, a short payment flag, a missed instalment, instalment rounding to
Rs 10, an out-of-range amount), 3 on cash to deposit (a negative result shows as
"withdraw" with no minus sign, in the screen and in the spoken totals; "sare"
alone gives everything as due), 2 on meeting replay (totals equal the entries,
a correction keeps the original) and 3 on the hash chain. `tests/reports.test.ts`
adds 13 tests on the loan book, group health, minutes, sharing and restore.

## Other tests

`npx vitest run` on 27 Nov 2026: 313 tests in 23 files, all passing. The files below, plus auto 6, books 16, robust 4, samples 5, scale 5, setupfmt 7, rollcall 20, trial 7, turnlogic 7 and heldout2 1.

| File | Tests | Covers |
|---|---|---|
| `tests/parser.test.ts` | 73 | numbers, joined number words, turns, corrections, commands, loans, member names |
| `tests/hints.test.ts` | 27 | every example phrase shown in the app, in all three languages |
| `tests/speech.test.ts` | 33 | recogniser guesses kept, read-back text and number words, voice fallback, late-loading voices, listening cap |
| `tests/speechtest.test.ts` | 14 | the 9 phrases, first-try verdicts, tally and CSV (with listen_ms and understand_ms) |
| `tests/about.test.ts` | 6 | the numbers on the About screen match the corpus, the held-out 2 file, the tamper block and the 95% floor |
| `tests/server.test.mjs` | 3 | bad URL gets 400, `/healthz` answers ok |
| `tests/api.test.mjs` | 16 | Sarvam proxy with a fake Sarvam: `/api/caps` on and off, the key only in the upstream header and never in a response, te/hi/en to te-IN/hi-IN/en-IN, size limit 413, per-address limit 429, timeout 504, AI answer checks (unknown field, bad number, unknown member) |
| `tests/sarvam.test.ts` | 16 | browser fallback when Sarvam fails or is off, voice choice, recorded clips, English letters for Telugu or Hindi flagged, AI backup kept only for numbers and names really said |
| `tests/corpus.test.ts` | 2 | the corpus above |
| `tests/heldout.test.ts` | 2 | the held-out set below, dev half and test half |

## Speed and taps (UI redesign, 27 Nov)

Measured in throttled desktop Chromium, not a real phone: headless Chromium, 4x CPU slowdown, 390x844, median of 5 fresh loads of `?sim&lang=en`. The old build was re-run right before the new one on the same machine.

| | Old UI | New UI |
|---|---|---|
| Main JS (gzip) | 309.60 kB (109.34 kB) | 304.57 kB (107.37 kB); Reports, About and Speech test load on demand (8.5, 7.4, 10.6 kB) |
| CSS (gzip) | 19.79 kB (4.65 kB) | 21.97 kB (5.15 kB) |
| First contentful paint | 568 ms | 660 ms |
| Start button ready | 629 ms | 732 ms |
| Typed sentence to read-back | 74 ms | 63 ms |
| Taps, sample meeting (12 members, 2 absent, 10 turns, 1 loan, lock), counted from the screens | about 80 | 40 (3 per turn: All as due, Yes, Next) |
| Taps, headless typed meeting (setup from one sentence, 4 members, 1 absent, 3 turns, 1 loan, lock) | | 22, same in Telugu and English |

The slower first paint comes from the voice check at start (the `/api/caps` and recorded-clip requests): the new UI with those two requests turned off measured 596 ms and 641 ms.

## NOT VERIFIED YET

| What | Status | What would verify it |
|---|---|---|
| Real SHG members finish a meeting unaided | NOT VERIFIED YET. No member has used it. | Watch 2 or 3 members or a village-organisation leader near Ongole; note where they get stuck |
| Telugu speech recognition accuracy on real phones and noise | NOT VERIFIED YET | The speech test below, on real phones, in a quiet room and a noisy one |
| Latency on low-end phones | NOT VERIFIED YET. The app shows Listening, Understanding and Speaking times, measured on the device. In our headless e2e runs the speech is simulated, so those numbers are not real-phone times. | Read the strip, and the `listen_ms` and `understand_ms` columns of the speech-test CSV, on a low-cost Android |
| iPhone and Safari | NOT VERIFIED YET. Chrome or Edge is the target. | Try the same path on an iPhone |
| Sarvam voice (Bulbul read-back, Saaras recognition, AI backup) on real speakers | NOT VERIFIED YET. Only checked with a fake Sarvam in tests and headless runs. | Run the speech test on a phone with the server key set |
| Telugu voice for the read-back on common phones | NOT VERIFIED YET. Many phones have none; the app falls back to Hindi or English and prints the numbers. | List the phones tried and whether a Telugu voice was present |

## Speech test with real speakers

The same 9 phrases as the in-app speech test (Home > Settings > Speech test).
One copy of the table per tester: first name only, phone model only. Count
first-try results only; a phrase that worked on the second try is a miss.
Results will be added here.

| No. | Phrase | Meaning | Testers | Understood first try | Heard instead (misses) |
|---|---|---|---|---|---|
| 1 | మీటింగ్ మొదలు పెట్టు | start meeting | | | |
| 2 | ఉన్నాను | present | | | |
| 3 | రాలేదు | absent | | | |
| 4 | సరే | yes, okay | | | |
| 5 | పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై | savings 100, instalment 1000, interest 70 | | | |
| 6 | వంద కాదు, రెండు వందలు | not 100, 200 | | | |
| 7 | నా బ్యాలెన్స్ ఎంత | what is my balance | | | |
| 8 | నాకు పది వేల అప్పు కావాలి | I need a 10,000 loan | | | |
| 9 | మీటింగ్ ముగింపు | close meeting | | | |

Testers so far: 0. Phones so far: none listed.

## How to re-run

Node 20 or newer.

    npm ci
    npx vitest run                         # all 313 tests
    npx vitest run tests/corpus.test.ts    # the corpus, prints accuracy and misses
    npx vitest run tests/receipts.test.ts  # the 9 tamper tests and 6 receipt tests
    npx vitest run tests/ledger.test.ts    # money logic and the hash chain
    npx tsc --noEmit                       # type check
    npm run build                          # production build

The corpus line looks like `corpus accuracy 705/705 = 100.0%`, followed by the
count per set and per language.

Real-user results go in [USER_TEST.md](USER_TEST.md). It is empty until someone
runs a meeting.
