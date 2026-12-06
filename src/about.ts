/**
 * Numbers shown on the About screen. tests/about.test.ts counts the real
 * corpus files, tamper tests and held-out file and fails if these drift.
 */
export const ABOUT_FACTS = {
  /** phrases in tests/corpus/*.json */
  corpus: 1821,
  /** the corpus test fails below this share understood */
  corpusFloor: 95,
  /** tests inside the "tamper tests" block of tests/receipts.test.ts */
  tamperTests: 9,
  /**
   * tests/heldout2/heldout2.json: phrases, first run, after one parser round, and now after the
   * audio-test parser round and later rounds (typed text; audio phrases came from this list, so "now" is not blind)
   */
  /** the About live check runs every this-many-th phrase of each corpus set */
  evalStep: 4,
  heldout2: { total: 125, first: 112, after: 117, now: 124 },
};
