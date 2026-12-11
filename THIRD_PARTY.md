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
- qrcode-generator (npm), MIT licence, draws the UPI QR code.
