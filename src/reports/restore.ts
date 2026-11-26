import { verifyBooks } from '../chain';
import { loanOk, type Entry, type Group } from '../ledger';
import { replaceAll } from '../store';

/** "file": not a backup this app wrote. "tamper": the hash chain does not hold; brokenAt is the entry number. "group": the group setup was changed after meetings were recorded. */
export class BackupError extends Error {
  constructor(public kind: 'file' | 'tamper' | 'group', public brokenAt = -1) { super(kind); }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => typeof v === 'string';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const money = (v: unknown) => num(v) && (v as number) >= 0;

function goodGroup(g: unknown): g is Group {
  if (!isObj(g) || !str(g.name) || !['te', 'hi', 'en'].includes(g.lang as string)) return false;
  if (!money(g.savingsAmount) || !money(g.rate) || !money(g.absenceFine) || !Array.isArray(g.members)) return false;
  const ids = new Set<string>();
  return g.members.every((m) => {
    if (!isObj(m) || !str(m.id) || !str(m.name) || !str(m.code) || ids.has(m.id)) return false;
    ids.add(m.id);
    return money(m.openingSavings) && money(m.openingLoan) && money(m.instalment);
  });
}

/** Numbers in an entry must be usable: money not negative, a loan with an amount and at least a month. */
function goodValues(e: Entry, ids: Set<string>): boolean {
  if (e.member !== null && !ids.has(e.member)) return false;
  const v = e.values;
  if (e.type === 'turn') return ['savings', 'principal', 'interest', 'fine'].every((k) => money(v[k])) && (v.applied === undefined || money(v.applied));
  if (e.type === 'loan') return loanOk(Number(v.amount), Number(v.months)) && typeof v.amount === 'number' && typeof v.months === 'number';
  if (e.type === 'attendance') return v.status === 'present' || v.status === 'absent';
  if (e.type === 'start') return str(v.date);
  return true;
}

function goodEntry(e: unknown): e is Entry {
  return isObj(e) && str(e.id) && num(e.seq) && str(e.meetingId) && str(e.time) && str(e.type)
    && (e.member === null || str(e.member)) && isObj(e.values) && Array.isArray(e.alternatives)
    && str(e.chosenText) && str(e.mode) && (e.corrects === null || str(e.corrects))
    && str(e.prevHash) && str(e.hash);
}

/** Reads the JSON the Records screen exports ({ group, log, chainOk }) and checks it. Throws BackupError. */
export async function parseBackup(text: string): Promise<{ group: Group; log: Entry[] }> {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new BackupError('file'); }
  if (!isObj(data) || !goodGroup(data.group) || !Array.isArray(data.log) || !data.log.every(goodEntry)) throw new BackupError('file');
  const log = (data.log as Entry[]).slice().sort((a, b) => a.seq - b.seq);
  const check = await verifyBooks(data.group, log);
  if (check.brokenAt >= 0) throw new BackupError('tamper', check.brokenAt);
  if (check.groupChanged) throw new BackupError('group');
  const ids = new Set(data.group.members.map((m) => m.id));
  if (!log.every((e) => goodValues(e, ids))) throw new BackupError('file');
  return { group: data.group, log };
}

/** Replaces this phone's books with the backup. Call only after the user has confirmed. */
export async function restoreBackup(b: { group: Group; log: Entry[] }) {
  await replaceAll(b.group, b.log, true);
}
