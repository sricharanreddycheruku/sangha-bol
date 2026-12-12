# Demo script and judge paths

Browser check of the judge flow: `node tests/e2e/firstvisit.mjs` (after `npm run build`). The "Checked by" column in the judge path names the test files in `tests/` that cover each step.

Two ways to run this:
- **3-minute video script**: recording guide for the live screen with voiceover lines (0:00 to 3:00).
- **90-second judge path**: fast self-guided tour using the built-in sample meeting (`?play`), which plays on the Live screen and speaks for itself in about 35 seconds.

All labels below match the real app in Telugu and English (`తెలుగు label (English label)`). The app opens in Telugu; tap **English** at the top of Home to switch labels to English. The first visit loads the sample group **Sri Lakshmi Podupu Sangham** with 12 sample members (made-up data, not real people).

You need the app running at `http://localhost:8080` (`docker compose up`, or `npm run build && PORT=8080 node server.mjs`). No API keys and no microphone are required: `Play sample meeting` plays the whole meeting by itself (read by the phone's own rules, no network), and the typed box (**Keyboard** on the live screen) uses the exact same parser as voice.

---

## 3-minute video script (the live screen, with voiceover)

Target setup for recording: open `http://localhost:8080/?lang=en` in Chrome at phone width (for example 412 x 915 in DevTools), with a microphone and internet. Without them, tap **Keyboard** and type the same lines; the typed box uses the same path as speech. Telugu and Hindi lines for every sentence are in [JUDGES.md](../JUDGES.md#2-say-these-lines-3-minutes).

### 0:00 to 0:20 | Home: the trust problem

- **Do:** Open the app. Point at the purple sample banner (`Sample group, not real data`) and the green lock (`Records intact`).
- **On screen:** Home of **Sri Lakshmi Podupu Sangham** (12 sample members): the green card "You talk. The book writes itself." and one big white mic.
- **Say:** "In a women's self-help group, 10 to 15 women already say every rupee out loud, while one person writes the register and everyone else has to trust it. Sangha Bol lets the group run the monthly meeting by voice, reads every line back to the circle, and locks the record with a hash chain."

### 0:20 to 1:20 | One live screen, open mic

- **Do:** Tap the big white mic (or say `start meeting`). Say `everyone is present`. Then say `Padma savings 80 Mary savings 70`. Then say `no, 75`. Then `how much does Lakshmi owe`. Then `the weather is nice today`.
- **On screen:** One screen, one open mic, no roll call or turn pages. Everyone is marked present. Two payments from one breath are saved at once and said back. "no, 75" corrects Mary's line as a new entry; the old one stays. The dues question is answered from the books and writes nothing. The weather line is shown as chatter, not written down.
- **Say:** "There is no form to step through. Members speak in any order, even two payments in one breath. A clear payment is saved and said back at once (a loan or closing always waits for a yes), so a wrong one is fixed by saying 'no, 75'; the old line stays in the book. A line the app cannot read is asked about, not guessed."

### 1:20 to 1:50 | Proof under the answer

- **Do:** Under the last answer, point at **Heard online > Read by rules > Sealed CODE** and tap it (on a laptop it is already open). Tap **Tamper test: change a number in a copy**.
- **On screen:** The steps: heard, read, checked against dues, sealed (entry number, previous hash to new hash). Then a message that in a copy of the books one amount was changed and the hash check caught it at that entry, while the real book has all entries intact.
- **Say:** "Every answer shows who heard it, who read it and what was sealed. This button changes one number in a copy, never in the real book, and the same chain check Records uses catches it."

### 1:50 to 2:15 | Try to break it, AI on and off

- **Do:** Tap **Keyboard**. On the **Try to break it** card tap `Padma savings 80 90`, then `Give Lakshmi a loan of fifty thousand`. Flip **AI on / AI off**.
- **On screen:** Two figures: the app asks which one. The big loan is refused because an old loan is still open. With AI off the rules alone read the line.
- **Say:** "These are the lines that trip a voice app. If the AI reader is off or missing, plain rules decide, so the meeting still runs. Money maths is plain tested code, never an LLM."

### 2:15 to 2:40 | Loan and close always ask first

- **Do:** Say `give Anjamma a loan of 3000 for 6 months`, then `yes`. Say `close the meeting`, then `yes`.
- **On screen:** The loan is read back with the question first; only after yes is it written. Closing asks first too. After yes the meeting locks and a receipt code is said.
- **Say:** "Small payments save at once so the meeting keeps moving. A loan or closing the books always waits for a yes."

### 2:40 to 3:00 | All groups for the CRP, and honest limits

- **Do:** Go back to Home and tap **All groups**. Then open `?screen=about&lang=en` and scroll to the yellow **Not checked yet** box.
- **On screen:** Groups worst first, read aloud, with a way to ask by voice about one group; the extra groups are marked as sample. About shows the checked numbers and what is not checked yet.
- **Say:** "A community worker who looks after many groups sees which one needs her first. Sangha Bol starts with one command, `docker compose up`, with no API keys. We state what is not verified yet: real SHG members, real low-cost phones and noisy rooms. Thank you."

---

## 90-second judge path (`?play` walkthrough)

| # | Do this | You see | Checked by |
|---|---|---|---|
| 1 | Open `http://localhost:8080`. Tap **English** at the top of Home if you do not read Telugu. | Home: **Sri Lakshmi Podupu Sangham**, `🔒 Records intact`, the green card "You talk. The book writes itself.", one big white mic, "Just say" chips, `▶ Play sample meeting`, three steps, "Ask the book / Who is overdue?", and four tiles (Records, Reports, All groups, Settings). | `robust.test.ts` (books state); `tests/e2e/firstvisit.mjs` |
| 2 | Tap `▶ నమూనా మీటింగ్ ప్లే చేయండి (Play sample meeting)` on Home (or open `/?play&lang=en` or `/?play`). | A bar `▶ Demo playing, tap to stop` over the Live screen. For about 35 seconds it speaks for itself, read by the phone's own rules: "Everyone is present except Rani and Mary" (marks all 12), Lakshmi's three amounts, Anjamma's fix (`150` saved), Padma's short payment (her row keeps `due Rs 50` in amber), "Everyone else paid in full", Venkayamma's Rs 10,000 goat loan for ten months (then yes), and "Meeting is over" (then yes). It ends on the end card with `Cash to withdraw Rs 4,850`, a receipt code and a **Records** button; the bar turns green (`✔ Sample meeting done ... Tap to go back to your books`). Do not tap the green bar until step 8. | `tests/e2e/firstvisit.mjs` (done bar, 0 page errors); `parser.test.ts`; `ledger.test.ts`; `rollcall.test.ts` |
| 3 | Tap **Records** on the end card. There look at the cash box, minutes, and export buttons: `⬇ ఫోన్‌లో దాచు (Download CSV)`, `📤 ఫైల్ పంపండి (Send file (CSV))`, `💾 పూర్తి బ్యాకప్ (JSON backup)`. | Cash box says `Cash to withdraw` `₹4,850` with no minus sign. | `tests/e2e/firstvisit.mjs` (Rs 4,850 on Records); `ledger.test.ts`; `books.test.ts` |
| 4 | Scroll to **పాస్‌బుక్ (Passbook)**, tap **Bhavani**, copy her **చివరి రసీదు (Latest receipt)** code (6 characters, e.g. `7K2-9QF`), and tap `← రికార్డులు (Records)`. | Her savings, loan left, and entry history table. | `receipts.test.ts` (one code per paying member) |
| 5 | Under **నా రసీదు చూడండి (Check my receipt)** type Bhavani's code and tap `చూడండి (check)`. | Green box: `Match. Bhavani, <date>. Savings ₹100, instalment ₹0, interest ₹0, fine ₹0. Records are intact.` | `receipts.test.ts` (good, unknown, and corrected codes) |
| 6 | Tap `← హోమ్ (Home)`, `⚙ సెట్టింగ్స్ (Settings)`, under `డెమో, సహాయం (Demo and help)` tick `డెమో సాధనాలు చూపించు (Show demo tools)`, and tap `సేవ్ అయిన ఒక మొత్తాన్ని చేతితో మార్చండి (Edit one saved amount by hand)`. Return to Records and check Bhavani's code again. | Red banner on every screen: `Records changed outside a meeting`. Receipt check warns: `This entry was changed after the meeting. Do not trust this record.` | `receipts.test.ts` (9 tamper tests, receipt wording after tamper); `robust.test.ts` |
| 7 | Tap `← హోమ్ (Home)` and tap `📊 నివేదికలు (Reports)`. | **Group health**, **Loan book** (with Venkayamma's Rs 10,000 loan), **Meeting minutes** (`Print` / `Share`), **How this meeting went**, and **Restore from backup**. | `reports.test.ts`; `trial.test.ts` |
| 8 | Return to Home, open `⚙ Settings > Demo and help > ℹ గురించి, డేటా (About, data)` (`?screen=about`), and optionally `🎙 మాట పరీక్ష (Speech test)` (`?speechtest`). Then tap the green bar at the top. | About shows 5 cards (`823` phrases, `9` tamper tests, held-out set 2, yellow `Not checked yet` card). Tapping the green bar restores your own books. | `about.test.ts`; `speechtest.test.ts` |

## Additional interactive checks

- **Typed meeting without `?play`:** On Home tap the big mic, tap **Keyboard**, type `everyone is present` and `Padma savings 80 Mary savings 70`; both payments are saved and said back like live voice. The old step screens (roll call, turns, loans, close) are behind **Keyboard > Open old step screens**; the checks below on turns, loans and close use them, and the sample meeting does not.
- **Try your microphone:** Open `http://localhost:8080` (no `?play`, `?sim`, `?say=`, or `?screen=`) in Chrome or Edge with a microphone and internet, allow the mic, tap the green mic button (`🎤`), and say `meeting modalu pettu`. On the live screen the mic stays open and re-opens after each read-back.
- **Guided tour:** open `?play&tour&lang=en`; the sample meeting plays on the Live screen with a `Tour n of 8` coach line saying what to watch.
- **Mic blocked:** if the browser blocks the mic, the keyboard opens by itself and the screen says how to allow the mic.
- **Money rows:** on the Live screen each member row shows `due Rs X` until she pays, then the amount paid; a loan with no months shows buttons 5 / 10 / 12 months; "Just say" chips offer the next line.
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

- `?play` (plays on the Live screen; add `&tour` for coach lines), `?sim`, `?say=`, and `?screen=` (`home`, `rollcall`, `turn`, `loan`, `close`, `records`, `reports`, `about`, `speechtest`, `setup`) use simulated speech and sample data. `?screen=` replaces the books in that browser profile, so test it in a fresh profile.
- Try `/?error=network`, `/?error=mic`, `/?error=storage`, or `/?error=novoice` to inspect fallback banners.
- On the old step screens (a turn), a visible `ఆపు (Stop)` button cuts read-back speech (the mic stays closed while the phone speaks). While listening, saying or typing `aagu` pauses the turn without saving.
- On the old step screens, after input is heard, chips show green `heard` or grey `due` tags; with demo tools on, the timing strip shows `Listening`, `Understanding`, and `Speaking` milliseconds measured in the browser (simulated in headless runs, so real-phone times are NOT VERIFIED YET).
- We do not claim offline Telugu speech recognition. Both browser speech recognition and optional Sarvam Saaras require internet; without a network, the typed box and numeric keypad complete the entire meeting offline.
- With `SARVAM_API_KEY` set on the server, `/api/tts` and `/api/stt` use Sarvam Bulbul v3 and Saaras v4; with `GEMINI_API_KEY` (or `SARVAM_API_KEY` chat fallback), `/api/parse` rescues sentences the rules parser misses, always reading them back for confirmation.
