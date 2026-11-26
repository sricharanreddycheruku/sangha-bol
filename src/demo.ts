import { groupDigest, seal } from './chain';
import { expectedFor, replay, type Entry, type Group } from './ledger';
import { sampleGroup } from './sample';
import { replaceAll, putKV, delKV, loadAll, DEMO_BACKUP as BACKUP, type Session } from './store';
import { getKV } from './app/prefs';

/** Sample states for the ?screen= parameter (screenshots and demos only). */
export async function seedDemo(screen: string) {
  const g = sampleGroup();
  if (screen === 'setup') { await replaceAll(g, []); await delKV('group'); return; }
  const log: Entry[] = [];
  const add = async (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>) => {
    log.push(await seal(log, { ...b, id: 'e' + log.length, time: '2026-11-14T10:0' + (log.length % 10) + ':00.000Z' }));
  };
  const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };
  const meetingId = 'mt-2026-11-14';
  if (screen === 'home' && !log.length) { await replaceAll(g, []); }
  await add({ ...base, meetingId, type: 'start', member: null, values: { date: '2026-11-14', groupHash: await groupDigest(g) } });
  if (screen === 'rollcall') return save(g, log, { meetingId, step: 'rollcall', index: 3 }, async () => {
    for (const m of g.members.slice(0, 3)) await add({ ...base, meetingId, type: 'attendance', member: m.id, values: { status: 'present' } });
  });
  const absent = new Set(['Rani', 'Mary']);
  for (const m of g.members) await add({ ...base, meetingId, type: 'attendance', member: m.id, values: { status: absent.has(m.name) ? 'absent' : 'present' } });
  const present = g.members.filter((m) => !absent.has(m.name));
  const turnUntil = screen === 'turn' ? 1 : present.length;
  for (const m of present.slice(0, turnUntil)) {
    const st = replay(g, log).members[m.id];
    const e = expectedFor(g, st);
    const v = { savings: e.savings, principal: e.instalment, interest: e.interest, fine: 0 };
    await add({ ...base, meetingId, type: 'turn', member: m.id, values: { ...v, flags: [], expected: e }, chosenText: 'podupu vanda', alternatives: ['podupu vanda'] });
  }
  if (screen === 'turn') return save(g, log, { meetingId, step: 'turns', index: 1 });
  if (screen === 'loan') return save(g, log, { meetingId, step: 'loans', index: 0 });
  const v = g.members.find((m) => m.name === 'Venkayamma')!;
  await add({ ...base, meetingId, type: 'loan', member: v.id, values: { amount: 10000, purpose: 'goats', months: 10, decision: 'given', instalment: 1000 },
    chosenText: 'naaku padi vela appu kavali, mekala kosam', alternatives: [] });
  if (screen === 'close') return save(g, log, { meetingId, step: 'close', index: 0 });
  await add({ ...base, meetingId, type: 'close', member: null, values: {} });
  return save(g, log, null);
}

async function save(g: ReturnType<typeof sampleGroup>, log: Entry[], session: unknown, more?: () => Promise<void>) {
  if (more) await more();
  await replaceAll(g, log);
  if (session) await putKV('session', session);
}

/** Keep the real books while the sample meeting runs on the sample group. */
export async function saveBooks() {
  const d = await loadAll();
  await putKV(BACKUP, { group: d.group ?? null, log: d.log, session: d.session ?? null });
}

/** Put the saved books back, if a sample meeting left them aside. Returns false when there was nothing to restore. */
export async function restoreBooks(): Promise<boolean> {
  await loadAll();
  const b = await getKV<{ group: Group | null; log: Entry[]; session: Session | null }>(BACKUP);
  if (!b) return false;
  await replaceAll(b.group ?? sampleGroup(), b.log);
  if (b.session) await putKV('session', b.session);
  await delKV(BACKUP);
  return true;
}
