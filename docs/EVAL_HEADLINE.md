# Headline: wrong value instead of asking

Source: the typed turn, loan and number phrases of the four held-out sets in `tests/heldout*/` (352 phrases),
scored by the rules parser alone with the AI backup off. Regenerate with `npx vite-node scripts/eval-headline.ts`.

**0 of 352 phrases (0.0%) gave a wrong value instead of asking again; 95% Wilson interval 0.0% to 1.1%.**

| Phrase kind | Phrases | Right | Asked again | Wrong value |
|---|---|---|---|---|
| number | 99 | 99 | 0 | 0 |
| turn | 151 | 150 | 1 | 0 |
| loan | 102 | 101 | 1 | 0 |
| all | 352 | 350 | 2 | 0 |

What this does and does not show:
- "Wrong value" is what the parser offers before the read-back. In the app every value is read back and the secretary
  confirms it, so a wrong value is saved only if she misses it; that second step is not measured here.
- Typed text, not speech. Parts of these sets were used to find parser bugs (see docs/EVAL.md), so the numbers are not all blind.
- The synthetic-voice audio test in docs/EVAL.md (160 clips) is separate. Real speakers and phone microphones are NOT VERIFIED YET.
