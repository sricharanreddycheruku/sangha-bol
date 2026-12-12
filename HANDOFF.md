# Handoff: Sangha Bol (for a teammate opening the repo cold)

Sangha Bol is a voice-first ledger for a women's savings group (SHG) meeting: one live screen, one open mic, Telugu first, also Hindi and English.
Money is read by plain rules and saved in a hash-chained book on the phone; an AI reader may only propose, the rules check.

## Run it
- `npm ci`, then `npm run build`, then `node server.mjs` (PORT=8080 for the usual address), open http://localhost:8080/?lang=en
- No keys needed. For the AI paths copy `.env.example` to `.env` and fill only what you have. Names that matter:
  `SARVAM_API_KEY` (speech in, voice out, sentence reader), `GEMINI_API_KEY` (backup reader, server voice),
  `WISPR_API_KEY` (optional Wispr Flow speech). Never print a key and never commit `.env`.
- Live copy: sangha-bol.onrender.com (free tier, sleeps when idle).
- No keys, no mic: Home > Play sample meeting, or `/?play&lang=en` (`&tour` adds coach lines).

## What is done
- Live screen: every member row shows "due Rs X" until she pays, then the amount paid and, in amber, what is still owed; a loan shows on her row.
  "Just say" chips offer the next line in Telugu, Hindi and English (sample group). A loan with no months shows 5 / 10 / 12 buttons.
  The end card has one cash line (deposit or withdraw) and a receipt code.
- Clear payments save at once and are said back; loans and closing always ask for a yes. "no, 75" fixes the last line as a new entry.
- Proof line under each answer opens Heard, Read, Checked, Sealed and a "Tamper test: change a number in a copy" button.
  Without an AI read it says "Read on this phone, by rules".
- Blocked mic: the keyboard opens by itself and the screen says how to allow the mic.
- Home: green card, one big white mic, Just say chips, Play sample, three steps, "Ask the book / Who is overdue?", four tiles.
- Sample meeting plays on the Live screen in about 35 seconds on the phone's own rules (no network). Ends at Rs 4,850 to withdraw.
- All groups for a community worker (CRP), worst first.
- Docs: README.md, JUDGES.md, docs/DEMO.md match the app as of 13 Dec 2026.

## Map
- `src/live/` : `understand.ts` (rules that read money talk), `words.ts` (word lists), `run.ts` (runs a line, saves or asks),
  `reader.ts` (AI reader client), `ear.ts` (mic), `proof.ts` and `ProofPanel.tsx` (proof steps, tamper test), `segment.ts`, `types.ts`
- `src/screens/Live.tsx` : the meeting screen. `Home.tsx` + `homeWords.ts` : Home. `Groups.tsx` : All groups.
- `src/cluster.ts` : ranking of groups. `src/ledger.ts` : hash-chained book. `src/app/play.ts` : the scripted sample meeting.
- `src/screens/Turn.tsx`, `Loan.tsx`, `Close.tsx`, `RollCall.tsx` : old step screens, behind Keyboard > Open old step screens.
- `api.mjs` : optional Sarvam and Gemini proxy (/api/meeting, /api/stt, /api/tts). `server.mjs` : static server.
- `tests/` : Vitest files; `tests/e2e/` : browser scripts.

## Checks
| Check | Result |
|---|---|
| `npx tsc --noEmit`, `npm run build` | clean |
| `npx vitest run` | 3,635 passed, 2 skipped, 0 failed |
| `tests/e2e/live.mjs` | te 360x760, hi 390x844, en 1366x768 all pass |
| `tests/e2e/judge-check.mjs`, `firstvisit.mjs` | pass, sample ends at Rs 4,850 |
| `full_meeting`, `judgeflow`, `shell`, `closegaps` (e2e) | fail: written for the old step screens, not ported |

## Not verified yet
- Real human voices in a noisy hall, and a real low-cost phone.
- A field pilot with a real group. No member has used it.
- Seven languages other than Telugu, Hindi and English (bn, mr, ta, kn, od, ml, gu) lean on the AI reader.

## Next, in order, for demo day
1. Test the hall mic and a headset.
2. Warm up sangha-bol.onrender.com (open it a few minutes before).
3. Rehearse the 3 minute script in docs/DEMO.md.
4. A Telugu speaker tries ten lines on a real phone; write down what fails.
5. Freeze the speech code (src/live, api.mjs) after that; only docs from then on.

## Rules
- Never commit `.env`, keys, CLAUDE.md, `.claude/` or `.build/`. Never print a key.
- Pushes go only to the private repo; nothing public until the owner says.
- No new npm packages. Plain short English. No em dashes in code, docs or commits.
- Never claim offline Telugu speech recognition.
- vitest picks up any `*.test.*` file, so never leave test copies in the repo.
