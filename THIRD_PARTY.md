# Third-party data

`src/parser.ts` uses word lists (no code) checked against these projects:

- AI4Bharat/indic-numtowords, MIT licence, Copyright (c) AI4Bharat.
  https://github.com/AI4Bharat/indic-numtowords
  Telugu written tens forms (ముప్పది, నలుబది, యాబది, అరువది) from `tel/data/user_variations.tsv`.
- NVIDIA/NeMo-text-processing, Apache License 2.0.
  https://github.com/NVIDIA/NeMo-text-processing
  The idea of reading Hindi "paune" (minus a quarter) before a number, from `hi/data/numbers/paune.tsv`.

## Offline voice pack and QR code

- AI4Bharat IndicConformer speech models (one per language), MIT licence, in the ONNX form published by OpenVoiceOS
  (`OpenVoiceOS/ai4bharat-indicconformer-<lang>-onnx` on Hugging Face, MIT, pinned revisions in `src/voicepack/store.ts`).
  Not in this repository: the phone downloads one when the user taps Download in Settings.
- onnxruntime-web (npm), MIT licence, runs the model in the browser.

## Offline read-back voice

- Telugu voice "padmavathi" (medium) from rhasspy/piper-voices on Hugging Face, file
  `te/te_IN/padmavathi/medium/te_IN-padmavathi-medium.onnx`, pinned revision in `src/voicepack/piper.ts`.
  Licence CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), per the voice's MODEL_CARD.
  Attribution: "te_IN-padmavathi-medium" Piper voice, trained by PravalX (https://github.com/PravalX) on the
  IndicVoices-R dataset by AI4Bharat (https://huggingface.co/datasets/ai4bharat/indicvoices_r); not changed.
  Not in this repository: the phone downloads it when the user taps the read-back voice in Settings.
  The rhasspy/piper-voices collection is MIT; each voice carries its own licence. Hindi has no voice here because the
  Hindi Piper voices are non-commercial (CC BY-NC-SA 4.0) or under a custom licence.
- Gujarati, Kannada, Marathi and Tamil voices `gu_IN-google-medium`, `kn_IN-google-medium`, `mr_IN-google-medium`,
  `ta_IN-google-medium` (speakers 12, 12, 4 and 5) from rhasspy/piper-voices, revision
  a71e68ee0ba811eb9dccd018bcc7c824aaf3ac3e. Licence CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/):
  trained on Google's crowd-sourced speech datasets OpenSLR 78 (gu), 79 (kn), 64 (mr) and 65 (ta), fine-tuned from
  hifi_tts_92 (Hi-Fi TTS, CC BY 4.0). Model files unchanged; downloaded by the phone when the user taps the voice.
- @diffusionstudio/piper-wasm (npm), MIT licence: the piper-phonemize tool built for the browser, which turns text
  into the voice's sound symbols. It contains espeak-ng and its language data, GPL-3.0 licence
  (https://github.com/espeak-ng/espeak-ng); the files are served unchanged from `dist/assets/` and stored on the
  phone only when the read-back voice is downloaded.
- qrcode-generator (npm), MIT licence, draws the UPI QR code.

## Test data used only for measuring

- Google FLEURS (Conneau et al., 2022), CC BY 4.0, https://huggingface.co/datasets/google/fleurs. Telugu and Hindi
  test clips used by `scripts/pack-wer.mjs` to measure word errors. No audio is shipped or trained on.
