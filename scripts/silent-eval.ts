// Prints the silent-error tables for docs/EVAL.md. Run: npx vite-node scripts/silent-eval.ts
import { report, score } from '../tests/silent/harness';

for (const kind of ['turn', 'name'] as const) {
  for (const guesses of [1, 5]) {
    const { threshold, rows, all } = report(undefined, guesses, kind);
    const tune = all.filter((t) => t.half === 'tune');
    const s = score(tune, 'gated', undefined, threshold);
    console.log(`\n${kind}, ${guesses} guess(es): threshold ${threshold}, frozen after the tuning half (${tune.length} trials: ${s.readBacks} read-backs, ${s.silent} silent)`);
    console.log(rows.join('\n'));
  }
}
