# Languages

Sangha Bol works in ten languages: Telugu, Hindi, English, Bengali, Marathi, Tamil, Kannada, Odia, Malayalam and Gujarati.
The picker shows each in its own script.

## Why these ten

DAY-NRLM runs women's self-help groups in every state, and the states with large SHG networks speak these languages.
I did not copy per-state SHG counts into this file. The PIB and eparlib pages refused automated fetches, and the
search snippets mixed years and sources, so any table here would be a guess. Where to read the real numbers:

- Lok Sabha unstarred question 1203, 11 Feb 2025 (Ministry of Rural Development), state/UT-wise annexure: eparlib.sansad.in/bitstream/123456789/2988504/1/AU1203_MfL9P6.pdf
- PIB, Ministry of Rural Development, annexure of women SHGs under DAY-NRLM by state: pib.gov.in/PressReleasePage.aspx?PRID=2297764
- Tamil Nadu: Lok Sabha answer of 6 Feb 2024 gave 336,044 SHGs (31 Jan 2024), as quoted in a search result; not re-read from the source.

## How well each language is tested

- **Telugu and Hindi** are tested deepest: the corpus and four held-out sets, the voice tests and the read-back wording were built for them.
- **English** is covered by the same sets.
- **Bengali, Marathi, Tamil, Kannada, Odia, Malayalam, Gujarati** are word-list tested only. The tests check that numbers
  0-99, hundreds, thousands and lakhs, script digits, yes/no, present/absent, next, start/close, give, a full turn, a
  correction, a loan request, roll call and the group questions parse (tests/languages.test.ts, 25 or more checks each), and
  that every screen, report, spoken and About string exists with the same placeholders (tests/i18nPacks.test.ts).
- No native speaker has checked the translations or the spoken word lists. Expect wrong idioms and missing dialect forms.
- Speech recognition and speech output for these languages come from Sarvam (saaras and bulbul, codes such as bn-IN, od-IN).
  They were not tried on real voices.

## What falls back to English

These parts have no text in the seven new languages yet and show or say English:
the sync panel, the speech test page, the sample phrases, the spoken answers to group and loan-rule questions, and
the features screens that use their own strings. The About text is shorter than in Telugu, Hindi and English.

## Parser design

The new words live in `src/lang/lexicon.ts` and `src/lang/rollwords.ts` and are matched as written only, never by sound.
This keeps the Telugu, Hindi and English fuzzy matching unchanged: the corpus (785/785), the held-out sets and the
headline eval (0 of 352 wrong values) gave the same numbers before and after.
