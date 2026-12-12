// Live understanding: sentences in, acts out. Each test builds a real sealed meeting log,
// feeds sentences as the mic would, applies the acts to the log and checks outcomes.
import { describe, expect, it } from 'vitest';
import { seal } from '../src/chain';
import { expectedFor, replay, totalsOf, type Entry, type Group } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { batchOf, understand } from '../src/live/understand';
import type { Act, Ask, Understood } from '../src/live/types';

class Room {
  g: Group = { ...sampleGroup(), lang: 'en' };
  log: Entry[] = [];
  current: string | null = null;
  ask: Ask | null = null;
  last: string | null = null;
  n = 0;
  acts: Act[] = [];
  heard = '';
  async add(b: Record<string, unknown>) {
    const e = await seal(this.log, { alternatives: [], chosenText: '', mode: 'voice', corrects: null, ...b, id: 'e' + this.log.length, time: 't' + this.log.length } as never);
    this.log.push(e);
    return e;
  }
  id(name: string) { return this.g.members.find((m) => m.name === name)!.id; }
  nm(id: string | null) { return this.g.members.find((m) => m.id === id)?.name ?? String(id); }
  async start(absent: string[] = [], unmarked: string[] = []) {
    await this.add({ meetingId: 'm1', type: 'start', member: null, values: { date: '2026-12-12' } });
    for (const m of this.g.members) {
      if (unmarked.includes(m.name)) continue;
      await this.add({ meetingId: 'm1', type: 'attendance', member: m.id, values: { status: absent.includes(m.name) ? 'absent' : 'present' } });
    }
  }
  view() { return replay(this.g, this.log); }
  async say(text: string, alts: string[] = []): Promise<Understood> {
    this.heard = text;
    const R = this.view();
    const st = { group: this.g, members: R.members, meeting: R.meetings[0], log: this.log, lang: this.g.lang, current: this.current, ask: this.ask, last: this.last } as never;
    const o = understand({ id: ++this.n, alts: [text, ...alts], from: 0, to: 1, via: 'typed' } as never, st);
    for (const a of o.acts) await this.apply(a);
    this.ask = o.ask;
    this.current = o.current;
    return o;
  }
  async apply(a: Act) {
    this.acts.push(a);
    const x = a as never as Record<string, any>;
    if (x.do === 'mark') {
      for (const i of x.present) await this.add({ meetingId: 'm1', type: 'attendance', member: i, values: { status: 'present', ...(x.event ? { event: x.event } : {}) } });
      for (const i of x.absent) await this.add({ meetingId: 'm1', type: 'attendance', member: i, values: { status: 'absent' } });
    } else if (x.do === 'pay') {
      const R = this.view();
      const e = await this.add({ meetingId: 'm1', type: 'turn', member: x.member, corrects: x.corrects, chosenText: this.heard, values: { ...x.values, flags: [], expected: expectedFor(this.g, R.members[x.member]) } });
      this.last = e.id;
    } else if (x.do === 'loan') {
      await this.add({ meetingId: 'm1', type: 'loan', member: x.member, values: { amount: x.amount, months: x.months, purpose: x.purpose, decision: 'given' } });
    } else if (x.do === 'close') {
      await this.add({ meetingId: 'm1', type: 'close', member: null, values: {} });
    }
  }
  sum(o: Understood) {
    const parts = (o.acts as never as Record<string, any>[]).map((a) => {
      if (a.do === 'pay') return `pay:${this.nm(a.member)}:${Object.values(a.values).join('/')}${a.corrects ? '*' : ''}`;
      if (a.do === 'mark') return 'mark:' + a.present.map((i: string) => '+' + this.nm(i)).join('') + a.absent.map((i: string) => '-' + this.nm(i)).join('') + (a.event ? `[${a.event}]` : '');
      if (a.do === 'loan') return `loan:${this.nm(a.member)}:${a.amount}/${a.months}`;
      return a.do as string;
    });
    return parts.join(';') || (o.ask ? 'ask:' + o.ask.kind : 'none');
  }
}

// default meeting: Mary absent, Fathima and Bhavani not yet marked
async function room(current?: string) {
  const r = new Room();
  await r.start(['Mary'], ['Fathima', 'Bhavani']);
  if (current) r.current = r.id(current);
  return r;
}

type ContextKind = 'plain' | 'open question' | 'other current member';
const CONTEXTS: ContextKind[] = ['plain', 'open question', 'other current member'];
async function contextRoom(context: ContextKind) {
  const r = await room(context === 'other current member' ? 'Sujatha' : undefined);
  if (context === 'open question') {
    const o = await r.say('Saraswathi 10000 savings');
    expect(o.ask?.kind).toBe('amount');
  }
  return r;
}

const R_ = 'pay:Rani:100/400/40/0';
const P_ = 'pay:Padma:100/500/50/0';
const L_ = 'pay:Lakshmi:100/1000/70/0';
const R_FIELDS = 'pay:Rani:100/400/0/0';
const P_FIELDS = 'pay:Padma:100/500/0/0';
const L_FIELDS = 'pay:Lakshmi:100/1000/0/0';
const NONE = 'none';
const ALLHERE = 'mark:+Mary+Fathima+Bhavani';
const ALLBUT = (n: string) => `mark:+Mary+Fathima+Bhavani-${n}`;

// [sentence, expected summary, member who is the current one before the sentence]
const TABLE: [string, string, string?][] = [
  // payments, English
  ['Lakshmi 100 savings 1000 instalment', L_FIELDS],
  ['Lakshmi paid all', L_],
  ['Lakshmi fine 50', 'pay:Lakshmi:0/0/0/50'],
  ['Lakshmi 100 savings 1000 instalment 70 interest 50 fine', 'pay:Lakshmi:100/1000/70/50'],
  ['Lakshmi 100 savings 2000 instalment', 'pay:Lakshmi:100/2000/0/0'],
  ['uh Lakshmi hundred savings uh thousand instalment', L_FIELDS],
  ['Lakshmi and Rani paid all', `${L_};${R_}`],
  ['Rani paid all', R_],
  ['rani 100 savings', 'pay:Rani:100/0/0/0'],
  ['RANI 100 SAVINGS', 'pay:Rani:100/0/0/0'],
  ['Rani, um, hundred savings', 'pay:Rani:100/0/0/0'],
  ['hundred savings Rani', 'pay:Rani:100/0/0/0'],
  ['Rani paid hundred savings and four hundred instalment', R_FIELDS],
  ['Rani paid one hundred rupees savings', 'pay:Rani:100/0/0/0'],
  ['Rani 400 instalment', 'pay:Rani:0/400/0/0'],
  ['Rani 100 savings 400 instalment 40 interest', R_],
  ['Rani Padma Lakshmi paid all', `${R_};${P_};${L_}`],
  ['Rani and Padma paid all', `${R_};${P_}`],
  ['Padma and Rani 100 savings', 'pay:Padma:100/0/0/0;pay:Rani:100/0/0/0'],
  ['Lakshmi 100 savings Rani 400 instalment', 'pay:Lakshmi:100/0/0/0;pay:Rani:0/400/0/0'],
  ['Lakshmi 100 savings, Padma 500 instalment 50 interest', 'pay:Lakshmi:100/0/0/0;pay:Padma:0/500/50/0'],
  ['Rani 100 savings 400 instalment and Padma 100 savings 500 instalment', `${R_FIELDS};${P_FIELDS}`],
  ['Ramanamma paid instalment 1000', 'pay:Ramanamma:0/1000/0/0'],
  ['Ramanamma 1000 instalment 100 savings', 'pay:Ramanamma:100/1000/0/0'],
  ['Anjamma 100', 'pay:Anjamma:100/0/0/0'],
  ['Anjamma paid 100 savings', 'pay:Anjamma:100/0/0/0'],
  ['Venkayamma 100', 'pay:Venkayamma:100/0/0/0'],
  ['Saraswathi 100', 'pay:Saraswathi:100/0/0/0'],
  ['Sujatha 100', 'pay:Sujatha:100/0/0/0'],
  ['Kavitha 100 savings', 'pay:Kavitha:100/0/0/0'],
  ['Padma paid all', P_],
  ['Lakshmi 100 savings 5000 instalment', 'pay:Lakshmi:100/5000/0/0'],
  // a payment from a member not marked yet marks her first
  ['Fathima 100 savings', 'mark:+Fathima;pay:Fathima:100/0/0/0'],
  ['Bhavani 100 savings', 'mark:+Bhavani;pay:Bhavani:100/0/0/0'],
  ['Fathima 100', 'mark:+Fathima;pay:Fathima:100/0/0/0'],
  ['Mary 100 savings', 'mark:+Mary[late];pay:Mary:100/0/0/0'],
  // amounts only: they belong to the member just named
  ['100 savings', 'pay:Lakshmi:100/0/0/0', 'Lakshmi'],
  ['1000 instalment', 'pay:Lakshmi:0/1000/0/0', 'Lakshmi'],
  ['paid all', L_, 'Lakshmi'],
  ['200', 'ask:amount', 'Lakshmi'],
  ['everything', NONE],
  // doubtful amounts
  ['Lakshmi savings 1000', 'ask:amount'],
  ['Lakshmi 10 savings', 'pay:Lakshmi:10/0/0/0'],
  ['Lakshmi interest nahi', 'ask:amount'],
  ['Lakshmi vaddi ledu', 'ask:amount'],
  ['Lakshmi paid nothing', 'ask:amount'],
  ['Rani gave 500', 'ask:amount'],
  ['Rani 540', R_],
  ['Rani 14', 'ask:amount'],
  ['Saraswathi 50000', 'ask:amount'],
  ['Rani 10000 savings', 'ask:amount'],
  ['Mary 7000 instalment', 'ask:amount'],
  // recognizer unsure
  ['Lakshmi 100 savings 1000 instalment', 'ask:amount', undefined],
  // similar or weak names
  ['Rai 100 savings', 'ask:which'],
  // Telugu
  ['Lakshmi nooru podupu veyyi vayida', L_FIELDS],
  ['లక్ష్మి వంద పొదుపు వెయ్యి వాయిదా', L_FIELDS],
  ['లక్ష్మి అన్నీ కట్టింది', L_],
  ['లక్ష్మి అండ్ రాణి అన్నీ కట్టారు', `${L_};${R_}`],
  ['Rani nuvvu nalugu vandalu vayida nooru podupu', R_FIELDS],
  ['రాణి నాలుగు వందలు వాయిదా వంద పొదుపు', R_FIELDS],
  ['రాణి అన్నీ కట్టింది', R_],
  ['పద్మ ఐదు వందలు వాయిదా', 'pay:Padma:0/500/0/0'],
  ['పద్మ వంద పొదుపు', 'pay:Padma:100/0/0/0'],
  ['సుజాత వంద పొదుపు', 'pay:Sujatha:100/0/0/0'],
  ['కవిత వంద కట్టింది', 'pay:Kavitha:100/0/0/0'],
  ['అంజమ్మ వంద', 'pay:Anjamma:100/0/0/0'],
  ['రామనమ్మ వెయ్యి వాయిదా వంద పొదుపు', 'pay:Ramanamma:100/1000/0/0'],
  ['వెంకాయమ్మ వంద పొదుపు', 'pay:Venkayamma:100/0/0/0'],
  ['సరస్వతి వంద పొదుపు', 'pay:Saraswathi:100/0/0/0'],
  ['ఫాతిమా వంద పొదుపు', 'mark:+Fathima;pay:Fathima:100/0/0/0'],
  ['భవాని వంద పొదుపు', 'mark:+Bhavani;pay:Bhavani:100/0/0/0'],
  ['Anjamma kattindi 100', 'pay:Anjamma:100/0/0/0'],
  // Hindi, native script and Latin
  ['लक्ष्मी ने सब दे दिया', L_],
  ['लक्ष्मी और रानी ने सब दे दिया', `${L_};${R_}`],
  ['Lakshmi ne sau rupaye bachat aur hazaar kist di', L_FIELDS],
  ['रानी ने चार सौ किस्त और सौ बचत दी', R_FIELDS],
  ['रानी ने सब दे दिया', R_],
  ['पद्मा ने पाँच सौ किस्त दी', 'pay:Padma:0/500/0/0'],
  ['पद्मा ने सौ बचत दी', 'pay:Padma:100/0/0/0'],
  ['सुजाता सौ बचत', 'pay:Sujatha:100/0/0/0'],
  ['कविता ने सौ दिया', 'pay:Kavitha:100/0/0/0'],
  ['अंजम्मा सौ', 'pay:Anjamma:100/0/0/0'],
  ['रामनम्मा हज़ार किस्त सौ बचत', 'pay:Ramanamma:100/1000/0/0'],
  ['वेंकायम्मा सौ बचत', 'pay:Venkayamma:100/0/0/0'],
  ['सरस्वती सौ बचत', 'pay:Saraswathi:100/0/0/0'],
  ['फातिमा सौ बचत', 'mark:+Fathima;pay:Fathima:100/0/0/0'],
  ['भवानी सौ बचत', 'mark:+Bhavani;pay:Bhavani:100/0/0/0'],
  ['Rani chaar sau kist aur sau bachat', R_FIELDS],
  ['Rani ne sab de diya', R_],
  ['Padma paanch sau kist', 'pay:Padma:0/500/0/0'],
  ['Padma ne sau bachat di', 'pay:Padma:100/0/0/0'],
  // attendance
  ['all present', ALLHERE],
  ['everyone is here', ALLHERE],
  ['అందరూ ఉన్నారు', ALLHERE],
  ['सब आ गए', ALLHERE],
  ['सब हाज़िर हैं', ALLHERE],
  ['सब आए', ALLHERE],
  ['అందరూ వచ్చారు', ALLHERE],
  ['all present except Padma', ALLBUT('Padma')],
  ['everyone present except Rani', ALLBUT('Rani')],
  ['all are here except Padma', ALLBUT('Padma')],
  ['Padma absent rest present', ALLBUT('Padma')],
  ['rest are present Padma absent', ALLBUT('Padma')],
  ['అందరూ వచ్చారు పద్మ తప్ప', ALLBUT('Padma')],
  ['पद्मा को छोड़कर सब आए', ALLBUT('Padma')],
  ['सब आए पद्मा को छोड़कर', ALLBUT('Padma')],
  ['all present except Padma and Rani', 'mark:+Mary+Fathima+Bhavani-Padma-Rani'],
  ['Padma absent', 'mark:-Padma'],
  ['Padma raaledu', 'mark:-Padma'],
  ['Padma nahi aayi', 'mark:-Padma'],
  ['పద్మ రాలేదు', 'mark:-Padma'],
  ['Padma was absent', 'mark:-Padma'],
  ['Rani is absent', 'mark:-Rani'],
  ['Rani is not here', 'mark:-Rani'],
  ['रानी नहीं आई', 'mark:-Rani'],
  ['రాణి రాలేదు', 'mark:-Rani'],
  ['Padma and Rani absent', 'mark:-Padma-Rani'],
  ['Mary came', 'mark:+Mary[late]'],
  ['Mary came late', 'mark:+Mary[late]'],
  ['Mary is present', 'mark:+Mary[late]'],
  ['no Fathima came', 'mark:+Fathima'],
  ['Fathima Bhavani came', 'mark:+Fathima+Bhavani'],
  ['Fathima and Bhavani present', 'mark:+Fathima+Bhavani'],
  ['Fathima present Bhavani absent', 'mark:+Fathima-Bhavani'],
  ['Rani had to leave', 'mark:+Rani[left]'],
  ['Rani chali gayi', 'mark:+Rani[left]'],
  ['Rani velipoyindi', 'mark:+Rani[left]'],
  ['రాణి వెళ్ళిపోయింది', 'mark:+Rani[left]'],
  ['रानी चली गई', 'mark:+Rani[left]'],
  ['Rani left', 'mark:+Rani[left]'],
  // already marked: nothing to do
  ['Padma came', NONE],
  ['Padma is present', NONE],
  ['Rani came', NONE],
  ['రాణి వచ్చింది', NONE],
  ['रानी आ गई', NONE],
  // close
  ['meeting over', 'ask:close'],
  ['meeting is over', 'ask:close'],
  ['close the meeting', 'ask:close'],
  ['మీటింగ్ అయిపోయింది', 'ask:close'],
  ['सब ख़त्म', NONE],
  ['मीटिंग खत्म', 'ask:close'],
  ['meeting khatam', 'ask:close'],
  ['meeting aipoyindi', 'ask:close'],
];

describe('sentence table', () => {
  it('has at least 120 rows', () => expect(TABLE.length).toBeGreaterThanOrEqual(120));
  for (const [text, want, cur] of TABLE) {
    it(`${text} -> ${want}`, async () => {
      const r = await room(cur);
      const alts = text === 'Lakshmi 100 savings 1000 instalment' && want === 'ask:amount' ? ['Lakshmi 100 savings 100 instalment'] : [];
      const o = await r.say(text, alts);
      expect(r.sum(o)).toBe(want);
    });
  }
});

type CrossCase = { rule: string; texts: string[]; check: (r: Room, o: Understood) => void };
const CROSS_CASES: CrossCase[] = [
  {
    rule: 'only the stated field is saved',
    texts: ['Lakshmi savings 100', 'లక్ష్మి పొదుపు వంద', 'Lakshmi podupu vanda', 'लक्ष्मी बचत सौ', 'Lakshmi bachat sau'],
    check: (r, o) => { expect(r.sum(o)).toBe('pay:Lakshmi:100/0/0/0'); expect(o.ask).toBeNull(); },
  },
  {
    rule: 'a bare total due is full payment',
    texts: ['Rani gave 540', 'రాణి 540 ఇచ్చింది', 'Rani 540 ichindi', 'रानी ने 540 दिया', 'Rani ne 540 diya'],
    check: (r, o) => expect(r.sum(o)).toBe(R_),
  },
  {
    rule: 'short savings is saved without doubt',
    texts: ['Lakshmi 10 savings', 'లక్ష్మి పొదుపు పది', 'Lakshmi podupu padi', 'लक्ष्मी बचत दस', 'Lakshmi bachat das'],
    check: (r, o) => { expect(r.sum(o)).toBe('pay:Lakshmi:10/0/0/0'); expect(o.ask).toBeNull(); expect(o.say?.en).toContain('1,160 left'); },
  },
  {
    rule: 'paid all saves exactly what is due',
    texts: ['Rani paid all', 'రాణి మొత్తం కట్టింది', 'Rani motham kattindi', 'रानी ने सब दे दिया', 'Rani ne sab de diya'],
    check: (r, o) => expect(r.sum(o)).toBe(R_),
  },
  {
    rule: 'unknown payment names never use the current member',
    texts: ['Sunita paid only savings today', 'సునీత ఈరోజు పొదుపు మాత్రమే కట్టింది', 'Sunita eeroju podupu matrame kattindi', 'सुनीता ने आज सिर्फ बचत दी', 'Sunita ne aaj sirf bachat di'],
    check: (r, o) => { expect(o.acts).toEqual([]); expect(o.ask).toBeNull(); expect(o.say?.en).toContain('is not in this group'); },
  },
  {
    rule: 'a second unknown payment name is refused in every spoken language',
    texts: ['Geetha gave 300', 'గీత 300 ఇచ్చింది', 'Geetha 300 ichindi', 'गीता ने 300 दिया', 'Geetha ne 300 diya'],
    check: (r, o) => { expect(o.acts).toEqual([]); expect(o.ask).toBeNull(); expect(o.say?.en).toContain('is not in this group'); },
  },
  {
    rule: 'a question about dues reports the member and current total',
    texts: ['how much does Padma have to pay', 'పద్మ ఎంత కట్టాలి', 'Padma entha kattali', 'पद्मा को कितना देना है', 'Padma ko kitna dena hai'],
    check: (r, o) => { expect(o.acts).toEqual([]); expect(o.current).toBe(r.id('Padma')); expect(o.say?.en).toBe('Padma: 650 to pay'); },
  },
  {
    rule: 'an owed balance question reports Lakshmi',
    texts: ['Lakshmi owes how much', 'లక్ష్మి ఎంత కట్టాలి', 'Lakshmi entha kattali', 'लक्ष्मी को कितना देना है', 'Lakshmi ko kitna dena hai'],
    check: (r, o) => { expect(o.acts).toEqual([]); expect(o.current).toBe(r.id('Lakshmi')); expect(o.say?.en).toBe('Lakshmi: 1,170 to pay'); },
  },
  {
    rule: 'meeting total questions report collection only',
    texts: ['total', 'how much money so far', 'ఇప్పటివరకు ఎంత', 'motham entha', 'कितना हुआ', 'kitna hua'],
    check: (_r, o) => { expect(o.acts).toEqual([]); expect(o.ask).toBeNull(); expect(o.say?.en).toBe('Collected: 0'); },
  },
  {
    rule: 'a new member sentence closes a stale question',
    texts: ['Lakshmi present', 'లక్ష్మి హాజరు', 'Lakshmi present', 'लक्ष्मी हाज़िर है', 'Lakshmi haazir hai'],
    check: (_r, o) => { expect(o.ask).toBeNull(); expect(o.say?.en).toBe('Already marked'); },
  },
  {
    rule: 'all except Padma marks the roll correctly',
    texts: ['all present except Padma', 'అందరూ వచ్చారు పద్మ తప్ప', 'andaroo vacharu Padma tappa', 'सब आ गए पद्मा को छोड़कर', 'sab aa gaye Padma ko chhod kar', 'sab aaye hain Padma chhod ke'],
    check: (r, o) => {
      expect(o.ask).toBeNull();
      expect(o.acts.some((a) => a.do === 'mark')).toBe(true);
      for (const m of r.g.members) expect(r.view().meetings[0].attendance[m.id]).toBe(m.name === 'Padma' ? 'absent' : 'present');
    },
  },
  {
    rule: 'ordinary talk about a member is ignored',
    texts: ['Rani is not well', 'రాణి బాగోలేదు', 'Rani baagoledu', 'रानी ठीक नहीं है', 'Rani theek nahi hai'],
    check: (r, o) => { expect(o.acts).toEqual([]); expect(o.ignored).toBe(true); expect(o.current).toBe(r.current); },
  },
];

describe('brief sentences across languages and contexts', () => {
  for (const c of CROSS_CASES) for (const text of c.texts) for (const context of CONTEXTS) {
    it(c.rule + ': ' + text + ' (' + context + ')', async () => {
      const r = await contextRoom(context);
      const o = await r.say(text);
      c.check(r, o);
    });
  }
});

describe('fields accumulate only when spoken', () => {
  const sequences = [
    ['Lakshmi savings 100', 'and instalment 1000', 'and 70 interest'],
    ['లక్ష్మి పొదుపు వంద', 'మరియు వాయిదా వెయ్యి', 'మరియు డెబ్బై వడ్డీ'],
    ['Lakshmi podupu vanda', 'mariyu vayida veyyi', 'mariyu debbai vaddi'],
    ['लक्ष्मी बचत सौ', 'और किस्त हजार', 'और ब्याज सत्तर'],
    ['Lakshmi bachat sau', 'aur kist hazaar', 'aur byaj sattar'],
  ];
  for (const context of CONTEXTS) for (const sequence of sequences) {
    it(sequence[0] + ' accumulates sentence by sentence (' + context + ')', async () => {
      const r = await contextRoom(context);
      for (const text of sequence) await r.say(text);
      const turn = r.view().meetings[0].turns[r.id('Lakshmi')];
      expect(turn.values).toMatchObject({ savings: 100, principal: 1000, interest: 70, fine: 0 });
    });
  }
  it('a bare amount equal to the remaining total completes the saved turn', async () => {
    const r = await room();
    await r.say('Rani 100 savings');
    const o = await r.say('440');
    expect(r.sum(o)).toBe('pay:Rani:100/400/40/0*');
  });
  it('a later field statement replaces only that field already saved today', async () => {
    const r = await room();
    await r.say('Lakshmi savings 100');
    await r.say('and instalment 1000');
    const o = await r.say('Lakshmi savings 60');
    expect(r.sum(o)).toBe('pay:Lakshmi:60/1000/0/0*');
  });
});

describe('full payment phrases while an amount question is open', () => {
  for (const text of ['Rani paid all', 'Rani paid everything', 'Rani paid full', 'రాణి మొత్తం కట్టింది', 'Rani motham kattindi', 'रानी ने सब दे दिया', 'Rani ne sab de diya']) for (const context of CONTEXTS) {
    it(text + ' is a new sentence, not an answer to the old question (' + context + ')', async () => {
      const r = await contextRoom(context);
      await r.say('Rani 10000 savings');
      const o = await r.say(text);
      expect(r.sum(o)).toBe(R_);
      expect(o.ask).toBeNull();
    });
  }
});

describe('attendance sentences close a waiting which question', () => {
  const presence = ['Lakshmi present', 'లక్ష్మి హాజరు', 'Lakshmi hajaru', 'लक्ष्मी मौजूद है', 'Lakshmi maujood hai'];
  for (const context of CONTEXTS) for (const text of presence) {
    it(text + ' closes the stale question (' + context + ')', async () => {
      const r = await contextRoom(context);
      await r.say('Rai 100 savings');
      expect(r.ask?.kind).toBe('which');
      const before = r.current;
      const o = await r.say(text);
      expect(o.ask).toBeNull();
      expect(o.current).toBe(before);
      expect(o.acts).toEqual([]);
    });
  }
});

describe('undo batches and cancellation words', () => {
  const payment = ['Rani and Padma paid all', 'రాణి మరియు పద్మ మొత్తం కట్టారు', 'Rani mariyu Padma motham kattaru', 'रानी और पद्मा ने सब दे दिया', 'Rani aur Padma ne sab de diya'];
  const noWords = ['no', 'కాదు', 'kaadu', 'नहीं', 'nahi'];
  for (const context of CONTEXTS) for (const line of payment) for (const no of noWords) {
    it(no + ' undoes both turns from "' + line + '" (' + context + ')', async () => {
      const r = await contextRoom(context);
      const saved = await r.say(line);
      expect((saved.acts as Act[]).filter((a) => a.do === 'pay')).toHaveLength(2);
      const batch = batchOf(r.log, r.last);
      expect(batch).toHaveLength(2);
      expect(batch.every((e) => e.chosenText === line)).toBe(true);
      const o = await r.say(no);
      expect((o.acts as Act[]).filter((a) => a.do === 'pay')).toHaveLength(2);
      expect(o.ask?.kind).toBe('amount');
      for (const name of ['Rani', 'Padma']) expect(r.view().meetings[0].turns[r.id(name)].values).toMatchObject({ savings: 0, principal: 0, interest: 0, fine: 0 });
    });
  }
  for (const context of CONTEXTS) for (const word of ['cancel that', 'cancel it', 'delete that', 'remove that', 'take it back', 'that is wrong', 'wrong', 'raddu', 'teesey', 'theeseyi', 'రద్దు', 'తీసెయ్', 'తీసెయి', 'hatao', 'radd karo', 'हटाओ', 'रद्द करो', 'galat', 'गलत']) {
    it('undo understands "' + word + '" (' + context + ')', async () => {
      const r = await contextRoom(context);
      await r.say('Rani paid all');
      const o = await r.say(word);
      expect((o.acts as Act[]).filter((a) => a.do === 'pay')).toHaveLength(1);
      expect(o.ask?.kind).toBe('amount');
    });
  }
  it('an unrelated sentence closes the short question after undo', async () => {
    const r = await room();
    await r.say('Rani paid all');
    await r.say('cancel that');
    expect(r.ask?.kind).toBe('amount');
    const before = r.current;
    const o = await r.say('the tea is good');
    expect(o.ignored).toBe(true);
    expect(o.ask).toBeNull();
    expect(o.current).toBe(before);
  });
});

describe('the owed amount and collected total', () => {
  it('says how much has been collected this meeting', async () => {
    const r = await room();
    await r.say('Rani paid all');
    const o = await r.say('total');
    expect(o.acts).toEqual([]);
    expect(o.say?.en).toBe('Collected: 540');
  });
  for (const text of ['how much does Padma have to pay', 'Padma entha kattali', 'పద్మ ఎంత కట్టాలి', 'Padma ko kitna dena hai', 'पद्मा को कितना देना है']) {
    it('due query stays about Padma: ' + text, async () => {
      const r = await room('Sujatha');
      const o = await r.say(text);
      expect(o.acts).toEqual([]);
      expect(o.current).toBe(r.id('Padma'));
      expect(o.say?.en).toBe('Padma: 650 to pay');
    });
  }
  for (const context of CONTEXTS) for (const text of ['Rani and Padma paid all', 'రాణి మరియు పద్మ మొత్తం కట్టారు', 'Rani mariyu Padma motham kattaru', 'रानी और पद्मा ने सब दे दिया', 'Rani aur Padma ne sab de diya']) {
    it('a repeated member payment reports the saved member: ' + text + ' (' + context + ')', async () => {
      const r = await contextRoom(context);
      await r.say('Padma paid all');
      const o = await r.say(text);
      expect(r.sum(o)).toBe(R_);
      expect(o.say?.en).toBe('Rani 540 saved');
    });
  }
});

describe('unknown names and harmless member talk', () => {
  for (const current of [undefined, 'Padma']) for (const text of ['Sunita paid only savings today', 'Geetha gave 300']) {
    it(text + ' never saves for ' + (current ?? 'nobody'), async () => {
      const r = await room(current);
      const o = await r.say(text);
      expect(o.acts).toEqual([]);
      expect(o.ask).toBeNull();
      expect(o.say?.en).toMatch(/is not in this group/);
      if (current) expect(o.current).toBe(r.id(current));
    });
  }
  it('unknown payment content cannot answer an open amount question', async () => {
    const r = await room();
    await r.say('Lakshmi 10000 savings');
    const o = await r.say('Geetha gave 300');
    expect(o.acts).toEqual([]);
    expect(o.ask).toBeNull();
    expect(o.say?.en).toBe('Geetha is not in this group');
  });
  it('an unrelated member sentence closes the question without moving current', async () => {
    const r = await room();
    await r.say('Saraswathi 10000 savings');
    const current = r.current;
    const o = await r.say('Rani is not well');
    expect(o.ignored).toBe(true);
    expect(o.ask).toBeNull();
    expect(o.current).toBe(current);
  });
  it('current and question are unchanged by harmless member talk', async () => {
    const r = await room('Padma');
    await r.say('Rani 10000 savings');
    const current = r.current;
    const o = await r.say('Rani is not well');
    expect(o.ignored).toBe(true);
    expect(o.current).toBe(current);
    expect(o.ask?.kind).toBe('amount');
  });
});

describe('loan refusal words do not fill a later loan question', () => {
  for (const context of CONTEXTS) for (const text of ['Padma needs a loan of 5000', 'పద్మకు ఐదు వేల అప్పు కావాలి', 'Padma ki paanch hazaar loan chahiye', 'पद्मा को पाँच हजार का कर्ज़ चाहिए', 'Padma ko paanch hazaar ka loan chahiye']) {
    it('a refused loan followed by months is ignored: ' + text + ' (' + context + ')', async () => {
      const r = await contextRoom(context);
      const refused = await r.say(text);
      expect(refused.acts).toEqual([]);
      expect(refused.ask).toBeNull();
      const o = await r.say('ten months');
      expect(o.acts).toEqual([]);
      expect(o.ask).toBeNull();
      expect(o.ignored).toBe(true);
    });
  }
});

const OFF_SCRIPT: [string, string, [number, number, number, number]][] = [
  ['Lakshmi savings 25', 'Lakshmi', [25, 0, 0, 0]], ['Lakshmi 50 savings', 'Lakshmi', [50, 0, 0, 0]],
  ['Lakshmi savings 75', 'Lakshmi', [75, 0, 0, 0]], ['Rani savings 25', 'Rani', [25, 0, 0, 0]],
  ['Rani fifty savings', 'Rani', [50, 0, 0, 0]], ['Padma savings 25', 'Padma', [25, 0, 0, 0]],
  ['Padma 75 savings', 'Padma', [75, 0, 0, 0]], ['Sujatha savings 40', 'Sujatha', [40, 0, 0, 0]],
  ['Sujatha 75 savings', 'Sujatha', [75, 0, 0, 0]], ['Kavitha savings 25', 'Kavitha', [25, 0, 0, 0]],
  ['Anjamma 50 savings', 'Anjamma', [50, 0, 0, 0]], ['Venkayamma savings 25', 'Venkayamma', [25, 0, 0, 0]],
  ['Saraswathi 75 savings', 'Saraswathi', [75, 0, 0, 0]], ['Fathima 50 savings', 'Fathima', [50, 0, 0, 0]],
  ['Bhavani 25 savings', 'Bhavani', [25, 0, 0, 0]], ['Mary 50 savings', 'Mary', [50, 0, 0, 0]],
  ['Lakshmi 250 instalment', 'Lakshmi', [0, 250, 0, 0]], ['Lakshmi instalment 500', 'Lakshmi', [0, 500, 0, 0]],
  ['Rani 100 instalment', 'Rani', [0, 100, 0, 0]], ['Rani instalment 250', 'Rani', [0, 250, 0, 0]],
  ['Padma 100 instalment', 'Padma', [0, 100, 0, 0]], ['Padma instalment 250', 'Padma', [0, 250, 0, 0]],
  ['Ramanamma 250 instalment', 'Ramanamma', [0, 250, 0, 0]], ['Ramanamma instalment 500', 'Ramanamma', [0, 500, 0, 0]],
  ['Sujatha 100 instalment', 'Sujatha', [0, 100, 0, 0]], ['Sujatha instalment 250', 'Sujatha', [0, 250, 0, 0]],
  ['Kavitha 100 instalment', 'Kavitha', [0, 100, 0, 0]], ['Kavitha instalment 250', 'Kavitha', [0, 250, 0, 0]],
  ['Fathima 50 instalment', 'Fathima', [0, 50, 0, 0]], ['Mary instalment 200', 'Mary', [0, 200, 0, 0]],
  ['Lakshmi interest 10', 'Lakshmi', [0, 0, 10, 0]], ['Rani 20 interest', 'Rani', [0, 0, 20, 0]],
  ['Padma interest 30', 'Padma', [0, 0, 30, 0]], ['Ramanamma 25 interest', 'Ramanamma', [0, 0, 25, 0]],
  ['Sujatha interest 10', 'Sujatha', [0, 0, 10, 0]], ['Kavitha 10 interest', 'Kavitha', [0, 0, 10, 0]],
  ['Lakshmi fine 20', 'Lakshmi', [0, 0, 0, 20]], ['Padma fine 40', 'Padma', [0, 0, 0, 40]],
  ['Rani 75 savings', 'Rani', [75, 0, 0, 0]], ['Padma 35 savings', 'Padma', [35, 0, 0, 0]],
];

describe('40 off-script payment phrasings', () => {
  it('contains forty independent sentences', () => expect(OFF_SCRIPT).toHaveLength(40));
  for (const [text, name, values] of OFF_SCRIPT) {
    it(text, async () => {
      const r = await room();
      const o = await r.say(text);
      const pay = (o.acts as Act[]).find((a): a is Extract<Act, { do: 'pay' }> => a.do === 'pay');
      expect(pay).toBeDefined();
      expect(pay?.member).toBe(r.id(name));
      expect([pay?.values.savings, pay?.values.principal, pay?.values.interest, pay?.values.fine]).toEqual(values);
      expect(o.ask).toBeNull();
    });
  }
});

const MONEY_ROOM_TALK = [
  'Padma bought 5 kilos of rice', 'Rani has 300 rupees in her purse', 'Lakshmi said savings went up', 'Sujatha got 2 bags from the shop',
  'Mary needs 500 for school books', 'Anjamma paid for 3 bus tickets', 'Kavitha gave 200 to her daughter', 'Bhavani kept 100 aside for medicine',
  'Fathima found 50 rupees on the road', 'Venkayamma counted 4 coins', 'Ramanamma has a 1000 rupee note', 'Saraswathi saved 300 last month',
  'Padma got a receipt for 200', 'Rani paid 300 for vegetables', 'Lakshmi gave 2 coins to her child', 'Mary owes 400 at the market',
  'Sujatha said the price is 75', 'Rani has 3 savings boxes at home', 'Anjamma took 100 from her wallet', 'Padma saved 50 last week',
  'Kavitha had 2 loans years ago', 'Mary put 400 in a bank account', 'Fathima bought 5 rupees worth of sweets', 'Lakshmi has interest in gardening',
  'Venkayamma brought 200 for the picnic', 'Ramanamma paid 40 rupees for tomatoes', 'Saraswathi gave 100 to the doctor', 'Bhavani saved 25 in a jar',
  'Padma counted 10 notes', 'Rani owes 900 from the shop', 'Lakshmi has a fine of 200 for parking', 'Mary took 2 bags and 100 rupees',
  'Anjamma bought 5 savings envelopes', 'Sujatha got 300 interest from the bank', 'Fathima says the instalment meeting is tomorrow', 'Kavitha has 100 principal in her notebook',
  'Padma got 60 interest on savings', 'Rani found 700 rupees at school', 'Bhavani has 20 fines in a book', 'Ramanamma bought 3 kilos for 150',
];

describe('40 room-talk lines with names, numbers, or money words', () => {
  it('contains forty independent lines', () => expect(MONEY_ROOM_TALK).toHaveLength(40));
  for (const text of MONEY_ROOM_TALK) {
    it('ignored: ' + text, async () => {
      for (const current of [undefined, 'Padma']) {
        const r = await room(current);
        const before = r.current;
        const o = await r.say(text);
        expect(o.acts).toEqual([]);
        expect(o.ask).toBeNull();
        expect(o.say).toBeNull();
        expect(o.ignored).toBe(true);
        expect(o.current).toBe(before);
      }
    });
  }
});

describe('say line', () => {
  it('is one short line', async () => {
    const r = await room();
    const o = await r.say('Lakshmi paid all');
    expect(o.say?.en).toBe('Lakshmi 1,170 saved');
    for (const l of Object.values(o.say as object)) expect(String(l).split(/\s+/).length).toBeLessThanOrEqual(9);
  });
  it('who is left names the first three then a count', async () => {
    const r = await room();
    const o = await r.say('who is left');
    expect(o.acts).toEqual([]);
    expect(o.say?.en).toMatch(/\d more/);
  });
  for (const t of ['who has not paid', 'ఇంకా ఎవరు కట్టలేదు', 'किसने नहीं दिया', 'kaun baaki hai', 'evaru migilaru']) {
    it(`who is left: ${t}`, async () => {
      const r = await room();
      const o = await r.say(t);
      expect(o.acts).toEqual([]);
      expect(o.say?.en).toMatch(/^Left: /);
    });
  }
});

const ROOM_TALK = [
  'the tea is good', 'bring the 5 chairs', 'my son is 12', 'Padma bring 5 chairs please', 'it is 3 o clock',
  'chai baagundi', 'రేపు మీటింగ్ ఐదు గంటలకు', 'कल पाँच बजे आना', 'मेरा बेटा बारह साल का है', 'open the window it is hot',
  'Lakshmi garu chala baaga cheptaru', 'వర్షం వస్తోంది', 'can we start now', 'हम शुरू करें', 'it is very hot today',
  'please sit down everyone', 'my daughter is in class 8', 'the bus comes at 5', 'one more cup of tea', 'who has the keys',
  'the fan is not working', 'I bought 2 kg of rice', 'పిల్లలు ఇంట్లో ఉన్నారు', 'టీ తీసుకోండి', 'ఈ రోజు చాలా వేడిగా ఉంది',
  'चाय पी लो', 'बारिश हो रही है', 'बस पाँच बजे आएगी', 'मेरी बेटी आठवीं में है', 'kids are at home',
  'sit sit', 'can you hear me at the back', 'speak louder please', 'the price of onions is 40', 'ee roju chala vedi ga undi',
  'pillalu school ki vellaru', 'aap log shaant raho', 'ghar mein 3 bachche hain', 'the door is open', 'close the door',
  'wait a minute', 'hello hello', 'ok ok', 'hmm', 'ha ha', 'next week is a holiday', 'my phone is ringing',
];

describe('room talk', () => {
  it('has at least 40 lines', () => expect(ROOM_TALK.length).toBeGreaterThanOrEqual(40));
  for (const t of ROOM_TALK) {
    it(`ignored: ${t}`, async () => {
      for (const cur of [undefined, 'Lakshmi']) {
        const r = await room(cur);
        const o = await r.say(t);
        expect(o.acts).toEqual([]);
        expect(o.ask).toBeNull();
        expect(o.say).toBeNull();
        expect(o.ignored).toBe(true);
      }
    });
  }
});

describe('corrections and undo', () => {
  it('no after a save takes it back and asks what she paid', async () => {
    const r = await room();
    await r.say('Lakshmi 100 savings 1000 instalment');
    const saved = r.last;
    const o = await r.say('no');
    expect(r.sum(o)).toBe('pay:Lakshmi:0/0/0/0*');
    expect((o.acts[0] as never as { corrects: string }).corrects).toBe(saved);
    expect(o.ask?.kind).toBe('amount');
    expect(r.view().meetings[0].turns[r.id('Lakshmi')].values).toMatchObject({ savings: 0, principal: 0 });
  });
  for (const w of ['no', 'kaadu', 'nahi', 'undo', 'వద్దు', 'नहीं']) {
    it(`"${w}" right after a save takes it back`, async () => {
      const r = await room();
      await r.say('Rani paid all');
      const o = await r.say(w);
      expect(o.acts.length).toBe(1);
      expect((o.acts[0] as never as { do: string }).do).toBe('pay');
      expect(o.ask?.kind).toBe('amount');
    });
  }
  it('"no, 500" changes one field only or asks which', async () => {
    const r = await room();
    await r.say('Lakshmi 100 savings 1000 instalment');
    const o = await r.say('no 500');
    const acts = o.acts as never as { values: Record<string, number> }[];
    if (acts.length) expect(Object.values(acts[0].values).reduce((a, b) => a + b, 0)).not.toBe(1170);
    else expect(o.ask?.kind).toBe('amount');
  });
  it('a no with nothing saved does nothing', async () => {
    const r = await room();
    const o = await r.say('no');
    expect(o.acts).toEqual([]);
  });
  it('earlier member corrected by name', async () => {
    const r = await room();
    await r.say('Rani 100 savings 400 instalment');
    await r.say('Padma 100 savings 500 instalment');
    const o = await r.say('Rani was 200 not 100');
    expect(r.sum(o)).toBe('pay:Rani:200/400/0/0*');
  });
  it('the same payment said again is not saved twice', async () => {
    const r = await room();
    await r.say('Rani paid all');
    const before = r.log.length;
    await r.say('Rani paid all');
    expect(r.log.length).toBe(before);
  });
  it('attendance correction: no, Padma came', async () => {
    const r = await room();
    await r.say('Padma absent');
    const o = await r.say('no Padma came');
    expect(r.sum(o)).toBe('mark:+Padma[late]');
  });
});

describe('asks are never a trap', () => {
  const kinds: [string, string][] = [
    ['amount', 'Rani 10000 savings'],
    ['which', 'Rai 100 savings'],
    ['close', 'meeting over'],
    ['loan', 'Venkayamma needs a loan'],
  ];
  for (const [kind, first] of kinds) {
    it(`${kind}: yes never saves a wrong thing`, async () => {
      const r = await room();
      const o1 = await r.say(first);
      expect(o1.ask?.kind).toBe(kind);
      const o = await r.say('yes');
      for (const a of o.acts as never as { do: string; member?: string; values?: Record<string, number> }[]) {
        if (kind === 'amount') expect(a.values?.savings).toBe(10000);
        if (kind === 'close') expect(a.do).toBe('close');
        if (kind === 'which') expect(a.do).not.toBe('loan');
        if (kind === 'loan') expect(a.do).not.toBe('loan');
      }
    });
    it(`${kind}: no clears it`, async () => {
      const r = await room();
      await r.say(first);
      const before = r.log.length;
      const o = await r.say('no');
      expect(o.acts).toEqual([]);
      expect(r.log.length).toBe(before);
      expect(o.ask === null || o.ask.kind === kind || o.ask.kind === 'amount').toBe(true);
    });
    it(`${kind}: an unrelated sentence is handled as a new sentence`, async () => {
      const r = await room();
      await r.say(first);
      const o = await r.say('Padma paid all');
      expect(r.sum(o).startsWith(P_)).toBe(true);
    });
    it(`${kind}: room talk keeps the question open`, async () => {
      const r = await room();
      const o1 = await r.say(first);
      const o = await r.say('the tea is good');
      expect(o.acts).toEqual([]);
      expect(o.ignored).toBe(true);
      expect(r.ask?.kind).toBe(o1.ask?.kind);
    });
  }
  it('amount: yes saves what was read back', async () => {
    const r = await room();
    await r.say('Rani 10000 savings');
    const o = await r.say('yes');
    expect(r.sum(o)).toBe('pay:Rani:10000/0/0/0');
  });
  it('amount: a new value replaces the doubtful one', async () => {
    const r = await room();
    await r.say('Rani 10000 savings');
    const o = await r.say('Rani 100 savings');
    expect(r.sum(o)).toBe('pay:Rani:100/0/0/0');
  });
  it('amount: a bare number answers a pick question', async () => {
    const r = await room();
    const o1 = await r.say('Rani 500');
    expect(o1.ask?.kind).toBe('amount');
    const o = await r.say('100 savings');
    expect(r.sum(o)).toBe('pay:Rani:100/0/0/0');
  });
  it('which: the right name resolves it', async () => {
    const r = await room();
    await r.say('Rai 100 savings');
    const o = await r.say('Rani');
    expect(r.sum(o)).toBe('pay:Rani:100/0/0/0');
  });
  it('which: yes on a single guess resolves it', async () => {
    const r = await room();
    await r.say('Rai 100 savings');
    const o = await r.say('yes');
    expect(r.sum(o)).toBe('pay:Rani:100/0/0/0');
  });
  it('close: only a yes closes', async () => {
    const r = await room();
    const o1 = await r.say('meeting over');
    expect(o1.acts).toEqual([]);
    expect(o1.ask?.kind).toBe('close');
    const o = await r.say('yes');
    expect(r.sum(o)).toBe('close');
  });
  it('close: Telugu and Hindi yes', async () => {
    for (const y of ['అవును', 'हाँ', 'avunu', 'haan']) {
      const r = await room();
      await r.say('meeting over');
      const o = await r.say(y);
      expect(r.sum(o)).toBe('close');
    }
  });
  it('close names who has not paid', async () => {
    const r = await room();
    const o = await r.say('meeting over');
    expect(o.say?.en).toMatch(/not paid/);
  });
  it('no money act after a weak name, even after yes to an unrelated ask', async () => {
    const r = await room();
    await r.say('Rai 100 savings');
    const o = await r.say('no');
    expect(o.acts).toEqual([]);
  });
});

describe('loans', () => {
  it('asks until member, amount and months are known, then one yes', async () => {
    const r = await room();
    let o = await r.say('Venkayamma needs a loan');
    expect(o.ask).toMatchObject({ kind: 'loan', amount: null, months: null });
    o = await r.say('5000');
    expect(o.ask).toMatchObject({ kind: 'loan', amount: 5000, months: null });
    o = await r.say('ten months');
    expect(o.ask).toMatchObject({ kind: 'loan', amount: 5000, months: 10 });
    expect(o.acts).toEqual([]);
    o = await r.say('yes');
    expect(r.sum(o)).toBe('loan:Venkayamma:5000/10');
  });
  it('all in one sentence, read back once', async () => {
    const r = await room();
    let o = await r.say('Saraswathi wants a loan of 5000 for 10 months for seeds');
    expect(o.acts).toEqual([]);
    expect(o.ask).toMatchObject({ kind: 'loan', amount: 5000, months: 10 });
    o = await r.say('yes');
    expect(r.sum(o)).toBe('loan:Saraswathi:5000/10');
    expect(r.log.some((e) => e.type === 'loan' && e.member === r.id('Saraswathi'))).toBe(true);
  });
  it('Telugu and Hindi requests', async () => {
    for (const t of ['అంజమ్మకు ఐదు వేలు అప్పు కావాలి పది నెలలు', 'अंजम्मा को पाँच हज़ार का कर्ज़ चाहिए दस महीने के लिए']) {
      const r = await room();
      const o = await r.say(t);
      expect(o.ask).toMatchObject({ kind: 'loan', amount: 5000, months: 10 });
      const y = await r.say(t.startsWith('अ') ? 'हाँ' : 'అవును');
      expect(r.sum(y)).toBe('loan:Anjamma:5000/10');
    }
  });
  it('no cancels the loan', async () => {
    const r = await room();
    await r.say('Saraswathi wants a loan of 5000 for 10 months');
    const o = await r.say('no');
    expect(o.acts).toEqual([]);
    expect(o.ask).toBeNull();
  });
  it('a member with an open loan is refused', async () => {
    const r = await room();
    const o = await r.say('Padma needs a loan of 5000');
    expect(o.acts).toEqual([]);
    expect(o.ask).toBeNull();
    expect(o.say).not.toBeNull();
  });
  it('a member who is not here is refused', async () => {
    const r = await room();
    const o = await r.say('Mary needs a loan of 5000 for 10 months');
    expect(o.acts).toEqual([]);
  });
  it('too few members present is refused', async () => {
    const r = new Room();
    await r.start(['Fathima', 'Bhavani', 'Mary', 'Rani', 'Sujatha', 'Kavitha']);
    const o = await r.say('Anjamma needs a loan of 5000 for 10 months');
    expect(o.acts).toEqual([]);
    expect(o.ask).toBeNull();
  });
  it('a loan is never given on a weak name', async () => {
    const r = await room();
    const o = await r.say('Sara needs a loan of 5000 for 10 months');
    expect(o.acts).toEqual([]);
  });
});

describe('everyone paid', () => {
  it('marks each present unpaid member as due, skips those already paid', async () => {
    const r = new Room();
    await r.start(['Mary']);
    await r.say('Rani paid all');
    const o = await r.say('everyone paid');
    const paid = (o.acts as never as { do: string; member: string }[]).filter((a) => a.do === 'pay').map((a) => r.nm(a.member));
    expect(paid).not.toContain('Rani');
    expect(paid).not.toContain('Mary');
    expect(paid.length).toBe(10);
  });
  for (const t of ['అందరూ కట్టారు', 'सबने दे दिया']) {
    it(`everyone paid: ${t}`, async () => {
      const r = new Room();
      await r.start(['Mary']);
      const o = await r.say(t);
      expect(o.acts.length).toBe(11);
    });
  }
});

// A whole meeting in random order per language, replayed through the ledger.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const SAY: Record<string, (n: string) => string> = {
  en: (n) => `${n} paid all`,
  te: (n) => `${n} అన్నీ కట్టింది`,
  hi: (n) => `${n} ने सब दे दिया`,
};
const ROLL: Record<string, string> = { en: 'all present', te: 'అందరూ ఉన్నారు', hi: 'सब आ गए' };
const ODD: Record<string, string> = { en: 'uh Lakshmi hundred savings uh thousand instalment seventy interest', te: 'లక్ష్మి వంద పొదుపు వెయ్యి వాయిదా డెబ్బై వడ్డీ', hi: 'Lakshmi ne sau rupaye bachat aur hazaar kist sattar byaj di' };

describe('whole 12-member meeting', () => {
  for (const lang of ['en', 'te', 'hi']) {
    for (const seed of [1, 7, 42]) {
      it(`${lang} seed ${seed}: totals match the ledger`, async () => {
        const rand = rng(seed);
        const r = new Room();
        await r.start([], r.g.members.map((m) => m.name));
        await r.say(ROLL[lang]);
        expect(Object.values(r.view().meetings[0].attendance).filter((s) => s === 'present').length).toBe(12);
        const names = r.g.members.map((m) => m.name);
        for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
        const base = r.view();
        const want: Record<string, number[]> = {};
        for (const n of names) {
          const e = expectedFor(r.g, base.members[r.id(n)]);
          want[n] = [e.savings, e.instalment, e.interest, e.fine];
        }
        for (const n of names) {
          const o = n === 'Lakshmi' ? await r.say(ODD[lang]) : await r.say(SAY[lang](n));
          const acts = (o.acts as never as { do: string; member: string }[]).filter((a) => a.do === 'pay');
          expect(acts.length, `${n}: ${o.say?.en}`).toBe(1);
          expect(r.nm(acts[0].member)).toBe(n);
          // a doubt in the middle of the meeting must not stop the next sentence
          if (rand() < 0.3) await r.say('the tea is good');
        }
        const M = r.view().meetings[0];
        const t = totalsOf(M);
        const sum = (i: number) => Object.values(want).reduce((a, v) => a + v[i], 0);
        expect(Object.keys(M.turns).length).toBe(12);
        expect([t.savings, t.principal, t.interest, t.fines]).toEqual([sum(0), sum(1), sum(2), sum(3)]);
        for (const n of names) expect(Object.values(M.turns[r.id(n)].values as never as Record<string, number>).slice(0, 4)).toEqual(want[n]);
      });
    }
  }
});

type Example = {
  en: string; hi: string; te: string;
  want: string;
  after?: string;
  reply?: string;
  purpose?: string;
};

const meetingExamples: Example[] = [
  { en: 'sister fathima has arrived', hi: 'फातिमा दीदी आ चुकी हैं', te: 'ఫాతిమా అక్క వచ్చేసింది', want: 'mark:+Fathima' },
  { en: 'bhavani and fathima have both come', hi: 'भवानी और फातिमा दोनों आई हैं', te: 'భవాని ఫాతిమా ఇద్దరూ వచ్చారు', want: 'mark:+Fathima+Bhavani' },
  { en: 'no sister kavitha is not here', hi: 'नहीं कविता दीदी नहीं आईं', te: 'కాదు కవిత అక్క రాలేదు', want: 'mark:-Kavitha' },
  { en: 'mary is here now sister', hi: 'मैरी जी अभी आई हैं', te: 'మేరీ గారు ఇప్పుడే వచ్చారు', want: 'mark:+Mary[late]' },
  { en: 'padma has paid the full amount this month', hi: 'पद्मा ने इस महीने की पूरी रकम दे दी', te: 'పద్మ ఈ నెల మొత్తం చెల్లించింది', want: P_ },
  { en: 'sujatha paid all her dues', hi: 'सुजाता ने पूरा हिसाब चुकाया', te: 'సుజాత ఈ నెల లెక్క మొత్తం కట్టేసింది', want: 'pay:Sujatha:100/300/30/0' },
  { en: 'rani paid in full for this month', hi: 'रानी ने महीने का पूरा पैसा दे दिया', te: 'రాణి ఈ నెలది అంతా కట్టింది', want: R_ },
  { en: 'kavita paid only fifty for savings', hi: 'कविता ने बस पचास रुपये बचत के दिए', te: 'కవిత యాభై రూపాయలు పొదుపు మాత్రమే ఇచ్చింది', want: 'pay:Kavitha:50/0/0/0' },
  { en: 'saraswati gave seventy five for savings', hi: 'सरस्वती ने पचहत्तर सेविंग्स में दिए', te: 'సరస్వతి సేవింగ్స్ డెబ్బై ఐదు ఇచ్చింది', want: 'pay:Saraswathi:75/0/0/0' },
  { en: 'laxmi savings one hundred interest seventy instalment one thousand', hi: 'लक्ष्मी बचत सौ ब्याज सत्तर किस्त एक हजार', te: 'లక్ష్మి పొదుపు వంద వడ్డీ డెబ్బై వాయిదా వెయ్యి', want: L_ },
  { en: 'rani gave forty for interest four hundred for the installment and a hundred for savings',
    hi: 'रानी ने चालीस ब्याज चार सौ किस्त और सौ बचत में दिए', te: 'రాణి నలభై వడ్డీ నాలుగు వందలు వాయిదా వంద పొదుపు ఇచ్చింది', want: R_ },
  { en: 'padma 50 interest 500 instalment 100 savings 10 fine', hi: 'पद्मा ५० इंटरेस्ट ५०० किस्त १०० बचत १० जुर्माना',
    te: 'పద్మ ౫౦ ఇంట్రెస్ట్ ౫౦౦ వాయిదా ౧౦౦ పొదుపు ౧౦ జరిమానా', want: 'pay:Padma:100/500/50/10' },
  { en: 'sujatha interest thirty and 200 for the instalment', hi: 'सुजाता ब्याज तीस और 200 किस्त के', te: 'సుజాత వడ్డీ ముప్పై ఇంకా 200 వాయిదాకి', want: 'pay:Sujatha:0/200/30/0' },
  { en: 'ramanamma gave five hundred for the instalment only', hi: 'रमणम्मा ने सिर्फ पांच सौ इंस्टॉलमेंट के दिए', te: 'రమణమ్మ ఐదు వందలు ఇన్స్టాల్మెంట్ మాత్రమే', want: 'pay:Ramanamma:0/500/0/0' },
  { en: 'anjama savings 80 and padma interest 45', hi: 'अंजम्मा बचत अस्सी और पद्मा ब्याज पैंतालीस', te: 'అంజమ్మ పొదుపు ఎనభై పద్మ వడ్డీ నలభై ఐదు', want: 'pay:Anjamma:80/0/0/0;pay:Padma:0/0/45/0' },
  { en: 'lakshmi paid 600 instalment and rani paid 40 interest', hi: 'लक्ष्मी ने 600 किस्त के दिए और रानी ने 40 ब्याज के दिए', te: 'లక్ష్మి వాయిదా 600 కట్టింది రాణి వడ్డీ 40 ఇచ్చింది', want: 'pay:Lakshmi:0/600/0/0;pay:Rani:0/0/40/0' },
  { en: 'kavitha paid one hundred savings only', hi: 'कविता ने केवल सौ बचत दी', te: 'కవిత వంద సేవింగ్స్ అంతే', want: 'pay:Kavitha:100/0/0/0' },
  { en: 'no four hundred', hi: 'नहीं चार सौ', te: 'కాదు నాలుగు వందలు', after: 'Rani 100 savings 350 instalment 40 interest', want: R_ + '*' },
  { en: 'no one hundred', hi: 'नहीं सौ', te: 'కాదు వంద', after: 'Ramanamma 80 savings 1000 instalment 90 interest', want: 'ask:amount' },
  { en: 'no padma gave just 100 for savings', hi: 'नहीं पद्मा ने सौ बचत के दिए', te: 'కాదు పద్మ పొదుపు వంద ఇచ్చింది', after: 'Padma savings 800000 interest 50', want: 'pay:Padma:100/0/50/0' },
  { en: 'sujatha paid 700000 for savings', hi: 'सुजाता ने बचत के सात लाख दिए', te: 'సుజాత పొదుపు ఏడు లక్షలు ఇచ్చింది', want: 'ask:amount', reply: 'Sujatha savings 7,00,000. Yes?' },
  { en: 'how much does kavitha owe us', hi: 'कविता दीदी को कितना देना है', te: 'కవిత అక్క ఎంత కట్టాలి', want: 'none', reply: 'Kavitha: 980 to pay' },
  { en: 'how much so far', hi: 'अब तक कुल कितना जमा हुआ', te: 'ఇప్పటి వరకు మొత్తం ఎంత', after: 'Rani paid all', want: 'none', reply: 'Collected: 540' },
  { en: 'who still has not paid', hi: 'अभी कौन नहीं दे पाया', te: 'ఇంకా ఎవరు చెల్లించలేదు', after: 'Rani paid all', want: 'none', reply: 'Left: Saraswathi, Lakshmi, Padma and 5 more' },
  { en: 'ok give venkayamma the loan', hi: 'हाँ वेंकायम्मा को लोन दे दीजिए', te: 'సరే వెంకాయమ్మకు లోన్ ఇవ్వండి', after: 'Venkayamma needs a loan of 3000 for six months for seeds', want: 'loan:Venkayamma:3000/6', purpose: 'seeds' },
  { en: 'please finish our meeting', hi: 'बैठक खत्म कर दो', te: 'సభ ముగించండి', want: 'ask:close' },
];

const chatter = {
  te: [
    'రాణి కొడుకుకు 8 ఏళ్లు', 'కవిత రెండు కిలోల బియ్యం తెచ్చింది', 'పద్మ బస్సు 10 నిమిషాలు ఆలస్యంగా వచ్చింది',
    'ఫాతిమా అక్క వంద రూపాయలకు కూరలు కొంది', 'సుజాత ఫోన్ ఇంట్లో ఉంది', 'ఈ రోజు 20 రూపాయలు టీకి ఇచ్చాను',
    'అంజమ్మ బడికి వెళ్ళింది', 'లక్ష్మి పాలకు వంద ఇచ్చింది', 'మేరీ దగ్గర 500 రూపాయల నోటు ఉంది', 'రాణి అక్క రేపు వస్తుంది',
  ],
  hi: [
    'रानी की बेटी सात साल की है', 'कविता ने 3 किलो आलू लिए', 'पद्मा की बस दस मिनट देर से आई',
    'फातिमा दीदी ने सौ रुपये की सब्जी ली', 'सुजाता का फोन घर पर है', 'आज चाय के 20 रुपये दिए',
    'अंजम्मा स्कूल गई है', 'लक्ष्मी ने दूध के लिए सौ दिए', 'मैरी के पास 500 का नोट है', 'रानी दीदी कल आएंगी',
  ],
  en: [
    'rani has two little girls', 'kavitha got three kilos of onions', 'padmas bus arrived ten minutes late',
    'sister fathima paid a hundred for fruit', 'sujatha left her phone at home', 'tea costs 20 rupees here',
    'anjamma has gone to school', 'lakshmi paid a hundred for milk', 'mary has a five hundred rupee note', 'rani will be here tomorrow',
  ],
};

for (const lang of ['te', 'hi', 'en'] as const) describe(`recognition ${lang}`, () => {
  for (const example of meetingExamples) {
    it('book ' + example[lang], async () => {
      const r = await room('Saraswathi');
      r.g.lang = lang;
      if (example.after) await r.say(example.after);
      const o = await r.say(example[lang]);
      expect(r.sum(o)).toBe(example.want);
      if (example.reply) expect(o.say?.en).toBe(example.reply);
      if (example.purpose) expect(o.acts[0]).toMatchObject({ purpose: example.purpose });
    });
  }
  for (const text of chatter[lang]) {
    it('chat ' + text, async () => {
      const r = await room('Padma');
      r.g.lang = lang;
      const current = r.current;
      expect(await r.say(text)).toMatchObject({ acts: [], ask: null, say: null, ignored: true, current });
    });
  }
});

describe('open mic payment safeguards', () => {
  for (const text of ['did kavitha pay all her dues', 'Rani has 100 rupees', 'Padma paid 500 yesterday',
    'क्या पद्मा ने सब दे दिया', 'రాణి రాలేదా', 'no not now', 'no that is all']) {
    it('does not change a saved entry for ' + text, async () => {
      const r = await room();
      await r.say('Padma 100 savings');
      expect((await r.say(text)).acts).toEqual([]);
    });
  }

  for (const pending of ['close the meeting', 'Anjamma needs a loan of 2000 for 5 months', 'Rani 10000 savings']) {
    it('does not treat a different statement as consent to ' + pending, async () => {
      const r = await room();
      await r.say(pending);
      for (const text of ['yes she is here', 'हाँ वो आई है', 'సరే ఆమె వచ్చింది']) {
        expect((await r.say(text)).acts).toEqual([]);
      }
    });
  }

  it('asks which field when the correction could be savings or interest', async () => {
    const r = await room();
    await r.say('Padma 100 savings 450 instalment 50 interest');
    expect(r.sum(await r.say('no sixty'))).toBe('ask:amount');
    expect(r.sum(await r.say('interest'))).toBe('pay:Padma:100/450/60/0*');
  });

  it('does not drop a second, unlabelled amount', async () => {
    const r = await room();
    expect(r.sum(await r.say('Lakshmi paid 100 savings and 90'))).toBe('ask:amount');
    expect((await r.say('yes')).acts).toEqual([]);
  });

  it('asks about an unusual unlabelled amount by name and checks it again after the field is chosen', async () => {
    const r = await room();
    const o = await r.say('Saraswathi gave 900000');
    expect(o.acts).toEqual([]);
    expect(o.say?.en).toContain('Saraswathi');
    expect(o.say?.en).toContain('9,00,000');
    expect(r.sum(await r.say('savings'))).toBe('ask:amount');
  });

  it('distinguishes a repeated amount from the correct answer when names differ', async () => {
    const r = await room();
    await r.say('Rani 10000 savings');
    expect(r.sum(await r.say('Padma gave 100 in savings'))).toBe('pay:Padma:100/0/0/0');
  });

  it('keeps both fields even across adjacent labels without punctuation', async () => {
    const r = await room();
    expect(r.sum(await r.say('rani 100 savings interest 40'))).toBe('pay:Rani:100/0/40/0');
  });

  it('does not approve a changed loan or an explicit refusal', async () => {
    for (const text of ['okay give her 4000 instead', 'no do not give her the loan', 'हाँ कर्ज मत दो', 'సరే అప్పు ఇవ్వకండి']) {
      const r = await room();
      await r.say('Anjamma needs a loan of 2000 for 5 months');
      expect((await r.say(text)).acts).toEqual([]);
    }
  });
});

describe('group payments need a clear statement about the book', () => {
  for (const text of ['everyone paid for tea', 'everyone paid five rupees for tea', 'all gave 100',
    'అందరూ చాయ్ కోసం కట్టారు', 'सबने चाय के लिए दे दिया', 'Rani gave her 100', 'Rani paid everything?']) {
    it(text, async () => {
      const r = await room('Padma');
      expect(await r.say(text)).toMatchObject({ acts: [], say: null, ignored: true });
    });
  }
  it('still handles clear exceptions', async () => {
    const r = await room();
    const o = await r.say('everyone paid except Padma');
    expect(o.acts).toHaveLength(8);
    expect(o.acts).not.toContainEqual(expect.objectContaining({ member: r.id('Padma') }));
  });
});

describe('questions during collection', () => {
  for (const text of ['how much have we collected', 'what is the total so far', 'अभी तक कितना जमा हुआ', 'ఇవాళ ఎంత వసూలైంది']) {
    it(text, async () => {
      const r = await room();
      await r.say('Rani paid all');
      expect((await r.say(text)).say?.en).toBe('Collected: 540');
    });
  }

  it('does not reply with the previous member’s dues for a different name', async () => {
    const r = await room('Rani');
    expect((await r.say('how much does Sunita owe')).say?.en).toContain('not in this group');
  });

  it('only lists people who are here and have no turn', async () => {
    const r = await room();
    await r.say('Lakshmi left');
    await r.say('Padma paid all');
    expect((await r.say("who hasn't paid yet")).say?.en).toBe('Left: Saraswathi, Ramanamma, Venkayamma and 4 more');
  });
});

describe('an amount must be heard before it can be confirmed', () => {
  for (const [field, answer] of [['Rani savings', 'sixty'], ['రాణి పొదుపు', 'అరవై'], ['रानी बचत', 'साठ']]) {
    it(field, async () => {
      const r = await room('Padma');
      expect(r.sum(await r.say(field))).toBe('ask:amount');
      expect((await r.say('yes')).acts).toEqual([]);
      expect(r.sum(await r.say(answer))).toBe('pay:Rani:60/0/0/0');
    });
  }

  it('reports both the heard instalment and the amount still owed', async () => {
    const r = await room();
    const o = await r.say('Kavitha gave 900000 for the instalment');
    expect(o.acts).toEqual([]);
    expect(o.ask?.kind).toBe('amount');
    for (const lang of ['te', 'hi', 'en'] as const) {
      expect(o.say?.[lang]).toContain('Kavitha');
      expect(o.say?.[lang]).toContain('9,00,000');
      expect(o.say?.[lang]).toContain('8,000');
    }
  });
});

describe('spoken field order without punctuation', () => {
  const phrases = [
    { member: 'Padma paid', fields: ['savings', 'interest', 'instalment'], amounts: ['one hundred', 'fifty', 'five hundred'] },
    { member: 'పద్మ', fields: ['పొదుపు', 'వడ్డీ', 'వాయిదా'], amounts: ['వంద', 'యాభై', 'ఐదు వందలు'] },
    { member: 'पद्मा ने', fields: ['बचत', 'ब्याज', 'किस्त'], amounts: ['सौ', 'पचास', 'पांच सौ'] },
  ];
  for (const { member, fields, amounts } of phrases) {
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      for (const fieldFirst of [true, false]) {
        const text = [member, ...order.map(i => fieldFirst ? fields[i] + ' ' + amounts[i] : amounts[i] + ' ' + fields[i])].join(' ');
        it(text, async () => {
          const r = await room('Rani');
          expect(r.sum(await r.say(text))).toBe(P_);
        });
      }
    }
  }
});
