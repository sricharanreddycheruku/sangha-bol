# Sangha Bol

**A women's self-help group (SHG) speaks its monthly meeting in Telugu, and Sangha Bol writes the books, reads every line back to the circle, and locks the record.** Also runs in Hindi, English, Bengali, Marathi, Tamil, Kannada, Odia, Malayalam and Gujarati (screens, read-back and spoken commands).

Every claim below carries one of three labels: **Measured** (a test or script in this repo gives the number),
**Design (not measured)** (how the app is built, not tested with people) or **Pilot target (not yet run)**.
Real SHG use and real-phone accuracy: NOT VERIFIED YET.


## For judges

| What | Where |
|---|---|
| Live app | **[sangha-bol-live.onrender.com](https://sangha-bol-live.onrender.com)** |
| Demo video | **[Watch on YouTube](https://www.youtube.com/watch?v=oySIGRCbPDI)** |
| Pitch deck (PDF) | [docs/deck.pdf](docs/deck.pdf) |
| 60 seconds, no keys, no microphone | On Home tap the play button **Play sample meeting** (or open `/?play&lang=en`). The 12-member sample group runs a whole meeting by itself on the Live screen in about 35 seconds and ends on the end card with **Cash to withdraw Rs 4,850** |
| Code | https://github.com/sricharanreddycheruku/sangha-bol-private |
| Run it | `docker compose up`, then open http://localhost:8080 |
| 3-minute demo script and paths | [docs/DEMO.md](docs/DEMO.md) |
| Say it any way | With keys set, a sentence the rules cannot read goes to `/api/intent`, which picks one action from a fixed list (amounts, next/back/skip, a name, a loan, a question, a page). It is still read back before saving, answers come from the books, and off-topic talk gets a short hint in the meeting language. Eval: [docs/INTENT_EVAL.md](docs/INTENT_EVAL.md) |
| Accuracy and checks | [docs/EVAL.md](docs/EVAL.md) |
| Round 1 spec against what ships | [docs/SPEC_VS_BUILD.md](docs/SPEC_VS_BUILD.md) |
| Every screen and error state, Telugu and English | [docs/SHOTS.md](docs/SHOTS.md) |
| Field notes (tests with Telugu speakers, not yet run) | [docs/USER_TEST.md](docs/USER_TEST.md) |
| Test numbers | Built into the app: the "How this meeting went" card on Close and in Reports counts minutes, % by voice, keypad, typed, and corrections |
| Fresh clone, no keys | `tests/e2e/acceptance.mjs` copies the repo to an empty folder with no `.env`, runs `npm ci` and `npm run build`, starts the server with no keys and plays the sample meeting to Rs 4,850 (8 of 8 checks, 30 Nov 2026) |
| Offline | `tests/e2e/offline.mjs` loads once, cuts the network, reloads from the service worker and runs roll call and two turns; the lines are still in IndexedDB after another reload (8 of 8 checks, 30 Nov 2026) |
| Voice under noise, per language | [docs/VOICE_NOISE.md](docs/VOICE_NOISE.md): 64 phrases in te, hi, en, bn and ta through Sarvam TTS, `/api/stt` and our parser, 84% right clean and 86% with crowd noise at 10 dB SNR (synthetic voices) |
| Android app | `android/` wraps the live app as a Trusted Web Activity (package `app.sanghabol.twa`); the signed APK (`android/sangha-bol.apk`) is shown on a phone at the demo. Built and signature-checked; not yet installed on a real phone |
| Phone speed and Safari | Lighthouse mobile on a local build, median of 3 runs: Performance 94, Accessibility 96 (two flagged items fixed since), Best Practices 100, SEO 100, first load 342 KiB. The judge path (194 checks) and a full meeting in Telugu and English also pass in WebKit, the engine behind Safari (headless, not a real iPhone) |
| Bank / federation view | Home > Reports > **Bank / federation view**: read-only totals, each member's savings, loan and missed instalments, Panchasutra check, last meetings, Print and Share summary |
| Every outside number and its source | [docs/FACTS.md](docs/FACTS.md) |
| Real use numbers | NOT VERIFIED YET: no tester data yet. On tester day `scripts/tester-stats.ts` adds up tester backups into a counts file (plan in [docs/USER_TEST.md](docs/USER_TEST.md)) |
| Build log | [docs/BUILD_LOG.md](docs/BUILD_LOG.md) |
| Wispr Flow notes | [docs/WISPR_FLOW.md](docs/WISPR_FLOW.md) |
| Phone line (a member calls in her saving) | [docs/PHONE.md](docs/PHONE.md) |

### Five phrases to type

Open `/?sim&lang=en`, tap the big white mic, type `everyone is present`, then any one line below (the typed box goes through the same path as speech). Each was checked on 12 Dec 2026 with the word rules alone, so they work with no key and no network:

| Type this | The screen says | Saved as |
|---|---|---|
| `Lakshmi podupu rendu vandalu, vaayida veyyi, vaddi debbai` (Telugu, English letters) | Lakshmi paid ₹1,270 | savings 200, instalment 1,000, interest 70 |
| `లక్ష్మి పొదుపు వంద, వాయిదా ఐదు వందలు` (Telugu script) | Lakshmi paid ₹600 | savings 100, instalment 500; marked 500 short |
| `Lakshmi bachat do sau, kisht ek hazaar, byaaj sattar` (Hindi) | Lakshmi paid ₹1,270 | savings 200, instalment 1,000, interest 70 |
| `Lakshmi savings 150, instalment 500, interest 70` (English) | Lakshmi paid ₹720 | savings 150, instalment 500, interest 70; marked 500 short |
| `Lakshmi সঞ্চয় একশো, কিস্তি এক হাজার, সুদ সত্তর` (Bengali, open with `lang=bn`) | Lakshmi জমা ₹1,170 | savings 100, instalment 1,000, interest 70 |

Clear payments save at once and are said back; a doubtful one, a loan and closing always ask first. A 5-minute path with exact lines in English, Telugu and Hindi is in [JUDGES.md](JUDGES.md).

### Round 1 promises in the code

| Round 1 said | Where it is |
|---|---|
| Start by voice, roll call by name, "unnanu" / "raaledu" | `src/screens/RollCall.tsx`, `src/rollcall.ts` |
| Each member speaks her own line | `src/parser.ts` (rules parser), `src/screens/Turn.tsx` |
| Interest checked against the group rate and her dues, in code, not by a model | `expectedFor` in `src/ledger.ts` |
| Her line read back to the whole circle; "sare" saves it | `say.readBack` in `src/i18n.ts`, `src/screens/Turn.tsx` |
| Correction by voice ("vanda kaadu, rendu vandalu"); the old entry stays | `src/parser.ts` (`no` command), `src/screens/turnLogic.ts`, hash chain in `src/chain.ts` |
| Short payment flagged at once | `shortfalls` in `src/i18n.ts` |
| Loan request, group agreement, "ivvandi" into the minutes | `src/screens/Loan.tsx`, `src/loanRules.ts` (two-thirds quorum), `src/reports/minutes.ts` |
| "naa balance entha?", "Lakshmi appu inka entha undi?" | `say.balance` in `src/i18n.ts`, `src/screens/Turn.tsx`, `tests/balanceAsk.test.ts` |
| Close reads totals and cash in hand; "sare" locks; a file for the bookkeeper | `src/screens/Close.tsx`, `src/reports/reconcile.ts` (cash count), `toCSV` in `src/ledger.ts` (LokOS-ready CSV) |
| No signal or two misses: keypad, amounts still read aloud | `say.noSignal` in `src/i18n.ts`, keypad mode in `src/App.tsx` |
| Telugu, Hindi, English and mixed speech | `src/parser.ts`, `src/lang/` (seven more languages added in Round 2) |

## Judge in 60 seconds

1. `docker compose up`, then open http://localhost:8080/?play&lang=en (no keys, no microphone).
2. Watch the sample meeting play by itself on the Live screen in about 35 seconds: one sentence for roll call, payments with a short payment kept as "due Rs 50", a spoken fix, a loan, close with the cash to withdraw. Tap **Records** on the end card.
3. Tap the green bar when it finishes to go back. Open **Reports** for the loan book and minutes, and `?screen=about` for the checked numbers.
4. To hear it work by voice: open http://localhost:8080 in Chrome or Edge with a microphone and internet, tap the green mic and say "meeting modalu pettu".

## What problem it solves, and how

An SHG of 10 to 15 women runs its own small bank once a month. The meeting is spoken, but one person writes the
books and the rest must trust the page; only 15% of SHGs keep good records (MicroSave, APMAS studies), and in AP
leaders often hold the members' passbooks (The Hans India, 2017). Sangha Bol takes each member's line by voice,
checks it against what she owes, reads it back aloud to the whole circle, and adds it to a SHA-256 hash-chained log
that shows a red banner if anything changes after the meeting.

| Claim | Label | Evidence |
|---|---|---|
| The nine Round 1 voice steps (start, roll call, turn, read-back, correction, short flag, loan, balance, close) run end to end | Measured | [tests/r1_acceptance.test.ts](tests/r1_acceptance.test.ts) |
| 1821 of 1821 typed corpus phrases parse right (written with the parser, a regression guard) | Measured | [docs/EVAL.md](docs/EVAL.md#phrase-corpus) |
| Held-out set 2, frozen before any parser change: 112 of 125 (89.6%) on its first run | Measured | [docs/EVAL.md](docs/EVAL.md#held-out-set-2) |
| With one recognizer guess, reading back only risky lines saved no wrong line silently on the test half, against 148 of 720 with no read-back (seeded damage, not real speech) | Measured | [docs/EVAL.md](docs/EVAL.md#silent-errors-seeded-recognizer-damage) |
| A hand-edited entry breaks the chain and fails the member's receipt check | Measured | [docs/EVAL.md](docs/EVAL.md#tamper-and-receipt-checks) |
| A member who hears a wrong amount read back says so and it is fixed | Design (not measured) | [docs/USER_TEST.md](docs/USER_TEST.md) |

## Why voice works better than a form here

| Claim | Label | Evidence |
|---|---|---|
| The meeting already happens out loud; only the paperwork does not, so voice adds no new step | Design (not measured) | [docs/FACTS.md](docs/FACTS.md) (NABARD: write the books during the meeting) |
| A member who cannot read checks her own line by ear: every line is read back in her language | Measured that the read-back is made ([step 3](tests/r1_acceptance.test.ts)); that she catches errors is Design (not measured) | [docs/EVAL.md](docs/EVAL.md#silent-errors-seeded-recognizer-damage) |
| Every line is read to the whole circle, so the group checks the record, not only the leader | Design (not measured) | [docs/USER_TEST.md](docs/USER_TEST.md) |
| Nobody types Telugu on a small phone while counting notes; the keypad stays as a fallback | Design (not measured) | [docs/SHOTS.md](docs/SHOTS.md) |
| Telugu mixed with English words is understood, as people really say it | Measured (typed text, 47 of 47 code-mixed phrases) | [docs/EVAL.md](docs/EVAL.md#telugu-coverage-typed-corpus) |
| The books are done when the meeting ends: close locks the record and gives the CSV | Measured | [tests/r1_acceptance.test.ts](tests/r1_acceptance.test.ts) step 8 |

## Who it is for, and how many users there could be

The secretary or leader holds one shared phone; every member speaks her own line and hears it read back.
Bookkeepers get a LokOS-style CSV the same day.

| Claim | Label | Evidence |
|---|---|---|
| LokOS lists 94.16 lakh SHGs and 10.03 crore SHG members across India | Source (PIB, 2026) | [docs/FACTS.md](docs/FACTS.md) |
| Telangana has 4,36,372 SHGs with 46,84,429 members, groups of 10 to 15 women | Source (Telangana SERP, 2026) | [docs/FACTS.md](docs/FACTS.md) |
| Only 64.1% of rural AP women aged 6 and over ever attended school, so a spoken, read-back record matters | Source (NFHS-6, 2023-24) | [docs/FACTS.md](docs/FACTS.md) |
| One phone per group is enough: 57.5% of rural AP women have a phone they use themselves | Source (NFHS-6, 2023-24) | [docs/FACTS.md](docs/FACTS.md) |
| Secretaries finish a meeting unaided | Pilot target (not yet run) | [docs/USER_TEST.md](docs/USER_TEST.md) |

## What it depends on, and what happens if it gets costly or stops

Nothing paid is needed to run a meeting. Money rules are fixed code, not an AI model.

| Part | Needs | Cost today | If it gets costly or stops | Label |
|---|---|---|---|---|
| Speech in | Browser Web Speech API in Chrome or Edge (online; Chrome's on-device mode when the phone has it); offline voice pack for 9 Indian languages | Rs 0 | The keypad and typed box run the whole meeting through the same parser | Measured (`tests/e2e/voice.mjs`, `tests/e2e/offlinepack.mjs`, headless) |
| Optional Sarvam voice (Saaras in, Bulbul out) | `SARVAM_API_KEY` on our server | Paid per use | Remove the key: browser voice and 18 bundled clips take over; a failed call falls back at once and Sarvam is skipped for a minute | Design (not measured on real speakers) |
| Optional AI parse backup (Sarvam chat first, Gemini as backup) | `SARVAM_API_KEY` or `GEMINI_API_KEY` | Paid per use | Only used when the rules parser misses; without it the app asks again and opens the keypad after two misses | Measured on typed misses ([EVAL](docs/EVAL.md#ai-backup-live)) |
| Speech out | Browser `speechSynthesis` | Rs 0 | No Telugu voice: Hindi or English voice offered; every read-back is also on screen | Design (not measured) |
| Records | IndexedDB on the phone | Rs 0 | No server, no account; CSV and JSON export, restore from backup | Measured ([tests](docs/EVAL.md#other-tests)) |
| Hosting | Any static server (`server.mjs`, Docker) | Rs 0 | Works offline after first load; voice recognition offline once the voice pack is downloaded | Measured (headless) |

| What goes wrong | What the app does | Label |
|---|---|---|
| Network drops | Amber banner, keypad and typed box, nothing lost; the banner clears when signal returns | Measured (`?error=network`, [shots](docs/SHOTS.md)) |
| No Chrome (no speech recognition, for example Firefox) | Banner, keypad and typed box; English-letter guesses for Telugu are never read as money | Measured (`tests/speech.test.ts`, no recogniser) |
| Mic blocked | Banner, keypad and typed box, same parser | Measured (`?error=mic`) |
| Nothing understood | Says "again" and asks once more; after two misses the keypad opens | Measured ([tests/r1_acceptance.test.ts](tests/r1_acceptance.test.ts) step 9) |
| Reload in the middle of a turn | Saved lines are in the log; the meeting reopens at the first member with no turn saved | Measured (`tests/back.test.ts`, `tests/e2e/voice-reload.mjs`) |
| Name not on the list | A name that matches no member is not used, close names make the app ask which one, and a nickname picked once is learned on this phone | Measured (`tests/corpus/names.json`, `tests/turnlogic.test.ts`) |

## Launch plan: first users and growth

| Step | Who | What we measure | Label |
|---|---|---|---|
| 1. Test with Telugu speakers acting as secretary | Friends and family, sample group | Meeting finished unaided, taps, minutes, corrections (the in-app "How this meeting went" card) | Pilot target (not yet run) |
| 2. One village organisation near Ongole, Prakasam district, through SERP or an NGO | Bookkeepers first, then group leaders | Books complete when the meeting ends; mismatches at audit; bookkeeper time per group; members who can state their own balance; days to prepare a loan file | Pilot target (not yet run) |
| 3. More groups in AP and Telangana, then Hindi-speaking states | Bookkeepers train leaders in a practice meeting | The same five numbers against paper groups | Pilot target (not yet run) |

Why AP first: AP leads India in SHG bank credit (Rs 15,229.40 crore by 15 Sep 2026, Deccan Chronicle), and the
government already accepts minutes made from spoken meetings (SabhaSaar, used by over 1 lakh panchayats by Jan 2026, PIB).
Sources for every number: [docs/FACTS.md](docs/FACTS.md).

## Who pays

Groups never pay. The buyer is whoever pays for SHG bookkeeping today.

| Claim | Detail | Label |
|---|---|---|
| Today's cost | A paid e-bookkeeper, mostly not a member, writes the books for Rs 2,000 a month | Source (Elets eGov, 2010; [FACTS](docs/FACTS.md)) |
| Our cost to run a group | Rs 0 with no keys: static hosting, browser and on-phone speech, records on the phone. The Sarvam voice and AI backup are optional and paid per use | Measured (keyless runs, `tests/e2e/privacy.mjs`) |
| Buyer | State rural livelihood missions (SERP in AP and Telangana) and banks that lend to SHGs, per group per year; NGOs running SHG programmes | Pilot target (not yet run) |
| What they get | Books done when the meeting ends, LokOS-ready CSV, a tamper-evident record (over Rs 56 crore was siphoned through fake SHGs in AP, 2019 to 2024), and a loan file with the Panchasutra check | Design (not measured) |
| Why it is hard to copy | Money rules in fixed code with read-back and spoken yes; hash-chained records; 10 languages; works with no internet and no keys | Measured (tests in [docs/EVAL.md](docs/EVAL.md)) |

The price per group is not set yet; the first pilot measures bookkeeper time saved per group, which sets it.


## Screenshots

Phone size (390 x 844), sample group, current build. Turn is in Telugu, the rest in English:

| | | |
|:-:|:-:|:-:|
| <img src="docs/shots/home.png" width="180" alt="Home"> | <img src="docs/shots/turn.png" width="180" alt="Turn"> | <img src="docs/shots/close.png" width="180" alt="Close"> |
| Home: 4 meeting steps, start meeting, records status | Turn (Telugu): heard/due tags, short-payment alert, read-back, loan left | Close: cash to withdraw Rs 4,150, totals, lock |

## Run it

```sh
docker compose up
```

Then open http://localhost:8080. No API keys, no accounts, and no database server are needed. Use `docker compose up --build` if rebuilding from source, or `PORT=9090 docker compose up` if port 8080 is busy.

Without Docker (Node 20 or newer):

```sh
npm ci && npm run build && PORT=8080 node server.mjs
```

Keys are optional. To use them, copy `.env.example` to `.env` and fill in `SARVAM_API_KEY` and/or `GEMINI_API_KEY`; both `docker compose up` and `node server.mjs` read that file (real environment variables win). With no `.env` the app starts the same way and uses the phone's own speech.

## What works without keys and what needs them

| Part | Without keys | With optional server keys |
|---|---|---|
| Full monthly meeting (roll call, payments, corrections, loans, close) | Works completely via browser voice, typed box, or number keypad | Same meeting flow |
| Speech recognition (voice in) | Browser Web Speech API (`te-IN`, `hi-IN`, `en-IN`, `bn-IN`, `mr-IN`, `ta-IN`, `kn-IN`, `od-IN`, `ml-IN`, `gu-IN`) in Chrome or Edge (needs internet) | `SARVAM_API_KEY`: records audio on the mic and sends it through `/api/stt` to Sarvam Saaras v4 (needs internet). With `GEMINI_API_KEY` too, Gemini hears the take if Sarvam is slow or fails. With only `GEMINI_API_KEY`, Gemini is the main listener for Telugu and the other seven languages, and the browser keeps Hindi and English. With neither, `WISPR_API_KEY` sends the mic to Wispr Flow (`src/wisprStream.ts`) |
| Spoken read-back (voice out) | Browser `speechSynthesis` plus 18 bundled clips under `public/voice/`, with Hindi or English fallback if the phone lacks a Telugu voice | `SARVAM_API_KEY`: `/api/tts` returns Sarvam Bulbul v3 speech (default `priya`); falls back to browser voice if Sarvam fails. With only `GEMINI_API_KEY`, Gemini speech (voice Kore) when quota allows (the free tier is small); see "Server voice by Gemini" below |
| Understanding words | Deterministic rules parser (`src/parser.ts`) in the browser, offline capable | `SARVAM_API_KEY` (Sarvam chat `sarvam-105b-conversations`, tried first) with `GEMINI_API_KEY` (`gemini-3.5-flash-lite`) as the backup, on `/api/parse` only when the rules parser misses; suggestions are read back and wait for "yes" |
| Keypad and typed box | Works fully offline once loaded; completes every meeting step | Same |
| Ledger, hash chain, receipts, CSV/JSON export, Reports | Stored locally in IndexedDB; SHA-256 chain and 6-char receipt check work offline | Same |
| Live two-device sync | Off by default; "Use on another device" uses `/api/sync` on `server.mjs` with no external key | Same |
| Phone line | Off | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `PHONE_GROUPS`, `PHONE_ADMIN_TOKEN`: a member rings a Twilio number, says her name and saving, hears it back and says yes; the line waits in Records until the secretary hears it and says yes, and only then is it saved ([docs/PHONE.md](docs/PHONE.md)). Checked with simulated Twilio requests only; real calls NOT VERIFIED YET |

## Honest limits

- **Offline voice needs a one-time download, and is checked on synthetic voices only.** By default the browser Web Speech API (Google in Chrome, Microsoft in Edge) and Sarvam Saaras send audio online. Offline listening needs the voice pack (about 138 MB per language, downloaded once in Settings) or Chrome's own on-device speech where the phone offers it. The pack was checked with synthetic voices and a headless browser, not with SHG members on a low-cost phone. Without the pack and without internet, the keypad and typed box run the entire meeting.
- **Offline read-back voice covers 5 languages, and is checked on itself.** It covers Telugu, Gujarati, Kannada, Marathi and Tamil (82 to 96 MB once); Hindi and the other languages use the phone's or the server's voice. Its clarity was measured by our own offline pack hearing it back (Telugu 39 to 41 of 45 amounts over two runs, the other four 28 to 34 of 45), not by people; on a low-cost phone the first sentence may take longer than in our headless runs (NOT VERIFIED YET), and after 8 s (20 s while it loads) the phone's voice takes over.
- **Real phones and real SHG use: NOT VERIFIED YET.** No real SHG member has used the app yet. Browser recognition accuracy in noisy village rooms, Telugu read-back voice availability, and latency on low-cost Android phones are NOT VERIFIED YET.
- **Accuracy numbers are on typed phrases and synthetic audio, not real voices.** The `1821/1821` (`100.0%`) corpus score is a regression guard written alongside the parser. Frozen held-out set 2 (typed text) scored `112/125` (`89.6%`) on its first blind run (`109/121` = `90.1%` non-overlapping) and `124/125` (`99.2%`) now, after later parser updates (not blind). The 160-clip audio test used Sarvam Bulbul synthetic voices (`76.9%` right and `4.4%` wrong first run; `96.9%` right after tuning on that set), not phone mics or SHG members.
- **AI backup numbers (live, 30 Nov).** In `tests/ai_live/`, with both keys (Sarvam chat first, Gemini backup) the AI rescued `28` of `30` typed parser misses and made `0` right answers wrong (`51/51` hits, `16/16` asked; AI median 196 ms, max 480 ms). Sarvam is asked first; Gemini is only the backup. Typed text, not real speech. The parser-only half was re-run after the last parser changes (30 Nov, no keys) and is unchanged at `12/30`, `51/51`, `14/16`; the AI half needs paid keys and was not re-run.
- **Live two-device sync.** Off by default; verified in a two-browser headless test only. Real-phone sync is NOT VERIFIED YET.
- **Other limits.** Chrome or Edge on Android is the target (a real iPhone is NOT VERIFIED YET; Safari's engine passes the judge path and a full meeting in headless WebKit). The sample group ("Sri Lakshmi Podupu Sangham") and its 12 members are made up. Editing an individual member in an existing group is not built (create a new group via Settings > New group). There is no direct bank or LokOS API integration; Records exports a LokOS-style CSV for a bookkeeper. The finale additions listed under "What it does" are checked in unit tests and headless browser runs only; on real phones and with real SHG members: NOT VERIFIED YET.

## One turn, start to end

Example: on Lakshmi's turn she says "పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై" (podupu vanda, vaayida veyyi, vaddi debbai). The app fills savings 100, instalment 1,000 and interest 70 on her line, checks them against what she owes, reads them back ("Lakshmi garu, podupu 100, vaayida 1,000, vaddi 70. Sarena?") and saves the line when she says "sare".

### More screens

| | | |
|:-:|:-:|:-:|
| <img src="docs/shots/records-receipt.png" width="180" alt="Records receipt check"> | <img src="docs/shots/reports.png" width="180" alt="Reports"> | <img src="docs/shots/about.png" width="180" alt="About"> |
| Records: a verified receipt check | Reports: meeting totals and who paid short | About and data |

### What is real

| Part | Status |
|---|---|
| Voice meeting, read-back, money rules, books, receipts | Works. After the first load, everything runs offline; speech recognition offline needs the voice pack (Settings) |
| Sarvam voice | Used only when the server has `SARVAM_API_KEY`; otherwise the browser's speech recognition and voice. Live check (30 Nov, `scripts/voice-roundtrip.mjs`): 22 of 22 Telugu and Hindi meeting phrases spoken by Bulbul came back as text through our `/api/stt`, median about 190 ms; across runs Saaras sometimes heard "సయి" for "సరే" and "मादो" for "मत दो", both of which the parser now reads correctly (tested). Under crowd noise at 10 dB SNR, 55 of 64 phrases in five languages were right ([docs/VOICE_NOISE.md](docs/VOICE_NOISE.md)). Synthetic voice, not a phone mic. On real speakers: NOT VERIFIED YET |
| AI backup | Text rescue on our server: Sarvam chat (`SARVAM_API_KEY`) tried first, Gemini (`GEMINI_API_KEY`) if Sarvam is slow or fails. Only runs when the rules parser misses or a read-back correction cannot be placed. On 30 typed misses it rescued 28 (Gemini alone: 20); on 51 parser hits it changed none (Run 4, 30 Nov, docs/EVAL.md). Output is read back and waits for "yes". On real speech: NOT VERIFIED YET |
| LokOS | Records gives a CSV, one row per member with attendance, savings, principal, interest, fine, new loan, and purpose. Nothing is sent to LokOS |
| Live sync, phone and laptop | Off by default. "Use on another device" keeps one JSON copy on the app's own server and gives a join link; devices push and pull every 2 s. Checked in a two-browser test only; on real phones: NOT VERIFIED YET |
| Sample group and members | Made up, not real people |
| Real SHG use | NOT VERIFIED YET. No member has used it |

### Round 2 brief, point by point

| The brief asks | Sangha Bol |
|---|---|
| The main task is done by speaking | The whole monthly meeting runs by voice: start, roll call, each member's amounts, corrections, loans, close, and lock. The keypad and typed box are the fallback. |
| One core flow, end to end | Meeting to read-back to locked record to minutes, cash to deposit or withdraw, CSV for the bookkeeper, and a receipt code each member can check later. |
| A real problem | SHG books are written by one person and the rest must trust them; only 15% of SHGs keep good records (MicroSave 2018, 2006 data). Sources in [docs/FACTS.md](docs/FACTS.md). |
| Starts with one command and no keys | `docker compose up`, open http://localhost:8080. No keys, no accounts. Sarvam and Gemini keys are optional; without them the browser voice, rules parser, and keypad run the full meeting. |
| Own code | Over 14,000 lines of TypeScript in `src/` (18,900 lines across 138 `.ts` and `.tsx` files), `server.mjs`, `api.mjs`, `sync.mjs`, `phone.mjs`, and `tests/` (1,600 tests in 106 files). Third-party word lists are noted in `THIRD_PARTY.md`. |
| A few real users finish the task unaided | NOT VERIFIED YET. A test with Telugu speakers acting as secretary is planned; results go in [docs/USER_TEST.md](docs/USER_TEST.md). Real SHG use: NOT VERIFIED YET. |

### How Sangha Bol compares

Checked against existing SHG tools in [docs/FACTS.md](docs/FACTS.md) and public open-source repos:

| Tool | What it does | Where Sangha Bol differs |
|---|---|---|
| LokOS (PIB, Jul 2026) | Official national SHG ERP for e-bookkeepers; no live voice meeting entry | Captures the live meeting by voice in Telugu, Hindi, English and seven more Indian languages and exports LokOS-ready CSV |
| AP Mana Dabbulu Mana Lekkalu (Feb 2026) | Member account checker; voice used for complaints only | Records roll call, savings, loans and close out loud with circle read-back |
| `SahnawazL/SHG-maintenance` (GitHub) | React date calculator for weekly schedules, resolution text and group ID card (nothing saved) | Persistent IndexedDB ledger, SHA-256 hash chain, loan balances, printable passbooks and Panchasutra checks |
| `lokendraparihar-9977/VoiceKhata-AI` (GitHub) | Kirana credit ledger (Hindi/Hinglish) needing a live backend and LLM | Starts with `docker compose up` and zero keys; deterministic money rules; SHG roll call, loans and circle read-back |
| SHG Sahayak / Smart Bachat | Typed SHG tracker (voice listed as future work) / English-only tracker | Working Telugu/Hindi/English voice path today plus full keypad and typed fallback |

### How we used Wispr Flow

- We used Wispr Flow to dictate our specs and build prompts instead of typing them.
- It was a faster way to write down detailed rules such as the ledger logic, voice commands, and error states.
- The app can listen through Wispr Flow: with `WISPR_API_KEY` on the server (and no Sarvam or Gemini listener), the server makes a five-minute client token and the mic streams to Wispr Flow's socket (`src/wisprStream.ts`); the key never reaches the browser. Checked against a mocked Wispr server in `tests/wispr.test.ts` and `tests/wisprapi.test.mjs`; against the live service: NOT VERIFIED YET. Otherwise speech uses the browser's Web Speech API, or Sarvam and Gemini when their keys are set.
- The typed box is Wispr-ready: open **Type** and dictate with Wispr Flow (or a phone keyboard mic). When a whole phrase lands at once, it is sent after a 1.2 s pause, with no Enter; one letter at a time never auto-sends, and the read-back still waits for a yes. Design (not measured).
- Template for team notes and screenshots: [docs/WISPR_FLOW.md](docs/WISPR_FLOW.md).
- Dictionary pack: [docs/wispr-dictionary.csv](docs/wispr-dictionary.csv) holds member names and Telugu and Hindi number and money words for a secretary's Wispr Flow dictionary, made by `scripts/wispr-pack.ts` from the parser's word table. Design (not measured): not tested inside Wispr Flow.

### 90-second judge path

The first visit loads a sample group, "Sri Lakshmi Podupu Sangham", with 12 sample members (not real people). Full click-by-click steps and the 3-minute video script are in [docs/DEMO.md](docs/DEMO.md).

1. Open the app. Tap **English** at the top if you do not read Telugu.
2. Tap **Play sample meeting** on Home (or open `http://localhost:8080/?play&lang=en`). It plays on the Live screen in about 35 seconds with no microphone and no network. The lines, read by the phone's own rules: start, one sentence marking everyone present except Rani and Mary, three amounts for Lakshmi, a fix ("150, no" style: Anjamma savings 100, no no, 150), a short payment for Padma (she keeps "due Rs 50" in amber), "Everyone else paid in full", a Rs 10,000 goat loan for Venkayamma (ten months, then yes), and "Meeting is over" (then yes). It ends on the end card: **Cash to withdraw Rs 4,850**, a receipt code and a **Records** button. Do not tap the bar until step 8: the dark "Demo playing" bar turns green ("Sample meeting done ... tap to go back to your books") when it finishes, and tapping it restores your own books.
3. Tap **Records** on the end card. There, tap **Bhavani** under **Passbook** and copy her **Latest receipt** code. Go back (`← Records`), enter it under **Check my receipt**, and tap **check**. It shows **Match** and **Records are intact**.
4. Return to **Home** (`← Home`), open **Settings > Demo and help**, tick **Show demo tools**, and tap **Edit one saved amount by hand**. The red banner **Records changed outside a meeting** appears. Go back to **Records** and check Bhavani's code again: "This entry was changed after the meeting. Do not trust this record."
5. Return to **Home** and tap **Reports**: group health, the loan book with Venkayamma's loan, printable/shareable meeting minutes, meeting stats card, and **Restore from backup**.
6. From **Home > Settings > Demo and help**, open **Speech test** (or `?speechtest` for typed mode): 9 phrases, auto verdict with manual override, tally, and CSV download.
7. From **Home > Settings > Demo and help**, open **About, data** (`?screen=about`): plain summary of storage, network calls, checked numbers (`1821` corpus phrases, `9` tamper tests, held-out set 2 scores), and what is not checked yet.
8. Tap the green bar at the top to restore your own books. For a guided run, open `?play&tour&lang=en`: a "Tour n of 8" line says what to watch at each step.
9. **Try your microphone.** Open http://localhost:8080 (no `?play`, `?sim`, `?screen=`, or `?say=`) in Chrome or Edge with a microphone and internet, allow the mic, tap the green mic button, and say "meeting modalu pettu". This is the only step that uses live speech recognition.
10. **Voice with no internet** (Chrome or Edge, Telugu or another Indian language): in **Home > Settings**, under **Voice without internet**, tap **Download voice pack (138 MB, once)** and wait for **Voice pack ready**. Turn on airplane mode (or cut the network), open a meeting and tap the mic: the banner says speech is heard on this phone, and the line is read back as usual. For Telugu, also tap **Read-back voice (82 MB, once)**: with no internet, or on a phone with no Telugu voice, the read-back is then spoken by that voice.
11. **More than one group**: in **Home > Settings**, tap **New group** and set up a second group. **Groups on this phone** then lists both, with **All groups (for the CRP)** side by side. A group with a UPI ID set gets a **Scan to pay** QR on each WhatsApp reminder.

## What it does

One core flow: run the monthly meeting by voice, on one live screen.

- **Live screen** (the big mic on Home, `src/screens/Live.tsx`). One screen with one microphone circle that stays open, a keyboard icon, and a Home button. Members speak in any order, and several payments can come in one breath ("Padma savings 80, Mary savings 70"). Clear payments are saved at once and said back; "no, 75" right after corrects the last one (a new entry, the old one stays). An unclear amount is asked about first. Loans and closing the meeting always ask first and wait for a yes. It shows one member at a time with Back and Next (her due or paid amount, any loan given, and Present, Absent, Paid, or other amount buttons), plus a "1 / 12" button that opens the full list (on a laptop the list is always on the right). After a full payment it moves to the next unpaid member by itself, so saying "paid" or an amount without a name is enough. A loan with no months shows buttons 5 / 10 / 12 months; the end card has one big cash line (deposit or withdraw). If the browser blocks the mic, the keyboard opens by itself and the screen says how to allow the mic. There are no separate roll call, turn, loan or close screens in the normal flow. No network: the typed box opens and the line saves on the phone.
- **Proof under each answer.** A line reads "Heard online > Read by rules > Sealed CODE" (or "Heard by the phone", "Typed", "Read by AI, checked by rules", "Read on this phone, by rules" when the AI did not read the line). Tapping it (on a laptop it is already open) shows the steps: heard, read, checked against dues, sealed (entry number, previous hash to new hash). **Tamper test: change a number in a copy** edits a copy of the books and shows the hash check catching it; the real book is not touched (`src/live/ProofPanel.tsx`, `src/live/proof.ts`; Measured in `tests/live_proof.test.ts`).
- **Try to break it.** Say or type hard lines: a correction, two figures, last month's payment, five lakh, a loan with an old loan open, who is left (`TRY_LINES` in `src/live/proof.ts`, Measured in `tests/live_try_lines.test.ts` with the AI reader off).
- **All groups** (Home > All groups; `src/screens/Groups.tsx`, `src/cluster.ts`). For the community worker (CRP) who looks after many groups: worst first, read aloud, and you can ask by voice about one group. The extra groups on the sample phone are labelled as sample, not real data (Measured: `tests/cluster.test.ts`).
- **Fallbacks for hearing.** Several Sarvam keys move to the next when one is refused; then Gemini hears; then the phone's own recogniser. If the AI reader is missing, the rules decide. With no network the typed box opens and saves on the phone.

The sections below describe the same steps as the old step screens run them (roll call, turns, loans, close); the live screen does the same work in one place.

- **Roll call.** Say "unnanu" (present) or "raaledu" (absent) for each member, or mark the group in one sentence ("all present" / "all present except Rani and Mary").
- **One turn per present member.** Say "sare" and the app fills in what that member owes this month (savings, instalment, interest). Or say the amounts: "podupu vanda, vaayida veyyi, vaddi debbai". Anything she does not say is filled with the amount due, not 0.
- **Read-back.** The app reads all amounts aloud. If something is short it says how much, for example "Padma, savings 50, instalment 500, interest 50, fine 0. Savings 50 short. Correct?". The chip turns amber. On the old step screens nothing is saved until you confirm; on the live screen a clear payment is saved at once and said back, and an unclear amount is asked first.
- **Heard or due.** After something is said, each amount shows a small tag: `heard` (green, spoken) or `due` (grey outline, filled from dues). Tags show while a turn is being entered.
- **Hands-free.** On roll call and turns, the mic opens automatically after each name prompt or read-back finishes speaking, so the secretary does not tap before every phrase. Loan decisions and closing require tapping Talk, then speaking. It never listens while the app is speaking. After 2 misses or silent tries, or a mic error, it pauses for that member and resumes at the next one. Using the keypad or typed box pauses hands-free until Talk is tapped again. Settings has a Hands-free switch (on by default). Real-phone use: NOT VERIFIED YET.
- **Stop the read-back.** While the phone is reading aloud, the mic is closed. A visible Stop button cuts speech. While listening, saying "aagu" (also "stop", "ruko", "ఆగు") pauses the turn without saving.
- **Timing strip.** When demo tools are enabled, a strip under the read-back shows Listening, Understanding, and Speaking milliseconds measured in the browser. In headless runs, speech is simulated, so real-phone times are NOT VERIFIED YET.
- **Corrections.** "vanda kaadu, rendu vandalu". A correction adds a new entry pointing to the old one. Nothing is overwritten.
- **Loans.** After the last member, the app moves to loans. Say a member's name, then amount, purpose, and months. Interest and instalment are computed by code.
- **Close.** Totals for the month and cash to deposit (or withdraw, shown without a minus sign). Each paying member gets a 6-character receipt code such as `7K2-9QF`.
- **Close check.** Before locking, Close lists members who are present but have no turn and members not marked at roll call, with a button to go to each. Closing anyway needs a second yes. If the counted cash is off the book, the app asks why and the reason goes into the minutes ("Cash difference ₹50 short: ...").
- **Loan receipts.** A loan given gets a code too, and "Check my receipt" in Records accepts it like a payment code.
- **Who is left.** Say "evaru migilaru?" (also "kaun baaki hai", "who is left") on roll call or turns; the app says and shows the members not done yet.
- **Short read-back.** When every amount equals what is due and the recognizer's guesses agree, the read-back is one short line ("All as due, Saraswathi, 100. Correct?"); otherwise every amount is read.
- **Faster reply after yes or no.** A lone yes or no now ends listening after 1 s of quiet instead of 2.5 s (amounts still wait 2.5 s). Measured headless with simulated speech: reply after the answer about 2.55 s to about 1.25 s. On real phones: NOT VERIFIED YET.

Around that flow:

- **Records.** Every meeting, each member's passbook (corrected lines struck through while originals stay in the log), "Check my receipt", CSV download/share, and JSON backup.
- **Reports** (Home > Reports, `?screen=reports`), in Telugu, Hindi, or English:
  - Group health & Panchasutra check: today's totals, short payers, loans due next meeting, savings pool, loans outstanding, repayment rate, attendance per meeting, members who missed 2+ instalments, total deposited or withdrawn.
  - Loan book: per member principal, months, instalment, interest due, paid, balance, and missed meetings. Early payoffs are marked "Closed early".
  - Meeting minutes: resolution-book text for any meeting with Print and Share, plus the "How this meeting went" card.
  - Restore from backup: verifies the SHA-256 hash chain, group fingerprint, member IDs, and numeric ranges before replacing books. Any tampered or invalid file is refused.
- **Speech test** (Home > Settings > Demo and help > Speech test): 9 phrases, auto verdict you can override, tally, and CSV (`listen_ms` and `understand_ms` columns).
- **About, data** (Home > Settings > Demo and help > About, data, `?screen=about`): plain summary of storage, network calls, measured numbers, and unchecked items.
- **Sample-data banner.** While the sample group is loaded, a plain bar at the top of Home offers "Start my own group" (with confirmation).
- **Play sample meeting** (`?play`): plays the sample meeting on the Live screen with no microphone and no network while setting your own books aside until you tap the green done bar.
- **Easy-read mode** (Settings): larger text, high contrast, and field icons beside amounts.
- **Passbook by voice.** Say "naa balance entha" on Home, or pick a member in Records.
- **Group questions by voice.** During a meeting or on Home, anyone can ask "evaru ivvaledu?" (who has not paid), "ee roju entha vachindi?" (how much came in today) or "evari vaayida baaki?" (whose instalment is overdue). The answer is worked out from the books and read aloud; nothing is saved.
- **Overdue members read out** when a meeting starts, and a **"Books closed N days ago"** badge on Home turns amber after 45 days.
- **Loan rules said before the vote.** A loan above 4 times her savings, or above the cash in hand today, is read out as a warning. With fewer than two thirds of members present (10 of 14), "give" is blocked; "refuse" still works.
- **English captions** (EN button in the meeting header): shows the English line under each Telugu or Hindi read-back for a helper or official who does not speak the language. Remembered on the phone.
- **Noisy room.** When recognition keeps failing in noise, the app asks "okkare cheppandi" (one person at a time).
- **Live sync** (Settings > Use on another device): off by default; creates a server-backed room and join link to share one meeting across devices.
- **Bank readiness** (Reports): the five DAY-NRLM Panchasutras (regular meetings, monthly savings, lending, repayment, safe books) read from the group's own books. It describes the books and never says the group is eligible. The next bank instalment saved in Settings is shown on Close.
- **Bank / federation view** (Reports): a read-only page for a bank officer or CRP with totals, each member's savings, loan and missed instalments, overdue amount, the Panchasutra check and the last six meetings. Prints on its own and shares as plain text.
- **WhatsApp reminders** (Close and Records): a `wa.me` link per member who is short or absent, using the number saved in Settings. Nothing is sent until tapped.
- **Voice receipts** (Records): each member's payment and receipt code shared through the phone's share sheet, as a spoken clip when Sarvam voice is on, otherwise as text.
- **Loan teach-back** (Loans): after a loan is approved the member says the amount, months and instalment back; code checks each one and asks again only for what she missed.
- **Year-end share-out** (Reports): interest and fine income split by each member's savings, with the total each one gets back.

Added for the finale (checked in unit tests and headless browser runs only; on real phones and with real SHG members: NOT VERIFIED YET):

- **Blind cash count** (Close): the secretary counts the box first; the book figure shows only after the count ("Show book figure" reveals it on purpose). The count and any gap go into the meeting record and the minutes.
- **Cash gap suspects** (Close): when the count differs, the app names the one or two entries that would explain it and asks, for example "Saraswathi, savings ₹500: was it ₹50?" (a slipped zero), "may be counted twice", or "paid but not said?". Then it asks for the reason.
- **Meeting seal code** (Close): see "How the record is kept honest" below.
- **Group consent at roll call**: on the group's first meeting, before the first name, the app tells the members once that the meeting is written on this phone and that their voices go over the internet to a speech service; anyone who does not want that tells the secretary, who uses the keypad.
- **What did it hear?** (turns): a small panel under the read-back shows the words heard, the other guesses, the amounts taken and the rule used (field word said, lone amount put on the field that is due, correction, nothing paid).
- **Source badge** (turns and Passbook): each saved turn is tagged voice, typed, keypad, AI help or sample.
- **Said by** (turns): when another member speaks or pays for her, pick that member; the minutes and her receipt say "Sita for Lakshmi".
- **Undo countdown** (turns): the saved line shows a bar that runs down over the 10 seconds in which "kaadu" or **Correct** still fixes that save. "Saved" is shown and said only after the phone's storage has accepted the entry.
- **Two-choice amount and sound-alike amounts** (turns): when the guesses differ in one amount, or a lone amount is a word often heard for another ("fifty" or "fifteen", "pachees" or "pachaas", "debbai" or "tombhai"), the app asks one short question ("40 or 140?") and takes the amount said.
- **"Slower" and "help" by voice**: "nemmadiga cheppu" / "dheere boliye" / "slower" repeats the last line slower and keeps that speed; "emi cheppali" / "madad" / "help" says what can be said at this step.
- **Private balance mode** (Settings, "Do not say balances aloud, show them on screen only"): a balance asked for is shown on screen and not read to the circle.
- **Loan: total repayable, objection window, leader's loan** (Loans): before the vote the app says what she pays back in all ("pays back ₹5,275 in all: ₹5,000 loan and ₹275 interest over 10 months") and asks "Anyone against this loan? Say objection now." An objection ("abhyantaram", "aapatti", "objection", or the button) is counted and written in the minutes; the vote still decides. A loan to a leader (set in Settings) needs two other members, not leaders, to say yes by name.
- **Savings register** (Reports): member by month savings table with totals, printed landscape on its own.
- **Language by ear** (Home and Setup): Telugu, Hindi and English pills with a speaker; a tap says a line in that language and switches to it.
- **Mic level and tones**: five bars move with the mic level while it listens; a short tone and vibration mark the mic opening and closing.
- **Totals read with the row lit** (Close): each totals row lights while it is read aloud.
- **Guided judge tour** (`?play&tour`): the sample meeting plays with a "Tour n of 8" line that says what to watch at each step.
- **Wispr-ready typed box**: a dictated burst (Wispr Flow on a laptop, or a phone keyboard mic) is sent after a short pause, like speech; normal typing waits for Enter.
- **Server voice by Gemini, when quota allows** (Design; fallback Measured in unit tests): with `GEMINI_API_KEY` the read-back can use Gemini speech. The free tier is small (about 10 lines a day per model), so the server tries three speech models in order, rests a model whose daily quota is spent until its reset, sends one request at a time, and keeps every spoken line on disk (`data/tts-cache`). When all models are spent it says so in `/api/caps`, and the page plays lines already cached and uses the phone's voice for the rest. `node scripts/warm-voice.mjs` fills the cache with the sample group's roll call lines and prompts, day by day (`--dry` prints `N cached / M total`). The roll call says the lead and the name as two lines, so the same name line is cached once. Gemini voice in a live demo is not guaranteed.
- **Natural voices in Edge** (Design, unit test only): on Windows Edge the online Telugu and Hindi voices (for example "Mohan Online (Natural)") are chosen over the older built-in ones. Not checked on a real Windows machine.
- **Any other business** (Close; Measured in `tests/e2e/aob.mjs`): the secretary says or types notes before the lock; they are read back as short minute lines and kept only after a yes. With a key the AI may tidy the wording, but a line with an amount, number word or member name that was not said is refused (Indian-script digits included) and the notes stay as said. The lines go into the close entry, the minutes and the meeting CSV.
- **Indicative group grade** (Close and Reports): an A/B/C grade in the style of the NABARD SHG rating from attendance, repayment on time and savings regularity, all from the books. A member who joined later counts only from her first meeting. Not an official rating.
- **Early default warning** (Close and Reports): members whose last two or more instalments in a row were missed or short. A member who has caught up is not listed for old misses.
- **UPI pay link in reminders** (Settings): when the group saves a UPI ID, each WhatsApp reminder carries a `upi://` link for the amount due. Nothing is paid or checked by the app.
- **Offline read-back voice** (Settings > Voice without internet, Telugu, Gujarati, Kannada, Marathi and Tamil; Measured headless in `tests/e2e/offlinevoice.mjs`, synthetic round trip in [docs/EVAL.md](docs/EVAL.md#offline-read-back-voice-synthetic)): one more tap downloads a Piper voice for the group's language (Telugu CC BY 4.0, 82 MB; Gujarati, Kannada, Marathi and Tamil CC BY-SA 4.0, 95 to 96 MB; with its sound rules, once). When the phone is offline or has no voice of its own for that language, every read-back is made on the phone in a worker and played, amounts said as words. The server voice and recorded clips still come first when they work; if the voice is slow (8 s for a sentence, 20 s to load right after the app opens) or fails, the phone's own voice or the screen takes over, so a turn never waits. Hindi has no voice under an open licence and keeps the phone or server voice.
- **Flat or reducing interest, per group** (Setup; Measured in `tests/interest.test.ts` and a headless check): reducing balance stays the default; a flat group pays interest on the full loan every month (Rs 10,000 at 2% with Rs 9,000 left: Rs 200 due, not Rs 180), and the read-back says the same amount. The choice locks once the first meeting starts, because it is part of the setup fingerprint; books made before this verify unchanged.
- **Telugu dialects** (Measured on typed text, [docs/EVAL.md](docs/EVAL.md#telugu-dialects)): 223 regional phrases (Telangana, Rayalaseema, Coastal Andhra, North Andhra, Hyderabadi mix, English-mixed). On a held-back 30% the parser understood 79% before the regional word list and 97% after. Typed by one writer, not recorded from speakers.
- **Offline voice pack** (Settings; Measured headless in `tests/e2e/offlinepack.mjs`, synthetic voices in [docs/EVAL.md](docs/EVAL.md#offline-voice-pack-synthetic-voices)): one tap downloads AI4Bharat IndicConformer (MIT, about 138 MB) for the group's language (9 Indian languages; English uses the browser). It runs in a worker on the phone with onnxruntime-web; with no network the mic records and the pack hears the line, and the read-back and "yes" work as usual. The banner says which ears are in use. Our own sound features and decoder, checked in `tests/voicepack.test.ts` against NeMo's feature steps run in NumPy on a recorded prompt. On public recorded speech (Google FLEURS test, 30 clips per language, one untuned run) it gets 24.5% of Telugu words and 11.5% of Hindi words wrong on long news sentences (Measured, `scripts/pack-wer.mjs`).
- **Proof that nothing leaves the phone** (Measured headless, `tests/e2e/privacy.mjs`): a full sample meeting plus a typed turn on a server with no keys makes 109 requests, all to the app's own server.
- **Money rules under 100,000 random meetings** (Measured, `FUZZ_N=20000 npx vitest run tests/fuzz.test.ts`): 20,000 random groups, absences, short and over payments, corrections and loans; no rule broken.
- **Chrome on-device speech** (`tests/ondevice.test.ts`; on a real phone NOT VERIFIED YET): where Chrome offers on-device recognition for the language, the app asks for it and listens on the phone.
- **Several groups on one phone** (Settings > Groups on this phone, shown once a second group is added; Measured in `tests/e2e/groups.mjs`): a CRP or bookkeeper keeps each group's books in its own store, switches between them, and sees an all-groups table (members, meetings, last meeting, savings, loans outstanding, overdue, grade).
- **UPI QR in reminders** (Measured in `tests/moreFeatures.test.ts`; a headless browser screenshot of the QR in Records was decoded by OpenCV to the same `upi://` link): "Scan to pay" shows the reminder's pay link as a QR code. Nothing is paid or checked by the app.
- **Live check on About**: a slice of the phrase corpus is run through the rules parser in the browser when About opens, and the score is shown next to the stored number.

## Try the words

Tap Talk once (or tap `⌨ Type` at the bottom to type into the same parser). Telugu script, romanised Telugu, Hindi, English, and digits all work.

| Step | Telugu (English letters) | Hindi | English |
|---|---|---|---|
| Start (Home) | meeting modalu pettu | meeting shuru karo | start meeting |
| Roll call | unnanu / raaledu | haazir / gairhaazir | present / absent |
| Turn: all as due | sare, then sare to save | haan, then haan | yes, then yes |
| Turn: say amounts | podupu vanda, vaayida veyyi, vaddi debbai | bachat sau, kisht hazaar, byaaj sattar | savings 100 instalment 1000 interest 70 |
| Correct one amount | vanda kaadu, rendu vandalu | galat, bachat 200 | not 100, 200 |
| Balance | naa balance entha | mera balance kitna hai | my balance |
| Who has not paid | evaru ivvaledu | kisne nahi diya | who has not paid |
| Today's total | ee roju entha vachindi | aaj kitna aaya | how much today |
| Overdue | evari vaayida baaki | kiski kist baaki | who is overdue |
| Next member | tarvati | agla | next |
| Loans screen | appulu / tarvati | karz / agla | loans / next |
| Loan request | naaku padi vela appu kavali, mekala kosam | mujhe das hazaar karz chahiye, bakri ke liye | I need ten thousand loan for goats |
| Months | padi nelalu | das mahine | ten months |
| Decide | ivvandi | de do | give |
| Two amounts heard | 40 / 140 / avunu | 40 / 140 / haan | 40 / 140 / yes |
| Slower read-back | nemmadiga cheppu | dheere boliye | slower |
| What can I say | emi cheppali | madad | help |
| Object to a loan | abhyantaram | aapatti | objection |
| Close | meeting mugimpu | meeting khatam | close meeting |
| Lock | sare | haan | yes |
| Passbook (Records) | Lakshmi passbook | Lakshmi passbook | Lakshmi passbook |
| Export (Records) | file pampu | file bhejo | send file |

URL helpers: `?lang=te|hi|en|bn|mr|ta|kn|od|ml|gu`, `?play`, `?sim`, `?say=sare||sare`, `?screen=home|rollcall|turn|loan|close|records|reports|about|speechtest|setup`, `?error=network|mic|storage|novoice|unsupported`, `?speechtest`. Note that `?screen=` fixtures replace books in that browser profile, so test them in a fresh profile.

## How the record is kept honest

Every entry stores a SHA-256 hash of the entry before it. The chain is checked on startup and before every export. Each meeting-start entry also stores a SHA-256 fingerprint of the group setup (names, opening balances, interest rate, fine), so editing the group after a meeting starts also triggers the red warning and fails backup restore.

Each member's 6-character receipt code is derived from the SHA-256 hash of her turn entry, which chains back over every prior entry. Even if someone edits a past amount and recomputes every hash in the log, the member's paper receipt code no longer matches.

When a meeting is locked, the app says a 6-character meeting seal code letter by letter (the receipt code of the close entry, whose hash covers every entry before it). The secretary writes it in the paper minutes book; it is printed in the minutes, the WhatsApp text and the last column of the CSV, and **Check my receipt** accepts it: it matches only while nothing in that meeting or before it has changed.

Test it yourself:
1. Close a meeting (or play the sample meeting) and copy one member's code from Close or her Passbook.
2. In **Records > Check my receipt**, enter the code (case-insensitive, with or without the dash) and tap **check**.
3. Under **Home > Settings > Demo and help**, enable **Show demo tools** and tap **Edit one saved amount by hand**. Check that member's receipt again: the app warns that the entry was changed after the meeting.

In `tests/receipts.test.ts`:
- `9` tamper tests (counted by `tests/about.test.ts`): edited amount after meeting, edit to a later entry, edit with whole chain re-hashed, deleted turn, trailing entries cut off, swapped entries, turn moved to another meeting, forged entry inserted, and altered timestamp / prevHash / close entry.
- `6` receipt tests: code format and stability, typed-back normalization (`O` for `0`, missing dash), one code per paying member, valid code match, unknown code, and corrected turn redirect.
- Additional tamper tests in `tests/ledger.test.ts` (2 chain tests) and `tests/reports.test.ts` (2 tampered backup restore tests).

Other built-in integrity guards:
- `cleanCode` in `src/reports/receipts.ts` also normalizes `I` and `L` to `1` alongside `O` to `0` when verifying a typed-back receipt code.
- `tamperOne` (the `Edit one saved amount by hand` test tool in Settings) modifies the last saved `turn` entry in IndexedDB (such as `Bhavani` at the end of a full `?play` meeting).
- `csvCell` in `src/ledger.ts` escapes leading `=`, `+`, `-`, `@`, tab, and carriage return characters with a leading `'` so CSV exports do not trigger spreadsheet formula injection.
- `sync.mjs` verifies the SHA-256 hash chain and group setup fingerprint on every sync `PUT`.

Offline check: `node scripts/verify-backup.mjs <backup.json> [codes]` re-checks a JSON backup with plain Node (built-in `crypto` only, same hash rule as `src/chain.ts`) and prints OK or the first changed entry with its member, meeting date and changed field. `tests/verify_backup.test.mjs` runs it on intact, edited, cut and setup-changed backups.

Not covered: someone with physical access to the phone can delete the entire IndexedDB database. Exported CSVs, JSON backups, and written receipt codes are the off-device copies that survive.

## What it depends on, in detail

| Part | What it needs | Cost |
|---|---|---|
| Speech in (10 locales: `te-IN`, `hi-IN`, `en-IN` and 7 more) | Web Speech API in Chrome or Edge (online). Optional `SARVAM_API_KEY` routes mic recordings through `/api/stt` to Sarvam Saaras v4 (also online). | Rs 0 without key; Sarvam is paid per use |
| Speech out | Browser `speechSynthesis` plus 18 bundled clips (`public/voice/`), with Hindi/English fallback if no Telugu voice is installed. Optional `SARVAM_API_KEY` uses Sarvam Bulbul v3. | Rs 0 without key; Sarvam optional |
| Microphone | Secure context (`https` or `localhost`) and user mic permission. | Rs 0 |
| Keypad and typed box | Nothing. Works fully offline. | Rs 0 |
| Records | IndexedDB in the browser; no external database or account. Optional sync stores one JSON copy per group on `server.mjs`. | Rs 0 |
| Understanding words | Local rules parser in `src/parser.ts`. Optional `GEMINI_API_KEY` (or `SARVAM_API_KEY` chat fallback) parses misses once via `/api/parse`. | Rs 0 without key |
| Offline opening | Service worker (`public/sw.js`) caches app assets after first load. | Rs 0 |

## If it stops working, in detail

| What fails | What the app does |
|---|---|
| No signal, or the speech service is unreachable | An amber banner, the app switches to the keypad and the typed box, nothing is lost. When the signal returns the banner clears. |
| The phone is offline | An amber "No internet. Records are safe on this phone" badge. Everything keeps working; voice input uses the voice pack if downloaded, otherwise the keypad opens. A CSV send waits and is offered again when the signal comes back. |
| Microphone blocked | Banner, keypad and typed box. The same parser reads typed words. |
| The page is on plain `http` at an address other than `localhost` | The app does not open the keypad. It shows a message in all three languages asking for an `https` address or `localhost`, because the record lock (SHA-256) is not available there. |
| Browser has no speech recognition (for example Firefox), or it hears Telugu or Hindi as English letters (seen on Edge) | Banner, keypad and typed box. The English-letter words are never parsed as money. With the Sarvam key on the server the mic uses Sarvam instead, in the app's language. |
| Sarvam is set up but fails or is slow | That read-back or listen falls back to the browser voice or recogniser at once, and Sarvam is skipped for a minute. |
| No voice for the group's language | A banner offers the Hindi or English voice (the choice is remembered). The read-back is always printed on screen as text, with the amounts in large numbers. |
| The words are not understood | The app says "again" and asks once more. After two misses the keypad opens. The typed box is always there. |
| Phone storage is full | A red banner asks you to send the file now. |

What is not built: no direct bank or LokOS API push (export is LokOS-ready CSV). Live sync between two devices is off by default and checked in two-browser tests only (real phones: NOT VERIFIED YET).

## Languages, privacy and money rules

- **Speech in:** Web Speech API (`te-IN`, `hi-IN`, `en-IN`, `bn-IN`, `mr-IN`, `ta-IN`, `kn-IN`, `od-IN`, `ml-IN`, `gu-IN`) targeting Chrome on Android, or Sarvam Saaras v4 when `SARVAM_API_KEY` is set.
- **Speech out:** Browser `speechSynthesis` plus bundled clips, or Sarvam Bulbul v3 when `SARVAM_API_KEY` is set.
- **Understanding:** Deterministic parser in `src/parser.ts` covering Telugu script, romanised Telugu, Hindi, English, and digits. Without `GEMINI_API_KEY` or `SARVAM_API_KEY`, no external AI model is called.
- **AI backup:** When the rules parser misses (or cannot place a correction) and `GEMINI_API_KEY` or `SARVAM_API_KEY` is set, `/api/parse` calls Sarvam chat (`sarvam-105b-conversations`) first and Gemini (`gemini-3.5-flash-lite`) as the backup, with strict JSON schema validation. Both server and client reject unknown fields, out-of-range numbers, and amounts or names absent from the transcript. Suggestions are always read back and require explicit confirmation; saved entries record `via: "ai"`.
- **Privacy:** All ledger data stays in browser IndexedDB unless "Use on another device" sync is turned on. When optional server keys are used, audio/text passes through `server.mjs` without storage or logging. WhatsApp sharing only opens `wa.me/?text=` when tapped.
- **Money rules** (`src/ledger.ts`): monthly interest = loan outstanding x monthly rate (1% in sample group), rounded to the nearest rupee; new loan instalment = amount / months rounded to Rs 10 (never exceeding remaining loan); cash to deposit = savings + principal + interest + fines - loans given (negative values display as "Cash to withdraw" with no minus sign).

## Tests

```sh
npm test
```

Vitest runs **1,600 tests in 106 files** (re-run 12 Dec 2026; two more files run only with the voice pack and read-back voice on disk):
- `tests/corpus.test.ts` and `tests/corpus_meeting.test.ts`: **1821 of 1821** phrases understood (**100.0%**, 95% gate): 823 phrase-set lines and 998 meeting sentences.
- `tests/heldout2.test.ts`: **124 of 125** (**99.2%**) current score on the frozen held-out set (`112/125` = `89.6%` blind first run; see [docs/EVAL.md](docs/EVAL.md)).
- `tests/receipts.test.ts`: `9` tamper tests and `6` receipt tests (plus `1` tamper-wording test and `2` loan receipt tests).
- `tests/amounts_all.test.ts`: 1,480 amounts from Rs 1 to Rs 1,00,000 (every amount up to 1,000, then every 211th) read back as words in Telugu, Hindi and English, and as shown on screen, and heard back as the same number. This proves the app agrees with itself; it is not a real speech result.
- Plus parser, hints, speech, speech-test, about-consistency, ledger, reports, sync, API proxy, and static server tests.

Full test commands, held-out splits, synthetic audio results, and headless browser checks (`tests/e2e/*.mjs`, including `voiceflow`, `groupask`, `judge-check`) are documented in [docs/EVAL.md](docs/EVAL.md). CI (`.github/workflows/ci.yml`) runs `npm ci`, `npx tsc --noEmit`, `npx vitest run`, `npm run build`, and `docker build` on pushes and PRs. `npm audit --omit=dev` reports 0 vulnerabilities.

## Layout

    src/parser.ts       words to amounts and commands
    src/ledger.ts       money rules and replay of the log
    src/chain.ts        SHA-256 hash chain and group fingerprint
    src/store.ts        IndexedDB storage
    src/speech.ts       speech recognition and synthesis
    src/sarvam.ts       client proxy for /api/tts, /api/stt, /api/parse
    src/sync.ts         client sync engine (off by default)
    src/i18n.ts         labels and spoken prompts (te, hi, en)
    src/lang/           packs and word lists for bn, mr, ta, kn, od, ml, gu
    src/about.ts        verified counts checked by tests/about.test.ts
    src/App.tsx         app shell, routing, demo playback
    src/screens/        one file per screen
    src/reports/        loan book, group health, minutes, restore, receipts
    src/speechtest/     9-phrase speech test and CSV export
    src/app/play.ts     scripted sample meeting (?play)
    server.mjs          static file server and /healthz
    api.mjs             optional Sarvam and Gemini proxy
    sync.mjs            optional room sync store
    tests/              Vitest files, phrase corpus, held-out sets, e2e scripts
    scripts/            tester-stats.ts and voice-clips.mjs (records fixed Sarvam prompts)
    docs/               EVAL.md, DEMO.md, FACTS.md, USER_TEST.md, BUILD_LOG.md, WISPR_FLOW.md, deck.pdf, shots/

## Licence

MIT. See `LICENSE`.
