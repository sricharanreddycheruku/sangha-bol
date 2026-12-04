import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerAsk, askIntent, checkIntent, clearIntentCache, intentHint, intentSentence, matchMember, runIntent, type Intent, type IntentCmd } from '../src/intent';
import { hasCmd, isLoanRequest, parseLoanRequest, parseUtterance } from '../src/parser';
import { saysPrevious, saysSkip, saysUndo } from '../src/screens/turnLogic';
import { resetSarvam } from '../src/sarvam';
import { sampleGroup } from '../src/sample';
import { LANGS } from '../src/lang';

const MEMBERS = ['Lakshmi', 'Padma', 'Saraswathi', 'Sunitha'];
const ctx = { screen: 'turn', members: MEMBERS, lang: 'te' as const, member: 'Padma' };

describe('checkIntent', () => {
  it('keeps each listed action with sane values', () => {
    expect(checkIntent({ action: 'set_fields', fields: { savings: 100, instalment: '1000', interest: null } }, MEMBERS))
      .toEqual({ action: 'set_fields', fields: { savings: 100, instalment: 1000 } });
    expect(checkIntent({ action: 'cmd', name: 'undo' }, MEMBERS)).toEqual({ action: 'cmd', name: 'undo' });
    expect(checkIntent({ action: 'pick_member', name: 'lakshmi garu' }, MEMBERS)).toEqual({ action: 'pick_member', name: 'Lakshmi' });
    expect(checkIntent({ action: 'loan_request', member: 'Saraswati', amount: 20000, months: 10, purpose: 'Buffalo' }, MEMBERS))
      .toEqual({ action: 'loan_request', member: 'Saraswathi', amount: 20000, months: 10, purpose: 'buffalo' });
    expect(checkIntent({ action: 'ask', kind: 'member_balance', member: 'Sunitha' }, MEMBERS)).toEqual({ action: 'ask', kind: 'member_balance', member: 'Sunitha' });
    expect(checkIntent({ action: 'open', screen: 'reports' }, MEMBERS)).toEqual({ action: 'open', screen: 'reports' });
    expect(checkIntent({ action: 'none', reason: 'off_topic' }, MEMBERS)).toEqual({ action: 'none', reason: 'off_topic' });
  });

  it('turns anything off the list or out of range into none', () => {
    const none = { action: 'none', reason: 'unclear' };
    for (const bad of [
      null, 'set savings', [], 42, {}, { action: 'delete_all' }, { action: 'set_fields' }, { action: 'set_fields', fields: {} },
      { action: 'set_fields', fields: { savings: -5 } }, { action: 'set_fields', fields: { savings: 10.5 } },
      { action: 'set_fields', fields: { savings: 10000001 } }, { action: 'set_fields', fields: { bonus: 100 } },
      { action: 'set_fields', fields: { savings: '1e5' } }, { action: 'cmd', name: 'format_disk' },
      { action: 'pick_member', name: 'Hacker' }, { action: 'pick_member', name: 'x'.repeat(80) },
      { action: 'loan_request', amount: 0 }, { action: 'loan_request', amount: 5000, member: 'Nobody' },
      { action: 'loan_request', amount: 5000, months: 500 }, { action: 'ask', kind: 'secrets' },
      { action: 'ask', kind: 'member_balance', member: 'Nobody' }, { action: 'open', screen: 'admin' },
      { action: 'none', reason: 'because' }, { action: '__proto__' },
    ]) expect(checkIntent(bad, MEMBERS)).toEqual(none);
  });

  it('drops a loan purpose off the list instead of guessing', () => {
    expect(checkIntent({ action: 'loan_request', amount: 5000, purpose: 'gold' }, MEMBERS)).toEqual({ action: 'loan_request', amount: 5000 });
  });

  it('matches one member only when the name is clear', () => {
    expect(matchMember('Padmaa', MEMBERS)).toBe('Padma');
    expect(matchMember('Rani', MEMBERS)).toBeNull();
    expect(matchMember('Sita', ['Sita', 'Gita'])).toBe('Sita');
    expect(matchMember('Rita', ['Sita', 'Gita'])).toBeNull();
  });
});

describe('runIntent', () => {
  it('calls the matching handler with the action values', () => {
    const h = { setFields: vi.fn(), cmd: vi.fn(), pickMember: vi.fn(), loan: vi.fn(), ask: vi.fn(), open: vi.fn(), none: vi.fn() };
    const all: Intent[] = [
      { action: 'set_fields', fields: { savings: 100 } }, { action: 'cmd', name: 'skip' }, { action: 'pick_member', name: 'Padma' },
      { action: 'loan_request', amount: 20000, months: 10 }, { action: 'ask', kind: 'unpaid' }, { action: 'open', screen: 'loan' },
      { action: 'none', reason: 'off_topic' },
    ];
    for (const a of all) expect(runIntent(a, h)).toBe(true);
    expect(h.setFields).toHaveBeenCalledWith({ savings: 100 });
    expect(h.cmd).toHaveBeenCalledWith('skip');
    expect(h.pickMember).toHaveBeenCalledWith('Padma');
    expect(h.loan).toHaveBeenCalledWith({ amount: 20000, months: 10 });
    expect(h.ask).toHaveBeenCalledWith('unpaid', undefined);
    expect(h.open).toHaveBeenCalledWith('loan');
    expect(h.none).toHaveBeenCalledWith('off_topic');
  });

  it('says false when the screen cannot do it', () => {
    expect(runIntent({ action: 'open', screen: 'reports' }, { cmd: vi.fn() })).toBe(false);
  });
});

describe('askIntent', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const reply = (body: unknown, status = 200) => fetchMock.mockResolvedValueOnce(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
  beforeEach(() => {
    clearIntentCache();
    resetSarvam({ sarvam: true, voices: [], parse: true });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); resetSarvam(null); });

  it('sends the sentence with the screen context and checks the reply', async () => {
    reply({ action: 'set_fields', fields: { savings: 100 } });
    expect(await askIntent('Lakshmi garu ee nela vanda kattindi', { ...ctx, due: { savings: 100 } })).toEqual({ action: 'set_fields', fields: { savings: 100 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/intent');
    expect(JSON.parse(init.body)).toMatchObject({ text: 'Lakshmi garu ee nela vanda kattindi', lang: 'te', screen: 'turn', member: 'Padma', members: MEMBERS, due: { savings: 100 } });
  });

  it('asks once for the same sentence on the same screen', async () => {
    reply({ action: 'cmd', name: 'next' });
    await askIntent('next one please', ctx);
    expect(await askIntent('  Next one please ', ctx)).toEqual({ action: 'cmd', name: 'next' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives none for junk, malicious or failed replies', async () => {
    reply('<html>oops</html>');
    expect(await askIntent('a', ctx)).toEqual({ action: 'none', reason: 'unclear' });
    clearIntentCache();
    reply({ action: 'set_fields', fields: { savings: 100, __proto__: { admin: true }, drop: 'table' } });
    expect(await askIntent('b', ctx)).toEqual({ action: 'none', reason: 'unclear' });
    reply({ action: 'loan_request', amount: 99999999999, member: 'Padma' });
    expect(await askIntent('c', ctx)).toEqual({ action: 'none', reason: 'unclear' });
    reply({ error: 'busy' }, 503);
    expect(await askIntent('d', ctx)).toEqual({ action: 'none', reason: 'unclear' });
  });

  it('gives none on timeout and backs off for a minute', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted')))));
    const p = askIntent('slow one', ctx, 4000);
    await vi.advanceTimersByTimeAsync(4001);
    expect(await p).toEqual({ action: 'none', reason: 'unclear' });
    expect(await askIntent('another', ctx)).toEqual({ action: 'none', reason: 'unclear' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not call the server when it has no parser', async () => {
    resetSarvam({ sarvam: false, voices: [], parse: false });
    expect(await askIntent('who has not paid', ctx)).toEqual({ action: 'none', reason: 'unclear' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not cache an answer given while the server was off', async () => {
    reply({ action: 'none', reason: 'unclear', off: true });
    reply({ action: 'cmd', name: 'yes' });
    await askIntent('avunu', ctx);
    expect(await askIntent('avunu', ctx)).toEqual({ action: 'cmd', name: 'yes' });
  });
});

describe('hints and answers', () => {
  it('has a hint with two examples in every language', () => {
    for (const r of ['off_topic', 'unclear'] as const) {
      const t = intentHint(r);
      for (const l of LANGS) expect((t[l] ?? '').split('"').length, `${r} ${l}`).toBe(5);
    }
    expect(intentHint('off_topic').en).toBe('That is not about the meeting. Try "savings 100" or "who has not paid?"');
  });

  it('answers questions from the books', () => {
    const g = sampleGroup();
    const name = g.members[0].name;
    expect(answerAsk('member_balance', g, [], undefined, name).en).toContain(name);
    expect(answerAsk('member_balance', g, [], undefined, null).en).toBe('That name was not found');
    const opening = g.members.reduce((s, m) => s + m.openingSavings, 0);
    expect(answerAsk('total_savings', g, []).en).toContain(opening.toLocaleString('en-IN'));
    expect(answerAsk('last_meeting', g, []).en).toBe('No meeting closed yet');
    expect(answerAsk('cash', g, []).en).toBe('No meeting closed yet');
    expect(answerAsk('overdue', g, []).en).toBe('No instalment is overdue');
  });
});

describe('intentSentence', () => {
  it('gives words the rules read the same way', () => {
    const f = intentSentence({ action: 'set_fields', fields: { savings: 100, instalment: 1000, interest: 70, fine: 20 } })!;
    expect(parseUtterance(f).fields).toMatchObject({ savings: 100, instalment: 1000, interest: 70, fine: 20 });
    const cmd = (name: IntentCmd) => intentSentence({ action: 'cmd', name })!;
    expect(hasCmd(cmd('next'), 'next')).toBe(true);
    expect(saysPrevious(cmd('back'))).toBe(true);
    expect(saysUndo(cmd('undo'))).toBe(true);
    expect(parseUtterance(cmd('repeat')).cmds).toContain('repeat');
    expect(saysSkip(cmd('skip'))).toBe(true);
    expect(hasCmd(cmd('yes'), 'yes')).toBe(true);
    expect(hasCmd(cmd('no'), 'no')).toBe(true);
    expect(hasCmd(cmd('done'), 'close')).toBe(true);
    const loan = intentSentence({ action: 'loan_request', member: 'Rani', amount: 20000, months: 10, purpose: 'buffalo' })!;
    expect(isLoanRequest(loan)).toBe(true);
    expect(parseLoanRequest(loan)).toMatchObject({ amount: 20000, months: 10, purpose: 'buffalo' });
    expect(intentSentence({ action: 'ask', kind: 'unpaid' })).toBeNull();
  });

  it('never gives a model "yes" or "close meeting" while a read-back waits for the secretary', () => {
    expect(intentSentence({ action: 'cmd', name: 'yes' }, 'confirm')).toBeNull();
    expect(intentSentence({ action: 'cmd', name: 'done' }, 'confirm')).toBeNull();
    expect(hasCmd(intentSentence({ action: 'cmd', name: 'no' }, 'confirm')!, 'no')).toBe(true);
    expect(parseUtterance(intentSentence({ action: 'set_fields', fields: { savings: 200 } }, 'confirm')!).fields).toMatchObject({ savings: 200 });
    expect(hasCmd(intentSentence({ action: 'cmd', name: 'yes' }, null)!, 'yes')).toBe(true);
  });
});
