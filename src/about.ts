/**
 * Numbers shown on the About screen. tests/about.test.ts counts the real
 * corpus files and tamper tests and fails if these drift.
 */
export const ABOUT_FACTS = {
  /** phrases in tests/corpus/*.json */
  corpus: 658,
  /** the corpus test fails below this share understood */
  corpusFloor: 95,
  /** tests inside the "tamper tests" block of tests/receipts.test.ts */
  tamperTests: 9,
};
