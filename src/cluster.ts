// The community worker's view: every group on this phone, the ones that need help first, and why.
import { replay, type Entry, type Group, type Lang } from './ledger';
import { summarise, type SlotSummary } from './groups';
import { groupGrade } from './features/grade';
import { defaultWatch } from './features/defaultWatch';
import { LANGS } from './lang';
import type { Texts } from './lang';

const W = {
  title: { te: 'అన్ని సంఘాలు', hi: 'सभी समूह', en: 'All groups', bn: 'সব দল', mr: 'सर्व गट', ta: 'அனைத்து குழுக்கள்', kn: 'ಎಲ್ಲಾ ಗುಂಪುಗಳು', od: 'ସବୁ ଦଳ', ml: 'എല്ലാ ഗ്രൂപ്പുകളും', gu: 'બધાં જૂથો' },
  count: { te: '{n} సంఘాలు. {k} సంఘాలకు సహాయం కావాలి.', hi: '{n} समूह। {k} को मदद चाहिए।', en: '{n} groups. {k} need help.', bn: '{n}টি দল। {k}টির সাহায্য দরকার।', mr: '{n} गट. {k} गटांना मदत हवी.', ta: '{n} குழுக்கள். {k} குழுக்களுக்கு உதவி தேவை.', kn: '{n} ಗುಂಪುಗಳು. {k} ಗುಂಪುಗಳಿಗೆ ಸಹಾಯ ಬೇಕು.', od: '{n}ଟି ଦଳ। {k}ଟିକୁ ସାହାଯ୍ୟ ଦରକାର।', ml: '{n} ഗ്രൂപ്പുകൾ. {k} ഗ്രൂപ്പുകൾക്ക് സഹായം വേണം.', gu: '{n} જૂથ. {k} ને મદદ જોઈએ.' },
  fine: { te: '{n} సంఘాలు. అన్నీ బాగున్నాయి.', hi: '{n} समूह। सब ठीक हैं।', en: '{n} groups. All are doing well.', bn: '{n}টি দল। সব ঠিক আছে।', mr: '{n} गट. सर्व ठीक आहेत.', ta: '{n} குழுக்கள். எல்லாம் நன்றாக உள்ளன.', kn: '{n} ಗುಂಪುಗಳು. ಎಲ್ಲವೂ ಚೆನ್ನಾಗಿವೆ.', od: '{n}ଟି ଦଳ। ସବୁ ଠିକ୍ ଅଛି।', ml: '{n} ഗ്രൂപ്പുകൾ. എല്ലാം നന്നായിരിക്കുന്നു.', gu: '{n} જૂથ. બધાં બરાબર છે.' },
  overdue: { te: 'వాయిదా బాకీ: {names}', hi: 'किस्त बाकी: {names}', en: 'Behind on loans: {names}', bn: 'কিস্তি বাকি: {names}', mr: 'हप्ता बाकी: {names}', ta: 'தவணை பாக்கி: {names}', kn: 'ಕಂತು ಬಾಕಿ: {names}', od: 'କିସ୍ତି ବାକି: {names}', ml: 'തവണ കുടിശ്ശിക: {names}', gu: 'હપ્તો બાકી: {names}' },
  late: { te: '{d} రోజులుగా సమావేశం లేదు', hi: '{d} दिन से बैठक नहीं हुई', en: 'No meeting for {d} days', bn: '{d} দিন সভা হয়নি', mr: '{d} दिवस बैठक नाही', ta: '{d} நாட்களாக கூட்டம் இல்லை', kn: '{d} ದಿನಗಳಿಂದ ಸಭೆ ಇಲ್ಲ', od: '{d} ଦିନ ହେଲା ବୈଠକ ହୋଇନାହିଁ', ml: '{d} ദിവസമായി യോഗം ഇല്ല', gu: '{d} દિવસથી બેઠક નથી' },
  never: { te: 'ఇంకా సమావేశం జరగలేదు', hi: 'अभी कोई बैठक नहीं हुई', en: 'No meeting yet', bn: 'এখনও সভা হয়নি', mr: 'अजून बैठक झाली नाही', ta: 'இன்னும் கூட்டம் நடக்கவில்லை', kn: 'ಇನ್ನೂ ಸಭೆ ನಡೆದಿಲ್ಲ', od: 'ଏପର୍ଯ୍ୟନ୍ତ ବୈଠକ ହୋଇନାହିଁ', ml: 'ഇതുവരെ യോഗം നടന്നിട്ടില്ല', gu: 'હજી બેઠક થઈ નથી' },
  unclosed: { te: 'గత సమావేశం ముగించలేదు', hi: 'पिछली बैठक बंद नहीं हुई', en: 'Last meeting was not closed', bn: 'শেষ সভা বন্ধ করা হয়নি', mr: 'मागील बैठक बंद केली नाही', ta: 'கடந்த கூட்டம் முடிக்கப்படவில்லை', kn: 'ಹಿಂದಿನ ಸಭೆ ಮುಗಿಸಿಲ್ಲ', od: 'ଗତ ବୈଠକ ବନ୍ଦ ହୋଇନାହିଁ', ml: 'കഴിഞ്ഞ യോഗം അവസാനിപ്പിച്ചിട്ടില്ല', gu: 'છેલ્લી બેઠક બંધ થઈ નથી' },
  low: { te: 'హాజరు {a}%, పొదుపు {s}%', hi: 'हाज़िरी {a}%, बचत {s}%', en: 'Attendance {a}%, savings {s}%', bn: 'উপস্থিতি {a}%, সঞ্চয় {s}%', mr: 'हजेरी {a}%, बचत {s}%', ta: 'வருகை {a}%, சேமிப்பு {s}%', kn: 'ಹಾಜರಿ {a}%, ಉಳಿತಾಯ {s}%', od: 'ଉପସ୍ଥାନ {a}%, ସଞ୍ଚୟ {s}%', ml: 'ഹാജർ {a}%, സമ്പാദ്യം {s}%', gu: 'હાજરી {a}%, બચત {s}%' },
  well: { te: 'అంతా బాగుంది', hi: 'सब ठीक है', en: 'Doing well', bn: 'সব ঠিক আছে', mr: 'सर्व ठीक आहे', ta: 'நன்றாக உள்ளது', kn: 'ಚೆನ್ನಾಗಿದೆ', od: 'ସବୁ ଠିକ୍ ଅଛି', ml: 'നന്നായിരിക്കുന്നു', gu: 'બરાબર છે' },
  sample: { te: 'నమూనా సంఘాలు, నిజం లెక్కలు కావు', hi: 'नमूना समूह, असली हिसाब नहीं', en: 'Sample groups, not real data', bn: 'নমুনা দল, আসল হিসাব নয়', mr: 'नमुना गट, खरे हिशेब नाहीत', ta: 'மாதிரி குழுக்கள், உண்மையான கணக்கு அல்ல', kn: 'ಮಾದರಿ ಗುಂಪುಗಳು, ನಿಜವಾದ ಲೆಕ್ಕವಲ್ಲ', od: 'ନମୁନା ଦଳ, ପ୍ରକୃତ ହିସାବ ନୁହେଁ', ml: 'സാമ്പിൾ ഗ്രൂപ്പുകൾ, യഥാർത്ഥ കണക്കല്ല', gu: 'નમૂનાનાં જૂથ, સાચો હિસાબ નથી' },
  ask: { te: 'సంఘం పేరు చెప్పండి', hi: 'समूह का नाम बोलें', en: 'Say a group name', bn: 'দলের নাম বলুন', mr: 'गटाचे नाव सांगा', ta: 'குழுவின் பெயரைச் சொல்லுங்கள்', kn: 'ಗುಂಪಿನ ಹೆಸರು ಹೇಳಿ', od: 'ଦଳର ନାମ କୁହନ୍ତୁ', ml: 'ഗ്രൂപ്പിന്റെ പേര് പറയൂ', gu: 'જૂથનું નામ બોલો' },
  again: { te: 'మళ్లీ వినండి', hi: 'फिर सुनें', en: 'Hear it again', bn: 'আবার শুনুন', mr: 'पुन्हा ऐका', ta: 'மீண்டும் கேளுங்கள்', kn: 'ಮತ್ತೆ ಕೇಳಿ', od: 'ପୁଣି ଶୁଣନ୍ତୁ', ml: 'വീണ്ടും കേൾക്കൂ', gu: 'ફરી સાંભળો' },
} satisfies Record<string, Record<Lang, string>>;
export type ClusterKey = keyof typeof W;
export const cw = (k: ClusterKey, l: Lang, v: Record<string, string | number> = {}) => W[k][l].replace(/\{(\w+)\}/g, (_m, x: string) => String(v[x] ?? '')).replace(/^1 groups/, '1 group').replace(/ 1 need help/, ' 1 needs help');

export interface Why { key: 'overdue' | 'late' | 'never' | 'unclosed' | 'low'; v: Record<string, string | number> }
export interface ClusterRow extends SlotSummary { why: Why[]; sample: boolean }

/** Groups meet monthly; five weeks without a meeting means one was missed. */
export const LATE_DAYS = 35;
const WEIGHT: Record<Why['key'], number> = { overdue: 8, unclosed: 4, late: 4, never: 2, low: 1 };
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export function clusterRow(id: string, g: Group, log: Entry[], today: string): ClusterRow {
  const s = summarise(id, g, log);
  const why: Why[] = [];
  const late = defaultWatch(g, log);
  if (late.length) why.push({ key: 'overdue', v: { names: late.map((w) => w.name).join(', ') } });
  if (!s.lastDate) why.push({ key: 'never', v: {} });
  else {
    const d = days(s.lastDate, today);
    if (s.open && d > 0) why.push({ key: 'unclosed', v: {} });
    if (d > LATE_DAYS) why.push({ key: 'late', v: { d } });
  }
  const grade = groupGrade(g, log);
  if (grade && Math.min(grade.attendance, grade.savings) < 75) why.push({ key: 'low', v: { a: grade.attendance, s: grade.savings } });
  return { ...s, why, sample: !!g.sample };
}

const weight = (r: ClusterRow) => r.why.reduce((a, w) => a + WEIGHT[w.key], 0);
/** Most serious first; a group with nothing wrong goes last. */
export const inOrder = (rows: ClusterRow[]) => [...rows].sort((a, b) => weight(b) - weight(a) || b.overdue - a.overdue || a.name.localeCompare(b.name));

export const whyLine = (r: ClusterRow, l: Lang) => (r.why.length ? r.why.map((w) => cw(w.key, l, w.v)).join('. ') : cw('well', l));
const every = (f: (l: Lang) => string) => Object.fromEntries(LANGS.map((l) => [l, f(l)])) as Texts;
export const rowSpoken = (r: ClusterRow): Texts => every((l) => `${r.name}: ${whyLine(r, l)}.`);
/** The count, then up to three groups that need help, with the reason for each. */
export function clusterSpoken(rows: ClusterRow[]): Texts {
  const need = inOrder(rows).filter((r) => r.why.length);
  return every((l) => need.length
    ? [cw('count', l, { n: rows.length, k: need.length }), ...need.slice(0, 3).map((r) => `${r.name}: ${whyLine(r, l)}.`)].join(' ')
    : cw('fine', l, { n: rows.length }));
}

const ASK = /\b(?:all|which|my) groups?\b|\bgroups? (?:need|needs)\b|\banni sangha|\be sangham|\bsabh?i? samuh|\bkaun ?sa samuh|అన్ని సంఘ|ఏ సంఘ|సంఘాలు|सभी समूह|सब समूह|कौन ?सा समूह|कौन से समूह|किस समूह|সব দল|কোন দল|सर्व गट|कोणत्या गट|कोणता गट|அனைத்து குழு|எந்த குழு|எந்தக் குழு|ಎಲ್ಲಾ ಗುಂಪು|ಯಾವ ಗುಂಪು|ସବୁ ଦଳ|କେଉଁ ଦଳ|എല്ലാ ഗ്രൂപ്പ|ഏത് ഗ്രൂപ്പ|બધાં જૂથ|કયા જૂથ/i;
export const asksCluster = (text: string) => ASK.test(text);

const iso = (today: string, back: number) => new Date(Date.parse(today) - back * 86_400_000).toISOString().slice(0, 10);

/**
 * Three made-up neighbour groups for the sample phone, so the page can be tried before a second group exists.
 * Each is a plain list of entries read by the same code as real books.
 */
export function sampleNeighbours(today: string): { id: string; group: Group; log: Entry[] }[] {
  const make = (id: string, name: string, people: [string, number][], meetings: { back: number; absent?: number[]; short?: number[]; open?: boolean }[]) => {
    const group: Group = {
      name, lang: 'te', savingsAmount: 100, rate: 0.01, absenceFine: 0, sample: true,
      members: people.map(([n, loan], i) => ({ id: 'm' + (i + 1), name: n, code: 'M' + String(i + 1).padStart(2, '0'), openingSavings: 1200 + i * 300, openingLoan: loan, instalment: loan / 10 })),
    };
    const log: Entry[] = [];
    meetings.forEach((M, k) => {
      const add = (type: Entry['type'], member: string | null, values: Record<string, unknown>) =>
        log.push({ id: `${id}-${log.length}`, seq: log.length, meetingId: `${id}-${k}`, time: iso(today, M.back), type, member, values, alternatives: [], chosenText: '', mode: 'voice', corrects: null, prevHash: '', hash: '' });
      add('start', null, { date: iso(today, M.back) });
      people.forEach((_p, i) => add('attendance', 'm' + (i + 1), { status: M.absent?.includes(i) ? 'absent' : 'present' }));
      people.forEach(([, loan], i) => {
        if (M.absent?.includes(i)) return;
        const bal = replay(group, log).members['m' + (i + 1)].loanOutstanding;
        const skip = !!M.short?.includes(i);
        add('turn', 'm' + (i + 1), { savings: 100, principal: skip ? 0 : Math.min(bal, loan / 10), interest: Math.round(bal * 0.01), fine: 0, flags: [] });
      });
      if (!M.open) add('close', null, {});
    });
    return { id, group, log };
  };
  return [
    make('s1', 'Jyothi Mahila Sangham', [['Radha', 6000], ['Parvathi', 4000], ['Sunitha', 0], ['Yellamma', 8000], ['Nagamani', 0]], [{ back: 75 }, { back: 45, short: [0, 3] }, { back: 15, short: [0, 3] }]),
    make('s2', 'Annapurna Podupu Sangham', [['Swarupa', 0], ['Devi', 5000], ['Mangamma', 0], ['Latha', 3000]], [{ back: 112 }, { back: 82 }, { back: 52 }]),
    make('s3', 'Durga Swayam Sahayaka Sangham', [['Aruna', 2000], ['Roja', 0], ['Kamala', 4000], ['Vijaya', 0], ['Sarala', 0]], [{ back: 69 }, { back: 39 }, { back: 9 }]),
  ];
}
