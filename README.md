# Sangha Bol

Voice bookkeeping for a women's self-help group (SHG) meeting. The group
secretary talks, the app writes the ledger. Telugu first, with English and
Hindi labels.

In a real SHG meeting the secretary writes savings, loan instalments, interest
and fines by hand while 12 or more women talk at once. Mistakes are common and
nobody can check them later. Sangha Bol lets her say the numbers aloud, reads
them back, and keeps a record that cannot be changed quietly.

## What it does

- Roll call by voice: say "unnanu" (present) or "raaledu" (absent) for each member.
- One turn per present member: say "sare" and the app fills in the amounts
  that member owes this month (savings, loan instalment, interest). Or say the
  amounts yourself, for example "podupu vanda, vaayida veyyi, vaddi debbai".
  Anything the member does not say is filled with the amount due, not 0.
- The app reads back all four amounts. If something is short, it says how much
  before it asks to confirm, for example "Padma garu, podupu 50, vaayida 500,
  vaddi 50, jarimana 0. Podupu 50 takkuva. Sarena?". The chip on the screen
  turns amber. Nothing is saved until you say "sare".
- After the last member the app moves to loans by itself. Say "appulu" or
  "sare" for the prompt, a member's name to start a loan, or "tarvati" to go
  on to closing.
- Fix mistakes by voice: "vanda kaadu, rendu vandalu". A correction is a new
  entry that points at the old one. Nothing is overwritten.
- New loans by voice: amount, purpose and months. Interest and instalment are
  worked out by the app.
- Close the meeting: totals for the month and the cash to deposit in the bank.
  If the group has to take cash out, the screen says "withdraw" and shows the
  amount without a minus sign.
- Records screen: every meeting, the passbook of each member (a corrected
  line is shown struck through, the original stays in the log), a CSV export
  and a separate JSON backup button.

The first time the app opens it loads the sample group (12 members) and shows
the home screen, so a voice meeting can start at once. The language switch
(te / hi / en) is at the top of the home screen. Settings on the home screen
has "New group" (the setup screen for your own members), the synonym list, and
the demo tools.

## Try it in 2 minutes

Open the app, tap the talk button and say the phrase, or type the same words in
the box at the bottom and press the arrow. Both go through the same parser.
Telugu in Telugu script works too, and so do digits ("podupu 100 vaayida 1000").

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
member). Open `?error=network` to see the no-signal banner and keypad.

## How the record is kept honest

Every entry is stored with a SHA-256 hash of the entry before it. The chain is
checked when the app opens and before every export. If someone edits an old
number, the banner turns red and says the record was changed. Settings on the
home screen has Demo tools with a "tamper" button (and a reset to the sample
data) so you can see this happen. The chain status is shown on the home screen.

## Languages and voice

- Speech in: the browser's Web Speech API (`te-IN`, `hi-IN`, `en-IN`).
- Speech out: the browser's `speechSynthesis`, with a Hindi or English voice
  if the device has no Telugu voice.
- Understanding: a plain parser in `src/parser.ts`. One word table covers
  Telugu script, Telugu typed in English letters, Hindi and English. It is
  deterministic: the same words always give the same result. No AI service is
  called.
- Every screen has a typed box. If the microphone is blocked, the browser has
  no speech support, or the room is too loud, type the same words there.
  They go through the same code as speech.

Speech recognition works best in Chrome or Edge. Chrome on Android is the
target device.

## Privacy

All data stays on the device in IndexedDB. There is no server database, no
account, no key and no network call for the data. The only server is a tiny
static file server.

## Money rules

The rules live in `src/ledger.ts`.

- Monthly interest = loan still owed x monthly rate (1 percent in the sample
  group), rounded to the nearest rupee.
- A new loan's monthly instalment = amount / months, rounded to Rs 10. The
  instalment due is never more than what is still owed.
- Cash to deposit = savings + principal + interest + fines - new loans given.
  A negative answer means the group must withdraw that much.

## Run it

You need Node 20 or newer.

    npm ci
    npm test
    npm run build
    PORT=8080 node server.mjs

Then open http://localhost:8080. For development use `npm run dev`.

Open `?screen=home`, `?screen=turn`, `?screen=close` and so on to jump to a
sample state. `?say=sare||sare` plays typed phrases in order.

## Docker

    docker compose up --build

The page is then at http://localhost:8080. The image is built in two stages
(Node builds the app, a small Node image serves `dist/`). It listens on
`$PORT` and defaults to 8080, so it also runs on Render as a Docker web
service with no extra settings.

The compose file restarts the container if it stops
(`restart: unless-stopped`).

## Tests

    npm test

Vitest runs 71 tests: the parser (Telugu, Hindi, English, numbers, joined
number words, fuzzy spelling, corrections), every example phrase shown in the
app in all three languages, the read-back text, the ledger maths (interest,
instalments, flags, cash to deposit, the hash chain) and the static server.

## Layout

    src/parser.ts   words to amounts and commands
    src/ledger.ts   money rules and replay of the log
    src/chain.ts    hash chain
    src/store.ts    IndexedDB
    src/speech.ts   speech in and out
    src/i18n.ts     labels and spoken lines
    src/App.tsx     screens
    server.mjs      static server for the container
    tests/          Vitest tests

## Limits

- Browser speech recognition for Telugu is good but not perfect, which is why
  the app reads everything back and keeps the typed box.
- One device holds the group. There is no sync between phones.
- To change the members or rates, make a new group (Settings > New group).
  That starts an empty record. Editing one member of an existing group is not
  built.

## Licence

MIT. See `LICENSE`.
