# Handoff: finale prep (Sat 12 Dec 2026)

Finale is Sun 13 Dec 2026, check-in 8:00 AM IST. Goal: first place. One click, one open mic, a whole SHG
meeting run by voice (Telugu first, also Hindi and English).

When someone says "continue", work through "Next" below from the top, in order, without waiting to be asked
for each step. Write a short done / next line under "Progress" after every step, and commit as you go.

## Where things are
- Live meeting screen: src/screens/Live.tsx, speech understanding in src/live/ (understand.ts, run.ts,
  reader.ts, words.ts, types.ts). The meeting API is /api/meeting in api.mjs.
- Design: the reader (Sarvam, via api.mjs) reads each sentence first; the word rules in src/live/words.ts check
  it. Every figure must be spoken in the sentence, members must be known, limits stay strict. With no reader
  (offline, timeout, no key) the word rules run alone and never save from a half-understood sentence.
- Keys go in a local .env (see .env.example: SARVAM_API_KEY, GEMINI_API_KEY, WISPR_API_KEY). Never commit
  .env and never print a key.

## State at this push
- Speech understanding is mid-rework (reader first, rules check): step 0 below is what is left. No full test run yet.
- Proven earlier: mic capture with real recordings, nothing lost on quick answers or long silence; full scripted
  meeting 45/45 in te, hi and en (tests/live_meeting.test.ts).
- Not proven yet: a real phone, a real SHG group. Keep these marked NOT VERIFIED YET.

## Next
0. Finish the speech rework (src/live, /api/meeting in api.mjs). Write a failing test first for each, in te, hi and en.
   a. No reading (offline, timeout, no key): the word rules as today, but never save from a partly understood
      sentence that has two members or two amounts for one item; ask instead. No silent half-saves.
   b. Reading wins, with checks as strict as now: every figure spoken in the sentence, every name on the list,
      yes/no/close never decided for the leader, loans and close always ask. Names, items and figures all clear:
      save directly. Rules and reading disagree on an amount: ask with the reading's amounts. Two or more members
      in one sentence: save all of them. Reading "chat": stay silent and save nothing.
1. npm ci, npx tsc --noEmit, npx vitest run, npm run build. Fix anything red. tests/live_meeting.test.ts
   must stay 45/45 in all three languages, with and without the reader.
2. Run the browser checks in tests/e2e (full_meeting.mjs, judgeflow.mjs, shell.mjs, closegaps.mjs) against a
   fresh build served with PORT=8080 node server.mjs. Headless and muted only.
3. Screenshots of the live meeting at 360x760, 1366x768 and 1920x1080 in te, hi and en. Look at each one:
   no scrolling on the main view, text large and readable, nothing cut off.
4. With a Sarvam key in .env: one short real meeting by voice in each language (roll call, two payments,
   one correction such as "90, no, 100", one loan, close). Note what went wrong and fix it.
5. Docs: README, JUDGES.md, docs/EVAL.md, docs/FACTS.md numbers only from saved results in the repo.
   tests/about.test.ts and tests/readme_facts.test.ts check those numbers, so change both together.
6. Demo script for the finale (docs/DEMO.md): exact words to say, in order, with a fallback for each step
   (keypad or typed box) if the network drops.
7. Final pass as a judge: open the app fresh, run the demo once end to end, fix what a judge would notice.

## Rules
- No new npm packages. No em dashes in code, docs or commits.
- Never commit .env, keys, CLAUDE.md, .claude/ or .build/.
- Never claim offline Telugu speech recognition.
- vitest picks up any *.test.* file, so never leave test copies in the repo.

## Progress
- 12 Dec: code pushed; next is step 0.
