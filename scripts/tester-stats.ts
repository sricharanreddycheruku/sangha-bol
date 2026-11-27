// Adds up tester backups into docs/usage.json and prints a table for docs/USER_TEST.md.
// Run: npx vite-node scripts/tester-stats.ts <backup.json ...>
// usage.json holds counts only: no member names and no amounts.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseBackup, BackupError } from '../src/reports/restore';
import { summarizeTrials } from '../src/reports/trial';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: npx vite-node scripts/tester-stats.ts <backup.json ...>');
  process.exit(1);
}

const why = (e: unknown) => {
  if (!(e instanceof BackupError)) return String(e instanceof Error ? e.message : e);
  if (e.kind === 'tamper') return `hash chain broken at entry ${e.brokenAt}`;
  if (e.kind === 'group') return 'group setup changed after meetings were recorded';
  return 'not a backup this app wrote';
};

const good: Awaited<ReturnType<typeof parseBackup>>[] = [];
const bad: { file: string; error: string }[] = [];
for (const file of files) {
  try {
    good.push(await parseBackup(readFileSync(file, 'utf8')));
  } catch (e) {
    bad.push({ file, error: why(e) });
    console.error(`skipped ${file}: ${why(e)}`);
  }
}

const s = summarizeTrials(good);
const rows = s.rows.map((r) => ({
  backup: r.backup, meeting: r.number, minutes: r.minutes, members: r.members, present: r.present,
  turnsSaved: r.turnsSaved, entries: r.entries, voice: r.voice, keypad: r.keypad, typed: r.typed,
  voicePct: r.voicePct, corrections: r.corrections, secondGuess: r.secondGuess, medianSecs: r.medianSecs,
}));
const out = {
  note: 'Written by scripts/tester-stats.ts from tester backups. Counts only, no names or amounts.',
  files: files.length,
  badFiles: bad.length,
  ...s,
  rows,
};
writeFileSync('docs/usage.json', JSON.stringify(out, null, 2) + '\n');

const head = '| Backup | Meeting | Minutes | Members | Present | Entries | % by voice | Keypad | Typed | Corrections | Second guesses | Median s per turn |';
const line = (r: (string | number | null)[]) => `| ${r.map((x) => x ?? '-').join(' | ')} |`;
console.log(head);
console.log('|' + '---|'.repeat(12));
for (const r of rows) {
  console.log(line([r.backup, r.meeting, r.minutes, r.members, r.present, r.entries, `${r.voicePct}%`, r.keypad, r.typed, r.corrections, r.secondGuess, r.medianSecs]));
}
console.log(line(['All', s.meetings, s.minutes, '', '', s.entries, `${s.voicePct}%`, s.keypad, s.typed, s.corrections, s.secondGuess, s.medianSecs]));
console.log('');
console.log(`${files.length} files, ${s.backups} read, ${bad.length} bad, ${s.meetings} meetings counted, ${s.skipped.length} skipped`);
for (const k of s.skipped) console.log(`skipped backup ${k.backup} meeting ${k.number}: ${k.reason}`);
console.log('wrote docs/usage.json');
// restore.ts pulls in store.ts, whose BroadcastChannel keeps Node running, so exit here.
process.exit(good.length ? 0 : 1);
