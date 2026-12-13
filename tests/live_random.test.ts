import { expect, test } from 'vitest';
import { GENESIS, hashEntry, seal, verifyChain } from '../src/chain';
import type { Entry } from '../src/ledger';
import { createLiveRun as createLiveRunner, type LiveRunView } from '../src/live/run';
import { sampleGroup } from '../src/sample';
import { shownAfter } from '../src/screens/Live';

const sample = sampleGroup();
const group = {
  ...sample,
  lang: 'en' as const,
  members: sample.members.filter(member => ['Rani', 'Mary', 'Padma'].includes(member.name))
    .map(member => ({ ...member, openingLoan: 0, instalment: 0 })),
};
const people = group.members;
const ids = people.map(member => member.id);

function random(seed: number) {
  let state = Math.imul(seed, 0x9e3779b9);
  return (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * limit);
  };
}

async function meeting(seed: number, replay?: 'closing screen' | 'unpaid after undo' | 'close from payment card' | 'close after undo') {
  const pick = random(seed);
  const log: Entry[] = [await seal([], {
    id: 'start', time: '0', meetingId: 'm', type: 'start', member: null,
    values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null,
  })];
  const attendance = new Map<string, 'present' | 'absent'>();
  const payments = new Map<string, { amount: number; entry: string }>();
  const loans = new Map<string, number>();
  const history: string[] = [];
  const verifiedIds = new Set<string>();
  let verifiedCount = 0;
  let previousHash = GENESIS;
  let locked = false;
  let screen = 0;
  let heardId = 0;
  let finish: ((view: LiveRunView) => void) | undefined;

  const runner = createLiveRunner({
    getCtx: () => ({
      group, log, lang: group.lang,
      append: async body => {
        const entry = await seal(log, { ...body, id: String(log.length), time: String(log.length) });
        log.push(entry);
        return entry;
      },
    }),
    speak() {},
    onChange(view) {
      if (view.heardId === heardId && !view.thinking &&
          ['saved', 'question', 'no action', 'ignored', 'save failed'].includes(view.reason)) {
        finish?.(view);
      }
    },
  });

  type Change = {
    marks?: [string, 'present' | 'absent'][];
    pay?: [string, number][];
    loan?: string;
    close?: true;
  };

  async function check(from: number, change: Change) {
    const fresh = log.slice(from);
    const marks = change.marks ?? [];
    const paid = change.pay ?? [];
    expect(fresh.map(entry => entry.type)).toEqual([
      ...marks.map(() => 'attendance'),
      ...paid.map(() => 'turn'),
      ...(change.loan ? ['loan'] : []),
      ...(change.close ? ['close'] : []),
    ]);
    expect(fresh.filter(entry => entry.type === 'attendance').map(entry => [entry.member, entry.values.status]))
      .toEqual(marks);
    for (const [member, status] of marks) attendance.set(member, status);
    const turns = fresh.filter(entry => entry.type === 'turn');
    for (const [index, [member, amount]] of paid.entries()) {
      const entry = turns[index];
      expect(attendance.get(member)).toBe('present');
      expect(entry.member).toBe(member);
      expect(entry.corrects).toBe(payments.get(member)?.entry ?? null);
      expect(entry.values).toMatchObject({ savings: amount, principal: 0, interest: 0, fine: 0 });
      payments.set(member, { amount, entry: entry.id });
    }
    if (change.loan) {
      const entry = fresh.find(entry => entry.type === 'loan')!;
      expect(entry.member).toBe(change.loan);
      expect(entry.values).toMatchObject({ amount: 2000, months: 10, decision: 'given' });
      expect(loans.has(change.loan)).toBe(false);
      loans.set(change.loan, 2000);
    }
    if (change.close) locked = true;

    const view = runner.view();
    const book = view.state.meeting;
    const savings = [...payments.values()].reduce((sum, payment) => sum + payment.amount, 0);
    const loansGiven = [...loans.values()].reduce((sum, amount) => sum + amount, 0);
    const totals = {
      savings, loansGiven, present: [...attendance.values()].filter(status => status === 'present').length,
      principal: 0, interest: 0, fines: 0, cash: savings - loansGiven,
    };
    expect(book.attendance).toEqual(Object.fromEntries(attendance));
    expect(Object.fromEntries(Object.entries(book.turns).map(([member, entry]) => [member, entry.id])))
      .toEqual(Object.fromEntries([...payments].map(([member, payment]) => [member, payment.entry])));
    expect(book.loans.map(entry => [entry.member, entry.values.amount])).toEqual([...loans]);
    expect(book.totals).toEqual(totals);
    expect(book.locked).toBe(locked);
    if (locked) expect(view.closed?.totals).toEqual(totals);
    // A verified prefix is append-only. Check each new link once, and replay the
    // full verifier at the end of the meeting.
    for (const entry of log.slice(verifiedCount)) {
      const { hash, ...body } = entry;
      expect(body.seq).toBe(verifiedCount++);
      expect(body.prevHash).toBe(previousHash);
      expect(verifiedIds.has(body.id)).toBe(false);
      expect(await hashEntry(body)).toBe(hash);
      verifiedIds.add(body.id);
      previousHash = hash;
    }
    expect(log.length).toBe(verifiedCount);
  }

  async function say(text: string, change: Change = {}) {
    history.push(JSON.stringify(text));
    const from = log.length;
    const view = await new Promise<LiveRunView>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Runner did not finish the utterance')), 2000);
      finish = view => {
        clearTimeout(timeout);
        resolve(view);
      };
      const id = ++heardId;
      runner.enqueue({ id, alts: [text], via: 'typed', from: id * 1000, to: id * 1000 + 800 });
    });
    finish = undefined;
    expect(['saved', 'question', 'no action', 'ignored']).toContain(view.reason);
    await check(from, change);

    if (view.closed || !['saved', 'question', 'no action'].includes(view.reason)) return;
    const shown = shownAfter(view);
    if (!shown) return;
    screen = shown === 'end' ? ids.length : ids.indexOf(shown);
    if (shown === 'end' || view.state.ask) return;
    let beforeLook = log.length;
    runner.look(shown, false);
    await check(beforeLook, {});
    if (change.pay?.some(([member, amount]) => member === shown && amount === 100)) {
      const order = [...ids.slice(screen + 1), ...ids.slice(0, screen + 1)];
      const next = order.find(id => attendance.get(id) === 'present' && !payments.get(id)?.amount);
      screen = next ? ids.indexOf(next) : ids.length;
      beforeLook = log.length;
      runner.look(next ?? null, false);
      await check(beforeLook, {});
    }
  }

  async function goTo(target: number) {
    while (screen !== target) {
      const next = screen < target;
      history.push(next ? 'Next' : 'Back');
      screen += next ? 1 : -1;
      const from = log.length;
      runner.look(ids[screen] ?? null);
      await check(from, {});
    }
  }

  async function askToClose() {
    await say('close');
    expect(runner.view().state.ask?.kind).toBe('close');
  }

  try {
    await say('everyone is present', { marks: ids.map(id => [id, 'present']) });
    if (replay === 'close from payment card' || replay === 'close after undo') {
      if (replay === 'close after undo') {
        await say('paid', { pay: [[ids[0], 100]] });
        await say('undo', { pay: [[ids[0], 0]] });
      }
      await askToClose();
      await say('yes', { close: true });
      return;
    }
    if (replay) {
      const last = people.at(-1)!;
      if (replay === 'closing screen') {
        await say(people.map(member => `${member.name} savings 100`).join(' and '), {
          pay: ids.map(id => [id, 100]),
        });
      } else {
        const first = people[0];
        await say(`${first.name} savings 100`, { pay: [[first.id, 100]] });
        await say('undo', { pay: [[first.id, 0]] });
        await say(`${last.name} savings 100`, { pay: [[last.id, 100]] });
      }
      await say('no, 75', { pay: [[last.id, 75]] });
      return;
    }

    const absent = pick(4) === 0 ? people[pick(people.length)] : undefined;
    if (absent) {
      await say(`${absent.name} is absent`, { marks: [[absent.id, 'absent']] });
      await say(pick(2) ? '100' : `${absent.name} paid in full`);
      await say('no');
    }

    const remaining = people.filter(member => member !== absent);
    const borrower = remaining[pick(remaining.length)];
    const rounds = pick(5) === 0 ? 2 : 1;
    const loanAt = pick(4) === 0 ? pick(rounds + 1) : -1;
    const offerLoan = async () => {
      await say(`loan of 2000 for ${borrower.name} for 10 months`);
      expect(runner.view().state.ask).toMatchObject({ kind: 'loan', member: borrower.id, amount: 2000, months: 10 });
      if (pick(2)) await say('yes', { loan: borrower.id });
      else await say('no');
    };
    let round = 0;
    while (round < rounds) {
      if (loanAt === round++) await offerLoan();
      const [member] = remaining.splice(pick(remaining.length), 1);
      const mode = pick(3);
      if (mode === 0) {
        await say(`${member.name} savings 100`, { pay: [[member.id, 100]] });
      } else {
        await goTo(ids.indexOf(member.id));
        if (mode === 1) {
          const ask = runner.view().state.ask;
          if (ask?.kind === 'amount' && ask.why.includes('screen')) {
            await say('paid', { pay: [[member.id, 100]] });
          } else {
            await say('paid');
            expect(runner.view().state.ask).toMatchObject({ kind: 'amount', member: member.id });
            await say('yes', { pay: [[member.id, 100]] });
          }
        } else await say('100', { pay: [[member.id, 100]] });
      }
      if (pick(3) === 0) await say('chatting');
      if (pick(3) === 0) {
        await say('no, 75', { pay: [[member.id, 75]] });
        if (pick(2)) await say('undo', { pay: [[member.id, 100]] });
      } else if (pick(5) === 0) await say('undo', { pay: [[member.id, 0]] });
      if (pick(5) === 0 && payments.get(member.id)!.amount) {
        await say(`${member.name} savings ${payments.get(member.id)!.amount}`);
      }
    }
    if (loanAt === round) await offerLoan();

    if (pick(3) === 0) {
      await goTo(ids.length);
      await say('100');
    }
    await askToClose();
    if (pick(4) === 0) {
      await say('no');
      await askToClose();
    }
    await say('yes', { close: true });
    if (pick(4) === 0) await say(`${borrower.name} savings 100`);
    expect((await verifyChain(log)).ok).toBe(true);
  } catch (error) {
    throw new Error(`Seed ${seed}: ${history.join(' | ')}`, { cause: error });
  } finally {
    runner.stop();
  }
}

test('the ledger follows 300 seeded meetings', async () => {
  for (let seed = 1; seed <= 300; seed++) await meeting(seed);
}, 120_000);

test('seed 1 replay: a late correction at the closing screen', () => meeting(1, 'closing screen'));
test('seed 14 replay: a late correction after advancing to an undone turn', () => meeting(14, 'unpaid after undo'));
test('seed 2 replay: close from a payment card', () => meeting(2, 'close from payment card'));
test('seed 3 replay: close after undo', () => meeting(3, 'close after undo'));
