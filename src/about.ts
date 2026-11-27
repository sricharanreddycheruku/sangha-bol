/**
 * Numbers shown on the About screen. tests/about.test.ts counts the real
 * corpus files, tamper tests and held-out file and fails if these drift.
 */
export const ABOUT_FACTS = {
  /** phrases in tests/corpus/*.json */
  corpus: 658,
  /** the corpus test fails below this share understood */
  corpusFloor: 95,
  /** tests inside the "tamper tests" block of tests/receipts.test.ts */
  tamperTests: 9,
  /** tests/heldout2/heldout2.json: phrases, first run, after one parser round (typed text) */
  heldout2: { total: 125, first: 112, after: 117 },
};
