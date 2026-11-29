# Sangha Bol

A women's self-help group (SHG) keeps its books by speaking: the secretary
talks, the app writes the ledger, reads every line back to the circle and locks
the record when the meeting ends. Telugu first, with Hindi and English.

Example: on Lakshmi's turn she says "పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై"
(podupu vanda, vaayida veyyi, vaddi debbai). The app fills savings 100,
instalment 1,000 and interest 70 on her line, checks them against what she owes,
reads them back ("Lakshmi garu, podupu 100, vaayida 1,000, vaddi 70. Sarena?")
and saves the line when she says "sare".

## For judges

| What | Where |
|---|---|
| Demo video | Pending: upload the recorded demonstration before submission. |
| Live app | Pending: add a verified deployed URL, or use the local demo command below. |
| Code | [Improvement branch](https://github.com/sricharanreddycheruku/sangha-bol/tree/improve/judge-ready) · [Engineering changes and verification limits](docs/IMPROVEMENTS.md) |
| Pitch deck (PDF) | [docs/deck.pdf](docs/deck.pdf) |
| Run it | `docker compose up --build`, then open http://localhost:8080 |
| Accuracy and checks | [docs/EVAL.md](docs/EVAL.md) |
| Field notes (tests with Telugu speakers, not yet run) | [docs/USER_TEST.md](docs/USER_TEST.md) |
| Test numbers | The app measures each test meeting itself: the "How this meeting went" card on the Close screen and in Reports shows minutes, % by voice, keypad, typed and corrections. Share sends one plain line |
| 90-second click path | [docs/DEMO.md](docs/DEMO.md) |
| Every outside number and its source | [docs/FACTS.md](docs/FACTS.md) |
| Real use numbers | `docs/usage.json` is written on tester day by `scripts/tester-stats.ts` from tester backups; plan and results in [docs/USER_TEST.md](docs/USER_TEST.md). NOT VERIFIED YET until tester day |
| Build log | [docs/BUILD_LOG.md](docs/BUILD_LOG.md) |

### Try it by speaking

Open a meeting and say these (taken from `tests/corpus/`, all parse):

| Say (Telugu) | In English letters | Meaning |
|---|---|---|
| పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై | podupu vanda, vaayida veyyi, vaddi debbai | savings 100, instalment 1,000, interest 70 |
| వడ్డీ డెబ్బై కాదు ఎనభై | vaddi debbai kaadu enabhai | interest not 70, 80 |
| నాకు పది వేలు అప్పు కావాలి, మేకల కోసం | naaku padi velu appu kaavaali, mekala kosam | I need a loan of 10,000, for goats |
| నా బ్యాలెన్స్ ఎంత | naa balance entha | what is my balance |
| ఆగు | aagu | pause |

### What is real

| Part | Status |
|---|---|
| Voice meeting, read-back, money rules, books, receipts | Works. After the first load all of it runs offline except default speech recognition, which needs internet; experimental local mode requires a compatible installed language pack |
| Sarvam voice | Used only with device-local cloud consent and a server Sarvam key; otherwise the browser's speech recognition and voice. On real speakers: NOT VERIFIED YET |
| AI backup | Optional, consent-gated text understanding on our server: Gemini when the server has `GEMINI_API_KEY`, else the Sarvam chat model. Only when the parser misses or a read-back correction is not understood (turns, roll call, loans). On our own 30 typed sentences the parser missed, it rescued 19 (9 before it saw what is on screen); on 51 the parser got right it changed none. Its answer is read back and waits for "yes". On real speech: NOT VERIFIED YET |
| LokOS | Records gives a CSV, one row per member in the fields a bookkeeper types into LokOS (attendance, savings, principal, interest, fine, new loan, purpose). Nothing is sent to LokOS |
| Live sync, phone and laptop | Off by default. "Use on another device" keeps the group books on the app's own server and gives a link; both devices then push and pull every 2 s. Checked in a two-browser test only; on real phones: NOT VERIFIED YET |
| Sample group and members | Made up, not real people |
| Real SHG use | NOT VERIFIED YET. No member has used it |

### Round 2 brief, point by point

| The brief asks | Sangha Bol |
|---|---|
| The main task is done by speaking | The whole monthly meeting runs by voice: start, roll call, each member's amounts, corrections, loans, close and lock. The keypad and typed box are the fallback, not the path. See "What it does" below. |
| One core flow, end to end | Meeting to read-back to locked record to minutes, cash to deposit or withdraw, CSV for the bookkeeper and a receipt code each member can check later. |
| A real problem | SHG books are written by one person and the rest must trust them; only 15% of SHGs keep good records (MicroSave 2018, 2006 data). Sources in [docs/FACTS.md](docs/FACTS.md). |
| Starts with one command and no keys | `docker compose up --build`, open http://localhost:8080. No keys, no accounts. The Sarvam voice is optional; without its key the browser voice, the rules parser and the keypad run the full meeting. |
| Own code | The app in `src/`, `server.mjs`, `api.mjs` and `tests/` (historical baseline: 394 tests; current total requires a fresh run). Libraries are listed in `THIRD_PARTY.md`. |
| A few real users finish the task unaided | NOT VERIFIED YET. A test with Telugu speakers acting as secretary is planned; results go in [docs/USER_TEST.md](docs/USER_TEST.md). Real SHG use: NOT VERIFIED YET. |

### How we used Wispr Flow

- We used Wispr Flow to dictate our specs and the prompts we gave to the coding
  tool, instead of typing them.
- It was a faster way to get long, detailed instructions down, such as the
  ledger rules, the voice commands and the error states.
- The app itself does not run on Wispr Flow. Its speech runs on the browser's
  own speech tools, or on the optional Sarvam voice when our server has the key.
<!-- docs/shots/wispr-usage.png: Wispr Flow usage screenshot goes here -->

### Run in one command

    docker compose up --build

Open http://localhost:8080. No keys needed, no accounts, no setup (the Sarvam voice is optional, see below). Without Docker
(Node 22 or newer):

    npm ci && npm run build && PORT=8080 node server.mjs

For deployment, use a single server instance with persistent `/app/data` storage, HTTPS (required for microphone permissions on a remote host), and `/readyz` for health checks. `/healthz` checks process liveness; `/readyz` checks the built shell and lazy chunks. Run `npm run check` and the browser tests before sharing a public URL. No public deployment has been verified yet.

Optional on-device voice: Settings → On-device voice only checks browser-native language pack availability and offers an explicit download if supported. With a compatible installed pack, recognition requests local processing and never falls back to online speech or AI. No claim of Telugu/Hindi pack availability or real-device accuracy is made. The keypad remains available. Normal voice input needs Chrome or Edge, a microphone and a network (see "What it
depends on"). Without them the typed box and the keypad run the same meeting,
so a judge can finish everything below on a laptop with no microphone.

### 90-second judge path

The first visit loads a sample group, "Sri Lakshmi Podupu Sangham", with 12
sample members (not real people). Full steps with button labels are in
[docs/DEMO.md](docs/DEMO.md).

1. Open the app. Tap **English** at the top if you do not read Telugu.
2. Tap **Settings > Demo and help > Play sample meeting** (or open
   `http://localhost:8080/?play&lang=en`). About a minute, no microphone and no sound:
   roll call, turns with a short-payment read-back and a spoken correction, a
   loan to Venkayamma, close with a cash withdrawal of Rs 4,850, then Records.
   Do not tap the bar until step 8: the purple "Demo playing" bar turns green
   ("Sample meeting done ... tap to go back to your books") at the end, and
   tapping it puts your own books back. Steps 3 to 7 need the sample still
   loaded.
3. In **Records**, tap **Bhavani** under Passbook. Review her opening/closing balances and effective payment/loan history in the member statement; export its CSV only after the books verify and all meetings are closed. Copy her "Latest receipt"
   code. Go back, type it under **Check my receipt** and press **check**. It
   matches.
4. Home > **Reports**: show the verified financial evidence report, five SHG practices, sample-data label and cash count. Download the meeting cashbook CSV. Listen to the summary if a compatible on-device voice is installed. Show the loan book and group health while the ledger is intact.
5. Home > **Settings > Demo and help**, tick **Show demo tools**, then **Edit one saved amount by hand**. This edits the last saved turn (Bhavani's). Check her code again: the red warning reports the change. Verified evidence and member-statement exports are blocked.
6. Home > Settings > **Speech test** (or `?speechtest`, which opens it in typed
   mode): 9 phrases, the app marks each one understood or not.
7. Home > Settings > **About, data**: where the data is kept, what leaves the
   phone, how it was checked (the corpus, tamper and held-out numbers come from
   the real tests) and a box of what is not checked yet.
8. Tap the green bar. Your own books are back.
9. **Try my microphone.** Open the ordinary live link from the table above (no
   `?play`, `?sim`, `?screen=` or `?say=`) in Chrome or Edge on a phone or laptop
   with a microphone and a network, allow the mic, tap Talk and say "meeting
   modalu pettu". This is the only step that uses real speech recognition. The
   `?play`, `?sim`, `?say=` and `?screen=` links use simulated speech and a
   sample state, and `?screen=` links replace the books in that browser, so use
   a fresh profile for them.

## Screenshots

Phone size (412 x 915), Telugu, sample group.

| | | |
|:-:|:-:|:-:|
| <img src="docs/shots/home.png" width="180" alt="Home"> | <img src="docs/shots/turn.png" width="180" alt="Turn"> | <img src="docs/shots/close.png" width="180" alt="Close"> |
| Home: start a meeting, chain status | Turn: heard and due tags, read-back, loan left, Yes / No | Close: member receipt codes |
| <img src="docs/shots/records-receipt.png" width="180" alt="Records receipt check"> | <img src="docs/shots/reports.png" width="180" alt="Reports"> | <img src="docs/shots/about.png" width="180" alt="About"> |
| Records: a good receipt check | Reports: group health, loan book | About and data (English) |

## What it does

One core flow: run the monthly meeting by voice.

- **Roll call.** Say "unnanu" (present) or "raaledu" (absent) for each member.
- **One turn per present member.** Say "sare" and the app fills in what that
  member owes this month (savings, instalment, interest). Or say the amounts:
  "podupu vanda, vaayida veyyi, vaddi debbai". Anything she does not say is
  filled with the amount due, not 0.
- **Read-back.** The app reads all four amounts aloud. If something is short it
  says how much, for example "Padma garu, podupu 50, vaayida 500, vaddi 50,
  jarimana 0. Podupu 50 takkuva. Sarena?". The chip turns amber. Nothing is
  saved until you say "sare".
- **Heard or due.** After something is said, each amount carries a small tag:
  "heard" (green, the member said it) or "due" (grey outline, filled from the
  amount due). The tags show while a turn is being entered, not on saved turns.
- **Hands-free.** Only on roll call and member turns the mic opens by itself
  after each name call or read-back has finished speaking, so the secretary does
  not tap before every phrase. The loan decision and the close step need a tap
  on Talk, then a spoken answer. "sare" on a saved turn moves to the next member. It never listens
  while the app is speaking. After 2 misses or silent tries, or a mic error, it
  pauses for that member and starts again at the next one. Once the keypad or
  typed box is used it stays off until Talk is tapped. Settings has a Hands-free
  switch (on by default). The mic waits 2.5 s of silence before it
  stops, so a slow speaker is not cut off. Real-phone use: NOT VERIFIED YET.
- **Stop the read-back.** While the phone is reading aloud the mic is closed, so
  it cannot hear you. A visible Stop button next to the read-back on a turn cuts
  the voice. While the mic is open, saying "aagu" (also "stop", "ruko", "ఆగు")
  pauses the turn. Nothing is saved and no amount changes.
- **Timing strip.** Under the read-back a strip shows three steps with the time
  each took: Listening, Understanding, Speaking. The times are measured on the
  device in the browser. In our headless tests the speech is simulated, so the
  numbers there say nothing about a real phone. Real-phone times: NOT VERIFIED
  YET.
- **Corrections.** "vanda kaadu, rendu vandalu". A correction is a new entry
  that points at the old one. Nothing is overwritten.
- **Loans.** After the last member the app moves to loans. Say a member's name,
  then amount, purpose and months. Interest and instalment are worked out by
  the app.
- **Close.** Totals for the month and the cash to deposit. If the group has to
  take cash out, the screen says "withdraw" and shows the amount without a
  minus sign. Optional cash counting records the difference, with exact arithmetic review hypotheses for omitted entries, digit errors or two-field discrepancies. These never change books automatically. Each member who paid gets a 6-character receipt code such as
  `7K2-9QF`.

Around that flow:

- **Records.** Every meeting, each member's passbook with a replay-checked member statement (opening/closing balances, running savings and loan balances, receipt codes and a private CSV export when all meetings are closed; sample exports are marked SAMPLE / NOT REAL). A corrected line is struck through, the original stays in the log. Also includes "Check my receipt", a CSV file and a JSON backup.
- **Reports** (Home > Reports, `?screen=reports`), in Telugu, Hindi
  or English:
  - Listen to financial summary: explicitly requested, on-device read-back of verified closed-meeting aggregates in Telugu, Hindi or English when a local voice exists. No cloud fallback or member names; the report remains readable without a voice.
  - Group health: savings pool, loans outstanding, repayment rate, attendance
    per meeting, members who missed 2 or more instalments, cash deposited or
    withdrawn.
  - Loan book: per member, the loan, months, instalment, interest, paid, balance
    and missed meetings. A loan paid off early is marked "closed early".
  - Meeting minutes: the resolution-book text for any meeting. Print or share.
  - Financial evidence: closed-meeting denominators, payment-record completeness and cash-count coverage, a source-hashed meeting cashbook CSV, and descriptive SHG five-practice evidence (not a bank rating).
  - Settlement preview: a read-only proportional allocation illustration using independently checked cash; it does not make payments.
  - Restore from backup: pick the JSON file. The app checks the hash chain and
    the group setup first, and checks that every entry names a member of the
    group and has usable numbers. A changed or non-backup file is refused and
    nothing is replaced.
- **Speech test** (Home > Settings > Speech test): 9 phrases, auto verdict you
  can override, tally and a CSV. The CSV has `listen_ms` and `understand_ms`
  columns (measured on the device, empty when typed).
- **About, data** (Home > Settings, `?screen=about`): plain account of where the
  data is, what leaves the phone, how it was checked and what is not checked
  yet.
- **Sample-data banner.** While the sample group is loaded, a purple note at the
  top of every screen says "Sample group, not real data" with a button to start
  your own group (it asks first).
- **Play sample meeting** (Home > Settings > Demo and help, `?play`): the whole
  meeting above on the sample group, silent, with no microphone. Your own books
  are set aside while it plays and put back when you tap the green bar, or the next
  time the app opens if the page was closed in the middle.
- **Easy-read mode** (Settings): bigger text, high contrast, an icon beside each
  amount.
- **Passbook by voice.** Say "naa balance entha" on Home, or pick a name in
  Records.

Settings also has "New group" (set up your own members), the synonym list and
the demo tools. The language switch (te / hi / en) is at the top of Home.

## Try the words

Tap Talk once (on roll call and turns, hands-free then keeps listening), say the phrase, or type the same words in the box at
the bottom. Both go through the same parser. Telugu script works, and so do
digits ("podupu 100 vaayida 1000").

| Step | Telugu (typed in English letters) | Hindi | English |
|---|---|---|---|
| Start (Home) | meeting modalu pettu | meeting shuru karo | start meeting |
| Roll call | unnanu / raaledu | haazir / gairhaazir | present / absent |
| Turn: all as due | sare, then sare to save | haan, then haan | yes, then yes |
| Turn: say amounts | podupu vanda, vaayida veyyi, vaddi debbai | bachat sau, kisht hazaar, byaaj sattar | savings 100 instalment 1000 interest 70 |
| Correct one amount | vanda kaadu, rendu vandalu | | |
| Balance | naa balance entha | mera balance kitna hai | my balance |
| Next member | tarvati | agla | next |
| Loans screen | appulu / tarvati | karz / agla | loans / next |
| Loan request | naaku padi vela appu kavali, mekala kosam | mujhe das hazaar karz chahiye, bakri ke liye | I need ten thousand loan for goats |
| Months | padi nelalu | das mahine | ten months |
| Decide | ivvandi | de do | give |
| Close | meeting mugimpu | meeting khatam | close meeting |
| Lock | sare | haan | yes |
| Passbook (Records) | Lakshmi passbook | Lakshmi passbook | Lakshmi passbook |
| Export (Records) | file pampu | file bhejo | send file |

A turn is: "sare" (fills the amounts due), "sare" (saves), "tarvati" (next
member). Open `?error=network` to see the no-signal banner and keypad. Add
`?lang=en` (or `te`, `hi`) to any link to pick the language.
`?say=sare||sare` plays typed phrases in order. `?screen=home`, `?screen=turn`,
`?screen=close` and so on jump to a sample state; they replace the books in that
browser, so use a fresh profile.

## How the record is kept honest

Every entry is stored with a SHA-256 hash of the entry before it. The chain is
checked when the app opens and before every export. If someone edits an old
number, the banner turns red and says the record was changed. The chain status
shows on the home screen.

The group setup (names, opening balances, rate, fine) is not an entry in the
chain. Instead every meeting-start entry stores a SHA-256 fingerprint of the
setup, and the chain covers that entry. If the saved group is edited after a
meeting was started (in the phone's storage, or in a backup file), the
fingerprint no longer matches and the same red warning shows; a backup like
that is refused on restore. The display language is not part of the fingerprint
because it can be changed any time. Books made by an older version of the app
have no fingerprint: they still load, and their group setup is not covered
until a new meeting is started. Edits made before the first meeting is
started are not detected either.

The receipt code is taken from the SHA-256 hash of the member's turn entry, and
that hash covers the entry and every entry before it. If someone changes an old
amount and recomputes every hash so the chain looks fine, the member's paper
code no longer exists in the records, and the check says so.

Check it yourself:

1. Close a meeting (or play the sample meeting). Write down one member's code
   from the Close screen or her passbook.
2. Records > "Check my receipt": type the code (capitals or not, with or
   without the dash) and press the check button. The app shows the member, the
   date, her amounts and whether the records are intact.
3. Home > Settings > Demo and help, with "Show demo tools" ticked, then "Edit one saved amount by hand" changes one
   saved amount (the last turn) behind the app's back. Check that member's code
   again: the app says the entry was changed after the meeting. Earlier members'
   codes still match but carry a warning that the records changed elsewhere.
4. A wrong code says it is not in the records. The code of a turn that was
   corrected later says "replaced by correction" and gives the new code.

The tests that attack the record (`npm test`):

- `tests/receipts.test.ts`, the 9 tamper tests (the number shown on the About
  screen and counted by `tests/about.test.ts`): an amount edited after the meeting;
  an edit to a later entry; an edit with the whole chain re-hashed (chain valid,
  member code gone); a deleted turn; the last entries cut off; two entries
  swapped; a turn moved to another meeting; a forged entry slipped in; a changed
  time stamp, link or close entry.

Other tests also attack the record but are not counted as tamper tests:

- `tests/ledger.test.ts`: a hand-edited entry and a removed entry break the chain.
- `tests/reports.test.ts`: a backup with a changed amount or a removed entry is
  refused on restore.

The same file has 6 receipt tests (code format, typed-back forms, one code per
paying member, good code, unknown code, corrected turn).

Not covered: someone who has the phone can delete the whole database. Nothing
on one device can stop that; the member's code and the CSV the group sends out
are the copies that survive.

## What it depends on

| Part | What it needs | Cost |
|---|---|---|
| Speech in (te-IN, hi-IN, en-IN) | The Web Speech API in Chrome or Edge. By default the browser sends the audio to its recognition service, so Telugu recognition needs a network connection. We do not claim offline Telugu recognition. Optional: with `SARVAM_API_KEY` set on the server, the mic records and our server sends the audio to Sarvam Saaras (also online). | Rs 0, no key; Sarvam is paid per use |
| Speech out | The browser's `speechSynthesis` voice for the language. Many phones have no Telugu voice. Optional: with the server key, the read-back is a Sarvam Bulbul voice; without it, recorded clips of the fixed prompts are used if `public/voice/` has them. | Rs 0; Sarvam optional |
| Microphone | The page must be on `https` or `localhost`, and the member must allow the mic. | Rs 0 |
| Keypad and typed box | Nothing. Works fully offline. | Rs 0 |
| Records | IndexedDB on the phone. No server database, no account. Only if live sync is turned on, the server keeps one JSON copy of that group's books. | Rs 0 |
| Understanding the words | A plain parser in the page. Optional: with the server key, a sentence the parser cannot read (a turn, a read-back correction, a roll-call or loan answer) is sent once to Gemini (with `GEMINI_API_KEY`) or the Sarvam chat model; see below. | Rs 0 without the key |
| Opening the app with no signal | The service worker keeps the page after the first visit. | Rs 0 |

## If it stops working

| What fails | What the app does |
|---|---|
| No signal, or the speech service is unreachable | An amber banner, the app switches to the keypad and the typed box, nothing is lost. When the signal returns the banner clears. |
| The phone is offline | An amber "No internet. Records are safe on this phone" badge. Default voice input needs internet; compatible installed local recognition may work offline. Everything else keeps working. A CSV send waits and is offered again when the signal comes back. |
| Microphone blocked | Banner, keypad and typed box. The same parser reads typed words. |
| The page is on plain `http` at an address other than `localhost` | The app does not open the keypad. It shows a message in all three languages asking for an `https` address or `localhost`, because the record lock (SHA-256) is not available there. |
| Browser has no speech recognition (for example Firefox), or it hears Telugu or Hindi as English letters (seen on Edge) | Banner, keypad and typed box. The English-letter words are never parsed as money. With the Sarvam key on the server the mic uses Sarvam instead, in the app's language. |
| Sarvam is set up but fails or is slow | That read-back or listen falls back to the browser voice or recogniser at once, and Sarvam is skipped for a minute. |
| No voice for the group's language | A banner offers the Hindi or English voice (the choice is remembered). The read-back is always printed on screen as text, with the amounts in large numbers. |
| The words are not understood | The app says "again" and asks once more. After two misses the keypad opens. The typed box is always there. |
| Phone storage is full | A red banner asks you to send the file now. |

What is not built: direct bank or LokOS integration. Optional device sync is supported through our own server.

## Languages, privacy and money rules

- **Speech in:** the browser's Web Speech API (`te-IN`, `hi-IN`, `en-IN`).
  Recognition works best in Chrome; Chrome on Android is the target.
- **Speech out:** the browser's `speechSynthesis`, with a Hindi or English voice
  if the device has no Telugu voice.
- **Understanding:** a plain parser in `src/parser.ts`. One word table covers
  Telugu script, Telugu typed in English letters, Hindi and English. The same
  words always give the same result. Cloud speech and AI are off by default and require device-local consent.
- **Optional Sarvam voice:** set `SARVAM_API_KEY` on the server (a Render
  environment variable, or `SARVAM_API_KEY=... node server.mjs`). The key stays
  on the server; the page calls `/api/tts`, `/api/stt` and `/api/parse` on its own
  server, which add the key and call Sarvam. Read-back uses Bulbul v3 (voice
  `priya` by default, others in Settings), the mic uses Saaras v4 in the app's
  language, with member names sent as key terms. Without the key the app uses the
  browser voice and works fully, and `docker compose up` needs no key.
- **AI backup:** only with cloud consent and when the parser misses (no amount, command or correction,
  or a "not that" at the read-back it cannot place), the text, the field names,
  the member list and what is on screen (step, current member, dues, the
  read-back amounts) go to Gemini (`gemini-2.5-flash`, when the server has
  `GEMINI_API_KEY`; Sarvam stays for speech and voice) or else the Sarvam chat
  model, with a strict JSON instruction. If Gemini fails, Sarvam is tried.
  It answers with final amounts, a yes/no/next intent, present and absent names,
  or a loan's member, amount, months and purpose. The server and the page both
  check the answer (known fields only, whole rupees 0 to 200000, names from the
  list), and the page keeps an amount only if that number is in what was said
  and a name only if the name matcher finds her in it. The result is read back
  and waits for "yes" like any other sentence; the saved entry is marked
  `via: "ai"`. Money is never saved from AI output without that step.
- **Privacy:** books are stored locally unless device sync is enabled, which stores
  a server-side JSON copy. A shared invite authorizes reads and writes; rotating
  it revokes the old token. App cloud speech and AI default off, with a separate
  consent control in Settings. Browser speech may use its own online service.
  Encrypted backup export protects the file, not the live database or server
  sync. Opening a WhatsApp share link passes the selected text to WhatsApp;
  sending it to a contact still requires the user's action. No account or
  analytics system is built into this app.
- **Financial evidence:** the Reports screen produces a printable, shareable
  summary of closed meetings with explicit denominators, cash-count coverage,
  recorded financial flows and the verified closing ledger head. It is not
  a bank eligibility decision or proof of bank settlement. An optional settlement
  preview allocates independently checked distributable cash by recorded savings,
  only for closed books with no outstanding member loans. It does not pay anyone
  or modify the ledger.
- **Money rules** (`src/ledger.ts`): monthly interest = loan still owed x
  monthly rate (1 percent in the sample group), rounded to the nearest rupee.
  A new loan's monthly instalment = amount / months, rounded to Rs 10, and never
  more than what is still owed. Cash to deposit = savings + principal +
  interest + fines - new loans given. A negative answer means withdraw.

## Run it

You need Node 22 or newer.

    npm ci
    npm test
    npm run build
    PORT=8080 node server.mjs

Then open http://localhost:8080. For development use `npm run dev`.

With Docker, `docker compose up --build` builds in two stages (Node builds the
app, a small Node image serves `dist/`). The server listens on `$PORT` and
defaults to 8080. The compose file restarts the container if it stops and checks
`/healthz`, which answers `ok` while the server is up. Port 8080 busy?
`PORT=9090 docker compose up --build`.

Sarvam voice (optional): `SARVAM_API_KEY=your_key PORT=8080 node server.mjs`.
`/api/caps` then answers `{"sarvam":true}`. Recorded clips of the fixed prompts:
`SARVAM_API_KEY=your_key node scripts/voice-clips.mjs` writes `public/voice/`.

## Tests

    npm test

Historical baseline (27 Nov 2026): 394 tests in 27 files. The improvement branch adds further regression tests; rerun locally to get the current result. Baseline coverage: the receipts and tamper
cases above, the parser, the 726-phrase corpus, the speech-test logic, the
read-back text, the ledger maths, the reports and the static server. Numbers and
the exact re-run commands are in [docs/EVAL.md](docs/EVAL.md).
Browser check of the first visit, including an offline reload and identical verified cashbook export (new offline cases require a fresh execution): `PLAYWRIGHT_CORE=<path to playwright-core> CHROME=<path to chrome> node tests/e2e/firstvisit.mjs`.
`.github/workflows/ci.yml` runs `npm ci`, `npx tsc --noEmit`, `npx vitest run`,
`npm run build` and `docker build` on every push to main and every pull request.
For the improvement branch use `npm run check` locally; no GitHub Actions run is required. See [docs/IMPROVEMENTS.md](docs/IMPROVEMENTS.md). `server.mjs` sends `X-Content-Type-Options: nosniff` and a Content-Security-Policy.
`npm audit --omit=dev` finds 0 issues. The 5 that `npm audit` reports are in the
dev server and test runner (vite 5, vitest 2), which never ship; fixing them needs
major version upgrades, left for after this round.

## Layout

    src/parser.ts   words to amounts and commands
    src/ledger.ts   money rules and replay of the log
    src/chain.ts    hash chain
    src/store.ts    IndexedDB
    src/speech.ts   speech in and out
    src/i18n.ts     labels and spoken lines
    src/App.tsx     app shell and routing
    src/screens/    one file per screen
    src/reports/    loan book, group health, minutes, member statements, evidence, backup restore, receipts
    src/speechtest/ speech-test phrases, verdicts, CSV
    src/app/play.ts the sample meeting script
    server.mjs      static server for the container (also serves /healthz)
    static-path.mjs safe static path resolution and asset cache scoping
    tests/          Vitest tests and the phrase corpus
    docs/           EVAL.md, DEMO.md, FACTS.md, deck.pdf, shots/

## Limits

- Browser speech recognition for Telugu is good but not perfect, which is why
  the app reads everything back and keeps the typed box.
- No real SHG member has used it yet. The accuracy numbers are from typed
  phrases written by the team, not from real voices. Held-out set 2 (125 phrases
  written before any parser change and frozen by checksum) scored 112 of 125
  (89.6%) on the first run and 117 of 125 (93.6%) after one parser round; on the
  121 phrases that appear in no other set, 90.1% and then 93.4%. After the audio
  test round it gives 122 of 125, but that is not blind any more. Misses left:
  "iravai yedu" and two romanised or Hindi commands.
- Audio test with synthetic voices (Sarvam Bulbul, 160 clean and noisy clips
  through our STT proxy and rules parser): 76.9% right and 4.4% wrong on the
  first run; 96.9% right and 0 wrong after fixes tuned on that set. Not SHG
  members, not phone mics.
  The first held-out set (181 phrases, first run 75.3%) is now dev data because
  51 of its phrases also occur in the corpus. The 726-phrase corpus is a
  regression guard, not an accuracy score. See [docs/EVAL.md](docs/EVAL.md).
- By default the device holds the group locally. Optional sync shares the books with anyone holding the invitation; no account-based identity or fine-grained access control.
- To change the members or rates, make a new group (Settings > New group).
  That starts an empty record. Editing one member of an existing group is not
  built.

## Licence

MIT. See `LICENSE`.
