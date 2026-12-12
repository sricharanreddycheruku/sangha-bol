# Sangha Bol in two minutes

A voice book for the monthly meeting of a women's self-help group (SHG). Telugu first. The screens, read-back and spoken commands also work in Hindi, English,
Bengali, Marathi, Tamil, Kannada, Odia, Malayalam and Gujarati (`lang=hi`, `en`, `bn`, `mr`, `ta`, `kn`, `od`, `ml`, `gu`).

## 1. Open it (20 s)

- Live link: see the "Live app" row in [README.md](README.md).
- Or on your machine, no keys and no accounts:

      docker compose up --build

  then open http://localhost:8080

## 2. Watch the sample meeting (about a minute, no microphone, no sound)

On Home tap **Play sample meeting**, or open http://localhost:8080/?play&lang=en (or `lang=te`, `lang=hi`).

The sample group of 12 runs a whole meeting by itself: roll call, each member's payment, one spoken
correction, a loan, close and lock. It ends on Records with **Cash to withdraw Rs 4,850**, the minutes
and a CSV download. A green bar at the top says the sample is done.

## 3. Try it yourself with the typed box (40 s)

Open http://localhost:8080/?lang=en in a new private window. Type each line in the box at the bottom
and press Enter. The typed box goes through the same path as speech.

1. `start meeting`
2. `all present`, then tap **Go to turns**
3. One of the phrases below. Each was checked in the running build with the typed box:

| Language | Type this | The read-back shows |
|---|---|---|
| Telugu (Roman) | `Lakshmi podupu rendu vandalu, vaayida veyyi, vaddi debbai` | Lakshmi: savings 200, instalment 1,000, interest 70; loan left 7,000 to 6,000 |
| Telugu (script) | `లక్ష్మి పొదుపు వంద, వాయిదా ఐదు వందలు` | savings 100, instalment 500 marked short (due 1,000), interest 70 filled as due |
| Hindi (Roman) | `Lakshmi bachat do sau, kisht ek hazaar, byaaj sattar` | savings 200, instalment 1,000, interest 70 |
| English | `Lakshmi savings 150, instalment 500, interest 70` | savings 150, instalment 500 "short", asks "Correct?" |
| Bengali (open with `lang=bn`) | `Lakshmi সঞ্চয় একশো, কিস্তি এক হাজার, সুদ সত্তর` | Lakshmi দি, সঞ্চয় 100, কিস্তি 1,000, সুদ 70. ঠিক আছে? |
| Tamil (open with `lang=ta`) | `Lakshmi சேமிப்பு நூறு, தவணை ஆயிரம், வட்டி எழுபது` | Lakshmi அவர்களே, சேமிப்பு 100, தவணை 1,000, வட்டி 70. சரியா? |

Nothing is saved until you say or type `yes` (`sare`, `avunu`, `haan`, `হ্যাঁ`, `சரி`). On a fresh turn, `sare` alone
fills everything as due and reads it back; a second `sare` saves it.

4. Cash box check. In a fresh private window: `start meeting`, `all present`, **Go to turns**, then
   `sare` twice (Saraswathi pays her Rs 100 savings as due). Tap **Close** in the top bar. The book cash
   shows `Rs ?` until the box is counted, so nobody can read the figure off the screen. Type
   `veyyi` (one thousand; `one thousand` and `ek hazaar` work too), or tap **Count the cash box** and
   use the keypad. It shows **Rs 900 extra** and the likely cause: *Saraswathi, Savings Rs 100: a zero
   may have slipped*. It also names an entry that may be counted twice, or a present member whose due
   was paid but not said, when the gap equals one of those. Type `yes` to lock; the count is saved on
   the close entry, and the app says a 6-character meeting seal code to write in the paper minutes book.

5. Check a backup without our app. **Records > JSON backup** saves a file. On any computer with Node:
   `node scripts/verify-backup.mjs <file>.json` prints `OK`, or the first changed entry with its member,
   meeting date and the field that changed (for example `savings was 100, now 600`). Add receipt or seal
   codes after the file name to look them up.

**Keypad:** the **Keypad** button at the top right turns off the mic; every step then works by taps.

**Off the script.** On a member's turn, try lines nobody told you to say. Each was tried in a headless run
of the build with the typed box; the parser part is Measured in `tests/offscript.test.ts`. Nothing is saved without a yes.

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
