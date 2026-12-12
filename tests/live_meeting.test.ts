import { beforeAll, describe, expect, it } from 'vitest';
import { seal } from '../src/chain';
import type { Entry, TurnValues } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { createLiveRun } from '../src/live/run';
import { understand } from '../src/live/understand';

type Language = 'te' | 'hi' | 'en';
interface Step {
  te: string;
  hi: string;
  en: string;
  present?: string[];
  absent?: string[];
  late?: string[];
  turns?: (TurnValues & { member: string; correction?: boolean })[];
  loan?: { member: string; amount: number; months: number; instalment: number; rate: number; purpose: Record<Language, string> };
  speech?: 'silent' | 'amount question' | 'loan question' | 'close question' | 'pending names' | 'none pending' | 'collected total' | 'member due';
  names?: string[];
  amount?: number;
  close?: boolean;
}

const steps: Step[] = [
  { te: "మేరీ అక్క వచ్చేసింది.", hi: "मैरी दीदी आ गई हैं।",
    en: "Mary's here, sister.", present: ["Mary"] },
  { te: "పద్మ, కవిత ఇద్దరూ వచ్చారు.", hi: "पद्मा और कविता दोनों आ गई हैं।",
    en: "Padma and Kavitha are both here.", present: ["Padma", "Kavitha"] },
  { te: "లక్ష్మి కూడా వచ్చింది.", hi: "लक्ष्मी भी आ गई।",
    en: "Lakshmi has come too.", present: ["Lakshmi"] },
  { te: "మా చిన్నోడికి ఇంకా 2 పళ్ళే వచ్చాయి.", hi: "मेरे छोटे वाले के अभी 2 ही दाँत निकले हैं।",
    en: "My little one has only got 2 teeth so far.", speech: "silent" },
  { te: "రమణమ్మ గారు వచ్చారు.", hi: "रमणम्मा जी आ गई हैं।",
    en: "Ramanamma is here.", present: ["Ramanamma"] },
  { te: "రాణి వచ్చింది.", hi: "रानी आ गई है।",
    en: "Rani has come.", present: ["Rani"] },
  { te: "భవాని తప్ప అందరూ వచ్చారు.", hi: "भवानी को छोड़कर सब आ गए हैं।",
    en: "Everyone came except Bhavani.", present: ["Saraswathi", "Venkayamma", "Sujatha", "Anjamma", "Fathima"], absent: ["Bhavani"] },
  { te: "కాదు, రాణి రాలేదు. నేను పొరబడ్డాను.", hi: "नहीं, रानी नहीं आई है, मुझे गलत लगा।",
    en: "No, Rani didn't come. I was mistaken.", absent: ["Rani"] },
  { te: "పొద్దున 6 గంటలకే వాన మొదలైంది.", hi: "सुबह 6 बजे ही बारिश शुरू हो गई।",
    en: "It started raining at 6 this morning.", speech: "silent" },
  { te: "లక్ష్మి ఈ నెలది మొత్తం కట్టింది.", hi: "लक्ष्मी ने इस महीने का सब दे दिया।",
    en: "Lakshmi paid everything she owes for this month.", turns: [{member: "Lakshmi", savings: 100, principal: 1000, interest: 70, fine: 0}] },
  { te: "అంజమ్మ పొదుపు 100 ఇచ్చింది.", hi: "अंजम्मा ने बस 100 बचत के दिए।",
    en: "Anjamma gave 100 for savings only.", turns: [{member: "Anjamma", savings: 100, principal: 0, interest: 0, fine: 0}] },
  { te: "మన ఊరి బస్సు ఈరోజు 20 నిమిషాలు ఆలస్యంగా వచ్చింది.", hi: "आज गाँव वाली बस 20 मिनट देर से आई।",
    en: "Our village bus was 20 minutes late today.", speech: "silent" },
  { te: "మేరీ వాయిదా 600, పొదుపు 100, వడ్డీ 60 ఇచ్చింది.", hi: "मैरी ने 600 किस्त के, 100 बचत के और 60 ब्याज के दिए।",
    en: "Mary gave 600 for the instalment, 100 savings and 60 interest.", turns: [{member: "Mary", savings: 100, principal: 600, interest: 60, fine: 0}] },
  { te: "పద్మ పొదుపు 100, వడ్డీ 50, వాయిదా 450 కట్టింది.", hi: "पद्मा ने 100 बचत के, 50 ब्याज के और 450 किस्त के दिए।",
    en: "Padma gave 100 for savings, 50 interest and 450 for the instalment.", turns: [{member: "Padma", savings: 100, principal: 450, interest: 50, fine: 0}] },
  { te: "కాదు, 500.", hi: "नहीं, 500।",
    en: "No, 500.", turns: [{member: "Padma", savings: 100, principal: 500, interest: 50, fine: 0, correction: true}] },
  { te: "సంతలో టమాటాలు కిలో 40 రూపాయలు అంటున్నారు.", hi: "हाट में टमाटर 40 रुपये किलो बोल रहे हैं।",
    en: "They're asking 40 rupees a kilo for tomatoes at the market.", speech: "silent" },
  { te: "సరస్వతి పొదుపు 900000 ఇచ్చింది.", hi: "सरस्वती ने बचत के 900000 दिए।",
    en: "Saraswathi gave 900000 for savings.", speech: "amount question" },
  { te: "కాదు, సరస్వతి పొదుపు 100.", hi: "नहीं, सरस्वती की बचत 100 है।",
    en: "No, Saraswathi's savings were 100.", turns: [{member: "Saraswathi", savings: 100, principal: 0, interest: 0, fine: 0}] },
  { te: "మా ఇంటి కోడి ఈరోజు 3 గుడ్లు పెట్టింది.", hi: "हमारी मुर्गी ने आज 3 अंडे दिए।",
    en: "Our hen laid 3 eggs today.", speech: "silent" },
  { te: "ఫాతిమా ఈ నెల మొత్తం చెల్లించింది.", hi: "फ़ातिमा ने इस महीने का पूरा दे दिया।",
    en: "Fathima paid everything for the month.", turns: [{member: "Fathima", savings: 100, principal: 200, interest: 20, fine: 0}] },
  { te: "సుజాత పొదుపు 100, వాయిదా 300 ఇచ్చింది, వెంకాయమ్మ పొదుపు 100 ఇచ్చింది.", hi: "सुजाता ने 100 बचत और 300 किस्त के दिए, वेंकायम्मा ने 100 बचत के दिए।",
    en: "Sujatha gave 100 savings and 300 instalment, and Venkayamma gave 100 savings.", turns: [{member: "Sujatha", savings: 100, principal: 300, interest: 0, fine: 0}, {member: "Venkayamma", savings: 100, principal: 0, interest: 0, fine: 0}] },
  { te: "ఈసారి బడికి పిల్లల్ని 8 గంటలకే రమ్మన్నారు.", hi: "इस बार बच्चों को स्कूल में 8 बजे ही बुलाया है।",
    en: "The school wants the children there at 8 this time.", speech: "silent" },
  { te: "కవిత తన లెక్క మొత్తం కట్టింది.", hi: "कविता ने अपना पूरा हिसाब दे दिया।",
    en: "Kavitha paid everything due.", turns: [{member: "Kavitha", savings: 100, principal: 800, interest: 80, fine: 0}] },
  { te: "పప్పులో ఇంకో 2 పచ్చిమిరపకాయలు వేయాలమ్మా.", hi: "दाल में 2 हरी मिर्च और डाल देना, बहन।",
    en: "Put 2 more green chillies in the dal, sister.", speech: "silent" },
  { te: "రమణమ్మ ఈ నెలది మొత్తం కట్టారు.", hi: "रमणम्मा ने इस महीने का सब दे दिया।",
    en: "Ramanamma paid everything this month.", turns: [{member: "Ramanamma", savings: 100, principal: 1000, interest: 100, fine: 0}] },
  { te: "చెరువు దాకా నడిస్తే 15 నిమిషాలు పడుతుంది.", hi: "तालाब तक पैदल जाओ तो 15 मिनट लगते हैं।",
    en: "It takes 15 minutes to walk to the pond.", speech: "silent" },
  { te: "అంజమ్మకు మేక కోసం 2000 రూపాయల అప్పు కావాలి, 5 నెలలకు.", hi: "अंजम्मा को बकरी के लिए 2000 रुपये का कर्ज चाहिए, 5 महीने के लिए।",
    en: "Anjamma needs a 2000 rupee loan for a goat, for 5 months.", speech: "loan question" },
  { te: "సరే, అంజమ్మకు అప్పు ఇవ్వండి.", hi: "ठीक है, अंजम्मा को कर्ज दे दो।",
    en: "Okay, give her the loan.", loan: {member: "Anjamma", amount: 2000, months: 5, purpose: {te: "మేక", hi: "बकरी", en: "goat"}, instalment: 400, rate: 0.01} },
  { te: "పక్క వీధిలో నిన్న 4 గంటలు కరెంటు లేదు.", hi: "बगल की गली में कल 4 घंटे बिजली नहीं थी।",
    en: "The next lane had no power for 4 hours yesterday.", speech: "silent" },
  { te: "భవాని ఇప్పుడే ఆలస్యంగా వచ్చింది.", hi: "भवानी अभी देर से आई है।",
    en: "Bhavani just came in late.", present: ["Bhavani"], late: ["Bhavani"] },
  { te: "ఇంకా ఎవరు కట్టలేదు?", hi: "अभी किसने नहीं दिया?",
    en: "Who is left to pay?", speech: "pending names", names: ["Bhavani"] },
  { te: "భవాని పొదుపు 100 ఇచ్చింది, అంతే.", hi: "भवानी ने सिर्फ 100 बचत के दिए।",
    en: "Bhavani gave 100 for savings, that's all.", turns: [{member: "Bhavani", savings: 100, principal: 0, interest: 0, fine: 0}] },
  { te: "ఈరోజు గాలికి 3 బట్టలు కింద పడ్డాయి.", hi: "आज हवा में 3 कपड़े नीचे गिर गए।",
    en: "The wind blew 3 clothes off the line today.", speech: "silent" },
  { te: "ఇప్పటివరకు ఎంత?", hi: "अब तक कितना जमा?",
    en: "How much have we collected so far?", speech: "collected total" },
  { te: "రోజూ ఉదయం పాలకు 32 రూపాయలు తీసుకుంటున్నారు.", hi: "सुबह के दूध के 32 रुपये लेते हैं।",
    en: "They're charging 32 rupees for the morning milk.", speech: "silent" },
  { te: "మేరీ అక్కకి ఈ నెల కట్టాల్సింది ఎంత?", hi: "मैरी दीदी को इस महीने कितना देना था?",
    en: "How much was due from Mary this month?", speech: "member due", names: ["Mary"], amount: 760 },
  { te: "మా పాప 7 ఏళ్ళకే సైకిలు నేర్చుకుంది.", hi: "मेरी बच्ची ने 7 साल में साइकिल सीख ली।",
    en: "My girl learned to ride a bicycle at 7.", speech: "silent" },
  { te: "కవిత ఇక్కడే ఉంది, నీళ్ళ దగ్గర కూర్చుంది.", hi: "कविता यहीं है, पानी के घड़े के पास बैठी है।",
    en: "Kavitha is here, sitting by the water pot." },
  { te: "శనివారం బియ్యం బస్తా 1200 రూపాయలు అన్నారు.", hi: "शनिवार को चावल की बोरी 1200 रुपये बता रहे थे।",
    en: "They wanted 1200 rupees for a sack of rice on Saturday.", speech: "silent" },
  { te: "ఇక్కడ ఉన్నవాళ్లలో ఇంకా ఎవరు కట్టలేదు?", hi: "जो यहाँ हैं, उनमें कौन बाकी है?",
    en: "Who is still left to pay among those here?", speech: "none pending" },
  { te: "మధ్యాహ్నం 2 గంటలకి మబ్బులు మళ్ళీ వస్తాయట.", hi: "कह रहे हैं दोपहर 2 बजे फिर बादल आएँगे।",
    en: "They say it'll cloud over again at 2 this afternoon.", speech: "silent" },
  { te: "రాణి ఈరోజు రాలేదు, అక్కా.", hi: "रानी आज नहीं आई, दीदी।",
    en: "Rani hasn't come today, sister." },
  { te: "నిన్న సంతకు వెళ్లి 5 అరటిపళ్ళు తెచ్చా.", hi: "कल हाट से 5 केले लाई थी।",
    en: "I brought back 5 bananas from the market yesterday.", speech: "silent" },
  { te: "సమావేశం ముగించండి.", hi: "अब मीटिंग बंद कर दें।",
    en: "Let's close the meeting now.", speech: "close question" },
  { te: "అవును.", hi: "हाँ।",
    en: "Yes.", close: true },
];

const totals = { present: 11, savings: 1100, principal: 4400, interest: 380, fines: 0, loansGiven: 2000, cash: 3880 };

for (const reader of [undefined, async () => null]) for (const lang of ['te', 'hi', 'en'] as const) describe(`meeting ${lang}${reader ? ' with null reading' : ''}`, () => {
  const group = { ...sampleGroup(), lang };
  const log: Entry[] = [];
  const results: { entries: Entry[]; spoken: string[]; closed: boolean; ask?: string }[] = [];

  beforeAll(async () => {
    expect(group.sample).toBe(true);
    expect(group.members).toHaveLength(12);
    log.push(await seal([], {
      id: 'start', time: '2026-12-12T10:00:00Z', meetingId: 'meeting', type: 'start', member: null,
      values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null,
    }));
    let spoken: string[] = [];
    const run = createLiveRun({
      reader, understand, onChange() {}, speak: text => spoken.push(text[lang]),
      getCtx: () => ({
        group, lang, log, append: async body => {
          const entry = await seal(log, { ...body, id: String(log.length), time: String(log.length) });
          log.push(entry);
          return entry;
        },
      }),
    });
    for (const [i, step] of steps.entries()) {
      const start = log.length;
      spoken = [];
      run.enqueue({ id: i + 1, alts: [step[lang]], via: 'browser', from: i * 2000, to: i * 2000 + 1000 });
      for (let j = 0; j < 100 && (run.view().thinking || run.view().reason === 'acts'); j++) {
        await new Promise(resolve => setTimeout(resolve, 1));
      }
      const view = run.view();
      expect(view.heardId).toBe(i + 1);
      expect(view.failed).toBe(false);
      expect(view.reason).not.toBe('acts');
      results.push({ entries: log.slice(start), spoken, closed: !!view.closed, ask: view.state.ask?.kind });
    }
    run.stop();
  });

  steps.forEach((step, i) => it(`${i + 1} ${step[lang]}`, () => {
    const { entries, spoken, closed, ask } = results[i];
    const expected = [];
    for (const status of ['present', 'absent'] as const) {
      for (const member of step[status] ?? []) {
        expected.push({ type: 'attendance', member, status, event: step.late?.includes(member) ? 'late' : undefined });
      }
    }
    for (const turn of step.turns ?? []) expected.push({ type: 'turn', correction: false, ...turn });
    if (step.loan) expected.push({ type: 'loan', ...step.loan, decision: 'given', purpose: step.loan.purpose[lang] });
    if (step.close) expected.push({ type: 'close', totals });

    const actual = entries.map(entry => {
      expect(entry).toMatchObject({ mode: 'voice', meetingId: 'meeting', chosenText: step.close ? '' : step[lang] });
      const member = group.members.find(m => m.id === entry.member)?.name;
      const { type, values: v } = entry;
      if (type === 'attendance') return { type, member, status: v.status, event: v.event };
      if (type === 'turn') {
        const prev = log.slice(0, log.indexOf(entry)).reverse().find(e => e.member === entry.member && e.type === 'turn');
        expect(entry.corrects).toBe(prev?.id ?? null);
        return { type, member, savings: v.savings, principal: v.principal, interest: v.interest, fine: v.fine, correction: !!entry.corrects };
      }
      if (type === 'loan') return { type, member, amount: v.amount, months: v.months, purpose: v.purpose,
        rate: v.rate, instalment: v.instalment, decision: v.decision };
      return { type, totals: v.totals };
    });
    expect(actual).toHaveLength(expected.length);
    expect(actual).toEqual(expect.arrayContaining(expected));
    expect(closed).toBe(!!step.close);

    const reply = spoken.join(' ').replaceAll(',', '');
    const names = group.members.map(m => m.name).filter(name => reply.includes(name));
    if (step.speech?.endsWith('question')) {
      expect(spoken).toHaveLength(1);
      expect(reply).toContain('?');
      expect(ask).toBe(step.speech.split(' ')[0]);
    } else expect(ask).toBeUndefined();
    switch (step.speech) {
      case 'silent': expect(spoken).toEqual([]); break;
      case 'amount question': expect(names).toEqual(['Saraswathi']); expect(reply).toMatch(/\b900000\b/); break;
      case 'loan question': expect(names).toEqual(['Anjamma']); expect(reply).toMatch(/\b2000\b/); expect(reply).toMatch(/\b5\b/); break;
      case 'close question': expect(reply).toMatch(/clos|end|finish|ముగి|बंद|खत्म|समाप्त/i); break;
      case 'pending names': expect(names).toEqual(step.names); break;
      case 'none pending': expect(reply).toMatch(/no one|nobody|none|ఎవరూ మిగలలేదు|कोई बाकी नहीं/i); break;
      case 'collected total': expect(reply).toMatch(/\b5880\b/); break;
      case 'member due': expect(names).toEqual(step.names); expect(reply).toContain(String(step.amount)); break;
    }
  }));
});
