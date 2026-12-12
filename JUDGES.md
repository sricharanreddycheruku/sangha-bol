# Sangha Bol in five minutes, cold

A voice book for the monthly meeting of a women's self-help group (SHG). Telugu first. The screens, read-back and spoken commands also work in Hindi, English,
Bengali, Marathi, Tamil, Kannada, Odia, Malayalam and Gujarati (`lang=hi`, `en`, `bn`, `mr`, `ta`, `kn`, `od`, `ml`, `gu`).

## 1. Open it (30 s)

- Live link: see the "Live app" row in [README.md](README.md).
- Or on your machine, no keys and no accounts:

      docker compose up --build

  then open http://localhost:8080/?lang=en (or `lang=te`, `lang=hi`).

The sample group of 12 is already loaded (sample members, not real people). Tap the big white mic on Home.
You land on one live screen with an open mic. There is no roll call page, turn page, loan page or close page: members
speak in any order, and several payments can come in one breath.

## 2. Say these lines (3 minutes)

With a microphone and internet in Chrome or Edge, speak them. Without one, tap **Keyboard** and type them in the box; it goes through the same path as speech.
The lines are the ones in `tests/e2e/live.mjs` (run in headless Chrome with the recogniser faked) and `src/live/proof.ts`; the parser and runner parts are in `tests/live_run.test.ts`, `tests/live_meeting.test.ts` and `tests/live_try_lines.test.ts`.

| # | Say | What appears |
|---|---|---|
| 1 | EN `start meeting`<br>TE `మీటింగ్ మొదలుపెట్టు`<br>HI `मीटिंग शुरू करो` | The live screen opens and listens |
| 2 | EN `everyone is present`<br>TE `అందరూ వచ్చారు`<br>HI `सब हाज़िर हैं` | The whole group is marked present; the circle hears it said back |
| 3 | EN `Padma savings 80 Mary savings 70`<br>TE `పద్మ పొదుపు ఎనభై మేరీ పొదుపు డెబ్బై`<br>HI `पद्मा बचत अस्सी मैरी बचत सत्तर` | Two members, two payments, one breath. Both are saved at once and said back |
| 4 | EN `no, 75`<br>TE `కాదు డెబ్బై ఐదు`<br>HI `नहीं पचहत्तर` | Mary's line is corrected to 75: a new entry; the old one stays in the book |
| 5 | EN `how much does Lakshmi owe`<br>TE `లక్ష్మి ఎంత కట్టాలి`<br>HI `लक्ष्मी को कितना देना है` | Answered from the books; nothing is written |
| 6 | EN `the weather is nice today`<br>TE `ఈ రోజు వర్షం పడింది`<br>HI `आज बारिश हुई थी` | Shown as chatter, not written down |
| 7 | EN `who is left`<br>TE `ఇంకా ఎవరు మిగిలారు`<br>HI `कौन बाकी है` | The members who have not paid yet |
| 8 | EN `give Anjamma a loan of 3000 for 6 months`<br>TE `అంజమ్మకి మూడు వేలు అప్పు ఆరు నెలలు`<br>HI `अंजम्मा को तीन हज़ार का कर्ज दो छह महीने` | A loan always asks first. Say `no` (TE `కాదు`, HI `नहीं`) and nothing is written; say `yes` (TE `సరే`, HI `हाँ`) and it is saved |
| 9 | EN `close the meeting`, then `yes`<br>TE `మీటింగ్ ముగింపు`, then `సరే`<br>HI `मीटिंग खत्म करो`, then `हाँ` | Closing always asks first. After yes the meeting is locked and a receipt code is said |

What to do and say as you go:

- After line 3, look under the answer: **Heard online > Read by rules > Sealed CODE**. Tap it (on a laptop it is already open) to see the steps: heard, read, checked against dues, sealed (entry number, previous hash to new hash).
- Tap **Tamper test: change a number in a copy**. It edits a copy of the books and shows the hash check catching the change; your real book is not touched.
- Tap **Keyboard**. On the sample group there is a **Try to break it** card of hard lines (for example `Mary 100 savings, wait no, make it 150`, `Padma savings 80 90`, `Padma paid 5 lakh savings`, `Give Lakshmi a loan of fifty thousand`). Tap one to run it. The Telugu and Hindi lines are on the same card.
- Flip **AI on / AI off** on that card. With AI off the rules alone read the line.
- On Home tap **All groups**: for a community worker (CRP) with many groups, worst first, read aloud; ask by voice about one group. The extra groups are labelled as sample.

Not saved on the live screen: loans and closing wait for a yes; an unclear amount ("Padma savings 80 90") is asked first.
Clear payments save at once and are said back, so a wrong one is fixed with "no, 75" (a new entry, the old one stays).

## 3. What is under the hood, by criterion

| Criterion | What to look at |
|---|---|
| Build depth | An append-only book where each entry carries the hash of the one before (`src/ledger.ts`); the "Tamper test" check uses the same chain check as Records. A rules reader decides every amount; an optional AI reader only proposes and the rules check it. Tests: `tests/live_proof.test.ts`, `tests/live_run.test.ts`, `tests/ledger.test.ts`. |
| Live reliability | Several Sarvam keys move to the next when one is refused; then Gemini hears; then the phone's own recogniser. AI reader missing: the rules decide. No network: the typed box opens and the line saves on the phone. Fresh clone with no keys: `tests/e2e/acceptance.mjs`. |
| Voice-first | One open mic, no pages to tap through; any order; several payments in one breath; correction by saying "no, 75"; answers read back aloud in the meeting language. Telugu, Hindi and English lines run end to end in `tests/e2e/live.mjs`. |
| User fit | Built for a secretary of one SHG and for the CRP who looks after many groups (**All groups**). Sample members only. Real SHG use and real-phone speech accuracy: NOT VERIFIED YET. |

## 4. Other paths

The older step-by-step screens are behind **Keyboard > Open old step screens**. The paths below use them. There, typing `sare` fills a fresh turn as due and reads it back; a second `sare` saves it.


1. Sample meeting without a microphone: on Home tap **Play sample meeting** (or `/?play&lang=en`; add `&tour` for coach lines). It plays on the Live screen in about 35 seconds, read by the phone's own rules, so it needs no network. It ends on the end card with **Cash to withdraw Rs 4,850** and a receipt code; tap **Records** for the minutes and a CSV download.

2. Cash box check, on the old step screens only (the live screen and the sample meeting show one cash line instead). In a fresh private window: `start meeting`, `all present`, **Go to turns** (old step screens), then
   `sare` twice (Saraswathi pays her Rs 100 savings as due). Tap **Close** in the top bar. The book cash
   shows `Rs ?` until the box is counted, so nobody can read the figure off the screen. Type
   `veyyi` (one thousand; `one thousand` and `ek hazaar` work too), or tap **Count the cash box** and
   use the keypad. It shows **Rs 900 extra** and the likely cause: *Saraswathi, Savings Rs 100: a zero
   may have slipped*. It also names an entry that may be counted twice, or a present member whose due
   was paid but not said, when the gap equals one of those. Type `yes` to lock; the count is saved on
   the close entry, and the app says a 6-character meeting seal code to write in the paper minutes book.

3. Check a backup without our app. **Records > JSON backup** saves a file. On any computer with Node:
   `node scripts/verify-backup.mjs <file>.json` prints `OK`, or the first changed entry with its member,
   meeting date and the field that changed (for example `savings was 100, now 600`). Add receipt or seal
   codes after the file name to look them up.

**Keypad:** on the old step screens the **Keypad** button at the top right turns off the mic; every step then works by taps.

**Off the script.** On a member's turn on the old step screens, try lines nobody told you to say. Each was tried in a headless run
of the build with the typed box; the parser part is Measured in `tests/offscript.test.ts`. On these screens nothing is saved without a yes.

| Say or type | What happens |
|---|---|
| `how much does she owe` / `ఎంత కట్టాలి` / `कितना देना है` | says her dues, asks "All as due?" |
| `all paid` / `అన్నీ కట్టింది` / `सब दे दिया` | reads back every amount as due, asks "Correct?" |
| `she is not here` / `ఆమె రాలేదు` / `वो नहीं आई` | asks to write that she left; she then does not count for loan votes or quorum |
| `savings hundred no wait two hundred` | savings 200 |
| `change language to hindi` / `హిందీలో మాట్లాడు` | screen, voice and listening switch; the turn stays where it was |
| `stop` / `ఆగండి` / `रुको` | pauses; nothing is written |
| `asdf qwerty` | repeats what it heard and asks again |
| `slowly` / `nemmadiga` / `help` | says the last line slower / says what works here |
| `go back` / `వెనక్కి వెళ్ళు` / `वापस जाओ` | opens the member before for a correction; on Loan and Close, the step before |
| `undo that` / `తీసేయ్` / `हटाओ` | opens the last saved turn again; the fix is a new entry, the old one stays |
| `cancel` / `వద్దు` / `रहने दो` | drops what was heard and asks her amounts again |
| `next` / `తర్వాతి` / `अगला` | moves to the next member; she stays on the list |
| `what did you hear` / `ఏమి విన్నావు` / `क्या सुना` | says the last words it heard |
| `how many paid` / `ఎంత వసూలు అయింది` | says who is still to pay / what was collected |

## Likely questions, honest answers

- **Why voice and not a form?** In a group the money is already said out loud, by women who may not read well and who do not want to stare at a phone while counting cash. A form needs one person to type each number; voice lets the circle hear every line read back and fix it on the spot ("no, 75"). Voice is the main path, not the only one: the typed box and keypad do the same job.
- **Has a real group used it?** No. There has been no field pilot. It has been run only on the sample group of 12 (made-up members), in tests and in headless browsers. Real voices in a noisy hall and real low-cost phones are NOT VERIFIED YET.
- **What is yours beyond the speech API?** The rules that read money talk (`src/live/understand.ts`, with `src/live/words.ts`), the checks of each amount against what is due, the hash-chained book where a changed number is caught at its entry (`src/ledger.ts`), and the no-network path: with no key or no signal the rules and the typed box still run the meeting on the phone. An AI reader may only propose; the rules check every figure.

## What needs keys

Nothing above. Optional server keys: `SARVAM_API_KEY` (Sarvam speech in and voice out) and
`GEMINI_API_KEY` (server text fallback when the rules parser misses, and Gemini voice for the read-back when
quota allows; the free tier is small, so most lines then use the phone's voice or lines cached by
`node scripts/warm-voice.mjs`). Without them the browser's speech recognition, the rules parser, the keypad
and the typed box run the full meeting.

## New for the finale

- **Any other business** on Close: say or type notes, hear them read back, say yes; they reach the minutes and
  the CSV. An AI tidy line that adds an amount or name not said is refused. Measured: `tests/e2e/aob.mjs`.
- **Indicative group grade** and **early default warning** (two or more instalments in a row missed or short)
  on Close and Reports. Design, from the books; not an official rating.
- **Server voice**: Gemini speech with model fallback and a disk cache, used when quota allows. Design;
  the fallback is Measured in unit tests (`tests/apitts.test.mjs`).
- **Offline voice pack** (Settings > Voice without internet): AI4Bharat IndicConformer for 9 Indian languages runs on the
  phone; with the network cut, a member's line is heard, read back and saved. Measured headless
  (`tests/e2e/offlinepack.mjs`); 32 of 33 synthetic Telugu and Hindi member turns right ([docs/EVAL.md](docs/EVAL.md#offline-voice-pack-synthetic-voices)).
- **Offline read-back voice** (Settings > Voice without internet; Telugu, Gujarati, Kannada, Marathi, Tamil; 82 to 96 MB once):
  a Piper voice (CC BY 4.0 or CC BY-SA 4.0) made on the phone reads every line back when there is no internet or no voice for the language on the phone.
  Measured headless with the network cut and no phone voice (`tests/e2e/offlinevoice.mjs`); 41 of 45 amounts heard
  back by the offline pack (synthetic, [docs/EVAL.md](docs/EVAL.md#offline-read-back-voice-synthetic)).
- **Several groups on one phone** with an all-groups table for a CRP (Settings > Groups on this phone). Measured: `tests/e2e/groups.mjs`.
- **UPI QR** on reminders ("Scan to pay"). Measured: `tests/moreFeatures.test.ts`.
- **Flat or reducing interest per group** (Setup), locked once meetings start; reducing stays the default and older books verify unchanged. Measured: `tests/interest.test.ts`.
- **Telugu dialects**: 223 regional phrases (Telangana, Rayalaseema, Coastal, North Andhra, Hyderabadi, English-mixed); held-back 30%: 79% before, 97% after (typed text). Measured: `tests/dialect.test.ts`.
- **Android app**: `android/` is a Trusted Web Activity of the live app; signed APK shown on a phone at the demo. Not yet installed on a real phone.
- **Phone speed and Safari engine**: Lighthouse mobile median Performance 94, Accessibility 96, Best Practices 100, SEO 100; judge path and full meeting pass in headless WebKit (not a real iPhone).

## Honest limits

- Speech recognition needs a network unless the offline voice pack (about 138 MB per language) is downloaded
  once in Settings. The pack is checked on synthetic voices and in a headless browser only; on a real low-cost
  phone: NOT VERIFIED YET.
- The offline read-back voice covers Telugu, Gujarati, Kannada, Marathi and Tamil (no Hindi voice has an open licence); its clarity is checked by our
  own offline pack, not by people, and its speed on a low-cost phone: NOT VERIFIED YET.
- Real-phone speech accuracy: NOT VERIFIED YET.
- Real SHG member use: NOT VERIFIED YET. No member has used it.
