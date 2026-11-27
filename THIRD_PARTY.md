# Third-party data

`src/parser.ts` uses word lists (no code) checked against these projects:

- AI4Bharat/indic-numtowords, MIT licence, Copyright (c) AI4Bharat.
  https://github.com/AI4Bharat/indic-numtowords
  Telugu written tens forms (ముప్పది, నలుబది, యాబది, అరువది) from `tel/data/user_variations.tsv`.
- NVIDIA/NeMo-text-processing, Apache License 2.0.
  https://github.com/NVIDIA/NeMo-text-processing
  The idea of reading Hindi "paune" (minus a quarter) before a number, from `hi/data/numbers/paune.tsv`.
