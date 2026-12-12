// What a visitor or a member may say without a script, in order, in one meeting.
// '-' saves nothing, 'ask' asks and saves nothing, 'reply' answers and saves nothing.
// Amounts are savings/instalment/interest/fine; '+' lists who is marked present and '!' who is marked absent.
// The third column is what the reader makes of the last line, right or wrong.
import { PLAY_SCRIPTS } from '../src/app/play';
import { describe, expect, test } from 'vitest';
import { seal } from '../src/chain';
import type { Entry } from '../src/ledger';
import { createLiveRun } from '../src/live/run';
import type { ReadPayment, Reader, Reading } from '../src/live/types';
import { sampleGroup } from '../src/sample';

type Lang = 'en' | 'hi' | 'te';
type Row = [lines: string[], want: string, reading?: Reading];
const pay = (...payments: ReadPayment[]): Reading => ({ kind: 'payment', payments });

const ROLL: Record<Lang, Row[]> = {
  en: [
    [['Everyone besides Rani is here'], '!Rani'],
    [['All but Rani and Mary have come'], '!Rani,Mary'],
    [['Everybody has come except Rani and Fathima.'], '!Rani,Fathima'],
    [['All are here, only Mary is absent.'], '!Mary'],
    [['Padma and Kavitha are here, Rani is not here.'], '+Padma,Kavitha !Rani'],
    [['Everyone is here but not Sujatha.', 'Sujatha just came in.'], '!'],
    [['Nobody has come yet.'], '-'],
  ],
  hi: [
    [['रानी देर से आएगी।'], '-'],
    [['रानी और फातिमा को छोड़कर सब आए हैं।'], '!Rani,Fathima'],
    [['सब आ गए, सिर्फ मैरी नहीं आई।'], '!Mary'],
    [['पद्मा और कविता आई हैं, रानी नहीं आई।'], '+Padma,Kavitha !Rani'],
    [['सुजाता के अलावा सब हैं।'], '!Sujatha'],
    [['सुजाता को छोड़कर सब हाज़िर हैं।', 'सुजाता अभी आई।'], '!'],
  ],
  te: [
    [['రాణి, ఫాతిమా తప్ప అందరూ వచ్చారు.'], '!Rani,Fathima'],
    [['అందరూ వచ్చారు, మేరీ మాత్రం రాలేదు.'], '!Mary'],
    [['పద్మ, కవిత వచ్చారు, రాణి రాలేదు.'], '+Padma,Kavitha !Rani'],
    [['సుజాత తప్ప అందరూ ఉన్నారు.', 'సుజాత ఇప్పుడే వచ్చింది.'], '!'],
    [['Rani తప్ప అందరూ present.'], '!Rani'],
  ],
};

const SAID: Record<Lang, Row[]> = {
  en: [
    [['Padma savings 100.', 'Interest is 12 percent.'], 'Padma 100/0/0/0'],
    [['Padma savings 100.', "That's wrong"], 'ask'],
    [['Padma savings 100.', 'No, I said Rani'], 'Rani 100/0/0/0'],
    [['Padma savings 100.', 'It was Rani, not Padma'], 'Rani 100/0/0/0'],
    [['Padma savings 100.', 'I meant 90'], 'Padma 90/0/0/0'],
    [['Padma savings 100.', 'Say 200 instead'], 'Padma 200/0/0/0'],
    [['Padma savings 100.', 'Rani the same'], 'Padma 100/0/0/0'],
    [['Padma savings 50', 'Everyone else not paid'], 'Padma 50/0/0/0', { kind: 'left' }],
    [['Padma savings 50', 'Everyone else paid, right?'], 'Padma 50/0/0/0', { kind: 'left' }],
    [['Padma savings 50', 'Who else has to pay?'], 'Padma 50/0/0/0', { kind: 'left' }],
    [['Padma savings 50', 'If everyone else paid in full we can go'], 'Padma 50/0/0/0'],
    [['Padma savings 50', 'Everyone else paid for the tea'], 'Padma 50/0/0/0'],
    [['Padma savings 50', 'no, she paid everything'], 'Padma 100/500/50/0'],
    [['Ramanamma paid as due'], 'Ramanamma 100/1000/100/0', { kind: 'due', member: 'Ramanamma' }],
    [['Ramanamma has not paid as due'], '-'],
    [['That is all Rani gave today'], '-'],
    [['Lakshmi gave two hundred savings and five hundred towards her loan'], 'Lakshmi 200/500/0/0', { kind: 'loan', loan: { member: 'Lakshmi', amount: 500, months: null, purpose: '' } }],
    [['Lakshmi savings 200 loan 500'], 'Lakshmi 200/500/0/0'],
    [['Lakshmi wants a loan of 500'], 'reply'],
    [['Lakshmi savings 100, she wants loan 5000'], 'reply'],
    [['Rani savings 100', 'actually Rani only gave fifty'], 'Rani 50/0/0/0', pay({ member: 'Rani', unlabelled: 50 })],
    [['Rani savings 100', 'actually Rani wants 50'], 'Rani 100/0/0/0'],
    [['Lakshmi savings 100, instalment 1000, interest 70', 'actually Lakshmi only gave 600'], 'Lakshmi 100/1000/70/0'],
    [['Lakshmi savings 100, instalment 1000, interest 70', 'actually Lakshmi only gave 600', 'instalment'], 'Lakshmi 100/600/70/0'],
    [['Rani 250', 'What is the interest rate?', 'savings'], 'Rani 250/0/0/0'],
    [['Rani 250', 'What is the interest'], 'ask'],
    [['Rani 250', 'Who has not paid?', 'savings'], 'Rani 250/0/0/0'],
    [['Anjamma wants a loan of 2000', 'What is the interest rate?', '10 months', 'yes'], 'Anjamma loan 2000/10'],
    [['close the meeting', 'who has the biggest loan', 'yes'], 'closed'],
    [['we are done for today'], 'ask'],
    [['that is all for today'], 'ask'],
    [['We are not done for today'], '-'],
    [['Padma paid 1,000 savings.'], 'ask', pay({ member: 'Padma', savings: 1000 })],
    [['Lakshmi has paid her 100 savings, 1,000 instalment and 70 interest.'], 'Lakshmi 100/1000/70/0', pay({ member: 'Lakshmi', savings: 100, instalment: 1000, interest: 70 })],
    [['Rani gave 100 for savings, Mary gave 100 for savings and Padma 50 for interest.'], 'Rani 100/0/0/0;Mary 100/0/0/0;Padma 0/0/50/0'],
    [['Rani paid 100 savings and 40 interest, Mary paid 60 interest.'], 'Rani 100/0/40/0;Mary 0/0/60/0'],
    [['Mary paid 80, sorry, 100 savings.'], 'ask'],
    [['Rani savings 100, no no, Mary savings 100.'], 'ask', pay({ member: 'Mary', savings: 100 })],
    [['Padma savings 100.', 'No, that was Rani.'], 'Rani 100/0/0/0'],
    [['Padma savings 100.', 'Make it 90.'], 'Padma 90/0/0/0'],
    [['Padma savings 100.', 'Change that to 90.'], 'Padma 90/0/0/0'],
    [['Padma savings 100.', 'Actually it was 90, not 100.'], 'Padma 90/0/0/0'],
    [['Padma savings 100.', 'Sorry, cancel that.'], 'ask'],
    [['Padma savings 100.', 'Undo the last one.'], 'ask'],
    [['How much does Rani still owe?'], 'reply', { kind: 'due', member: 'Rani' }],
    [['Who has not paid yet?'], 'reply', { kind: 'left' }],
    [['How much have we collected so far?'], 'reply', { kind: 'collected' }],
    [['What is the balance of Padma?'], 'reply'],
    [['Anjamma needs a loan of 5,000 for 10 months.'], 'ask'],
    [['Anjamma needs a loan of 5,000 for 10 months.', 'Yes, go ahead.'], 'Anjamma loan 5000/10'],
    [['Anjamma needs a loan of 5,000 for 10 months.', 'No, not now.'], '-'],
    [['If Padma pays 100, what happens?'], '-', pay({ member: 'Padma', unlabelled: 100 })],
    [['If Padma pays 100 savings today, she is done.'], '-', pay({ member: 'Padma', savings: 100 })],
    [['Suppose Rani gives 100 savings.'], '-', pay({ member: 'Rani', savings: 100 })],
    [['Rani should pay 100 savings.'], '-', pay({ member: 'Rani', savings: 100 })],
    [['Rani has to pay 400 instalment.'], '-', pay({ member: 'Rani', instalment: 400 })],
    [['Rani paid 100 savings last month.'], '-', pay({ member: 'Rani', savings: 100 })],
    [['Padma did not pay 100 savings.'], '-', pay({ member: 'Padma', savings: 100 })],
    [['Padma has not paid her 100 savings yet.'], '-', pay({ member: 'Padma', savings: 100 })],
    [['Rani paid 100 savings for Mary.'], 'ask', pay({ member: 'Rani', savings: 100 })],
    [['Rani paid 100 savings on behalf of Mary.'], 'ask', pay({ member: 'Mary', savings: 100 })],
    [['Padma paid 10 crore savings.'], 'ask'],
    [['Geetha paid 100 savings.'], 'reply'],
    [['Padma savings 100.', 'Geetha paid 50 interest.'], 'Padma 100/0/0/0'],
    [['Please bring two chairs for the visitors.'], '-'],
    [['The bus ticket cost me 40 rupees.'], '-'],
    [['Can you close the meeting now?'], 'ask', { kind: 'close' }],
    [['Close the meeting.', 'No, wait, Rani is still paying.'], '-'],
    [['Close the meeting.', 'Yes.'], 'closed'],
    [['Do not close the meeting yet.'], '-', { kind: 'close' }],
    [['Rani wants to pay 100 savings next week.'], '-'],
    [['Rani refused to pay 100 savings.'], '-', pay({ member: 'Rani', savings: 100 })],
    [['Padma paid half of her 100 savings.'], 'ask', pay({ member: 'Padma', savings: 100 })],
    [['Padma paid everything, Rani paid only 100 savings.'], 'Padma 100/500/50/0;Rani 100/0/0/0'],
  ],
  hi: [
    [['अंजम्मा को दो हज़ार का कर्ज दो'], 'ask'],
    [['अंजम्मा को 2,000 का लोन दे दो।', 'दस महीने', 'हाँ'], 'Anjamma loan 2000/10'],
    [['लक्ष्मी को दो हज़ार का कर्ज'], 'reply'],
    [['पद्मा को सौ दे दो'], '-', pay({ member: 'Padma', savings: 100 })],
    [['पद्मा बचत 50', 'बाकी सबने नहीं दिया'], 'Padma 50/0/0/0', { kind: 'left' }],
    [['पद्मा बचत 50', 'क्या बाकी सबने दिया?'], 'Padma 50/0/0/0', { kind: 'left' }],
    [['पद्मा बचत 50', 'पूरा नहीं दिया'], 'Padma 50/0/0/0'],
    [['पद्मा बचत 50', 'बाकी सबने आधा दिया'], 'Padma 50/0/0/0'],
    [['लक्ष्मी ने दो सौ बचत और पाँच सौ कर्ज के दिए'], 'Lakshmi 200/500/0/0'],
    [['लक्ष्मी बचत 200 कर्ज 500'], 'Lakshmi 200/500/0/0'],
    [['लक्ष्मी ने बचत 100 दी, कर्ज 5000 चाहिए'], 'reply'],
    [['रानी बचत 100', 'असल में रानी ने सिर्फ पचास दिए'], 'Rani 50/0/0/0'],
    [['रानी 250', 'ब्याज दर क्या है', 'बचत'], 'Rani 250/0/0/0'],
    [['आज के लिए बस इतना ही'], 'ask'],
    [['आज का काम हो गया'], 'ask'],
    [['रानी ने आज बस इतना ही दिया'], '-'],
    [['पद्मा ने 1,000 रुपये बचत दी।'], 'ask', pay({ member: 'Padma', savings: 1000 })],
    [['लक्ष्मी ने 100 बचत, 1,000 किस्त और 70 ब्याज दिया।'], 'Lakshmi 100/1000/70/0'],
    [['Lakshmi ने सौ रुपये बचत और सत्तर रुपये ब्याज जमा किया।'], 'Lakshmi 100/0/70/0'],
    [['रानी ने सौ बचत दी, मैरी ने सौ बचत दी और पद्मा ने पचास ब्याज दिया।'], 'Rani 100/0/0/0;Mary 100/0/0/0;Padma 0/0/50/0'],
    [['मैरी ने अस्सी, नहीं नहीं, सौ बचत दी।'], 'Mary 100/0/0/0'],
    [['रानी बचत सौ, नहीं, मैरी बचत सौ।'], 'ask', pay({ member: 'Mary', savings: 100 })],
    [['पद्मा बचत 100।', 'नहीं, वो रानी थी।'], 'Rani 100/0/0/0'],
    [['पद्मा बचत 100।', 'नहीं, 90 कर दो।'], 'Padma 90/0/0/0'],
    [['पद्मा बचत 100।', 'उसे 90 कर दो।'], 'Padma 90/0/0/0'],
    [['पद्मा बचत 100।', 'गलत है, हटाओ।'], 'ask'],
    [['रानी को और कितना देना है?'], 'reply', { kind: 'due', member: 'Rani' }],
    [['किसने अभी तक पैसे नहीं दिए?'], 'reply', { kind: 'left' }],
    [['अब तक कुल कितना जमा हुआ?'], 'reply', { kind: 'collected' }],
    [['पद्मा का बैलेंस कितना है?'], 'reply'],
    [['अंजम्मा को 5,000 का लोन चाहिए, 10 महीने के लिए।'], 'ask'],
    [['अंजम्मा को 5,000 का लोन चाहिए, 10 महीने के लिए।', 'हाँ, दे दो।'], 'Anjamma loan 5000/10'],
    [['अंजम्मा को 5,000 का लोन चाहिए, 10 महीने के लिए।', 'नहीं, अभी नहीं।'], '-'],
    [['अगर पद्मा 100 बचत देती है तो क्या होगा?'], '-', pay({ member: 'Padma', savings: 100 })],
    [['अगर पद्मा ने 100 बचत दी तो ठीक है।'], '-', pay({ member: 'Padma', savings: 100 })],
    [['रानी को 100 बचत देनी है।'], '-', pay({ member: 'Rani', savings: 100 })],
    [['रानी ने पिछले महीने 100 बचत दी थी।'], '-', pay({ member: 'Rani', savings: 100 })],
    [['पद्मा ने 100 बचत नहीं दी।'], '-', pay({ member: 'Padma', savings: 100 })],
    [['पद्मा ने अभी तक बचत नहीं दी है।'], '-'],
    [['रानी ने मैरी के लिए 100 बचत दी।'], 'ask', pay({ member: 'Rani', savings: 100 })],
    [['रानी ने मैरी की तरफ से 100 बचत दी।'], 'ask', pay({ member: 'Mary', savings: 100 })],
    [['पद्मा ने दस करोड़ बचत दी।'], 'ask'],
    [['गीता ने सौ बचत दी।'], 'reply'],
    [['दो कुर्सियाँ ले आओ।'], '-'],
    [['पंखा चला दो, बहुत गर्मी है।'], '-'],
    [['मीटिंग बंद करो।', 'नहीं, रुको, रानी दे रही है।'], '-'],
    [['मीटिंग बंद करो।', 'हाँ।'], 'closed'],
    [['मीटिंग अभी बंद मत करो।'], '-', { kind: 'close' }],
    [['रानी अगले हफ्ते 100 बचत देगी।'], '-', pay({ member: 'Rani', savings: 100 })],
    [['रानी 100 बचत देगी।'], 'ask', pay({ member: 'Rani', savings: 100 })],
    [['Rani ने savings 100 और interest 40 दिया।'], 'Rani 100/0/40/0'],
    [['पद्मा ने सब दे दिया।'], 'Padma 100/500/50/0'],
  ],
  te: [
    [['పద్మకు వంద రూపాయలు ఇచ్చారు'], '-', pay({ member: 'Padma', savings: 100 })],
    [['పద్మ పొదుపు 50', 'మిగతా వాళ్ళు కట్టారా?'], 'Padma 50/0/0/0', { kind: 'left' }],
    [['పద్మ పొదుపు 50', 'మిగతా అందరూ కట్టలేదు'], 'Padma 50/0/0/0', { kind: 'left' }],
    [['పద్మ పొదుపు 50', 'మిగతా అందరూ వంద పొదుపు కట్టారా'], 'Padma 50/0/0/0'],
    [['సరస్వతి, భవాని చెరొక వంద పొదుపు'], 'Bhavani 100/0/0/0;Saraswathi 100/0/0/0'],
    [['సరస్వతి, భవాని చెరో వంద'], 'Bhavani 100/0/0/0;Saraswathi 100/0/0/0'],
    [['లక్ష్మి రెండు వందలు పొదుపు, ఐదు వందలు అప్పు కట్టింది'], 'Lakshmi 200/500/0/0'],
    [['లక్ష్మి పొదుపు 200 అప్పు 500'], 'Lakshmi 200/500/0/0'],
    [['రాణి పొదుపు 100', 'నిజానికి రాణి యాభై మాత్రమే ఇచ్చింది'], 'Rani 50/0/0/0'],
    [['రాణి 250', 'వడ్డీ రేటు ఎంత', 'పొదుపు'], 'Rani 250/0/0/0'],
    [['ఈ రోజుకి అంతే'], 'ask'],
    [['ఈ రోజు పని అయిపోయింది'], 'ask'],
    [['పద్మ 1,000 పొదుపు కట్టింది.'], 'ask', pay({ member: 'Padma', savings: 1000 })],
    [['లక్ష్మి 100 పొదుపు, 1,000 వాయిదా, 70 వడ్డీ కట్టింది.'], 'Lakshmi 100/1000/70/0'],
    [['Lakshmi వంద పొదుపు, డెబ్బై వడ్డీ ఇచ్చింది.'], 'Lakshmi 100/0/70/0'],
    [['రాణి వంద పొదుపు కట్టింది, మేరీ వంద పొదుపు కట్టింది, పద్మ యాభై వడ్డీ కట్టింది.'], 'Rani 100/0/0/0;Mary 100/0/0/0;Padma 0/0/50/0'],
    [['మేరీ ఎనభై, కాదు కాదు, వంద పొదుపు కట్టింది.'], 'Mary 100/0/0/0'],
    [['రాణి పొదుపు వంద, కాదు, మేరీ పొదుపు వంద.'], 'ask', pay({ member: 'Mary', savings: 100 })],
    [['పద్మ పొదుపు 100.', 'కాదు, అది రాణి.'], 'Rani 100/0/0/0'],
    [['పద్మ పొదుపు 100.', 'కాదు, 90 చేయండి.'], 'Padma 90/0/0/0'],
    [['పద్మ పొదుపు 100.', 'దాన్ని 90 చేయండి.'], 'Padma 90/0/0/0'],
    [['పద్మ పొదుపు 100.', 'తప్పు, తీసెయ్యండి.'], 'ask'],
    [['రాణి ఇంకా ఎంత కట్టాలి?'], 'reply', { kind: 'due', member: 'Rani' }],
    [['ఇంకా ఎవరు డబ్బు కట్టలేదు?'], 'reply', { kind: 'left' }],
    [['ఇప్పటివరకు మొత్తం ఎంత వసూలైంది?'], 'reply', { kind: 'collected' }],
    [['పద్మ బ్యాలెన్స్ ఎంత?'], 'reply'],
    [['అంజమ్మకు 5,000 అప్పు కావాలి, 10 నెలలు.'], 'ask'],
    [['అంజమ్మకు 5,000 అప్పు కావాలి, 10 నెలలు.', 'అవును.'], 'Anjamma loan 5000/10'],
    [['అంజమ్మకు 5,000 అప్పు కావాలి, 10 నెలలు.', 'వద్దు, ఇప్పుడు కాదు.'], '-'],
    [['పద్మ 100 పొదుపు కడితే ఏమవుతుంది?'], '-', pay({ member: 'Padma', savings: 100 })],
    [['ఒకవేళ పద్మ 100 పొదుపు కట్టింది అనుకుందాం.'], '-', pay({ member: 'Padma', savings: 100 })],
    [['రాణి 100 పొదుపు కట్టాలి.'], '-', pay({ member: 'Rani', savings: 100 })],
    [['రాణి పోయిన నెల 100 పొదుపు కట్టింది.'], '-', pay({ member: 'Rani', savings: 100 })],
    [['పద్మ 100 పొదుపు కట్టలేదు.'], '-', pay({ member: 'Padma', savings: 100 })],
    [['పద్మ పొదుపు ఇంకా ఇవ్వలేదు.'], '-'],
    [['మేరీ కోసం రాణి 100 పొదుపు కట్టింది.'], 'ask', pay({ member: 'Rani', savings: 100 })],
    [['మేరీ తరపున రాణి 100 పొదుపు కట్టింది.'], 'ask', pay({ member: 'Mary', savings: 100 })],
    [['పద్మ పది కోట్లు పొదుపు కట్టింది.'], 'ask'],
    [['గీత వంద పొదుపు కట్టింది.'], 'reply'],
    [['రెండు కుర్చీలు తీసుకురండి.'], '-'],
    [['ఫ్యాన్ వేయండి, చాలా వేడిగా ఉంది.'], '-'],
    [['మీటింగ్ ముగించు.', 'వద్దు, ఆగండి, రాణి కడుతోంది.'], '-'],
    [['మీటింగ్ ముగించు.', 'అవును.'], 'closed'],
    [['మీటింగ్ ఇప్పుడే ముగించవద్దు.'], '-', { kind: 'close' }],
    [['రాణి వచ్చే వారం 100 పొదుపు కడుతుంది.'], '-', pay({ member: 'Rani', savings: 100 })],
    [['రాణి 100 పొదుపు కడుతుంది.'], 'ask', pay({ member: 'Rani', savings: 100 })],
    [['Rani savings వంద, interest నలభై.'], 'Rani 100/0/40/0'],
    [['పద్మ మొత్తం కట్టేసింది.'], 'Padma 100/500/50/0'],
  ],
};

async function book(lang: Lang, lines: string[], reader?: Reader) {
  const group = { ...sampleGroup(), lang };
  const log: Entry[] = [await seal([], { id: 'start', time: '0', meetingId: 'm', type: 'start', member: null, values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null })];
  let said = '';
  const run = createLiveRun({
    reader, onChange() {}, speak(t) { said = t[lang]; },
    getCtx: () => ({ group, log, lang, append: async (b) => { const e = await seal(log, { ...b, id: String(log.length), time: String(log.length) }); log.push(e); return e; } }),
  });
  for (const [n, text] of lines.entries()) {
    said = '';
    run.enqueue({ id: n + 1, alts: [text], via: 'server', from: n * 1000, to: n * 1000 + 800 });
    for (let i = 0; i < 400 && (i < 3 || run.view().thinking || run.view().reason === 'acts'); i++) await new Promise(r => setTimeout(r, 5));
  }
  const { state, closed } = run.view();
  const { turns, attendance, loans } = state.meeting;
  const marked = (status: string) => group.members.filter(m => attendance[m.id] === status).map(m => m.name);
  const saved = group.members.flatMap(m => {
    const v = turns[m.id]?.values as Record<string, number> | undefined;
    const loan = loans.find(l => l.member === m.id);
    return [
      ...(v && v.savings + v.principal + v.interest + v.fine ? [`${m.name} ${v.savings}/${v.principal}/${v.interest}/${v.fine}`] : []),
      ...(loan ? [`${m.name} loan ${loan.values.amount}/${loan.values.months}`] : []),
    ];
  });
  if (closed) saved.push('closed');
  return { saved: saved.sort(), asked: !!state.ask, said, here: marked('present'), away: marked('absent') };
}

const readers = (lines: string[], reading?: Reading): [string, Reader | undefined][] => [
  ['rules', undefined],
  ['no answer', () => Promise.resolve(null)],
  ...(reading ? [['reading', h => Promise.resolve(h.id === lines.length ? reading : null)] as [string, Reader]] : []),
];

for (const lang of ['en', 'hi', 'te'] as const) describe('unscripted ' + lang, () => {
  for (const [lines, want, reading] of ROLL[lang]) for (const [how, reader] of readers(lines, reading)) {
    test(`${how}: ${lines.join(' | ')}`, async () => {
      const got = await book(lang, lines, reader);
      expect(got.saved).toEqual([]);
      if (want === '-') return expect(got.here).toEqual([]);
      const away = want.split('!')[1].split(',').filter(Boolean);
      const here = want.startsWith('+') ? want.slice(1).split(' ')[0].split(',') : sampleGroup().members.map(m => m.name).filter(n => !away.includes(n));
      expect([got.here.sort(), got.away.sort()]).toEqual([here.sort(), away.sort()]);
    });
  }
  for (const [lines, want, reading] of SAID[lang]) for (const [how, reader] of readers(['', ...lines], reading)) {
    test(`${how}: ${lines.join(' | ')}`, async () => {
      const got = await book(lang, ['Everyone is present', ...lines], reader);
      expect(got.saved).toEqual(['-', 'ask', 'reply'].includes(want) ? [] : want.split(';').sort());
      if (want === 'ask') expect(got.asked).toBe(true);
      if (want === 'reply') expect([got.asked, got.said !== '']).toEqual([false, true]);
    });
  }
});

// The rest of the room pays after a few members already have: those here with no turn yet, and nobody else.
const DUES: Record<string, string> = {
  Saraswathi: '100/0/0/0', Lakshmi: '100/1000/70/0', Padma: '100/500/50/0', Ramanamma: '100/1000/100/0', Venkayamma: '100/0/0/0', Kavitha: '100/800/80/0',
  Rani: '100/400/40/0', Sujatha: '100/300/30/0', Anjamma: '100/0/0/0', Mary: '100/600/60/0', Fathima: '100/200/20/0', Bhavani: '100/0/0/0',
};
const REST: [lang: Lang, first: string[], last: string, each?: string, skip?: string[]][] = [
  ['en', ['Everyone except Mary is here', 'Padma savings 50', 'Lakshmi savings 60'], 'Everyone else paid in full'],
  ['en', ['Everyone except Mary is here', 'Padma savings 50', 'Lakshmi savings 60'], 'All others paid'],
  ['en', ['Everyone except Mary is here', 'Padma savings 50', 'Lakshmi savings 60'], 'The rest paid as due'],
  ['en', ['Everyone except Mary is here', 'Padma savings 50', 'Lakshmi savings 60'], 'Everyone else 100 savings', '100/0/0/0'],
  ['en', ['Everyone except Mary is here', 'Padma savings 50', 'Lakshmi savings 60'], 'Everyone else except Rani paid in full', undefined, ['Rani']],
  ['en', ['Everyone except Mary is here', 'Padma savings 50', 'Lakshmi savings 60', 'Rani savings 100', 'undo that'], 'Everyone else paid in full'],
  ['hi', ['मैरी को छोड़कर सब आए हैं', 'पद्मा बचत 50', 'लक्ष्मी बचत 60'], 'बाकी सबने पूरा दिया'],
  ['hi', ['मैरी को छोड़कर सब आए हैं', 'पद्मा बचत 50', 'लक्ष्मी बचत 60'], 'बाकी सबने सौ बचत दी', '100/0/0/0'],
  ['te', ['మేరీ తప్ప అందరూ వచ్చారు', 'పద్మ పొదుపు 50', 'లక్ష్మి పొదుపు 60'], 'మిగతా అందరూ పూర్తిగా కట్టారు'],
  ['te', ['మేరీ తప్ప అందరూ వచ్చారు', 'పద్మ పొదుపు 50', 'లక్ష్మి పొదుపు 60'], 'మిగతా అందరూ వంద పొదుపు', '100/0/0/0'],
];
describe('the rest of the members pay together', () => {
  for (const [lang, first, last, each, skip = []] of REST) for (const [how, reader] of readers([...first, last], { kind: 'left' })) {
    test(`${how}: ${last} (${first.length})`, async () => {
      const got = await book(lang, [...first, last], reader);
      const want = Object.entries(DUES).filter(([n]) => !['Mary', ...skip].includes(n))
        .map(([n, due]) => `${n} ${n === 'Padma' ? '50/0/0/0' : n === 'Lakshmi' ? '60/0/0/0' : each ?? due}`);
      expect(got.saved).toEqual(want.sort());
      expect(got.away).toEqual(['Mary']);
    });
  }
});

const HEARD: [lang: Lang, lines: string[], said: string][] = [
  ['en', ['Lakshmi savings 150, instalment 500, interest 70'], 'Lakshmi paid ₹720. Instalment ₹500 short'],
  ['hi', ['लक्ष्मी बचत 150, किस्त 500, ब्याज 70'], 'Lakshmi का भुगतान ₹720. किस्त ₹500 कम'],
  ['te', ['లక్ష్మి పొదుపు 150, వాయిదా 500, వడ్డీ 70'], 'Lakshmi చెల్లింపు ₹720. వాయిదా ₹500 తక్కువ'],
  ['en', ['Lakshmi savings 100, instalment 1000, interest 70'], 'Lakshmi paid ₹1,170'],
  ['en', ['Mary left early'], 'Mary left. 11 present'],
  ['hi', ['मैरी जल्दी चली गई'], 'Mary चली गईं. 11 हाज़िर'],
  ['te', ['మేరీ ముందే వెళ్ళిపోయింది'], 'Mary వెళ్ళారు. హాజరు 11'],
  ['en', ['Padma savings 50', 'what is the cash in hand'], 'Cash in the box: ₹50'],
  ['en', ['Padma savings 50', 'how much money do we have now'], 'Cash in the box: ₹50'],
  ['hi', ['पद्मा बचत 50', 'अभी हाथ में कितना पैसा है'], 'पेटी में नकद: ₹50'],
  ['te', ['పద్మ పొదుపు 50', 'చేతిలో ఎంత డబ్బు ఉంది'], 'పెట్టెలో నగదు: ₹50'],
  ['en', ['who has the biggest loan'], 'Biggest loan: Ramanamma, ₹10,000'],
  ['hi', ['सबसे बड़ा कर्ज किसका है'], 'सबसे बड़ा कर्ज़: Ramanamma, ₹10,000'],
  ['te', ['ఎవరికి ఎక్కువ అప్పు ఉంది'], 'ఎక్కువ అప్పు: Ramanamma, ₹10,000'],
  ['en', ['what is the interest rate'], 'Interest is 1% a month'],
  ['hi', ['ब्याज दर क्या है'], 'ब्याज महीने का 1%'],
  ['te', ['వడ్డీ రేటు ఎంత'], 'వడ్డీ నెలకు 1%'],
  ['en', ['Saraswathi savings 100', 'undo that', 'close the meeting'], 'Close? Saraswathi, Lakshmi, Padma, 9 more not paid'],
  ['en', ['Padma savings 50', 'Who else has to pay?'], 'Left: Saraswathi, Lakshmi, Ramanamma and 8 more'],
];
describe('what is said back', () => {
  for (const [lang, lines, said] of HEARD) test(lines.join(' | '), async () => {
    expect((await book(lang, ['Everyone is present', ...lines])).said).toBe(said);
  });
});

describe('the sample meeting books everyone who is here', () => {
  for (const lang of ['en', 'hi', 'te'] as const) test(lang, async () => {
    const got = await book(lang, PLAY_SCRIPTS[lang].slice(1).map(x => x.say));
    const paid = { ...DUES, Anjamma: '150/0/0/0', Padma: '50/500/50/0' };
    const want = Object.entries(paid).filter(([n]) => !['Rani', 'Mary'].includes(n)).map(([n, v]) => `${n} ${v}`);
    expect(got.saved).toEqual([...want, 'Venkayamma loan 10000/10', 'closed'].sort());
    expect(got.away.sort()).toEqual(['Mary', 'Rani']);
  });
});
