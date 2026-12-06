# Demo script and judge paths

Browser check of the judge flow: `node tests/e2e/firstvisit.mjs` (after `npm run build`). The "Checked by" column in the judge path names the test files in `tests/` that cover each step.

Two ways to run this:
- **3-minute video script**: click-by-click recording guide with exact screen labels and voiceover lines (0:00 to 3:00).
- **90-second judge path**: fast self-guided tour using the built-in silent sample meeting (`?play`).

All labels below match the real app in Telugu and English (`తెలుగు label (English label)`). The app opens in Telugu; tap **English** at the top of Home to switch labels to English. The first visit loads the sample group **Sri Lakshmi Podupu Sangham** with 12 sample members (made-up data, not real people).

You need the app running at `http://localhost:8080` (`docker compose up`, or `npm run build && PORT=8080 node server.mjs`). No API keys and no microphone are required: `Play sample meeting` plays the whole meeting silently, and the `⌨ టైప్ (Type)` box at the bottom uses the exact same parser as voice.

---

## 3-minute video script (click by click, with voiceover)

Target setup for recording: open `http://localhost:8080` in Chrome at phone width (for example 412 x 915 in DevTools, or a phone screen share). Keep audio muted if using the typed box, or use a real microphone in Chrome with internet for Part 2.

### 0:00 to 0:20 | Home: the trust problem and 4-step meeting flow

- **Click / Action:**
  1. Open `http://localhost:8080` (starts in Telugu; optionally tap **English** at the top if presenting to a non-Telugu audience, or keep Telugu so judges see the primary language).
  2. Point at the purple banner (`ఇది నమూనా సంఘం, నిజం లెక్కలు కావు / Sample group, not real data`), the green lock (`🔒 రికార్డులు సురక్షితం / Records intact`), and the 4-step strip (`1 హాజరు / Roll call`, `2 చెల్లింపులు / Payments`, `3 అప్పులు / Loans`, `4 ముగింపు / Close`).
- **On screen:** Home screen of **Sri Lakshmi Podupu Sangham** with the big green `▶ మీటింగ్ మొదలుపెట్టండి (Start meeting)` button and `▶ నమూనా మీటింగ్ ప్లే చేయండి (Play sample meeting)` right below it.
- **Say:**
  "In a women's self-help group meeting, 10 to 15 women already speak every rupee out loud, while one person writes the register and everyone else has to trust it. Sangha Bol lets the group run that monthly meeting by voice in Telugu, Hindi, or English, reads every line back aloud to the circle, and locks the record with a hash chain."

### 0:20 to 0:45 | Step 1: Start meeting and Roll call

- **Click / Action:**
  1. Tap the green mic button `🎤` once and say `meeting modalu pettu` (judges hear voice within the first 20 seconds). If the mic fails, tap `⌨ టైప్ (Type)` and type the same words.
  2. On the group's first meeting, the app first says the consent line once (`సభ్యులకు ఒకసారి చెప్పినది / Said to the members once`): the meeting is written on this phone, voices go over the internet to a speech service, and anyone who does not agree tells the secretary, who uses the keypad.
  3. On **హాజరు (Roll call)** (`Saraswathi గారు?`), type or say `unnanu` (marks Saraswathi present and moves to Lakshmi).
  4. Type or say `all present except Rani and Mary` (marks the whole group in one sentence and opens the roll call summary).
  5. Tap `▶ చెల్లింపులకు వెళ్ళండి (Go to turns)`.
- **On screen:** Stepper advances to step 2 (`💰 చెల్లింపులు / Payments`) with `← వెనక్కి (Back)` and `ముందుకు → (Next)` at the top. Roll call chips show 10 present (`✓`) and 2 absent (`✕` Rani, Mary).
- **Say:**
  "I start the meeting with 'meeting modalu pettu'. On roll call, the app calls one name at a time and listens hands-free, or the leader can mark everyone in one sentence like 'all present except Rani and Mary'."

### 0:45 to 1:35 | Step 2 & Step 3: Payments, read-back, spoken correction, short payment, and a new loan

- **Click / Action:**
  1. On **Saraswathi** (`సభ్యురాలు 1/10`), type or say `sare`. Read-back fills everything due (`పొదుపు ₹100`). Tap `✓ సరే, సేవ్ (Yes, save)` or say `sare`. It saves and moves to **Lakshmi**.
  2. On **Lakshmi** (`సభ్యురాలు 2/10`), type or say `podupu vanda, vaayida veyyi, vaddi debbai`. Point at the green `విన్నది (heard)` tags on Savings, Instalment, Interest and the grey `రావాల్సింది (due)` tag on Fine, plus `📉 మిగిలిన అప్పు: ₹7,000 -> ₹6,000`. Tap `✓ సరే, సేవ్ (Yes, save)` (saves the `₹100` entry and moves to Padma).
  3. To show an append-only correction in the audit log, tap `← వెనక్కి (Back)` to return to Lakshmi (now marked `✓ అయిపోయింది / Already done`), type or say `vanda kaadu, rendu vandalu`, and confirm with `✓ సరే, సేవ్ (Yes, save)`. (In `?play`, the correction happens before save; correcting after save adds a second entry pointing to the first, leaving the original `₹100` line struck through in her Passbook.)
  4. Now back on **Padma** (`సభ్యురాలు 3/10`), type or say `podupu yabhai, vaayida 500, vaddi 50`. Point out the amber Savings chip (`▼ తక్కువ / less`) and read-back shortfall warning (`పొదుపు 50 తక్కువ / Savings 50 short`). Tap `✓ సరే, సేవ్ (Yes, save)`.
  4a. Open `ఏమి వినిపించింది? (What did it hear?)` under the read-back: the words heard, other guesses, amounts and the rule used. After a save, the green saved line has a bar that runs down over the 10 s in which `kaadu` still fixes it. Say `nemmadiga cheppu` (slower) once to show the next read-back is slower, for older members.
  5. Tap `⌨ కీప్యాడ్ (Keypad)` at the top right briefly to show the large numeric keypad, then tap `🎤 మాట (Voice)` (or step through the remaining turns with `✓ అన్నీ రావాల్సినంత (All as due)` + `✓ సరే, సేవ్ (Yes, save)`, or tap `🏦` in the top stepper to jump to **🏦 అప్పులు (Loans)**).
  6. On **🏦 అప్పు అడగండి (Loan request)**, tap **Venkayamma** (or say `Venkayamma`). Type or say `naaku padi vela appu kavali, mekala kosam`, then `padi nelalu`. Before the vote the app says the total she pays back (loan plus interest over the months) and asks "anyone against this loan? say objection now"; an `abhyantaram` is counted and goes into the minutes. Then say `ivvandi` (or tap `✓ ఇవ్వండి / Give`). Tap `✓ సరే, సేవ్ చేయి (Confirm and save)`. Then tap `🔒 మీటింగ్ ముగింపు ▶ (Close meeting)` at the bottom.
- **On screen:** Each turn is checked against deterministic ledger rules, read back before saving, and Venkayamma's Rs 10,000 goat loan is recorded with computed monthly instalment (Rs 1,000) and loan-left preview.
- **Say:**
  "On each turn, saying 'sare' fills what is due, or a member states her amounts. If we need to fix an already saved entry, 'vanda kaadu, rendu vandalu' adds a new correction entry instead of overwriting, so the old 100 line stays in the log. When Padma pays 50 instead of 100, the chip turns amber and the phone announces 'Savings 50 short' before saving. Money maths is plain tested code, never an LLM. Next we record Venkayamma's Rs 10,000 loan for goats over 10 months."

### 1:35 to 2:00 | Step 4: Close meeting, cash to withdraw, and member receipts

- **Click / Action:**
  1. On **🔒 మీటింగ్ ముగింపు (Close meeting)**, point at the gold cash card `🏧 బ్యాంకు నుంచి తీసుకోవాల్సింది (Cash to withdraw)` showing `₹4,850` if all 10 turns ran (or the meeting's computed withdrawal total if turns 4 to 10 were skipped) with no minus sign, and the breakdown (`హాజరు / Present`, `పొదుపు / Savings`, `అసలు / Principal`, `వడ్డీ / Interest`, `జరిమానాలు / Fines`, `ఇచ్చిన అప్పులు / Loans given`).
  2. Scroll slightly to show **🧾 సభ్యుల రసీదులు (Member receipts)** (6-character codes like `7K2-9QF`) and the `📈 ఈ మీటింగ్ ఎలా జరిగింది (How this meeting went)` card.
  3. Blind count: the cash card shows `₹ ?` until the counted cash is entered (`పెట్టె డబ్బు లెక్కపెట్టండి / Count the cash box`). Enter a count `₹450` off the book to show the app naming the entry to check, for example "Saraswathi, savings ₹500: ₹50 aa?", and asking for a reason; or enter the right count.
  4. Tap `🔒 సరే, లాక్ చేయండి (Yes, lock)` (or say `sare`). Listen for the 6-character **seal code** said letter by letter. Say: "The secretary writes this code in the paper book. If anyone changes this meeting on the phone later, the code no longer matches."
- **On screen:** Meeting locks and opens **📒 రికార్డులు (Records)** with minutes, cash box, and export buttons (`⬇ ఫోన్‌లో దాచు (CSV) / Download CSV`, `📤 ఫైల్ పంపండి (CSV) / Send file (CSV)`, `💾 పూర్తి బ్యాకప్ (JSON) / JSON backup`).
- **Say:**
  "At close, the app adds everything up and shows the cash to deposit or withdraw from the bank with no confusing minus sign. Each paying member gets a 6-character receipt code to write down. Locking the meeting writes the minutes and builds a LokOS-ready CSV and JSON backup."

### 2:00 to 2:30 | Receipt check and tamper detection

- **Click / Action:**
  1. On **📒 రికార్డులు (Records)**, under **📗 పాస్‌బుక్ (Passbook)** tap **Lakshmi** to show her struck-through `100` entry above the `200` entry and her latest receipt code, then tap `← రికార్డులు (Records)`.
  2. Tap the last member who paid (**Padma** if you jumped from Padma to Loans, or **Bhavani** if all 10 turns ran), note her **🧾 చివరి రసీదు (Latest receipt)** code, and tap `← రికార్డులు (Records)`.
  3. Under **🧾 నా రసీదు చూడండి (Check my receipt)**, type that code and tap `చూడండి (check)`. Point out the green match note (`✔ సరిపోయింది ... రికార్డులు మారలేదు / Match ... Records are intact`).
  4. Tap `← హోమ్ (Home)`, open `⚙ సెట్టింగ్స్ (Settings)`, scroll to `🧪 డెమో, సహాయం (Demo and help)`, tick `డెమో సాధనాలు చూపించు (Show demo tools)`, and tap `సేవ్ అయిన ఒక మొత్తాన్ని చేతితో మార్చండి (Edit one saved amount by hand)` (this edits the last saved turn in the log).
  5. Point out the red banner `⚠ మీటింగ్ బయట రికార్డులు మారాయి (Records changed outside a meeting)`. Return to `📒 రికార్డులు (Records)` and tap `చూడండి (check)` on that same receipt code again.
- **On screen:** Red warning box: `⚠ ఈ నమోదును మీటింగ్ తర్వాత మార్చారు. ఈ రికార్డును నమ్మవద్దు (This entry was changed after the meeting. Do not trust this record)`.
- **Say:**
  "Every entry chains its SHA-256 hash to the previous one, and every meeting start hashes the group setup. A member can verify her paper code in Records anytime. If someone alters a saved figure outside a meeting, the red tamper banner fires across the app and the member's receipt check fails."

### 2:30 to 2:50 | Reports, backup restore, and offline fallback

- **Click / Action:**
  1. Tap `← హోమ్ (Home)` and tap `📊 నివేదికలు (Reports)` right on Home.
  2. Scroll through **సంఘం ఆరోగ్యం (Group health)** (savings pool, loans outstanding, repayment rate, attendance bar, 2+ missed instalments), **📒 అప్పుల పుస్తకం (Loan book)** (showing Venkayamma's new loan), **📝 మీటింగ్ మినిట్స్ (Meeting minutes)** (`🖨 ప్రింట్ / Print`, `📤 షేర్ / Share`), and **💾 బ్యాకప్ నుంచి తిరిగి తెచ్చు (Restore from backup)**.
  3. Open `http://localhost:8080/?error=network&lang=en` in a tab (or mention offline behavior) to show the amber `📶 No signal: keypad mode` banner and working keypad.
- **On screen:** Reports screen with live group metrics and loan book, followed by the no-signal fallback state.
- **Say:**
  "Reports gives the group leader and bookkeeper group health, the loan book, printable minutes, and tamper-checked backup restore. Voice recognition needs a network, so we never claim offline Telugu recognition; when signal drops, the amber banner switches straight to the keypad and typed box offline."

### 2:50 to 3:00 | Honest limits and close (About, data)

- **Click / Action:**
  1. Return to **Home** -> `⚙ సెట్టింగ్స్ (Settings)` -> `ℹ గురించి, డేటా (About, data)` (or open `http://localhost:8080/?screen=about&lang=en`).
  2. Scroll to the yellow **Not checked yet** box.
- **On screen:** Plain-language privacy and verification summary: `823` corpus phrases, `9` tamper tests, held-out set 2 scores, and the yellow "Not checked yet" list.
- **Say:**
  "Sangha Bol starts with one command, `docker compose up`, with zero API keys required. All automated tests and our 823-phrase typed corpus pass, and we state clearly on the About screen what is still not verified yet: real SHG members, real low-end phones, and noisy rooms. Thank you."

---

## 90-second judge path (silent `?play` walkthrough)

| # | Do this | You see | Checked by |
|---|---|---|---|
| 1 | Open `http://localhost:8080`. Tap **English** at the top of Home if you do not read Telugu. | Home: **Sri Lakshmi Podupu Sangham**, `🔒 Records intact`, the 4-step strip, big `▶ Start meeting` button, `▶ Play sample meeting`, `📒 Records`, `📊 Reports`, `⚙ Settings`. | `robust.test.ts` (books state); `tests/e2e/firstvisit.mjs` |
| 2 | Tap `▶ నమూనా మీటింగ్ ప్లే చేయండి (Play sample meeting)` right below Start meeting (or open `/?play&lang=en` or `/?play`). | A purple bar `▶ Demo playing, tap to stop`. For ~67 seconds it runs silently: roll call, turns with a short payment (`Savings 50 short`), Lakshmi's spoken correction (`200`), Venkayamma's Rs 10,000 goat loan, and Close. It ends on Records and the bar turns green (`✔ Sample meeting done ... Tap to go back to your books`). Do not tap the green bar until step 8. | `tests/e2e/firstvisit.mjs` (done bar, 0 page errors); `parser.test.ts`; `ledger.test.ts`; `rollcall.test.ts` |
| 3 | On **రికార్డులు (Records)** look at the cash box, minutes, and export buttons: `⬇ ఫోన్‌లో దాచు (Download CSV)`, `📤 ఫైల్ పంపండి (Send file (CSV))`, `💾 పూర్తి బ్యాకప్ (JSON backup)`. | Cash box says `Cash to withdraw` `₹4,850` with no minus sign. | `tests/e2e/firstvisit.mjs` (Rs 4,850 on Records); `ledger.test.ts`; `books.test.ts` |
| 4 | Scroll to **పాస్‌బుక్ (Passbook)**, tap **Bhavani**, copy her **చివరి రసీదు (Latest receipt)** code (6 characters, e.g. `7K2-9QF`), and tap `← రికార్డులు (Records)`. | Her savings, loan left, and entry history table. | `receipts.test.ts` (one code per paying member) |
| 5 | Under **నా రసీదు చూడండి (Check my receipt)** type Bhavani's code and tap `చూడండి (check)`. | Green box: `Match. Bhavani, <date>. Savings ₹100, instalment ₹0, interest ₹0, fine ₹0. Records are intact.` | `receipts.test.ts` (good, unknown, and corrected codes) |
| 6 | Tap `← హోమ్ (Home)`, `⚙ సెట్టింగ్స్ (Settings)`, under `డెమో, సహాయం (Demo and help)` tick `డెమో సాధనాలు చూపించు (Show demo tools)`, and tap `సేవ్ అయిన ఒక మొత్తాన్ని చేతితో మార్చండి (Edit one saved amount by hand)`. Return to Records and check Bhavani's code again. | Red banner on every screen: `Records changed outside a meeting`. Receipt check warns: `This entry was changed after the meeting. Do not trust this record.` | `receipts.test.ts` (9 tamper tests, receipt wording after tamper); `robust.test.ts` |
| 7 | Tap `← హోమ్ (Home)` and tap `📊 నివేదికలు (Reports)`. | **Group health**, **Loan book** (with Venkayamma's Rs 10,000 loan), **Meeting minutes** (`Print` / `Share`), **How this meeting went**, and **Restore from backup**. | `reports.test.ts`; `trial.test.ts` |
| 8 | Return to Home, open `⚙ Settings > Demo and help > ℹ గురించి, డేటా (About, data)` (`?screen=about`), and optionally `🎙 మాట పరీక్ష (Speech test)` (`?speechtest`). Then tap the green bar at the top. | About shows 5 cards (`823` phrases, `9` tamper tests, held-out set 2, yellow `Not checked yet` card). Tapping the green bar restores your own books. | `about.test.ts`; `speechtest.test.ts` |

## Additional interactive checks

- **Typed meeting without `?play`:** On Home, tap `⌨ టైప్ (Type)` at the bottom right, type `meeting modalu pettu` into `⌨ ఇక్కడ టైప్ చేయండి (Type instead of speaking)`, then `all present`, tap `▶ Go to turns`, type `sare` then `sare` (or `podupu yabhai`), and confirm it reads back and advances just like live voice.
- **Try your microphone:** Open `http://localhost:8080` (no `?play`, `?sim`, `?say=`, or `?screen=`) in Chrome or Edge with a microphone and internet, allow the mic, tap the green mic button (`🎤`), and say `meeting modalu pettu`. On roll call and turns, hands-free re-opens the mic automatically after each name prompt and read-back; loans and close require tapping the mic button.
- **Guided tour:** open `?play&tour&lang=en`; the sample meeting plays with a `Tour n of 8` line saying what to watch.
- **Two amounts heard:** on a turn, type `savings 40 | savings 140` in `?sim` (two recogniser guesses); the app asks "40 or 140?" and takes either number.
- **Spoken help:** on any turn, say `emi cheppali` (or `help`); the app says what can be said here.
- **Private balance:** in Settings tick "Do not say balances aloud, show them on screen only", then on a turn say `naa balance entha`; the balance shows on screen and the app only says "Shown on the screen".
- **Said by:** on a turn, set `చెప్పినవారు (Said by)` to another member before saving; the minutes and her receipt then say "Lakshmi for Saraswathi".
- **Leader's loan:** in Settings mark Saraswathi under "Leaders", save, then ask a loan for her; "give" waits until two other members are named.
- **Savings register:** Reports > `Savings register`: member by month table, `Print register` prints it landscape on its own.
- **Language by ear:** on Home, tap the speaker pills `తెలుగు / हिंदी / English`; each says a line in that language and switches to it.
- **Backup check without the app:** save a JSON backup in Records, then run `node scripts/verify-backup.mjs <file>`. Edit one amount by hand and run it again; it names the changed entry.
- **Wispr Flow:** on a laptop, click the typed box and dictate `podupu vanda` with Wispr Flow; it is sent after a short pause and read back (with Wispr Flow itself: NOT VERIFIED YET).
- **Restore from backup:** Save a JSON backup from **Records** (`💾 JSON backup`), then pick it under **Reports > Restore from backup**. A valid file asks to confirm replacement; a modified file is refused with the broken entry number.

## Notes

- `?play`, `?sim`, `?say=`, and `?screen=` (`home`, `rollcall`, `turn`, `loan`, `close`, `records`, `reports`, `about`, `speechtest`, `setup`) use simulated speech and sample data. `?screen=` replaces the books in that browser profile, so test it in a fresh profile.
- Try `/?error=network`, `/?error=mic`, `/?error=storage`, or `/?error=novoice` to inspect fallback banners.
- On a turn, a visible `ఆపు (Stop)` button cuts read-back speech (the mic stays closed while the phone speaks). While listening, saying or typing `aagu` pauses the turn without saving.
- After input is heard, chips show green `heard` or grey `due` tags; with demo tools on, the timing strip shows `Listening`, `Understanding`, and `Speaking` milliseconds measured in the browser (simulated in headless runs, so real-phone times are NOT VERIFIED YET).
- We do not claim offline Telugu speech recognition. Both browser speech recognition and optional Sarvam Saaras require internet; without a network, the typed box and numeric keypad complete the entire meeting offline.
- With `SARVAM_API_KEY` set on the server, `/api/tts` and `/api/stt` use Sarvam Bulbul v3 and Saaras v4; with `GEMINI_API_KEY` (or `SARVAM_API_KEY` chat fallback), `/api/parse` rescues sentences the rules parser misses, always reading them back for confirmation.
