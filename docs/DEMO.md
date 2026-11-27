# Demo path and 3-minute video script

Browser check of the first visit: `node tests/e2e/firstvisit.mjs` (after `npm run build`). The "Checked by" column names the test files in `tests/` that cover each step.

Button labels below show the Telugu label in the app with the English label in brackets. The app opens in Telugu; tap **English** at the top of Home to switch to English.

Run locally with `docker compose up` and open http://localhost:8080 (no keys needed). On a laptop with no mic, the sample meeting plays by itself and the **⌨ టైప్ (Type)** box runs the exact same parser.

The first visit loads a sample group, "Sri Lakshmi Podupu Sangham", with 12 sample members (made up, not real people).

## 90-second path

| # | Do this | You see | Checked by |
|---|---|---|---|
| 1 | Open the app. Tap **English** (top of Home). | Home: group name, "Records intact" with a lock, 4-step strip, big "Start meeting" button. | `robust.test.ts`; `tests/e2e/firstvisit.mjs` |
| 2 | Tap **▶ నమూనా మీటింగ్ ప్లే చేయండి (Play sample meeting)** on Home (or open `/?play&lang=en`). | Purple bar "Demo playing, tap to stop". The meeting runs for about a minute: roll call, turns, a short payment (Padma, savings 50) read back with "Podupu 50 takkuva", a spoken correction for Lakshmi, a loan to Venkayamma, Close, then Records. At the end the bar turns green. Do not tap the green bar until step 9. | `tests/e2e/firstvisit.mjs`; `parser.test.ts`; `ledger.test.ts`; `rollcall.test.ts` |
| 3 | On **రికార్డులు (Records)** look at the cash box, export buttons (**ఫోన్‌లో దాచు (CSV) (Download CSV)**, **ఫైల్ పంపండి (CSV) (Send file)**, **పూర్తి బ్యాకప్ (JSON) (JSON backup)**) and minutes. | Cash box shows "Cash to withdraw ₹4,850" with no minus sign. **నా రసీదు చూడండి (Check my receipt)** sits at the top of the right pane (or via the quick jump button on a phone). | `tests/e2e/firstvisit.mjs`; `ledger.test.ts`; `books.test.ts` |
| 4 | Under **పాస్‌బుక్ (Passbook)**, tap **Bhavani**. Look at her savings, loan left, **వచ్చే మీటింగ్‌లో కట్టాల్సింది (Due next meeting)** and **చివరి రసీదు (Latest receipt)**. | Her balances, next due amount, receipt code (e.g. `7K2-9QF`), **కోడ్ కాపీ (Copy code)** and **ఈ రసీదు చెక్ చేయండి (Check this receipt)**. | `receipts.test.ts` |
| 5 | Tap **ఈ రసీదు చెక్ చేయండి (Check this receipt)**. | Returns to Records with her code filled and checked. Green note: "Match. Bhavani, date, Savings, instalment, interest, fine. Records are intact." | `receipts.test.ts` |
| 6 | Tap **← హోమ్ (Home)**, **⚙ సెట్టింగ్స్ (Settings)**, tick **డెమో సాధనాలు చూపించు (టైప్ బాక్స్, సమయాలు) (Show demo tools)**, then **సేవ్ అయిన ఒక మొత్తాన్ని చేతితో మార్చండి (Edit one saved amount by hand)**. Return to Records and check Bhavani's code again. | Red banner on every screen: "Records changed outside a meeting". Check result: "This entry was changed after the meeting. Do not trust this record." | `receipts.test.ts` (9 tamper tests); `robust.test.ts` |
| 7 | Home > **⚙ సెట్టింగ్స్ (Settings)** > **ℹ గురించి, డేటా (About, data)**. | Five cards: where data stays, what leaves the phone, what works offline, how it was checked (760 phrases, 9 tamper tests), and a yellow box "Not checked yet". | `about.test.ts` |

## 3-minute video script (click by click and what to say)

### Part 1: Problem and first open (0:00 to 0:30)

- **Click:** Open `http://localhost:8080` on a phone viewport (Telugu). Point at the 4-step strip (**1 హాజరు, 2 చెల్లింపులు, 3 అప్పులు, 4 ముగింపు**), **రికార్డులు సురక్షితం (Records intact)** badge and the big **▶ మీటింగ్ మొదలుపెట్టండి (Start meeting)** button. Tap **English** if presenting in English.
- **Say:** "Across India, over 94 lakh women's self-help groups run monthly meetings where one person writes paper books and the other 10 to 15 members have to trust the numbers. Sangha Bol lets the group run the whole meeting out loud in Telugu, Hindi or English: the phone writes the ledger, reads every rupee back to the circle and locks the books with a tamper-evident receipt code."

### Part 2: Live voice meeting flow via sample meeting or typed box (0:30 to 1:30)

- **Click:** Tap **▶ నమూనా మీటింగ్ ప్లే చేయండి (Play sample meeting)** (or start a meeting and use the **⌨ టైప్ (Type)** box / mic). Watch **1 హాజరు (Roll call)** mark 10 present and Rani, Mary absent. Watch **2 చెల్లింపులు (Payments)**: Lakshmi corrects `"vanda kaadu, rendu vandalu"`, Padma pays short `"podupu yabhai"` and the amber chip + read-back say `"పొదుపు 50 తక్కువ. సరేనా?"`. Watch **3 అప్పులు (Loans)**: Venkayamma gets Rs 10,000 for goats over 10 months. Watch **4 ముగింపు (Close)** show **బ్యాంకు నుంచి తీసుకోవాల్సింది (Cash to withdraw) ₹4,850**, member receipt codes and lock into **రికార్డులు (Records)**.
- **Say:** "Every number is checked against what each member owes. Nothing saves until the circle hears the read-back and says 'sare'. Notice Padma's short savings turns amber and the phone calls out the exact ₹50 shortfall. Corrections never overwrite the old entry: they append a linked entry. At Close, each paying member gets a 6-character receipt code from the SHA-256 hash chain."

### Part 3: Receipt check, Passbook and Reports for leaders (1:30 to 2:20)

- **Click:** On **రికార్డులు (Records)**, tap **Bhavani** under **పాస్‌బుక్ (Passbook)** (or switch with the member dropdown) to show her savings, loan left, **వచ్చే మీటింగ్‌లో కట్టాల్సింది (Due next meeting)** and **చివరి రసీదు (Latest receipt)**. Tap **ఈ రసీదు చెక్ చేయండి (Check this receipt)** to jump back to Records with the green verification match. Then tap **📊 రిపోర్టులు → (Reports)** at the top right of Records. Point to **మీటింగ్ మొత్తాలు (Meeting totals)**, **తక్కువ కట్టినవారు / రానివారు (Short or unpaid)**, **వచ్చే మీటింగ్‌లో అప్పు వాయిదాలు (Loans due next meeting)**, **సంఘం ఆరోగ్యం (Group health)**, **పంచసూత్రాల స్థితి (Panchasutra check)** and **మీటింగ్ మినిట్స్ (Meeting minutes)**.
- **Say:** "A member can check her paper receipt code anytime in one tap from her passbook or by typing the code in Records. And in Reports, a group leader sees today's cash to deposit or withdraw, who paid short or was absent, and total loan instalments and interest due next month at a glance, plus one-tap LokOS-ready CSV and JSON backup."

### Part 4: Tamper check, backup restore and honest status (2:20 to 3:00)

- **Click:** Go to **← హోమ్ (Home)** > **⚙ సెట్టింగ్స్ (Settings)**, tick **డెమో సాధనాలు చూపించు (Show demo tools)** and tap **సేవ్ అయిన ఒక మొత్తాన్ని చేతితో మార్చండి (Edit one saved amount by hand)**. Show the red **"మీటింగ్ బయట రికార్డులు మారాయి (Records changed outside a meeting)"** banner, then open Bhavani's receipt check again to show the red warning. Tap **ℹ గురించి, డేటా (About, data)** to show the yellow **"Not checked yet"** box, and tap the green bar at the top to restore your own books.
- **Say:** "If anyone alters a saved rupee outside a meeting or edits a backup file, both the red banner and the member's receipt check catch it, and Restore refuses the changed file. Everything runs with no server database and no required API keys, using optional Sarvam or Gemini only when configured. What is not verified yet is real-phone speech accuracy in noisy rooms and real SHG member trials, which are clearly listed on the About screen."

## Notes

- `?play`, `?sim`, `?say=` and `?screen=` links (`?screen=home`, `turn`, `close`, `reports`, `about` and so on) use simulated speech and a sample state. The `?screen=` links replace the books in that browser, so use a fresh profile.
- Try `/?error=network` or `/?error=mic` to see the offline/keypad banners.
- While the sample group is loaded, every screen has a purple note "Sample group, not real data" with a button to start your own group.
- Optional Sarvam voice: when the server has `SARVAM_API_KEY`, read-back uses a Sarvam voice and the mic records and sends audio to Sarvam in the app's language (online). Without the key everything works with the browser voice and keypad/typed box.
- We do not claim offline Telugu speech recognition. Without a network the typed box and keypad run the full meeting.
