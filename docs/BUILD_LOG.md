# Build log

What we changed, newest first. Each entry is one real change: what, why, what broke
and how we fixed it. Times are IST. Accuracy numbers come from [EVAL.md](EVAL.md).

We dictated our specs and the prompts we gave to the coding tool with Wispr Flow
instead of typing them. The app itself does not run on Wispr Flow.

## 28 Nov 2026

- **Docs, judge README, fresh screenshots, and measured counts.** Re-ran the full
  suite (`394 tests in 27 files`, `760/760` corpus at `100.0%`, held-out set 2
  `122/125` = `97.6%` / `118/121` = `97.5%` non-overlapping). Synced `README.md`,
  `docs/EVAL.md`, `docs/FACTS.md`, and `docs/DEMO.md` to `760` so they agree with
  `src/about.ts` and `tests/about.test.ts`. Rewrote `README.md` top-to-bottom for
  judges, added a 3-minute click-by-click video script in `docs/DEMO.md` matching
  the current labels (`Home > Reports`, `Type`, `Go to turns`), created the
  headings template in `docs/WISPR_FLOW.md`, and captured fresh `412 x 915`
  screenshots in `docs/shots/` from a fresh build (`?play` and Home).
- **Headless cross-viewport and backup checks.** Verified Hindi at `360 x 780`
  and Telugu/English at `1366 x 768` (0 horizontal overflow, 0 page errors),
  9-phrase `?speechtest` with manual override, two-device live sync on `server.mjs`,
  and tampered vs valid JSON backup restore in Reports.
- **Live `DEMO.md` dry run and accuracy fixes.** Ran the full `docs/DEMO.md`
  click-by-click walkthrough in headless Chrome against `server.mjs` and caught
  two script mismatches: correcting Lakshmi before saving leaves a single entry,
  whereas saving `100` first, clicking Back, and then speaking `vanda kaadu, rendu vandalu`
  produces the struck-through row in Passbook; and the Settings tamper test edits
  the last saved turn in IndexedDB (`Padma` when turns `4-10` are skipped via
  stepper jump, or `Bhavani` after a full `?play` meeting). Updated `docs/DEMO.md`,
  documented `cleanCode` normalization, CSV formula escaping, `tamperOne` target,
  `sync.mjs` chain verification, and `scripts/` in `README.md`, and re-verified
  the walkthrough with 0 page errors.

## 27 Nov 2026

**Night**

- **Competitor-informed UI and docs pass.** Reviewed public SHG tools and open-source ledgers: added responsive mobile Loan Book cards (no horizontal scroll at 360 px), visual repayment progress bar and a 5-point Panchasutra readiness card computed from real ledger state in Reports; added savings/loan balance summaries on Records member pills, a Passbook member jump switcher, group-name subtitle, loan repayment progress bar, print verification footer and printable `@media print` styles (without table column clipping) for Passbook/Reports; added a replay totals button and labeled receipt Copy buttons on Close; fixed mobile/laptop Turn and Close spacing under sticky nav and dock bars, improved disabled primary button contrast, capped Easy-read zoom on narrow phones, refined Telugu stamp wording in `aboutText.ts`, added quick savings/rate preset chips in Setup, and aligned `README.md` sync notes and comparison table with `docs/DEMO.md`.

**Late evening**

- **UI polish and accessibility pass (`ui-polish`).** Audited all screens in `te`,
  `hi` and `en` at `360x780` and `1366x768` in headless Chromium: fixed sticky nav
  overlap, brought all interactive controls to 48 px minimum height (from 248
  sub-48 px controls before to 0 after across 53 audited states), restored visible
  focus rings, kept keyboard focus on the next primary action across async
  saves, and added full keyboard inputs in Setup.
- **Reports, Passbook and Telugu wording.** Added at-a-glance meeting totals,
  short/unpaid member list and next-meeting loan dues in Reports; moved the
  member receipt code, next-due box and one-tap "Check this receipt" action to
  the top of Passbook and Records; unified spoken village Telugu terms across
  screens.
- **Docs and fresh screenshots.** Updated `README.md`, `docs/EVAL.md`,
  `docs/FACTS.md`, `docs/DEMO.md` (with the 3-minute script) to match the
  current counts (394 tests, 760 corpus phrases), added headings-only
  `docs/WISPR_FLOW.md`, and re-captured `docs/shots/*.png` from the built app.

**Evening**

- **Did you mean 500?** When a heard savings or instalment amount is 10, 100 or
  1,000 times off the due amount, the app asks "Did you mean 500?" before the
  read-back and shows two chips: take the due amount or keep what was heard.
  "avunu" takes it, "kaadu" keeps it, a new amount replaces it.
- **Roll call in one sentence.** Names said without commas were read as one name,
  so nothing was marked, and "kaadu" after the roll call read-back was not
  understood. Now each name is split out, the read-back adds "Not heard yet" for
  the rest, and "kaadu" takes back that sentence and asks again. It also asked an
  already-marked member next; fixed.
- **Come closer.** With the Sarvam voice on, the recorder measures how loud each
  take is against the room. A soft voice or a loud room now gets "please come
  closer to the phone" instead of a plain "again". The browser speech path gives
  no levels, so there it stays as before.
- **WhatsApp share.** Close can send the minutes and a passbook can send the
  member's receipt line and code through a WhatsApp link. Nothing leaves the phone
  until someone taps. Long Telugu minutes fall back to totals plus who paid short.
- **Parser fixes from a mock judging pass.** "paid 100 savings", "not 100, 200",
  "for a goat" and a lone amount when only one field is due now work.
  Tests went from 335 to 356, corpus from 718 to 726.

- **First-visit browser check in the repo.** `tests/e2e/firstvisit.mjs` serves the
  build, plays `?play&lang=en` headless and muted, checks the green done bar, the
  Rs 4,850 withdrawal and zero page errors, then types a turn on the ordinary page
  and waits for the read-back. It is a plain script, so `npx vitest run` skips it.
  First try failed: the typed box sits behind the "⌨ Type" button and the roll
  call button says "Go to turns", not "Continue". A typed instalment of 500 for a
  member with no loan was (rightly) blocked as an overpayment, so the check types
  only a savings amount.
- **Roll call says who it heard.** A mock judging pass found that a roll call
  sentence naming members did not say the names back. Roll call now reads those
  names out and asks when one is unclear. A loan request in
  the middle of turns now says "Loans come after turns", "next" at the Correct?
  question says "Say yes to save" instead of skipping, and an absent member's name
  on a turn says she is absent today. Tests went from 320 to 332.
- **Small phone fixes.** Loan left is shown before and after on the turn and the
  loan confirm. Start meeting sits above the fold at 360, 390, 1366 and 1920 px.
  Passbook cards fit 360 px. The over-owed warning shows once, not on every redraw.
- **Audio test with synthetic voices.** 40 phrases, two Sarvam voices, clean and
  with added noise: 160 clips through speech to text and our parser. First run 123
  of 160 right (76.9%), 4.4% wrong. Six parser fixes followed ("kantu" as
  instalment, a decimal that should ask, two names in one roll call sentence,
  "aayi nahi", "no" plus an amount at the confirm, a small number before an unknown
  word). After them 155 of 160 (96.9%), 0 wrong, but that is tuned on the same
  clips, so the first run is the number we quote. Synthetic voices, not real SHG
  members.

**Afternoon**

- **One-sentence loans.** One sentence now fills member, amount and months. It
  broke on member names that sound like numbers: "Bhavani" was read as 52.
  Names now win over number words.
- **Overpay and loose amounts.** An overpaid instalment gets a one-tap fix. A bare
  amount with no field word asks which field. Setup refuses words that are not
  names. Hindi "nahi aayi, baaki sab hain" marks one absent and the rest present.
- **Hindi purpose words.** A Hindi loan purpose word was read as a number, so 2,000
  became 2,010. Purpose words are never numbers now.
- **Field word ties.** "ఆయిదా 505" was read wrong because two field words tied.
  We added glued digits, "5k", half and quarter words and Telugu written tens.
- **Optional Sarvam voice.** A small proxy in `api.mjs` sends speech to text, text
  to speech and parse requests to Sarvam when the server has `SARVAM_API_KEY`. The
  key never reaches the phone. A field from the Sarvam parse is kept only if its
  number or name is in the transcript, and it is always read back. Without the key
  the browser voice, rules parser and keypad run the full meeting. We also ship
  18 short recorded voice prompts.
- **UI redesign.** We timed the old build first (throttled headless Chromium, 390
  px): typed sentence to read-back went from 74 ms to 63 ms; first paint got slower
  (568 to 660 ms) because of the voice check at start. Taps for the sample meeting
  went from about 80 to 40.
- **What we found trying it ourselves (14:00).** There was no way to mark everyone
  present in one go, browser auto-translate garbled the Telugu labels, the
  default voice sounded robotic, and the keypad and voice got out of sync.
  Fixes: one sentence marks the whole roll call or a whole turn, the page tells
  the browser not to translate it, a voice picker, and the keypad and voice now stay in sync.
- **Mock judge reviews.** Fixes from them: a negated "give" is a refusal, guards
  reset after a failed save, overpay blocked, a pending loan warns at close, the
  passbook says "Loan not given", PNG icons. Tests went to 243 in 20 files.
- **Held-out set 2.** 125 phrases written before any parser change and frozen by
  checksum. First run 112 of 125 (89.6%). After one parser round 117 of 125
  (93.6%). 122 of 125 after the audio round, which is not blind.

**Morning**

- **Stats card and "Try a sample".** Each meeting now shows how many entries came
  by voice, keypad or typing, corrections and seconds per turn.
- **Saving.** Entry and session are saved in one transaction, so a crash mid-save
  cannot leave half an entry. One open loan per member.
- **Hands-free.** After a read-back the mic opens again by itself on roll call and
  turns, and waits 2.5 s of silence before it stops.

## 26 Nov 2026

- **Reports.** Loan book, group health, minutes with print and share, restore from
  a JSON backup. A backup with one number changed is refused on restore.
- **Receipt codes.** Every paying member gets a short code from the hash chain, so
  she can check her entry later. The group setup is now covered by the chain too;
  before that, an edit to the group setup was not detected.
- **Parser corpus and held-out set 1.** The corpus is a regression guard (now 726
  of 726). Held-out set 1 scored 75.3% on its test half on the first run (67 of
  89). We later saw its misses, so it is dev data now, not an accuracy claim.
- **Speech test screen.** 9 phrases, each marked understood or not, with a CSV.
- **Read-back in words** with a fallback voice when the phone has no Telugu voice.
- **CI** runs the type check, tests and build on every push.
- **First version.** Event log in IndexedDB with a SHA-256 hash chain, ledger rules
  for savings, instalments and interest, a Telugu, Hindi and English parser, meeting
  screens for roll call, turns, loans, close and records, a small Node server and
  Docker.

## 23 to 24 Nov 2026 (Round 1)

- We wrote the product spec for Round 1 and checked it by building from it: a
  throwaway build passed its 23 tests and we looked at 14 screenshots. Review
  fixes went back into the spec before submitting.
- We checked every outside number against a source list. Three figures we had
  seen quoted could not be traced to a source, so we dropped them.
