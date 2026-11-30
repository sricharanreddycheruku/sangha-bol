# Voice accuracy under noise, per language

Run on 30 Nov 2026 with `scripts/voice-roundtrip.mjs --noise` (192 Sarvam calls: 64 TTS, 128 STT).

A phrase counts as right only when the app's own parser gets every field and amount exactly right from the
transcript (for a turn: savings, instalment, interest and fine; for a loan request: the amount), or finds the
right command (start, present, yes, close and so on).

| language | phrases | clean | street/crowd noise, 10 dB SNR |
|---|---|---|---|
| Telugu (te) | 14 | 93% (13/14) | 93% (13/14) |
| Hindi (hi) | 14 | 86% (12/14) | 86% (12/14) |
| English (en) | 14 | 93% (13/14) | 93% (13/14) |
| Bengali (bn) | 11 | 73% (8/11) | 73% (8/11) |
| Tamil (ta) | 11 | 73% (8/11) | 82% (9/11) |
| **all** | **64** | **84% (54/64)** | **86% (55/64)** |

The noisy column is not lower than the clean one. At 10 dB SNR Saaras v4 copes with steady noise, and a
single re-run of a phrase can flip either way: in a 2-phrase trial run just before, one Telugu turn was heard
as "వడ్డీ 1000" in the clean copy and right in the noisy one. With 11 to 14 phrases per language, one phrase
moves a row by 7 to 9 points, so read these as rough levels, not exact rates.

## Method

1. Phrases come from the parser tests, not written for this run: for te, hi and en, the first 6 turns,
   3 loan requests and 5 different commands in `tests/corpus/` written in the language's own script (at
   least two words, and the text itself must parse right). For bn and ta, the phrases the app shows as hints
   (`src/lang/bn.ts`, `src/lang/ta.ts`): a full turn, a loan request and 9 commands.
2. Sarvam Bulbul v3 (voice `priya`, pace 0.95) speaks each phrase as 16 kHz 16-bit WAV.
3. The script mixes in noise: pink noise plus brown noise with a slow swell, like a crowd or a street,
   scaled to 10 dB below the level of the voiced part of the clip. The noise is seeded, so a re-run uses
   the same noise.
4. Both copies, clean and noisy, go through the app's own server route `/api/stt` (Saaras v4, codemix mode,
   no keyterms), and the transcript goes through `src/parser.ts`, the same code the meeting uses.

Re-run it with a server that has `SARVAM_API_KEY`:

```bash
PORT=8080 node server.mjs &
API=http://localhost:8080 node scripts/voice-roundtrip.mjs --noise
```

It stops early if `SARVAM_DAILY_LIMIT` is set and would be passed.

## What it missed

| lang | said | heard (clean / noisy) | why |
|---|---|---|---|
| te | ఉన్నాను (present) | "1" / "ఉన్మాన్" | one short word, heard as a number |
| hi | ... किस्त 500 ब्याज 50 | "किस्त 550" / "582.50" | numbers run together |
| hi | गैरहाज़िर (absent) | "गैर हाज़िर" both | split into two words, parser wants one |
| en | ... interest thirty fine twenty | "INTEREST 3520" both | "thirty fine twenty" merged into one number |
| bn | পরের (next) | right / "পনেরো" (fifteen) | noise only |
| bn | মিটিং শেষ (close) | "Meeting শেষ" both | codemix keeps "Meeting" in English |
| bn | আছি (present) | "আছে" / right | clean only |
| bn | ফাইল পাঠাও (send file) | "File পাঠাও" both | codemix keeps "File" in English |
| ta | கூட்டத்தைத் தொடங்கு (start) | "தொடர்ந்து" / right | clean only |
| ta | வந்தேன் (present) | "Monday" both | short word, heard as English |
| ta | என் இருப்பு எவ்வளவு (balance) | "நெருப்பு" (fire) both | near-sound word |

Short one-word answers are the weak spot. In the meeting they are covered by the keypad, the read-back
before saving, and re-asking when the parser is unsure; this table scores the first hearing only.

## Limits

- These are synthetic voices. Bulbul is a clear, young, studio voice, not an elderly woman speaking in a
  meeting room with others talking. Real accuracy for the group's members will be lower, and this table is
  not a substitute for the real-voice test in `docs/USER_TEST.md`.
- The noise is generated, not recorded street sound.
- bn and ta phrases have not been checked by native speakers (see `tests/languages.test.ts`).
- 64 phrases, one run, one voice.
