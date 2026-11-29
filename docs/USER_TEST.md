# User test

Nothing here is a result yet. The tables are empty on purpose; the team types
rows after each test. Real SHG members have not used the app, and this plan does
not change that: it is NOT VERIFIED YET until a real group runs a meeting.

## Test 1: Telugu speakers acting as secretary

6 to 10 Telugu-speaking friends or family. Each one acts as the group secretary
of the sample group on their own Android phone (Chrome, mic on), with 3 to 5
other people playing members.

**Task:** run one monthly meeting by voice: start the meeting, call the roll,
take a turn for each member, give one loan, close the meeting.

**Unaided rule:** the tester gets one minute of explanation before starting
(open the app, tap Talk once, say what you would say in a meeting; hands-free then listens by itself). After that nobody
helps, points at the screen or says what to press. If the tester asks for help,
write down where, and count the step as not finished unaided. The keypad and the
typed box are allowed; note each time they were used.

**Watch for:** during roll call, when several people talk at once, note any
member the app marks present who did not answer.

**Consent line (read out, then tick):** "We are testing an app, not you. We
note what you said and what the app did. Your name is not published. You can
stop at any time." Consent given: yes / no.

| Tester (acting as secretary, friend/family, Telugu speaker) | Phone and Chrome version | Consent | Finished unaided? (y/n) | Phrases said | Heard (what the app showed) | Saved right? (y/n) | Fixed how (re-say, keypad, typed) | Where stuck | Used keypad or typed box? | Minutes | % by voice | Corrections |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | | | | |
| | | | | | | | | | | | | |
| | | | | | | | | | | | | |
| | | | | | | | | | | | | |
| | | | | | | | | | | | | |
| | | | | | | | | | | | | |

Minutes, % by voice and corrections are copied from the app's "How this meeting went" card (Close screen or Reports). The card counts each entry as voice, keypad or typed box, so no one has to tally by hand. Share sends the same numbers as one line.

## Anonymous speech evidence

Before the meeting exercise, Settings → Speech test offers the nine Telugu prompts. Use a tester code instead of a name. Export anonymous JSON for each run; it contains only counts, mode, engine counts and first-attempt latency percentiles. Typed runs must not be counted as microphone evidence. First-attempt success is separate from manual overrides and retries. Keep detailed CSV private unless the tester consents. Record whether the room was quiet or noisy separately; do not claim a native language pack works until tested on that device.

## Adding up the tester backups

After each test, save the books from Records (JSON backup) and copy the files to
the laptop. Then, in the repo:

    npx vite-node scripts/tester-stats.ts backups/*.json

It reads each backup with the same checks as Restore (a file that is not a
backup, or whose hash chain is broken, is named and skipped; the others are
still counted), leaves out sample-group and unclosed meetings and lists each
one with the reason. It writes `docs/usage.json` (counts only: no member names,
no amounts) and prints a table to paste into this file.

## Test 2: real SHG meetings on video

The team watches 5 to 8 recordings of real SHG meetings on YouTube and notes how
meetings run: the order of items, the phrases used, and whether the app would
handle them. This is watching, not testing with members.

| Video link | What happens in the meeting (order of items, phrases) | Matches the app? (y/n) | Gap |
|---|---|---|---|
| | | | |
| | | | |
| | | | |
| | | | |
| | | | |

## What we changed after

| Finding | Change made | Date |
|---|---|---|
| | | |
| | | |
| | | |
