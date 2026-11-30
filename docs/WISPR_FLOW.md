# Wispr Flow

## Where the team used Wispr Flow

## What the team used it for

## Screenshots to add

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
