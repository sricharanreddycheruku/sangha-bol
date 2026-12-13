import { navAsk, pageWords, type NavAct } from '../app/voiceNav';
import { activeMembers, absentUnpaid, appliedOf, canGiveLoan, expectedFor, flagsFor, instalmentFor, isHere, loanOk, owedOf, outOfRange, replay, withoutTodayLoans, type Entry, type Expected, type Flag, type Group, type Lang, type MeetingView, type TurnValues } from '../ledger';
import type { Ctx } from '../app/ctx';
import { inr, t } from '../i18n';
import { amountsOf } from '../screens/turnLogic';
import { understand as defaultUnderstand, checkAbsentPayments, dueAsk, fromReading, shouldRead } from './understand';
import type { Act, Heard, LiveState, Reader, Understand, Understood } from './types';
import type { Texts } from '../lang';
import { LANGS, pickText } from '../lang';
import { checkedReader, readSentence } from './reader';
import { receiptCode } from '../reports/receipts';

export interface LiveClosed {
  meetingId: string;
  totals: MeetingView['totals'];
  code: string;
  entry: Entry;
}

export interface LiveRunView {
  state: LiveState;
  heard: string;
  heardId: number | null;
  say: Texts | null;
  thinking: boolean;
  failed: boolean;
  closed: LiveClosed | null;
  acts: Act[];
  reason: string;
  /** who heard and who read the last sentence; null until something is heard */
  how: LiveHow | null;
}

/** 'fallback': the AI reader was asked but gave nothing usable, so the rules on the phone decided */
export interface LiveHow { via: Heard['via']; read: 'rules' | 'ai' | 'fallback' }

export interface LiveRunOptions {
  getCtx(): Pick<Ctx, 'group' | 'log' | 'lang' | 'append'>;
  onChange(view: LiveRunView): void;
  speak(text: Texts, onEnd?: () => void): void;
  onCloseSpoken?(): void;
  /** close without saving: nothing from this meeting is kept */
  onDiscard?(): void;
  understand?: Understand;
  reader?: Reader;
  onTrace?(heard: Heard, acts: Act[], reason: string): void;
  /** a page command said in the meeting; everything said before it is already in the book */
  onNav?(act: NavAct): void;
  /** once the meeting is closed: words about a page that are not one of the fixed phrases */
  onPageWords?(text: string): void;
}

export interface LiveRunner {
  enqueue(heard: Heard): void;
  refresh(): void;
  /** The member now on the screen: "paid" or an amount without a name is hers. Moving by hand also clears the last words. */
  look(member: string | null, byHand?: boolean): void;
  view(): LiveRunView;
  cancelReading(): void;
  stop(): void;
}

const FIXES = /^(?:no|not|nope|sorry|oops|wait|undo|cancel|wrong|mistake|change|actually|remove|delete|correct(?:ion)?|that was wrong)(?![a-z])|^(?:కాదు|తప్పు|రద్దు|వద్దు|మార్చ|సారీ|నో|नहीं|गलत|ग़लत|रद्द|हटा|बदल|सॉरी|नो)/i;
// "ok no, 75", "అరే కాదు", "अरे नहीं": the small words in front are dropped
const LEAD = /^(?:(?:ok|okay|hmm+|oh|arey?|hey|అరే|అయ్యో|अरे)[\s,]+)+/i;

/** A correction said after the screen moved on, in the words the rules know; null when the line is not one. */
function fixWords(text: string): string | null {
  const t = text.trim().replace(LEAD, '').replace(/^లేదు(?=[\s,]+\d)/, 'కాదు').replace(/^(?:that was|it was|i meant)(?=\s+\d)/i, 'actually it was');
  return FIXES.test(t) ? t : null;
}

type QueueItem = { heard: Heard; understood?: Understood; index: number; markIndex: number; retries: number };

const every = (f: (l: Lang) => string): Texts => Object.fromEntries(LANGS.map((l) => [l, f(l)])) as Texts;

const words = {
  failed: { te: 'లెక్క సేవ్ కాలేదు. మళ్లీ చెప్పండి.', hi: 'हिसाब सेव नहीं हुआ। फिर कहें।', en: 'Not saved. Say it again.', bn: 'হিসাব সেভ হয়নি। আবার বলুন।', mr: 'हिशेब जतन झाला नाही. पुन्हा सांगा.', ta: 'கணக்கு சேமிக்கப்படவில்லை. மீண்டும் சொல்லுங்கள்.', kn: 'ಲೆಕ್ಕ ಉಳಿದಿಲ್ಲ. ಮತ್ತೆ ಹೇಳಿ.', od: 'ହିସାବ ସଞ୍ଚୟ ହେଲା ନାହିଁ। ପୁଣି କୁହନ୍ତୁ।', ml: 'കണക്ക് സേവ് ആയില്ല. വീണ്ടും പറയൂ.', gu: 'હિસાબ સાચવાયો નથી. ફરી કહો.' },
  saved: { te: 'సేవ్ అయింది', hi: 'सेव हुआ', en: 'Saved', bn: 'সেভ হয়েছে', mr: 'जतन झाले', ta: 'சேமிக்கப்பட்டது', kn: 'ಉಳಿಸಲಾಗಿದೆ', od: 'ସଞ୍ଚୟ ହେଲା', ml: 'സേവ് ചെയ്തു', gu: 'સાચવાયું' },
  paid: { te: '{name} చెల్లింపు ₹{amount}', hi: '{name} का भुगतान ₹{amount}', en: '{name} paid ₹{amount}', bn: '{name} জমা ₹{amount}', mr: '{name} भरले ₹{amount}', ta: '{name} செலுத்தியது ₹{amount}', kn: '{name} ಪಾವತಿ ₹{amount}', od: '{name} ଦେଲେ ₹{amount}', ml: '{name} അടച്ചത് ₹{amount}', gu: '{name} ચુકવણી ₹{amount}' },
  paidMany: { te: '{count} చెల్లింపులు ₹{amount}', hi: '{count} भुगतान ₹{amount}', en: '{count} paid: ₹{amount}', bn: '{count} জমা ₹{amount}', mr: '{count} जणांनी ₹{amount} भरले', ta: '{count} பேர் ₹{amount} செலுத்தினர்', kn: '{count} ಪಾವತಿ ₹{amount}', od: '{count} ଜଣଙ୍କ ଦେୟ ₹{amount}', ml: '{count} പേർ ₹{amount} അടച്ചു', gu: '{count} ચુકવણી ₹{amount}' },
  presentCount: { te: 'హాజరు {count}', hi: '{count} हाज़िर', en: '{count} present', bn: '{count} জন উপস্থিত', mr: '{count} हजर', ta: '{count} பேர் வந்தனர்', kn: '{count} ಹಾಜರು', od: '{count} ଜଣ ଉପସ୍ଥିତ', ml: '{count} പേർ ഹാജർ', gu: '{count} હાજર' },
  present: { te: 'హాజరు: {names}', hi: 'हाज़िर: {names}', en: 'Present: {names}', bn: 'উপস্থিত: {names}', mr: 'हजर: {names}', ta: 'வந்தவர்கள்: {names}', kn: 'ಹಾಜರು: {names}', od: 'ଉପସ୍ଥିତ: {names}', ml: 'ഹാജർ: {names}', gu: 'હાજર: {names}' },
  absent: { te: 'రాలేదు: {names}', hi: 'अनुपस्थित: {names}', en: 'Absent: {names}', bn: 'অনুপস্থিত: {names}', mr: 'अनुपस्थित: {names}', ta: 'வரவில்லை: {names}', kn: 'ಗೈರು: {names}', od: 'ଅନୁପସ୍ଥିତ: {names}', ml: 'ഹാജരില്ല: {names}', gu: 'ગેરહાજર: {names}' },
  short: { te: 'వాయిదా ₹{amount} తక్కువ', hi: 'किस्त ₹{amount} कम', en: 'Instalment ₹{amount} short', bn: 'কিস্তি ₹{amount} কম', mr: 'हप्ता ₹{amount} कमी', ta: 'தவணை ₹{amount} குறைவு', kn: 'ಕಂತು ₹{amount} ಕಡಿಮೆ', od: 'କିସ୍ତି ₹{amount} କମ୍', ml: 'തവണ ₹{amount} കുറവ്', gu: 'હપ્તો ₹{amount} ઓછો' },
  left: { te: '{name} వెళ్ళారు', hi: '{name} चली गईं', en: '{name} left', bn: '{name} চলে গেছেন', mr: '{name} निघून गेल्या', ta: '{name} கிளம்பினார்', kn: '{name} ಹೊರಟರು', od: '{name} ଚାଲିଗଲେ', ml: '{name} പോയി', gu: '{name} ગયાં' },
  loan: { te: '{name}కు అప్పు ₹{amount}', hi: '{name} को कर्ज़ ₹{amount}', en: 'Loan for {name}: ₹{amount}', bn: '{name}-এর ঋণ ₹{amount}', mr: '{name} यांना कर्ज ₹{amount}', ta: '{name} கடன் ₹{amount}', kn: '{name}ಗೆ ಸಾಲ ₹{amount}', od: '{name}ଙ୍କୁ ଋଣ ₹{amount}', ml: '{name}-ന് വായ്പ ₹{amount}', gu: '{name}ને લોન ₹{amount}' },
  closed: { te: 'సమావేశం ముగిసింది', hi: 'बैठक बंद हुई', en: 'Meeting closed', bn: 'সভা শেষ', mr: 'बैठक बंद झाली', ta: 'கூட்டம் முடிந்தது', kn: 'ಸಭೆ ಮುಗಿದಿದೆ', od: 'ବୈଠକ ବନ୍ଦ ହେଲା', ml: 'യോഗം അവസാനിച്ചു', gu: 'સભા પૂરી થઈ' },
  noChange: { te: 'ఏ మార్పూ లేదు', hi: 'कोई बदलाव नहीं', en: 'No change', bn: 'কোনও বদল নেই', mr: 'बदल नाही', ta: 'மாற்றம் இல்லை', kn: 'ಬದಲಾವಣೆ ಇಲ್ಲ', od: 'କିଛି ବଦଳ ନାହିଁ', ml: 'മാറ്റമില്ല', gu: 'ફેરફાર નથી' },
  nothing: { te: 'ఇది లెక్కకు సంబంధించినది కాదు', hi: 'यह हिसाब के लिए नहीं था', en: 'No book entry', bn: 'হিসাবের এন্ট্রি নয়', mr: 'हिशेबाची नोंद नाही', ta: 'கணக்கு பதிவு இல்லை', kn: 'ಲೆಕ್ಕದ ನಮೂದು ಇಲ್ಲ', od: 'ହିସାବ ଏଣ୍ଟ୍ରି ନୁହେଁ', ml: 'കണക്ക് എൻട്രിയല്ല', gu: 'હિસાબની નોંધ નથી' },
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_m, k: string) => String(v[k] ?? ''));
const text = (key: keyof typeof words, lang: Lang, values: Record<string, string | number> = {}) => fill(words[key][lang] ?? words[key].en, values);

function stateFrom(group: Group, log: Entry[], lang: Lang, previous: Pick<LiveState, 'current' | 'ask' | 'last'>): LiveState {
  const r = replay(group, log);
  const meeting = r.meetings.find((m) => !m.locked) ?? r.meetings[r.meetings.length - 1];
  if (!meeting) throw new Error('Live runner needs an open meeting');
  return { group, members: r.members, meeting, log, lang, current: previous.current, ask: previous.ask, last: previous.last };
}

function amountOf(v: TurnValues) { return v.savings + v.principal + v.interest + v.fine; }

function expectedForTurn(state: LiveState, id: string, done: Entry | undefined): { expected: Expected; owed: number } {
  const st = state.members[id];
  const before0 = done ? {
    ...st,
    savingsTotal: st.savingsTotal - Number(done.values.savings ?? 0),
    loanOutstanding: st.loanOutstanding + appliedOf(done.values),
  } : st;
  const before = withoutTodayLoans(before0, state.meeting.loans, id);
  return { expected: expectedFor(state.group, before), owed: owedOf(before) };
}

/** the words heard are only a member's name: her card stays, nothing is "not written down" */
function justName(heard: string, state: LiveState): boolean {
  const w = heard.toLowerCase().replace(/[.!?,]/g, ' ').replace(/\b(garu|gaaru|amma garu)\b|గారు/g, ' ').trim().replace(/\s+/g, ' ');
  return !!w && state.group.members.some((m) => m.name.toLowerCase() === w);
}

function outcomeLine(acts: Act[], state: LiveState): Texts {
  const nameOf = (id: string) => state.group.members.find((m) => m.id === id)?.name ?? id;
  const parts: Texts[] = [];
  const payments = acts.filter((act): act is Extract<Act, { do: 'pay' }> => act.do === 'pay');
  if (payments.length === 1) {
    const act = payments[0];
    // only one kind of money: say which ("Anjamma fine ₹100"), so a fine never sounds like savings
    const kinds = (['savings', 'principal', 'interest', 'fine'] as const).filter((k) => Number(act.values[k] ?? 0) > 0);
    const label = kinds.length === 1 ? (kinds[0] === 'principal' ? 'instalment' : kinds[0]) : null;
    parts.push(every((l) => label && label !== 'savings'
      ? `${nameOf(act.member)} ${t(label, l)} ₹${inr(amountOf(act.values))}`
      : text('paid', l, { name: nameOf(act.member), amount: inr(amountOf(act.values)) })));
    const { expected, owed } = expectedForTurn(state, act.member, state.meeting.turns[act.member]);
    if (act.values.principal > 0 && flagsFor(expected, act.values, owed).includes('instalment_short')) {
      parts.push(every((l) => text('short', l, { amount: inr(expected.instalment - act.values.principal) })));
    }
  } else if (payments.length > 1) {
    const total = payments.reduce((n, act) => n + amountOf(act.values), 0);
    parts.push(every((l) => text('paidMany', l, { count: payments.length, amount: inr(total) })));
  }
  for (const act of acts) if (act.do === 'loan') {
    parts.push(every((l) => text('loan', l, { name: nameOf(act.member), amount: inr(act.amount) })));
  }
  const marks = acts.filter((act): act is Extract<Act, { do: 'mark' }> => act.do === 'mark');
  if (marks.length) {
    const attendance = { ...state.meeting.attendance };
    const left = new Set(Object.keys(state.meeting.left ?? {}));
    const leaving = marks.filter((mark) => mark.event === 'left').flatMap((mark) => mark.present);
    const changedPresent = new Set<string>();
    const changedAbsent = new Set<string>();
    for (const mark of marks) {
      for (const id of mark.present) { attendance[id] = 'present'; left.delete(id); if (!leaving.includes(id)) changedPresent.add(id); changedAbsent.delete(id); }
      for (const id of mark.absent) { attendance[id] = 'absent'; changedAbsent.add(id); changedPresent.delete(id); }
    }
    for (const id of leaving) left.add(id);
    if (leaving.length) parts.push(every((l) => text('left', l, { name: leaving.map(nameOf).join(', ') })));
    const active = state.group.members.filter((m) => !state.members[m.id]?.exited);
    const presentCount = active.filter((m) => attendance[m.id] === 'present' && !left.has(m.id)).length;
    const absentNames = active.filter((m) => attendance[m.id] === 'absent').map((m) => m.name);
    const fullyMarked = active.length > 0 && active.every((m) => attendance[m.id] === 'present' || attendance[m.id] === 'absent');
    if (fullyMarked) {
      parts.push(every((l) => text('presentCount', l, { count: presentCount })));
      if (absentNames.length && absentNames.length <= 3) parts.push(every((l) => text('absent', l, { names: absentNames.join(', ') })));
    } else {
      const presentNames = [...changedPresent].map(nameOf);
      const changedAbsentNames = [...changedAbsent].map(nameOf);
      if (presentNames.length && presentNames.length <= 3) parts.push(every((l) => text('present', l, { names: presentNames.join(', ') })));
      if (changedAbsentNames.length && changedAbsentNames.length <= 3) parts.push(every((l) => text('absent', l, { names: changedAbsentNames.join(', ') })));
      if (presentNames.length > 3 || changedAbsentNames.length > 3) parts.push(every((l) => text('presentCount', l, { count: presentCount })));
    }
  }
  if (acts.some((act) => act.do === 'close')) parts.push(every((l) => text('closed', l)));
  if (!parts.length) return every((l) => text('noChange', l));
  return every((l) => parts.map((part) => part[l]).filter(Boolean).join('. '));
}

function entryBase(state: LiveState, heard: Heard, type: Entry['type'], member: string | null, values: Record<string, unknown>, corrects: string | null = null) {
  return {
    meetingId: state.meeting.id,
    type,
    member,
    values,
    alternatives: type === 'close' ? [] : heard.alts,
    chosenText: type === 'close' ? '' : heard.alts[0] ?? '',
    mode: heard.via === 'typed' ? 'keypad' as const : 'voice' as const,
    corrects,
  };
}

async function saveAct(ctx: Pick<Ctx, 'append'>, state: LiveState, act: Act, heard: Heard, savedEntry: (e: Entry, act: Act) => void, markIndex: number, markProgress: (index: number) => void): Promise<void> {
  if (act.do === 'mark') {
    const marks: Array<[string, 'present' | 'absent']> = [
      ...act.present.map((id): [string, 'present'] => [id, 'present']),
      ...act.absent.map((id): [string, 'absent'] => [id, 'absent']),
    ];
    for (let i = markIndex; i < marks.length; i++) {
      const [id, status] = marks[i];
      if (state.meeting.attendance[id] === status && !act.event) { markProgress(i + 1); continue; }
      const values = { status, ...(act.event ? { event: act.event } : {}) };
      const e = await ctx.append(entryBase(state, heard, 'attendance', id, values));
      savedEntry(e, act);
      state = stateFrom(state.group, [...state.log, e], state.lang, { ...state, last: e.id });
      markProgress(i + 1);
    }
    return;
  }

  if (act.do === 'pay') {
    const done = state.meeting.turns[act.member];
    const { expected, owed } = expectedForTurn(state, act.member, done);
    const flags: Flag[] = flagsFor(expected, act.values, owed);
    if (heard.via === 'typed') flags.push('typed');
    if (Object.entries({ savings: expected.savings, principal: expected.instalment, interest: expected.interest, fine: expected.fine })
      .some(([key, n]) => outOfRange(act.values[key as keyof TurnValues], n))) flags.push('out_of_range');
    const values = {
      ...act.values,
      applied: Math.min(act.values.principal, owed),
      flags,
      expected,
      said: heard.from,
      ...(act.corrects && done ? { disputed: { was: amountsOf(done.values), wasId: done.id } } : {}),
    };
    savedEntry(await ctx.append(entryBase(state, heard, 'turn', act.member, values, act.corrects)), act);
    return;
  }

  if (act.do === 'loan') {
    const st = state.members[act.member];
    if (!st || !canGiveLoan(st) || !loanOk(act.amount, act.months)) return;
    const present = state.group.members.filter((m) => isHere(state.meeting, m.id) && !state.members[m.id]?.exited);
    const groupSize = activeMembers(state.group, state.members).length;
    savedEntry(await ctx.append(entryBase(state, heard, 'loan', act.member, {
      amount: act.amount,
      purpose: act.purpose,
      months: act.months,
      decision: 'given',
      instalment: instalmentFor(act.amount, act.months),
      rate: state.group.rate,
      quorum: { pct: state.group.quorum ?? Math.round(20000 / 3) / 100, present: present.length, of: groupSize },
    })), act);
    return;
  }

  savedEntry(await ctx.append(entryBase(state, heard, 'close', null, {
    totals: state.meeting.totals,
    absentUnpaid: absentUnpaid(state.meeting),
  })), act);
}

export function createLiveRun(options: LiveRunOptions) {
  const understand = options.understand ?? defaultUnderstand;
  const reader = options.reader && options.reader !== readSentence ? checkedReader(options.reader) : options.reader;
  const first = options.getCtx();
  let log = [...first.log];
  let viewState = stateFrom(first.group, log, first.lang, { current: null, ask: null, last: null });
  let heardText = '';
  let heardId: number | null = null;
  let say: Texts | null = null;
  let thinking = false;
  let failed = false;
  let closed: LiveClosed | null = null;
  let acts: Act[] = [];
  let reason = '';
  let how: LiveHow | null = null;
  let busy = false;
  let stopped = false;
  let pendingRead: AbortController | null = null;
  let queue: QueueItem[] = [];
  let savedAt = 0;
  let moved = false;
  // whose payment question the screen opened by itself (null once everyone has paid,
  // undefined when it did not move by itself), and who was on it just before
  let onScreen: string | null | undefined;
  let before: string | null = null;
  // a member tapped while a sentence was still being read: her card counts from the next sentence
  let tappedOn: { member: string | null } | null = null;

  const emit = () => options.onChange({ state: viewState, heard: heardText, heardId, say, thinking, failed, closed, acts, reason, how });
  const closeCard = (entry: Entry, before: LiveState) => {
    closed = { meetingId: entry.meetingId, totals: (entry.values.totals as MeetingView['totals'] | undefined) ?? before.meeting.totals, code: receiptCode(entry), entry };
  };
  const closeForMeeting = (state: LiveState) => [...log].reverse().find((entry) => entry.type === 'close' && entry.meetingId === state.meeting.id);
  const refresh = (previous = viewState) => {
    const latest = options.getCtx();
    const newest = log[log.length - 1];
    if (!newest || latest.log.some((entry) => entry.id === newest.id)) log = [...latest.log];
    viewState = stateFrom(latest.group, log, latest.lang, previous);
    const savedClose = closeForMeeting(viewState);
    if (savedClose) closeCard(savedClose, viewState);
    else closed = null;
  };
  const initialClose = closeForMeeting(viewState);
  if (initialClose) closeCard(initialClose, viewState);

  const turnTo = (member: string | null, byHand: boolean) => {
    const turn = member ? viewState.meeting.turns[member] : undefined;
    // a payment that was taken back is owed again
    const owes = !!member && isHere(viewState.meeting, member) &&
      (!turn || (!!turn.corrects && amountOf(amountsOf(turn.values)) === 0));
    // the member just paid, even if the room said something while her tick was still showing
    const last = log.find((e) => e.id === viewState.last);
    if (!byHand && last?.type === 'turn' && last.member !== member) before = last.member;
    if (byHand) before = null;
    const due = owes ? dueAsk(member) : null;
    viewState = { ...viewState, current: member, ask: due?.kind === 'amount' ? { ...due, why: [...due.why, 'screen'] } : null };
    onScreen = owes || (!byHand && member === null) ? member : undefined;
  };
  const turnToTapped = () => {
    if (!tappedOn || stopped || closed) return false;
    turnTo(tappedOn.member, true);
    tappedOn = null;
    return true;
  };

  const drain = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      while (queue.length && !stopped) {
        const item = queue[0];
        if (!item.understood) {
          const words = item.heard.alts[0] ?? '';
          const act = options.onNav ? navAsk(words, 'live', !closed) : null;
          if (act || closed) {
            queue.shift();
            if (act) { heardText = ''; heardId = null; reason = 'page'; options.onTrace?.(item.heard, [], 'page'); emit(); options.onNav!(act); }
            else if (pageWords(words)) options.onPageWords?.(words);
            continue;
          }
        }
        if (!item.understood) turnToTapped();
        heardText = item.heard.alts[0] ?? '';
        heardId = item.heard.id;
        failed = false;
        acts = [];
        reason = '';
        if (!item.understood) {
          how = { via: item.heard.via, read: 'rules' };
          // "no, 75" right after the screen moved on is still about the member who just paid
          // chatter in between closes the question but the screen is still on the next member
          const untouched = !viewState.ask || (viewState.ask.kind === 'amount' && viewState.ask.member === onScreen && viewState.ask.why.includes('screen'));
          const fix = onScreen !== undefined && before && viewState.current === onScreen && untouched ? fixWords(heardText) : null;
          if (fix) viewState = { ...viewState, current: before, ask: null };
          // the rules read the trimmed words; the book keeps what was said
          const line = fix ? { ...item.heard, alts: [fix, ...item.heard.alts.slice(1)] } : item.heard;
          viewState = { ...viewState, moved: moved || line.from - savedAt > 30_000 };
          let rules = understand(line, viewState);
          const needsReader = (reader || understand === defaultUnderstand) && shouldRead(line, viewState, rules);
          if (needsReader && !reader) {
            rules = fromReading(line, viewState, rules, null);
          } else if (needsReader && reader) {
            const asked = viewState;
            pendingRead = new AbortController();
            const { signal } = pendingRead;
            thinking = true;
            emit();
            const reading = await reader(line, asked, signal);
            pendingRead = null;
            thinking = false;
            if (stopped) break;
            if (signal.aborted) {
              reason = 'cancelled';
              emit();
              continue;
            }
            refresh();
            if (viewState.meeting.locked || viewState.meeting.id !== asked.meeting.id) {
              queue = [];
              emit();
              break;
            }
            viewState = { ...viewState, moved: asked.moved };
            if (reading?.kind === 'open' && options.onNav) {
              queue.shift();
              heardText = ''; heardId = null; reason = 'page';
              options.onTrace?.(item.heard, [], 'page');
              emit();
              options.onNav(reading.screen === 'back' ? { action: 'back' } : { action: 'open', screen: reading.screen });
              continue;
            }
            rules = understand(line, viewState);
            rules = fromReading(line, viewState, rules, reading);
            how = { via: line.via, read: reading ? 'ai' : 'fallback' };
          }
          item.understood = checkAbsentPayments(line, viewState, rules);
          // a correction that changed nothing leaves the member on the screen in place
          if (fix && item.understood.ignored) item.understood = { ...item.understood, current: onScreen ?? null, ask: null };
          if (!item.understood.ignored) onScreen = undefined;
          viewState = { ...viewState, current: item.understood.needsName ? null : item.understood.current, ask: item.understood.ask };
          acts = item.understood.acts;
          reason = item.understood.ignored ? 'ignored' : item.understood.acts.length ? 'acts' : item.understood.ask ? 'question' : 'no action';
          // a bare name of a member whose card is open is not "no book entry": her card simply stays
          say = !item.understood.ignored ? item.understood.say : item.understood.ask ? say : justName(item.heard.alts[0] ?? '', viewState) ? null : every((l) => text('nothing', l));
          options.onTrace?.(item.heard, item.understood.acts, reason);
          emit();
        }
        const interpreted = item.understood;
        const stateBefore = viewState;
        let dropped = false;
        let wrote = false;
        while (item.index < interpreted.acts.length && !stopped) {
          const act = interpreted.acts[item.index];
          if (act.do === 'discard') { options.onDiscard?.(); item.index++; continue; }
          try {
            await saveAct(options.getCtx(), viewState, act, item.heard, (entry, savedAct) => {
              wrote = true;
              // the screen may have refreshed from the saved book while this entry was being written
              if (!log.some((e) => e.id === entry.id)) log = [...log, entry];
              const previous = viewState;
              viewState = stateFrom(viewState.group, log, viewState.lang, { ...previous, last: entry.id });
              if (savedAct.do === 'close') closeCard(entry, viewState);
            }, item.markIndex, (index) => { item.markIndex = index; });
          } catch {
            if (item.retries === 0) {
              item.retries++;
              await new Promise((resolve) => setTimeout(resolve, 300));
              continue;
            }
            failed = true;
            say = every((l) => text('failed', l));
            reason = 'save failed';
            options.speak(say);
            options.onTrace?.(item.heard, interpreted.acts, reason);
            emit();
            dropped = true;
            break;
          }
          item.retries = 0;
          item.markIndex = 0;
          item.index++;
        }
        if (stopped) break;
        if (dropped) { queue.shift(); continue; }
        if (wrote) { savedAt = item.heard.to; moved = false; } else if (!interpreted.ignored) moved = true;
        if (interpreted.ignored) {
          reason = 'ignored';
        } else if (wrote) {
          say = interpreted.ask ? interpreted.say : outcomeLine(interpreted.acts, stateBefore);
          reason = 'saved';
        } else {
          if (interpreted.acts.length || (say && Object.values(words.saved).includes(pickText(say, viewState.lang)))) say = null;
          reason = interpreted.ask ? 'question' : 'no action';
        }
        failed = false;
        options.onTrace?.(item.heard, interpreted.acts, reason);
        if (say && !interpreted.ignored) options.speak(say, interpreted.acts.some((act) => act.do === 'close') ? options.onCloseSpoken : undefined);
        emit();
        queue.shift();
      }
    } finally {
      busy = false;
      if (turnToTapped()) emit();
    }
  };

  const runner: LiveRunner = {
    enqueue(heard: Heard) {
      if (stopped) return;
      options.onTrace?.(heard, [], 'queued');
      if (!busy) {
        heardText = heard.alts[0] ?? '';
        heardId = heard.id;
        acts = [];
        reason = 'queued';
        emit();
      }
      queue.push({ heard, index: 0, markIndex: 0, retries: 0 });
      void drain();
    },
    refresh() { refresh(); emit(); },
    look(member, byHand = true) {
      if (stopped || closed) return;
      if (busy) { if (byHand) tappedOn = { member }; return; }
      turnTo(member, byHand);
      if (byHand) { heardText = ''; heardId = null; say = null; acts = []; reason = ''; how = null; failed = false; }
      emit();
    },
    view() { return { state: viewState, heard: heardText, heardId, say, thinking, failed, closed, acts, reason, how }; },
    cancelReading() {
      if (!pendingRead) return;
      // Queued amounts may depend on the name in the cancelled sentence.
      queue = [];
      pendingRead.abort();
    },
    stop() { queue = []; stopped = true; thinking = false; pendingRead?.abort(); },
  };
  return runner;
}
