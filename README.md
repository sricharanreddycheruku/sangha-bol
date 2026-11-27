# Sangha Bol

A Telugu-first voice bookkeeping PWA for a women's self-help group (SHG) monthly meeting: roll call, savings, loan repayments, new loans and closing cash.

| | | |
|:-:|:-:|:-:|
| <img src="docs/shots/home.png" width="180" alt="Home"> | <img src="docs/shots/turn.png" width="180" alt="Turn"> | <img src="docs/shots/reports.png" width="180" alt="Reports"> |
| Home: start meeting, 4 steps, chain status | Turn: read-back, loan left, Yes / No | Reports: meeting totals, short payers, loan book |

**Run it:** `docker compose up` (or `docker compose up --build`), then open http://localhost:8080.

- **Works without keys:** full voice meeting (browser speech recognition and voice in Chrome/Edge), local rules parser, keypad and typed box, IndexedDB books, SHA-256 hash chain, receipts, LokOS CSV, JSON backup/restore and Reports.
- **Needs keys (optional on server):** `SARVAM_API_KEY` switches mic and read-back to Sarvam (`saaras:v4`, `bulbul:v3`) and enables AI backup; `GEMINI_API_KEY` tries Gemini (`gemini-2.5-flash`) first when the rules parser misses.

### Five phrases to try in Telugu

Open a meeting and say these (taken from `tests/corpus/`, all parse):

| Say (Telugu) | In English letters | Meaning |
|---|---|---|
| పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై | podupu vanda, vaayida veyyi, vaddi debbai | savings 100, instalment 1,000, interest 70 |
| వడ్డీ డెబ్బై కాదు ఎనభై | vaddi debbai kaadu enabhai | interest not 70, 80 |
| నాకు పది వేలు అప్పు కావాలి, మేకల కోసం | naaku padi velu appu kaavaali, mekala kosam | I need a loan of 10,000, for goats |
| నా బ్యాలెన్స్ ఎంత | naa balance entha | what is my balance |
| ఆగు | aagu | pause |

**Honest limits:** voice recognition needs a network connection (we do not claim offline Telugu recognition). Real-phone speech accuracy and real SHG member use are **NOT VERIFIED YET**.

## For judges

| What | Where |
|---|---|
| Demo video | VIDEO_LINK_HERE |
| Live app | LIVE_LINK_HERE |
| Code | https://github.com/sricharanreddycheruku/sangha-bol |
| Pitch deck (PDF) | [docs/deck.pdf](docs/deck.pdf) |
| Run it | `docker compose up`, then open http://localhost:8080 |
| Accuracy and checks | [docs/EVAL.md](docs/EVAL.md) |
| Field notes (tests with Telugu speakers, not yet run) | [docs/USER_TEST.md](docs/USER_TEST.md) |
| Test numbers | The app measures each test meeting itself: the "How this meeting went" card on the Close screen and in Reports shows minutes, % by voice, keypad, typed and corrections. Share sends one plain line |
| 3-minute click path and script | [docs/DEMO.md](docs/DEMO.md) |
| Every outside number and its source | [docs/FACTS.md](docs/FACTS.md) |
| Real use numbers | `docs/usage.json` is written on tester day by `scripts/tester-stats.ts` from tester backups; plan and results in [docs/USER_TEST.md](docs/USER_TEST.md). NOT VERIFIED YET until tester day |
| Build log | [docs/BUILD_LOG.md](docs/BUILD_LOG.md) |
| Wispr Flow notes | [docs/WISPR_FLOW.md](docs/WISPR_FLOW.md) |

Example: on Lakshmi's turn she says "పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై" (podupu vanda, vaayida veyyi, vaddi debbai). The app fills savings 100, instalment 1,000 and interest 70 on her line, checks them against what she owes, reads them back ("Lakshmi garu, podupu 100, vaayida 1,000, vaddi 70. Sarena?") and saves the line when she says "sare".

### What is real

| Part | Status |
|---|---|
| Voice meeting, read-back, money rules, books, receipts | Works. After the first load all of it runs offline except speech recognition, which needs internet |
| Sarvam voice | Used only when the server has a Sarvam key; otherwise the browser's speech recognition and voice. On real speakers: NOT VERIFIED YET |
| AI backup | Text understanding on our server: Gemini when the server has `GEMINI_API_KEY`, else the Sarvam chat model. Only when the parser misses or a read-back correction is not understood (turns, roll call, loans). On our own 30 typed sentences the parser missed, it rescued 19 (9 before it saw what is on screen); on 51 the parser got right it changed none. Its answer is read back and waits for "yes". On real speech: NOT VERIFIED YET |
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
| Own code | The app in `src/` (over 5,000 lines of TypeScript), `server.mjs`, `api.mjs` and `tests/` (394 tests). Libraries are listed in `THIRD_PARTY.md`. |
| A few real users finish the task unaided | NOT VERIFIED YET. A test with Telugu speakers acting as secretary is planned; results go in [docs/USER_TEST.md](docs/USER_TEST.md). Real SHG use: NOT VERIFIED YET. |

### How Sangha Bol compares

Checked against existing SHG tools in [docs/FACTS.md](docs/FACTS.md) and public open-source repos:

| Tool | What it does | Where Sangha Bol differs |
|---|---|---|
| LokOS (PIB, Jul 2026) | Official national SHG ERP for e-bookkeepers; no live voice meeting entry | Captures the live meeting by voice in Telugu/Hindi/English and exports LokOS-ready CSV |
| AP Mana Dabbulu Mana Lekkalu (Feb 2026) | Member account checker; voice used for complaints only | Records roll call, savings, loans and close out loud with circle read-back |
| `SahnawazL/SHG-maintenance` (GitHub) | React date calculator for weekly schedules, resolution text and group ID card (nothing saved) | Persistent IndexedDB ledger, SHA-256 hash chain, loan balances, printable passbooks and Panchasutra checks |
| `lokendraparihar-9977/VoiceKhata-AI` (GitHub) | Kirana credit ledger (Hindi/Hinglish) needing a live backend and LLM | Starts with `docker compose up` and zero keys; deterministic money rules; SHG roll call, loans and circle read-back |
| SHG Sahayak / Smart Bachat | Typed SHG tracker (voice listed as future work) / English-only tracker | Working Telugu/Hindi/English voice path today plus full keypad and typed fallback |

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
(Node 20 or newer):

    npm ci && npm run build && PORT=8080 node server.mjs

Voice input needs Chrome or Edge, a microphone and a network (see "What it
depends on"). Without them the typed box and the keypad run the same meeting,
so a judge can finish everything below on a laptop with no microphone.

### 90-second judge path

The first visit loads a sample group, "Sri Lakshmi Podupu Sangham", with 12
sample members (not real people). Full steps with button labels are in
[docs/DEMO.md](docs/DEMO.md).

1. Open the app. Tap **English** at the top if you do not read Telugu.
2. Tap **Play sample meeting** on Home (or open
   `http://localhost:8080/?play&lang=en`). About a minute, no microphone and no sound:
   roll call, turns with a short-payment read-back and a spoken correction, a
   loan to Venkayamma, close with a cash withdrawal of Rs 4,850, then Records.
   Do not tap the bar until step 8: the purple "Demo playing" bar turns green
   ("Sample meeting done ... tap to go back to your books") at the end, and
   tapping it puts your own books back. Steps 3 to 7 need the sample still
   loaded.
3. In **Records**, tap **Bhavani** under Passbook and copy her "Latest receipt"
   code. Go back, type it under **Check my receipt** and press **check**. It
   matches.
4. Home > **Settings > Demo and help**, tick **Show demo tools**, then **Edit one saved amount by hand**. This edits
   the last saved turn (Bhavani's) behind the app's back. The red banner
   "Records changed outside a meeting" shows on every screen. Check her code
   again: "This entry was changed after the meeting. Do not trust this record."
5. Home (or Records) > **Reports**: meeting totals, short/unpaid list, loans due, Panchasutra check, group health, the loan book with Venkayamma's
   loan from the sample meeting, meeting minutes, restore from backup.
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

## More screenshots

Three key screens are at the top. Phone size (412 x 915), sample group.

| | | |
|:-:|:-:|:-:|
| <img src="docs/shots/close.png" width="180" alt="Close"> | <img src="docs/shots/records-receipt.png" width="180" alt="Records receipt check"> | <img src="docs/shots/about.png" width="180" alt="About"> |
| Close: member receipt codes | Records: receipt check flow | About and data (English) |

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
  minus sign. Each member who paid gets a 6-character receipt code such as
  `7K2-9QF`.

Around that flow:

- **Records.** Every meeting, each member's passbook (a corrected line is
  struck through, the original stays in the log), "Check my receipt", a CSV
  file and a JSON backup.
- **Reports** (Home or Records > **Reports**, `?screen=reports`), in Telugu, Hindi
  or English:
  - Group health & Panchasutra check: today's totals, short payers, loans due next meeting, savings pool, loans outstanding, repayment rate bar, attendance
    per meeting, members who missed 2 or more instalments, cash deposited or
    withdrawn.
  - Loan book (mobile cards on phones, table on laptops): per member, the loan, months, instalment, interest, paid, balance, next due
    and missed meetings. A loan paid off early is marked "closed early".
  - Meeting minutes: the resolution-book text for any meeting. Print or share.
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
- **Play sample meeting** (Home or Settings > Demo and help, `?play`): the whole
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
| The phone is offline | An amber "No internet. Records are safe on this phone" badge. Everything except voice input keeps working. A CSV send waits and is offered again when the signal comes back. |
| Microphone blocked | Banner, keypad and typed box. The same parser reads typed words. |
| The page is on plain `http` at an address other than `localhost` | The app does not open the keypad. It shows a message in all three languages asking for an `https` address or `localhost`, because the record lock (SHA-256) is not available there. |
| Browser has no speech recognition (for example Firefox), or it hears Telugu or Hindi as English letters (seen on Edge) | Banner, keypad and typed box. The English-letter words are never parsed as money. With the Sarvam key on the server the mic uses Sarvam instead, in the app's language. |
| Sarvam is set up but fails or is slow | That read-back or listen falls back to the browser voice or recogniser at once, and Sarvam is skipped for a minute. |
| No voice for the group's language | A banner offers the Hindi or English voice (the choice is remembered). The read-back is always printed on screen as text, with the amounts in large numbers. |
| The words are not understood | The app says "again" and asks once more. After two misses the keypad opens. The typed box is always there. |
| Phone storage is full | A red banner asks you to send the file now. |

What is not built: no direct bank or LokOS API push (export is LokOS-ready CSV). Live sync between two devices is off by default and checked in two-browser tests only (real phones: NOT VERIFIED YET).

## Languages, privacy and money rules

- **Speech in:** the browser's Web Speech API (`te-IN`, `hi-IN`, `en-IN`).
  Recognition works best in Chrome; Chrome on Android is the target.
- **Speech out:** the browser's `speechSynthesis`, with a Hindi or English voice
  if the device has no Telugu voice.
- **Understanding:** a plain parser in `src/parser.ts`. One word table covers
  Telugu script, Telugu typed in English letters, Hindi and English. The same
  words always give the same result. Without the Sarvam key no AI service is called.
- **Optional Sarvam voice:** set `SARVAM_API_KEY` on the server (a Render
  environment variable, or `SARVAM_API_KEY=... node server.mjs`). The key stays
  on the server; the page calls `/api/tts`, `/api/stt` and `/api/parse` on its own
  server, which add the key and call Sarvam. Read-back uses Bulbul v3 (voice
  `priya` by default, others in Settings), the mic uses Saaras v4 in the app's
  language, with member names sent as key terms. Without the key the app uses the
  browser voice and works fully, and `docker compose up` needs no key.
- **AI backup:** only when the parser misses (no amount, command or correction,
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
- **Privacy:** all data stays on the device in IndexedDB unless live sync is
  turned on (then one copy per group sits on our server). There is no server
  database and no account. Without the Sarvam key the only server is a tiny
  static file server. With it, spoken audio, read-back text and unread turn
  sentences (with member names) pass through our server to Sarvam; the server
  keeps none of it and logs none of it. The minutes or a member's receipt go to
  WhatsApp only when someone taps "Send on WhatsApp" and then sends it there.
- **Money rules** (`src/ledger.ts`): monthly interest = loan still owed x
  monthly rate (1 percent in the sample group), rounded to the nearest rupee.
  A new loan's monthly instalment = amount / months, rounded to Rs 10, and never
  more than what is still owed. Cash to deposit = savings + principal +
  interest + fines - new loans given. A negative answer means withdraw.

## Run it

You need Node 20 or newer.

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

Vitest, 394 tests in 27 files (27 Nov 2026): the receipts and tamper
cases above, the parser, the 760-phrase corpus, the speech-test logic, the
read-back text, the ledger maths, the reports and the static server. Numbers and
the exact re-run commands are in [docs/EVAL.md](docs/EVAL.md).
Browser check of the first visit: `PLAYWRIGHT_CORE=<path to playwright-core> CHROME=<path to chrome> node tests/e2e/firstvisit.mjs`.
`.github/workflows/ci.yml` runs `npm ci`, `npx tsc --noEmit`, `npx vitest run`,
`npm run build` and `docker build` on every push to main and every pull request.
`server.mjs` sends `X-Content-Type-Options: nosniff` and a Content-Security-Policy.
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
    src/reports/    loan book, group health, minutes, backup restore, receipts
    src/speechtest/ speech-test phrases, verdicts, CSV
    src/app/play.ts the sample meeting script
    server.mjs      static server and API proxy for the container (also serves /healthz)
    api.mjs         optional Sarvam and Gemini proxy routes
    sync.mjs        optional live link sync across two devices
    tests/          Vitest tests and the phrase corpus
    docs/           EVAL.md, DEMO.md, FACTS.md, WISPR_FLOW.md, USER_TEST.md, BUILD_LOG.md, deck.pdf, shots/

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
  51 of its phrases also occur in the corpus. The 760-phrase corpus is a
  regression guard, not an accuracy score. See [docs/EVAL.md](docs/EVAL.md).
- By default one device holds the group. Optional two-device sync ("Use on another device") is off at first and verified in browser tests only (real phones: NOT VERIFIED YET).
- To change the members or rates, make a new group (Settings > New group).
  That starts an empty record. Editing one member of an existing group is not
  built.

## Licence

MIT. See `LICENSE`.
