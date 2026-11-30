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
