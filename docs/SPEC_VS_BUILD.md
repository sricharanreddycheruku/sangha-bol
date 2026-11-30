# Round 1 spec vs what ships

Each Round 1 item, checked against the code in this repo. Shipped = works as written. Partly = ships in a
different or optional form. Not = not built, with the reason.

The biggest change from Round 1: **no backend by design.** The meeting must start with no keys and no accounts
(a Round 2 rule), and the group's money records stay on the shared phone. So every paid or cloud part from
Round 1 became optional or was dropped.

| Round 1 item | Status | What ships, and why | Where to check |
|---|---|---|---|
| Sarvam Saaras (speech in) and Bulbul (read-back) | Partly | Ships as an option. With `SARVAM_API_KEY` on our server, the mic uses Saaras v4 and read-back uses Bulbul v3. Without a key, the browser's speech recognition and voice plus 18 bundled clips run the meeting, so it starts with no keys. On real speakers: NOT VERIFIED YET. | `api.mjs` (`saaras:v4`, `bulbul:v3`), `src/sarvam.ts`, `tests/api.test.mjs` |
| Gemini Flash returns JSON | Partly | Ships only as a backup, not the main path. The rules parser reads every sentence first; only a miss goes to `gemini-2.5-flash` (JSON output) or the Sarvam chat model. The answer is checked, read back and saved only after "sare" (yes). Live Gemini is NOT MEASURED YET (our test key was refused). | `api.mjs` (`validateParse`), `src/parser.ts`, `docs/EVAL.md` |
| Dexie, encrypted | Not | Uses the small `idb` wrapper over IndexedDB, not Dexie, and the data is not encrypted on the phone. Instead every entry is SHA-256 hash-chained, so a changed record shows a red banner and fails the receipt check. | `package.json`, `src/store.ts`, `src/chain.ts`, `tests/receipts.test.ts` |
| Supabase sync | Not | No backend by design: data stays on the phone. An optional "Use on another device" sync runs on the app's own small server (no outside account), off by default. Checked in a two-browser headless test only. | `sync.mjs`, `src/sync.ts`, `tests/e2e/sync2.mjs` |
| Delete audio after 30 days | Not needed | No audio is ever stored. The browser path sends speech to the browser's recognition service; the Sarvam path passes the recording through `/api/stt` and our server writes nothing to disk. | `api.mjs` (no file writes), `src/store.ts` (entries only) |
| Meeting in airplane mode, sync on reconnect | Partly | After the first load, the keypad and typed box run the whole meeting with no signal; records stay in IndexedDB. Voice recognition needs a network: we do not claim offline Telugu recognition. If optional sync is on, it retries every 2 s and catches up when signal returns. | `public/sw.js`, `src/App.tsx` (offline banner), `src/sync.ts` |
| Re-ask below 0.85 confidence | Partly | No confidence number is used. The app takes 5 recogniser guesses, keeps the one that parses, asks the secretary when guesses disagree, reads every line back, and opens the keypad after 2 misses. | `src/speech.ts` (`maxAlternatives = 5`), `src/parser.ts`, `tests/parser.test.ts` ("alternatives that disagree are reported") |
| `synonyms.json` word list | Partly | One synonym table in code (Telugu script, romanised Telugu, Hindi, English) plus an editable "word = meaning" list in Settings, saved on the phone. Not a separate JSON file. | `src/parser.ts`, `src/store.ts` (`settings.synonyms`) |
| 14 seed members | Partly | The sample group "Sri Lakshmi Podupu Sangham" has 12 made-up members, not 14, to match the 12-member group in the Round 1 activity texts and its roll call of 12. | `src/sample.ts` |
| 4 acceptance tests | Shipped | All nine Round 1 voice steps run as one sealed meeting in `tests/r1_acceptance.test.ts`. Also covered elsewhere: Lakshmi's worked example, "yabhai" (50) short flag, correction keeps the original, hand-edited entry breaks the chain, close totals equal the entries with one CSV row per member, voice roll call. 820 tests in 52 files (30 Nov run). | `tests/r1_acceptance.test.ts`, `tests/ledger.test.ts`, `tests/rollcall.test.ts`, `tests/receipts.test.ts`, `docs/EVAL.md` |
| Under 15 s per turn | Not verified | Not measured on real phones: NOT VERIFIED YET. Measured headless: typed sentence to read-back 63 ms, and a sample meeting of 10 turns takes 40 taps (3 per turn). Reply after a lone yes or no went from about 2.5 s to about 1.25 s (headless, simulated speech, 30 Nov). The timing strip shows Listening, Understanding and Speaking times on the device for tester day. | `docs/EVAL.md`, `src/App.tsx` and `src/screens/SpeechTest.tsx` (timing strip) |

## Added after Round 1 (30 Nov)

Not in the Round 1 spec. Checked by unit tests and headless runs, not with real groups.

- Close check: members present without a turn and members not marked are listed before locking; closing anyway needs a second yes (`src/ledger.ts` `meetingGaps`, `tests/closegaps.test.ts`).
- Cash difference: if the counted cash is off the book, the app asks why and the reason is saved in the minutes.
- Loan receipts: a loan given gets a receipt code the borrower can check in Records (`tests/receipts.test.ts`).
- "Who is left" (te/hi/en) on roll call and turns says and shows the members not done.
- Short read-back ("All as due, Saraswathi, 100. Correct?") when every amount is what is due and the guesses agree.
- Faster reply after a lone yes or no (1.0 s of quiet instead of 2.5 s; headless measurement above).

Real SHG use and real-phone accuracy: NOT VERIFIED YET.
