# Wispr Flow

## How we used it

- We dictated our specs and the prompts for the coding tool with Wispr Flow instead of typing them. This is the same note as in the [README](../README.md#how-we-used-wispr-flow) and [BUILD_LOG.md](BUILD_LOG.md).
- Dictation was fastest for long, rule-heavy text: the ledger and interest rules, the spoken commands for each meeting step, the read-back wording, and the error states (no mic, no network, no voice).
- Speaking the Telugu and Hindi meeting phrases out loud while writing them down also gave us the first phrase lists that the parser tests grew from.

## What it is not

- The app does not run on Wispr Flow and does not call it. Speech in the app goes through the browser Web Speech API, or Sarvam Saaras when `SARVAM_API_KEY` is set (see README, "What works without keys").
- We have no usage numbers (minutes dictated, words) to report, so none are claimed here.

## Screenshots

Add the team's own screenshots here, for example:

- `docs/wispr/dictating-spec.png`: Wispr Flow dictating a spec or prompt.
- `docs/wispr/flow-history.png`: the Wispr Flow history or stats page from the build days.
## Dictionary pack for a secretary

`docs/wispr-dictionary.csv` lists the words a secretary dictates when she writes meeting notes or a message to the
bookkeeper: the member names of the sample group and the Telugu and Hindi number and money words (podupu, vaayida,
vaddi, appu, jarimana and the numbers), each in its own script and in English letters. It is made from the same
word table the app's parser uses, so the notes and the app spell the words the same way.

Make it again after changing the group or the word table:

    npx vite-node scripts/wispr-pack.ts

To use it:

1. Replace the 12 sample names with your own group's names (column `term`).
2. Open Wispr Flow, go to its Dictionary, and add each word you need from the `term` column, in script or in English letters.
3. Dictate as usual; the added words are the spellings Wispr Flow is told to prefer.

Design (not measured): this pack has not been tested inside Wispr Flow, and we do not know whether every version
takes a file import, so the steps above add words by hand. Sangha Bol itself does not use Wispr Flow at runtime.
