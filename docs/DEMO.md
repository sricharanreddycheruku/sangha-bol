# Demo path for judges

Run the browser check of this path with `node tests/e2e/firstvisit.mjs` (after `npm run build`). New improvement-branch browser checks have not yet been run. The "Checked by" column names the test files in `tests/` that cover each step.

Two paths: 90 seconds and 3 minutes. Both start the same way. Buttons are shown
as they read in the app: Telugu label, then the English meaning in brackets. The
app opens in Telugu. Tap **English** at the top of Home to read English labels.

You need the app open at http://localhost:8080 (after `docker compose up --build`)
or at the live link in the README. No microphone is needed: the sample meeting
plays by itself, and the **⌨ Type** box at the bottom does what the voice does.

The first visit loads the sample group "Sri Lakshmi Podupu Sangham" with 12
sample members. They are not real people.

## 90-second path

| # | Do this | You see | Checked by |
|---|---|---|---|
| 1 | Open the app. Tap **English** (top of Home). | Home: group name, "Records intact" with a lock, a big "Start meeting" button. | `robust.test.ts` (books state: intact or broken); `tests/e2e/firstvisit.mjs` opens Home |
| 2 | Tap **⚙ సెట్టింగ్స్ (Settings)**, then under **డెమో, సహాయం (Demo and help)** tap **▶ నమూనా మీటింగ్ ప్లే చేయండి (Play sample meeting)**. Or open `/?play&lang=en` (English) or `/?play` (Telugu). | A purple bar "Demo playing, tap to stop". The meeting runs for about a minute: roll call, turns, one short payment (Padma, savings 50) read back with "Podupu 50 takkuva", a spoken correction for Lakshmi, a loan to Venkayamma. The typed sample also records a simulated counted withdrawal of ₹4,850, reads it back and locks. It ends on Records only if the save succeeds. At the end the bar turns green, "Sample meeting done ... tap to go back to your books". Do not tap it until the last step: the Reports and Records steps need the sample. | `tests/e2e/firstvisit.mjs` (done bar, 0 page errors); `parser.test.ts`; `ledger.test.ts` (short flag on "yabhai", a correction keeps the original); `rollcall.test.ts` |
| 3 | On **రికార్డులు (Records)** look at the minutes, the cash box, and the buttons **ఫైల్ పంపండి (Send file)** (CSV; review and confirm before sharing) and **JSON బ్యాకప్ (JSON backup)**. | Cash box says "Cash to withdraw" with Rs 4,850 and no minus sign. | `tests/e2e/firstvisit.mjs` (Rs 4,850 on Records); `ledger.test.ts` (cash to deposit shown as withdraw, one CSV row per member); `books.test.ts` (CSV escaping) |
| 4 | Scroll to **పాస్‌బుక్ (Passbook)**, tap **Bhavani**. Review the member statement's opening/closing balances, effective payments, loan disbursements, running balances and source hashes. Tap **Listen to verified balances** if an on-device voice is available. Sample CSV is explicitly marked SAMPLE / NOT REAL. Export CSV only after book verification and all meetings are closed. Copy the code under **Latest receipt**. | Her member statement and receipt code. | `member-statement.test.ts`, `tests/e2e/firstvisit.mjs`, `receipts.test.ts`. |
| 5 | Under **నా రసీదు చూడండి (Check my receipt)** type the code and tap **చూడండి (check)**. | Green: "Match. Bhavani, date, Savings, instalment, interest, fine. Records are intact." | `receipts.test.ts` (check a receipt: good, unknown and corrected codes) |
| 6 | Before the tamper demonstration, open Home → **Reports**. Inspect **Financial evidence report** (sample label, marked attendance, repayment denominators, five SHG practices and recorded cash count). Tap the spoken summary control if a matching local voice is installed. Show Reports' aggregate-only minutes preview (individual details require an explicit checkbox). Download the meeting cashbook CSV and check its sample marker, per-meeting totals, count status and source hashes. Then return Home, **⚙ Settings**, tick **డెమో సాధనాలు చూపించు (Show demo tools)**, then **సేవ్ అయిన ఒక మొత్తాన్ని చేతితో మార్చండి (Edit one saved amount by hand)**. Go to Records and check Bhavani's code again. | Red banner on every screen: "Records changed outside a meeting". The check says: "This entry was changed after the meeting. Do not trust this record." | `receipts.test.ts` (9 tamper tests, receipt wording after tamper); `robust.test.ts` (books state) |
| 7 | Home > **⚙ Settings** > **ℹ గురించి, డేటా (About, data)**. | Five cards: where the data is, what leaves the phone, what works without internet, how it was checked (726 phrases, 9 tamper tests), and a yellow box "Not checked yet" (real SHG members, noisy rooms on real phones, low-end phones). | `about.test.ts` (corpus size, tamper count, floor, Sarvam wording, te/hi/en) |

Stop here and tap the green bar to put your own books back (the last step of the
3-minute path does the same), or carry on with the 3-minute path first.

## 3-minute path

Steps 1 to 5 above with the untampered sample still loaded, then: (Do the tamper demonstration at the end; a tampered ledger intentionally blocks verified evidence.)

| # | Do this | You see | Checked by |
|---|---|---|---|
| 8 | Home > **⚙ Settings** > **📊 నివేదికలు (Reports)**. | **గ్రూప్ ఆరోగ్యం (Group health)**: savings pool, loans outstanding, repayment rate, attendance, members who missed 2 or more instalments, cash in and out of the bank. **అప్పుల పుస్తకం (Loan book)**: Venkayamma's loan with months, instalment, paid and balance. **మీటింగ్ మినిట్స్ (Meeting minutes)** with **ప్రింట్ (Print)** and **షేర్ (Share)**. | `reports.test.ts` (loan book, group health, minutes, share) |
| 9 | Under **బ్యాకప్ నుంచి తిరిగి తెచ్చు (Restore from backup)** pick a JSON file saved from Records. | A good file asks "replace the books on this phone?". A file with one number changed by hand is refused, with the entry number, and nothing is replaced. | `reports.test.ts` (restore from backup); `books.test.ts` (crafted and edited backups); `robust.test.ts` (restore limits) |
| 10 | Home > **⚙ Settings** > **🎙 మాట పరీక్ష (Speech test)**. Or open `/?speechtest` for typed mode (simulated speech). | 9 phrases to say. Each is marked "Understood" (అర్థమైంది) or "Not understood" (అర్థం కాలేదు). You can override a mark. At the end, the tally and **CSV డౌన్‌లోడ్ (Download CSV)**. With a microphone and Chrome the test uses your voice; the `?speechtest` link types instead. | `speechtest.test.ts` (9 phrases, verdicts, overrides, CSV) |
| 11 | Home. In the box at the bottom ("⌨ మాట్లాడే బదులు టైప్ చేయండి", Type instead of speaking) type `meeting modalu pettu` and press the arrow. | The meeting starts. Roll call opens. This is the same parser the voice uses. Type `unnanu` to mark a member present. | `parser.test.ts` (start and present commands); `rollcall.test.ts` (bulk roll call); `tests/e2e/firstvisit.mjs` (typed start and roll call) |
| 12 | On a turn, type `sare`, then `sare`, then `tarvati`. Or type `podupu yabhai` to make a short payment. | The app fills the amounts due, reads all four back, saves on the second "sare", moves to the next member. A short amount turns the chip amber and the read-back says how much is short. | `ledger.test.ts` ("sare" gives everything as due, short flag); `turnlogic.test.ts`; `tests/e2e/firstvisit.mjs` (typed turn ends in a read-back) |
| 13 | **Try my microphone.** Open the ordinary production link from the README (no `?play`, `?sim`, `?say=` or `?screen=`) in Chrome or Edge with a microphone and a network. Allow the mic, tap the big talk button (నొక్కి మాట్లాడండి, Tap to talk) and say the same words. On roll call and turns the mic then opens by itself after each name call and read-back; the loan decision and close need a tap on Talk. | Same result as typing, using the browser's real speech recognition. If the mic is blocked or there is no signal, an amber banner appears and the keypad opens. | `auto.test.ts` (hands-free mic and banners); `speech.test.ts`; `sarvam.test.ts` (mic path, browser fallback). Real recognition on a real mic is not tested automatically. |
| 14 | Back in the sample session, tap the green bar. | The bar goes away. Your own books are back. | None (manual). |

## Notes

- `?play`, `?sim`, `?say=` and `?screen=` links (`?screen=home`, `turn`, `close`,
  `reports`, `about` and so on) use simulated speech and a sample state. The
  `?screen=` links replace the books in that browser, so use a fresh profile.
  Only step 13 uses real speech recognition.
- Try `/?error=network` or `/?error=mic` to see the banners.
- While the sample group is loaded, every screen has a purple note "Sample group,
  not real data" with a button to start your own group.
- On a turn, a visible Stop button next to the read-back cuts the voice (the mic
  is closed while the phone talks). While the mic is open, saying or typing
  `aagu` pauses the turn; nothing is saved. After something is heard, each amount shows a green "heard" or a grey
  "due" tag, and a strip shows Listening, Understanding and Speaking times. The
  times are measured on the device; in headless tests the speech is simulated,
  so real-phone times are NOT VERIFIED YET.
- The speech-test CSV has `listen_ms` and `understand_ms` columns.
- The sample meeting needs no network. Real voice input in Telugu needs Chrome or
  Edge and a network, because the browser sends the audio to its recognition
  service.
- Optional Sarvam voice: when you explicitly enable cloud voice in Settings and the server has `SARVAM_API_KEY`, the read-back is a
  Sarvam voice and the mic in step 13 records and sends the audio to Sarvam in the
  app's language (this also needs a network). Without the key everything above
  works the same with the browser voice.
- For cash reconciliation, say or type `counted withdraw 4850` or `counted deposit 100`, or use the labeled fields. Review hypotheses for a mismatch; never treat them as facts. A mismatched count requires a reason and a second confirmation. Demo counts are synthetic.
- Nothing here claims offline Telugu speech recognition. Without a network the
  typed box and keypad run the meeting.
