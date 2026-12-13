import { useEffect, useMemo, useRef, useState } from 'react';
import { es } from '../app/endStrings';
import type { Ear, EarState, LiveState } from '../live/types';
import { createLiveRun, type LiveRunView, type LiveRunner } from '../live/run';
import { readSentence } from '../live/reader';
import { pickText } from '../lang';
import { optionsFor } from '../live/options';
import { loanWalk } from '../reports/loans';
import { cashView, expectedFor, owedOf, type Entry, type Expected, type Lang, type Totals, withoutTodayLoans } from '../ledger';
import { inr, t } from '../i18n';
import type { Ctx, Screen } from '../app/ctx';
import type { Texts } from '../lang';
import type { NavAct } from '../app/voiceNav';
import { Icon } from '../app/icons';
import { resumeAt } from '../app/back';
import { receiptCode } from '../reports/receipts';
import { HOW } from '../live/proof';
import { nextPayer } from '../live/understand';
import { line } from '../live/words';
import ProofPanel, { STEPS } from '../live/ProofPanel';
import '../live/live.css';

type CopyKey = 'listening' | 'hearing' | 'thinking' | 'reconnecting' | 'blocked' | 'opening' | 'listen' | 'stop' | 'keyboard'
  | 'oldSteps' | 'members' | 'typeWords' | 'example' | 'copyLog' | 'copied' | 'noWords' | 'closeQuestion'
  | 'whichQuestion' | 'amountQuestion' | 'loanQuestion' | 'endTitle' | 'receipt' | 'legacyOpen';

const copy: Record<Lang, Record<CopyKey, string>> = {
  te: {
    listening: 'వింటోంది', hearing: 'మాట', thinking: 'ఆలోచన', reconnecting: 'మళ్లీ', blocked: 'ఆగింది', opening: 'తెరుస్తోంది', listen: 'విను', stop: 'ఆపు', keyboard: 'కీబోర్డ్', oldSteps: 'పాత దశలు', members: 'సభ్యులు', typeWords: 'ఇక్కడ టైప్ చేయండి', example: 'ఇలా చెప్పండి: {name} వచ్చింది', copyLog: 'లాగ్ కాపీ', copied: 'కాపీ అయింది', noWords: 'మాటలు ఇంకా వినలేదు', closeQuestion: 'సమావేశం ముగించాలా?', whichQuestion: 'ఎవరిని?', amountQuestion: 'ఏ మొత్తం?', loanQuestion: 'ఎవరి కోసం అప్పు?', endTitle: 'సమావేశం ముగిసింది', receipt: 'రసీదు కోడ్', legacyOpen: 'పాత దశలు తెరువు',
  },
  hi: {
    listening: 'सुन रहा', hearing: 'बोली', thinking: 'सोच रहा', reconnecting: 'जुड़ रहा', blocked: 'रुका', opening: 'खुल रहा', listen: 'सुनें', stop: 'रोकें', keyboard: 'कीबोर्ड', oldSteps: 'पुराने चरण', members: 'सदस्य', typeWords: 'यहाँ लिखें', example: 'ऐसे कहें: {name} आईं', copyLog: 'लॉग कॉपी करें', copied: 'कॉपी हुआ', noWords: 'अभी कुछ नहीं सुना', closeQuestion: 'बैठक बंद करें?', whichQuestion: 'कौन?', amountQuestion: 'कौन सी रकम?', loanQuestion: 'किसके लिए कर्ज़?', endTitle: 'बैठक बंद हुई', receipt: 'रसीद कोड', legacyOpen: 'पुराने चरण खोलें',
  },
  en: {
    listening: 'Listening', hearing: 'Speaking', thinking: 'Thinking', reconnecting: 'Retrying', blocked: 'Blocked', opening: 'Opening', listen: 'Listen', stop: 'Stop', keyboard: 'Keyboard', oldSteps: 'Old steps', members: 'Members', typeWords: 'Type here', example: 'Say: “{name} is here”', copyLog: 'Copy log', copied: 'Copied', noWords: 'Nothing heard yet', closeQuestion: 'Close the meeting?', whichQuestion: 'Who?', amountQuestion: 'Which amount?', loanQuestion: 'Who is the loan for?', endTitle: 'Meeting closed', receipt: 'Receipt code', legacyOpen: 'Open old step screens',
  },
  bn: {
    listening: 'শুনছে', hearing: 'কথা', thinking: 'ভাবছে', reconnecting: 'আবার', blocked: 'বন্ধ', opening: 'খুলছে', listen: 'শুনুন', stop: 'থামান', keyboard: 'কীবোর্ড', oldSteps: 'পুরনো ধাপ', members: 'সদস্য', typeWords: 'এখানে লিখুন', example: 'বলুন: {name} এসেছেন', copyLog: 'লগ কপি', copied: 'কপি হয়েছে', noWords: 'এখনও কিছু শোনা যায়নি', closeQuestion: 'সভা বন্ধ করবেন?', whichQuestion: 'কোন সদস্য?', amountQuestion: 'কোন পরিমাণ?', loanQuestion: 'কার জন্য ঋণ?', endTitle: 'সভা শেষ', receipt: 'রসিদ কোড', legacyOpen: 'পুরনো ধাপ খুলুন',
  },
  mr: {
    listening: 'ऐकत आहे', hearing: 'बोलणे', thinking: 'विचार', reconnecting: 'पुन्हा', blocked: 'थांबले', opening: 'उघडत आहे', listen: 'ऐका', stop: 'थांबवा', keyboard: 'कीबोर्ड', oldSteps: 'जुन्या पायऱ्या', members: 'सदस्य', typeWords: 'इथे लिहा', example: 'असे सांगा: {name} आल्या', copyLog: 'लॉग कॉपी', copied: 'कॉपी झाले', noWords: 'अजून काही ऐकले नाही', closeQuestion: 'बैठक बंद करायची?', whichQuestion: 'कोणती सदस्य?', amountQuestion: 'कोणती रक्कम?', loanQuestion: 'कर्ज कोणासाठी?', endTitle: 'बैठक बंद झाली', receipt: 'पावती कोड', legacyOpen: 'जुन्या स्क्रीन उघडा',
  },
  ta: {
    listening: 'கேட்கிறது', hearing: 'பேச்சு', thinking: 'சிந்திக்கிறது', reconnecting: 'மீண்டும்', blocked: 'நின்றது', opening: 'திறக்கிறது', listen: 'கேள்', stop: 'நிறுத்து', keyboard: 'விசைப்பலகை', oldSteps: 'பழைய படிகள்', members: 'உறுப்பினர்கள்', typeWords: 'இங்கே எழுதுங்கள்', example: 'இப்படிச் சொல்லுங்கள்: {name} வந்தார்', copyLog: 'பதிவை நகலெடு', copied: 'நகலெடுக்கப்பட்டது', noWords: 'இன்னும் எதுவும் கேட்கவில்லை', closeQuestion: 'கூட்டத்தை முடிக்கவா?', whichQuestion: 'யார்?', amountQuestion: 'எந்தத் தொகை?', loanQuestion: 'யாருக்குக் கடன்?', endTitle: 'கூட்டம் முடிந்தது', receipt: 'ரசீது குறியீடு', legacyOpen: 'பழைய திரைகளைத் திற',
  },
  kn: {
    listening: 'ಕೇಳುತ್ತಿದೆ', hearing: 'ಮಾತು', thinking: 'ಯೋಚನೆ', reconnecting: 'ಮತ್ತೆ', blocked: 'ನಿಂತಿದೆ', opening: 'ತೆರೆಯುತ್ತಿದೆ', listen: 'ಕೇಳು', stop: 'ನಿಲ್ಲಿಸು', keyboard: 'ಕೀಬೋರ್ಡ್', oldSteps: 'ಹಳೆಯ ಹಂತಗಳು', members: 'ಸದಸ್ಯರು', typeWords: 'ಇಲ್ಲಿ ಬರೆಯಿರಿ', example: 'ಹೀಗೆ ಹೇಳಿ: {name} ಬಂದಿದ್ದಾರೆ', copyLog: 'ಲಾಗ್ ನಕಲಿಸಿ', copied: 'ನಕಲಾಗಿದೆ', noWords: 'ಇನ್ನೂ ಏನೂ ಕೇಳಿಲ್ಲ', closeQuestion: 'ಸಭೆ ಮುಚ್ಚಬೇಕೇ?', whichQuestion: 'ಯಾವ ಸದಸ್ಯರು?', amountQuestion: 'ಯಾವ ಮೊತ್ತ?', loanQuestion: 'ಯಾರಿಗೆ ಸಾಲ?', endTitle: 'ಸಭೆ ಮುಗಿದಿದೆ', receipt: 'ರಸೀದಿ ಕೋಡ್', legacyOpen: 'ಹಳೆಯ ಪರದೆ ತೆರೆಯಿರಿ',
  },
  od: {
    listening: 'ଶୁଣୁଛି', hearing: 'କଥା', thinking: 'ଭାବୁଛି', reconnecting: 'ପୁଣି', blocked: 'ଅଟକିଛି', opening: 'ଖୋଲୁଛି', listen: 'ଶୁଣନ୍ତୁ', stop: 'ବନ୍ଦ', keyboard: 'କୀବୋର୍ଡ', oldSteps: 'ପୁରୁଣା ପଦକ୍ଷେପ', members: 'ସଦସ୍ୟ', typeWords: 'ଏଠାରେ ଲେଖନ୍ତୁ', example: 'ଏମିତି କୁହନ୍ତୁ: {name} ଆସିଛନ୍ତି', copyLog: 'ଲଗ୍ କପି', copied: 'କପି ହେଲା', noWords: 'ଏଯାଏଁ କିଛି ଶୁଣିନାହିଁ', closeQuestion: 'ବୈଠକ ବନ୍ଦ କରିବେ?', whichQuestion: 'କେଉଁ ସଦସ୍ୟ?', amountQuestion: 'କେଉଁ ରାଶି?', loanQuestion: 'କାହା ପାଇଁ ଋଣ?', endTitle: 'ବୈଠକ ବନ୍ଦ ହେଲା', receipt: 'ରସିଦ କୋଡ୍', legacyOpen: 'ପୁରୁଣା ପରଦା ଖୋଲନ୍ତୁ',
  },
  ml: {
    listening: 'കേൾക്കുന്നു', hearing: 'സംസാരം', thinking: 'ചിന്തിക്കുന്നു', reconnecting: 'വീണ്ടും', blocked: 'നിർത്തി', opening: 'തുറക്കുന്നു', listen: 'കേൾക്കുക', stop: 'നിർത്തുക', keyboard: 'കീബോർഡ്', oldSteps: 'പഴയ ഘട്ടങ്ങൾ', members: 'അംഗങ്ങൾ', typeWords: 'ഇവിടെ എഴുതുക', example: 'ഇങ്ങനെ പറയൂ: {name} വന്നു', copyLog: 'ലോഗ് പകർത്തുക', copied: 'പകർത്തി', noWords: 'ഇതുവരെ ഒന്നും കേട്ടില്ല', closeQuestion: 'യോഗം അവസാനിപ്പിക്കണോ?', whichQuestion: 'ഏത് അംഗം?', amountQuestion: 'ഏത് തുക?', loanQuestion: 'ആർക്കാണ് വായ്പ?', endTitle: 'യോഗം അവസാനിച്ചു', receipt: 'രസീത് കോഡ്', legacyOpen: 'പഴയ സ്ക്രീനുകൾ തുറക്കുക',
  },
  gu: {
    listening: 'સાંભળે છે', hearing: 'વાત', thinking: 'વિચારે છે', reconnecting: 'ફરી', blocked: 'અટક્યું', opening: 'ખૂલે છે', listen: 'સાંભળો', stop: 'રોકો', keyboard: 'કીબોર્ડ', oldSteps: 'જૂનાં પગલાં', members: 'સભ્યો', typeWords: 'અહીં લખો', example: 'આમ કહો: {name} આવ્યા', copyLog: 'લૉગ કૉપી', copied: 'કૉપી થયું', noWords: 'હજુ કંઈ સાંભળ્યું નથી', closeQuestion: 'સભા બંધ કરવી?', whichQuestion: 'કયા સભ્ય?', amountQuestion: 'કઈ રકમ?', loanQuestion: 'કોના માટે લોન?', endTitle: 'સભા પૂરી થઈ', receipt: 'રસીદ કોડ', legacyOpen: 'જૂની સ્ક્રીન ખોલો',
  },
};

const label = (key: CopyKey, lang: Lang) => copy[lang][key];
const format = (source: string, v: Record<string, string>) => source.replace(/\{(\w+)\}/g, (_m, k: string) => v[k] ?? '');
const detail: Record<Lang, { present: string; absent: string; unmarked: string; voiceLog: string }> = {
  te: { present: 'హాజరు', absent: 'రాలేదు', unmarked: 'గుర్తించలేదు', voiceLog: 'వాయిస్ లాగ్' },
  hi: { present: 'हाज़िर', absent: 'अनुपस्थित', unmarked: 'निशान नहीं', voiceLog: 'आवाज़ लॉग' },
  en: { present: 'Present', absent: 'Absent', unmarked: 'Unmarked', voiceLog: 'Voice log' },
  bn: { present: 'উপস্থিত', absent: 'অনুপস্থিত', unmarked: 'চিহ্ন নেই', voiceLog: 'ভয়েস লগ' },
  mr: { present: 'हजर', absent: 'अनुपस्थित', unmarked: 'नोंद नाही', voiceLog: 'आवाज नोंद' },
  ta: { present: 'வந்தார்', absent: 'வரவில்லை', unmarked: 'குறிக்கவில்லை', voiceLog: 'குரல் பதிவு' },
  kn: { present: 'ಹಾಜರು', absent: 'ಗೈರು', unmarked: 'ಗುರುತು ಇಲ್ಲ', voiceLog: 'ಧ್ವನಿ ದಾಖಲೆ' },
  od: { present: 'ଉପସ୍ଥିତ', absent: 'ଅନୁପସ୍ଥିତ', unmarked: 'ଚିହ୍ନ ନାହିଁ', voiceLog: 'ଭଏସ୍ ଲଗ୍' },
  ml: { present: 'ഹാജർ', absent: 'ഹാജരില്ല', unmarked: 'അടയാളമില്ല', voiceLog: 'ശബ്ദ ലോഗ്' },
  gu: { present: 'હાજર', absent: 'ગેરહાજર', unmarked: 'નિશાની નથી', voiceLog: 'અવાજ લૉગ' },
};

export interface LiveProps {
  ctx: Ctx;
  getEar(): Ear;
  earState: EarState;
  subscribeLevel(subscriber: (value: number) => void): () => void;
  notice?: Texts | null;
  /** no network, and this phone cannot hear without one */
  offline?: boolean;
  speak(text: Texts, onEnd?: () => void): void;
  onCloseSpoken(): void;
  bindRunner(runner: LiveRunner | null): void;
  onRecords(meetingId: string): void;
  onNav?(act: NavAct): void;
  onPageWords?(text: string): void;
  /** close the meeting and keep nothing from it */
  onDiscard?(): Promise<void>;
  /** the sample meeting is speaking its own lines */
  playing?: boolean;
}

type VoiceLogLine = { time: string; heard: string; acts: unknown[]; reason: string; via: string };

function stateName(state: EarState, thinking: boolean, lang: Lang) {
  if (thinking) return label('thinking', lang);
  if (state === 'hearing') return label('hearing', lang);
  if (state === 'listening') return label('listening', lang);
  if (state === 'reconnecting') return label('reconnecting', lang);
  if (state === 'denied' || state === 'unsupported') return label('blocked', lang);
  if (state === 'opening') return label('opening', lang);
  return label('listen', lang);
}

export const NO_NET: Record<Lang, string> = {
  te: 'ఇంటర్నెట్ లేదు. ఇక్కడ టైప్ చేయండి.',
  hi: 'इंटरनेट नहीं है। यहाँ लिखें।',
  en: 'No network. Type here.',
  bn: 'ইন্টারনেট নেই। এখানে লিখুন।',
  mr: 'इंटरनेट नाही. इथे लिहा.',
  ta: 'இணையம் இல்லை. இங்கே எழுதுங்கள்.',
  kn: 'ಇಂಟರ್ನೆಟ್ ಇಲ್ಲ. ಇಲ್ಲಿ ಬರೆಯಿರಿ.',
  od: 'ଇଣ୍ଟରନେଟ୍ ନାହିଁ। ଏଠାରେ ଲେଖନ୍ତୁ।',
  ml: 'ഇന്റർനെറ്റ് ഇല്ല. ഇവിടെ എഴുതുക.',
  gu: 'ઇન્ટરનેટ નથી. અહીં લખો.',
};
/** The browser refused the microphone: how to allow it, and the way on without it. */
export const NO_MIC: Record<Lang, string> = {
  te: 'మైక్ ఆగింది. అడ్రస్ పక్కన తాళం గుర్తు నొక్కి మైక్ అనుమతించండి, లేదా ఇక్కడ టైప్ చేయండి.',
  hi: 'माइक बंद है। पते के पास ताले का निशान दबाकर माइक की अनुमति दें, या यहाँ लिखें।',
  en: 'The mic is blocked. Tap the lock beside the address and allow the mic, or type here.',
  bn: 'মাইক বন্ধ। ঠিকানার পাশের তালা চেপে মাইকের অনুমতি দিন, অথবা এখানে লিখুন।',
  mr: 'माइक बंद आहे. पत्त्याजवळचे कुलूप दाबून माइकला परवानगी द्या, किंवा इथे लिहा.',
  ta: 'மைக் தடைபட்டுள்ளது. முகவரி அருகே உள்ள பூட்டைத் தட்டி மைக்கை அனுமதியுங்கள், அல்லது இங்கே எழுதுங்கள்.',
  kn: 'ಮೈಕ್ ತಡೆಯಲಾಗಿದೆ. ವಿಳಾಸದ ಪಕ್ಕದ ಬೀಗ ಒತ್ತಿ ಮೈಕ್‌ಗೆ ಅನುಮತಿ ನೀಡಿ, ಅಥವಾ ಇಲ್ಲಿ ಬರೆಯಿರಿ.',
  od: 'ମାଇକ୍ ବନ୍ଦ ଅଛି। ଠିକଣା ପାଖର ତାଲା ଦବାଇ ମାଇକ୍‌କୁ ଅନୁମତି ଦିଅନ୍ତୁ, କିମ୍ବା ଏଠାରେ ଲେଖନ୍ତୁ।',
  ml: 'മൈക്ക് തടഞ്ഞിരിക്കുന്നു. വിലാസത്തിനടുത്തുള്ള പൂട്ട് അമർത്തി മൈക്ക് അനുവദിക്കുക, അല്ലെങ്കിൽ ഇവിടെ എഴുതുക.',
  gu: 'માઇક બંધ છે. સરનામા પાસેનું તાળું દબાવી માઇકને મંજૂરી આપો, અથવા અહીં લખો.',
};
// connected to a router that has no internet: the page still thinks it is online, so a long retry counts too
const NO_NET_MS = 4000;

const amountCopy: Record<Lang, { pick: string; doubt: string; howMuch: string }> = {
  te: { pick: '₹{amount} దేనికి?', doubt: 'ఈ మొత్తం సరైందా?', howMuch: 'ఎంత మొత్తం?' },
  hi: { pick: '₹{amount} किस मद में?', doubt: 'क्या यह रकम सही है?', howMuch: 'कितनी रकम?' },
  en: { pick: 'Which part was ₹{amount}?', doubt: 'Is this amount right?', howMuch: 'How much?' },
  bn: { pick: '₹{amount} কোন খাতে?', doubt: 'এই পরিমাণ কি ঠিক?', howMuch: 'কত টাকা?' },
  mr: { pick: '₹{amount} कशासाठी?', doubt: 'ही रक्कम बरोबर आहे का?', howMuch: 'किती रक्कम?' },
  ta: { pick: '₹{amount} எதற்கானது?', doubt: 'இந்தத் தொகை சரியா?', howMuch: 'எவ்வளவு?' },
  kn: { pick: '₹{amount} ಯಾವುದಕ್ಕೆ?', doubt: 'ಈ ಮೊತ್ತ ಸರಿಯೇ?', howMuch: 'ಎಷ್ಟು ಮೊತ್ತ?' },
  od: { pick: '₹{amount} କେଉଁ ଖାତାରେ?', doubt: 'ଏହି ରାଶି ଠିକ୍ କି?', howMuch: 'କେତେ ଟଙ୍କା?' },
  ml: { pick: '₹{amount} എന്തിനാണ്?', doubt: 'ഈ തുക ശരിയാണോ?', howMuch: 'എത്ര തുക?' },
  gu: { pick: '₹{amount} શેના માટે?', doubt: 'આ રકમ સાચી છે?', howMuch: 'કેટલી રકમ?' },
};

export function liveAskLine(ask: LiveState['ask'], lang: Lang) {
  if (!ask) return '';
  if (ask.kind === 'which') return label('whichQuestion', lang);
  if (ask.kind === 'amount') {
    if (ask.why.includes('undone')) return amountCopy[lang].howMuch;
    const pick = ask.why.find((why) => why.startsWith('pick:'));
    if (pick) return format(amountCopy[lang].pick, { amount: pick.slice(5) });
    if (ask.why.length) return amountCopy[lang].doubt;
    return label('amountQuestion', lang);
  }
  if (ask.kind === 'loan') return label('loanQuestion', lang);
  if (ask.kind === 'drop') return es('sure', lang);
  return label('closeQuestion', lang);
}

const MONTHS: Record<Lang, string> = { te: 'నెలలు', hi: 'महीने', en: 'months', bn: 'মাস', mr: 'महिने', ta: 'மாதங்கள்', kn: 'ತಿಂಗಳು', od: 'ମାସ', ml: 'മാസം', gu: 'મહિના' };

const PAID: Record<Lang, string> = { te: 'కట్టింది', hi: 'दे दिया', en: 'Paid', bn: 'দিয়েছেন', mr: 'दिले', ta: 'கட்டினார்', kn: 'ಕಟ್ಟಿದ್ದಾರೆ', od: 'ଦେଲେ', ml: 'അടച്ചു', gu: 'આપ્યા' };
const OTHER: Record<Lang, string> = { te: 'వేరే మొత్తం', hi: 'दूसरी रकम', en: 'Other amount', bn: 'অন্য পরিমাণ', mr: 'वेगळी रक्कम', ta: 'வேறு தொகை', kn: 'ಬೇರೆ ಮೊತ್ತ', od: 'ଅନ୍ୟ ରାଶି', ml: 'മറ്റൊരു തുക', gu: 'બીજી રકમ' };

const TOTAL: Record<Lang, string> = { te: 'మొత్తం', hi: 'कुल', en: 'Total', bn: 'মোট', mr: 'एकूण', ta: 'மொத்தம்', kn: 'ಒಟ್ಟು', od: 'ମୋଟ', ml: 'ആകെ', gu: 'કુલ' };
const NEW_LOAN: Partial<Record<Lang, string>> = { te: 'కొత్త అప్పు', hi: 'नया कर्ज़', en: 'New loan' };
const ALL_HERE: Record<Lang, string> = { te: 'అందరూ ఉన్నారు', hi: 'सब हाज़िर', en: 'All present', bn: 'সবাই উপস্থিত', mr: 'सर्व हजर', ta: 'அனைவரும் உள்ளனர்', kn: 'ಎಲ್ಲರೂ ಹಾಜರು', od: 'ସମସ୍ତେ ଉପସ୍ଥିତ', ml: 'എല്ലാവരും ഹാജർ', gu: 'બધા હાજર' };
const BACK: Record<Lang, string> = { te: 'వెనక్కి', hi: 'पीछे', en: 'Back', bn: 'পিছনে', mr: 'मागे', ta: 'பின்', kn: 'ಹಿಂದೆ', od: 'ପଛକୁ', ml: 'പിന്നോട്ട്', gu: 'પાછળ' };
const NEXT: Record<Lang, string> = { te: 'తర్వాత', hi: 'अगली', en: 'Next', bn: 'এরপর', mr: 'पुढे', ta: 'அடுத்து', kn: 'ಮುಂದೆ', od: 'ପରେ', ml: 'അടുത്തത്', gu: 'હવે' };
const END: Record<Lang, string> = { te: 'సమావేశం ముగించండి', hi: 'बैठक बंद करें', en: 'Close meeting', bn: 'সভা বন্ধ করুন', mr: 'बैठक बंद करा', ta: 'கூட்டத்தை முடிக்கவும்', kn: 'ಸಭೆ ಮುಚ್ಚಿ', od: 'ବୈଠକ ବନ୍ଦ କରନ୍ତୁ', ml: 'യോഗം അവസാനിപ്പിക്കുക', gu: 'સભા બંધ કરો' };

type LiveChoice = { label: string; text: string; drop?: boolean };

export function liveChoicesFor(ask: LiveState['ask'], lang: Lang): LiveChoice[] {
  if (!ask) return [];
  // one name: the question already says it and the card shows it, so the button just says yes
  if (ask.kind === 'which' && ask.names.length === 1) return [{ label: `✓ ${t('yes', lang)}`, text: ask.names[0] }];
  if (ask.kind === 'which') return ask.names.map((name) => ({ label: name, text: name }));
  if (ask.kind === 'amount' && ask.why.includes('due')) return [{ label: `✓ ${PAID[lang]}`, text: 'paid in full' }];
  if (ask.kind === 'amount' && ask.why.some((why) => why.startsWith('pick:'))) {
    return (['savings', 'instalment', 'fine'] as const).map((field) => ({ label: t(field, lang), text: t(field, lang) }));
  }
  if (ask.kind === 'amount' && ask.why.length && !ask.why.includes('undone') && !ask.why.includes('repeat')) {
    return [{ label: t('yes', lang), text: t('yes', lang) }, { label: t('no', lang), text: t('no', lang) }];
  }
  if (ask.kind === 'loan' && ask.member && ask.amount !== null && ask.months === null) return [5, 10, 12].map((n) => ({ label: `${n} ${MONTHS[lang]}`, text: `${n} ${MONTHS[lang]}` }));
  if (ask.kind === 'loan' && ask.amount !== null && ask.months !== null) return [{ label: t('yes', lang), text: t('yes', lang) }, { label: t('no', lang), text: t('no', lang) }];
  if (ask.kind === 'close') return [{ label: t('yes', lang), text: t('yes', lang) }, { label: t('no', lang), text: t('no', lang) }, { label: es('discard', lang), text: es('discard', lang), drop: true }];
  if (ask.kind === 'drop') return [{ label: t('yes', lang), text: t('yes', lang), drop: true }, { label: t('no', lang), text: t('no', lang) }];
  return [];
}

/** Which member the screen shows after a sentence: the one it was about, else the next who has to pay. 'end' is the closing step. */
export function shownAfter(view: Pick<LiveRunView, 'state' | 'acts' | 'reason'>): string | null {
  const { state, acts, reason } = view;
  if (state.ask?.kind === 'close' || state.ask?.kind === 'drop') return 'end';
  // "Is it Venkayamma?": show her card while asking, not the member before
  if (state.ask?.kind === 'which' && state.ask.names.length === 1) return state.ask.names[0];
  if (reason === 'saved' && acts.length && acts.every((act) => act.do === 'mark')) {
    const marked = savedMembers(acts);
    return marked.length === 1 ? marked[0] : nextPayer(state) ?? 'end';
  }
  return state.current ?? (reason === 'saved' ? savedMembers(acts).at(-1) ?? null : null);
}

export const paidUp = ({ state, acts }: LiveRunView, id: string) => {
  const turn = state.meeting.turns[id], due = turn?.values.expected as Expected | undefined;
  return acts.length > 0 && acts.every((act) => act.do === 'pay') && !!due && paidDue(turn, due) >= due.savings + due.instalment + due.interest + due.fine;
};
const nextPayerOrEnd = (state: LiveState) => nextPayer(state) ?? 'end';

export function typeLiveChoice(ear: Ear, choice: LiveChoice) { ear.type(choice.text); }

export function setMicLevel(target: { style: { setProperty(name: string, value: string): void } } | null, value: number) {
  target?.style.setProperty('--mic-scale', String(1 + Math.max(0, Math.min(1, value)) * .14));
}

export function syncLiveLanguage(ear: Ear, runner: Pick<LiveRunner, 'refresh'> | null, lang: Lang) {
  ear.setLang(lang);
  runner?.refresh();
}

const paidSum = (entry: Pick<Entry, 'values'>) => Number(entry.values.savings ?? 0) + Number(entry.values.principal ?? 0) + Number(entry.values.interest ?? 0) + Number(entry.values.fine ?? 0);

/** What counts towards today's dues: a fine the group adds is on top of them. */
/** How much of today's due is covered, item by item: extra savings do not cover unpaid interest. */
const paidDue = ({ values }: Pick<Entry, 'values'>, due: Expected) =>
  ([['savings', due.savings], ['principal', due.instalment], ['interest', due.interest], ['fine', due.fine]] as const)
    .reduce((sum, [key, owed]) => sum + Math.min(Number(values[key] ?? 0), owed), 0);
const undone = (entry: Pick<Entry, 'values' | 'corrects'>) => !!entry.corrects && paidSum(entry) === 0;

export function paidLabel(entry: Pick<Entry, 'values'> | null | undefined, _lang: Lang = 'en') {
  return entry ? '₹' + inr(paidSum(entry)) : '';
}

function savedMembers(acts: LiveRunView['acts']) {
  const out = new Set<string>();
  for (const act of acts) {
    if (act.do === 'pay' || act.do === 'loan') out.add(act.member);
    if (act.do === 'mark') { act.present.forEach((id) => out.add(id)); act.absent.forEach((id) => out.add(id)); }
  }
  return [...out];
}

function endRows(totals: Totals, lang: Lang) {
  const rows: Array<[string, number]> = [
    [t('presentCount', lang), totals.present],
    [t('savings', lang), totals.savings],
    [t('principal', lang), totals.principal],
    [t('interest', lang), totals.interest],
    [t('fine', lang), totals.fines],
    [t('loansGiven', lang), totals.loansGiven],
  ];
  return rows;
}

export default function Live({ ctx, getEar, earState, subscribeLevel, notice, offline = false, speak, onCloseSpoken, bindRunner, onNav, onPageWords, onRecords, onDiscard, playing = false }: LiveProps) {
  const latestCtx = useRef(ctx);
  latestCtx.current = ctx;
  const runnerRef = useRef<LiveRunner | null>(null);
  const levelCircle = useRef<HTMLButtonElement | null>(null);
  const speakRef = useRef(speak);
  const closeRef = useRef(onCloseSpoken);
  speakRef.current = speak;
  closeRef.current = onCloseSpoken;
  const navRef = useRef({ onNav, onPageWords });
  navRef.current = { onNav, onPageWords };
  const dropRef = useRef(onDiscard);
  dropRef.current = onDiscard;
  const [runView, setRunView] = useState<LiveRunView | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const [typed, setTyped] = useState('');
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const freshTimer = useRef<number | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  // the steps behind a saved answer open with a tap on its seal
  const [proofOpen, setProofOpen] = useState(false);
  // one member at a time: her id, or 'end' for the closing step
  const [at, setAt] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const followed = useRef('');
  // words a button sent: the button already said them, so they are not shown as heard
  const tapped = useRef('');
  const moving = useRef(() => {});
  const proofRef = useRef(false);
  const editing = useRef(false);
  // an absent member has nothing more to do, so her button moves on
  const then = useRef<string | null>(null);
  const [sum, setSum] = useState('');
  const [fining, setFining] = useState(false);
  const aiRef = useRef(true);
  aiRef.current = !playing; // the sample meeting runs on the phone's own rules, so it plays the same with no network
  const hasVoiceLog = useMemo(() => new URLSearchParams(location.search).has('voicelog'), []);
  const [voiceLog, setVoiceLog] = useState<VoiceLogLine[]>([]);
  const logged = useRef(new Map<number, number>());
  const lang = ctx.lang;
  const group = ctx.group;
  const liveState = runView?.state;
  const meeting = liveState?.meeting ?? ctx.meeting;
  const closed = runView?.closed ?? null;
  const names = group.members.map((m) => m.name);
  const listenStatus = stateName(earState, !!runView?.thinking, lang);

  useEffect(() => {
    const runner = createLiveRun({
      getCtx: () => latestCtx.current,
      reader: (heard, state, signal) => aiRef.current ? readSentence(heard, state, signal) : Promise.resolve(null),
      onChange: (view) => {
        setRunView(view);
        if (view.reason === 'saved' && view.acts.length) {
          setFresh(new Set(savedMembers(view.acts)));
          window.clearTimeout(freshTimer.current);
          freshTimer.current = window.setTimeout(() => setFresh(new Set()), 1700);
        }
      },
      speak: (text, onEnd) => speakRef.current(text, onEnd),
      // the mic stays open on the closed card, for page commands only
      onCloseSpoken: () => closeRef.current(),
      onNav: (act) => navRef.current.onNav?.(act),
      onPageWords: (words) => navRef.current.onPageWords?.(words),
      onDiscard: () => { getEar().stop(); void dropRef.current?.(); },
      onTrace: (heard, acts, reason) => {
        if (!hasVoiceLog) return;
        setVoiceLog((old) => {
          const at = logged.current.get(heard.id);
          const item: VoiceLogLine = { time: new Date().toISOString(), heard: heard.alts[0] ?? '', acts, reason, via: heard.via };
          if (at !== undefined) {
            const next = [...old]; next[at] = { ...item, time: old[at].time }; return next;
          }
          const next = [...old, item]; logged.current.set(heard.id, next.length - 1); return next;
        });
      },
    });
    runnerRef.current = runner;
    setRunView(runner.view());
    bindRunner(runner);
    return () => {
      window.clearTimeout(freshTimer.current);
      getEar().stop();
      runner.cancelReading();
      bindRunner(null);
      runnerRef.current = null;
    };
  }, []);

  useEffect(() => { runnerRef.current?.refresh(); }, [ctx.log]);
  // coming back to an open meeting: the card on the screen is the one the next words are about
  useEffect(() => {
    if (playing || at !== null || !runView || runView.heardId !== null || runView.state.current || runView.state.ask) return;
    if (!Object.keys(runView.state.meeting.attendance).length) return;
    const first = nextPayer(runView.state);
    if (!first) return;
    setAt(first);
    runnerRef.current?.look(first, false);
  }, [runView, playing, at]);
  // the screen follows the voice: after a sentence it shows the member it was about
  useEffect(() => {
    if (!runView || runView.thinking || runView.heardId === null || !['saved', 'question', 'no action'].includes(runView.reason)) return;
    const key = runView.heardId + runView.reason;
    if (followed.current === key) return;
    followed.current = key;
    moving.current();
    const next = (runView.reason === 'saved' && then.current) || shownAfter(runView) || at;
    then.current = null;
    if (!next) return;
    setAt(next); setSum(''); setFining(false);
    if (next === 'end' || runView.state.ask) return;
    runnerRef.current?.look(next, false);
    if (runView.reason !== 'saved' || !paidUp(runView, next)) return;
    // she has paid everything: her tick stays a moment, then the next member comes up by herself
    const { heardId } = runView;
    const go = setInterval(() => {
      if (proofRef.current || editing.current) return;
      clearInterval(go);
      const now = runnerRef.current?.view();
      // chatter that changed nothing does not hold the screen on a paid member
      if (!now || now.closed || (now.reason !== 'ignored' && (now.heardId !== heardId || now.reason !== 'saved'))) return;
      const after = nextPayer(now.state, next) ?? 'end';
      setAt(after); setSum(''); setFining(false);
      runnerRef.current?.look(after === 'end' ? null : after, false);
    }, 1500);
    moving.current = () => clearInterval(go);
  }, [runView]);
  useEffect(() => {
    syncLiveLanguage(getEar(), runnerRef.current, lang);
  }, [lang]);
  useEffect(() => subscribeLevel((value) => {
    setMicLevel(levelCircle.current, value);
  }), [subscribeLevel]);

  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (earState !== 'reconnecting') { setStuck(false); return; }
    const timer = window.setTimeout(() => setStuck(true), NO_NET_MS);
    return () => window.clearTimeout(timer);
  }, [earState]);
  const noNet = offline || stuck;
  const noMic = earState === 'denied' || earState === 'unsupported';
  useEffect(() => { if (noNet || noMic) setKeyboard(true); }, [noNet, noMic]);

  const open = earState === 'listening' || earState === 'hearing' || earState === 'opening' || earState === 'reconnecting';
  const tapListen = () => {
    if (open || playing) { stop(); return; }
    void getEar().start(lang);
  };
  const stop = () => {
    getEar().stop();
    runnerRef.current?.cancelReading();
    window.speechSynthesis?.cancel();
  };
  const submitTyped = (event: React.FormEvent) => {
    event.preventDefault();
    const words = typed.trim();
    if (!words) return;
    getEar().type(words);
    setTyped('');
  };
  const question = liveState?.ask ?? null;
  const choices = liveChoicesFor(question, lang);
  proofRef.current = proofOpen;
  editing.current = fining || !!sum;
  const sayLine = notice ? pickText(notice, lang) : runView?.say ? pickText(runView.say, lang) : question && !(question.kind === 'amount' && question.why.includes('due')) ? liveAskLine(question, lang) : '';
  const how = runView?.how && !runView.thinking ? runView.how : null;
  const lastSaved = runView?.reason === 'saved' ? liveState?.log.find((e) => e.id === liveState.last) : undefined;
  const choiceLabel = sayLine || liveAskLine(question, lang);
  const untouched = !!meeting && !runView?.heard && !Object.keys(meeting.attendance).length && !Object.keys(meeting.turns).length;
  // the one member on the screen: what she owes today and the plain actions, which go through the same rules as speech
  const lateRun = useMemo(() => loanWalk(group, ctx.log).lateRun, [group, ctx.log]);
  const people = group.members.filter((m) => !(liveState?.members ?? ctx.members)[m.id]?.exited);
  const shown = at ?? (liveState && !untouched ? nextPayerOrEnd(liveState) : people[0]?.id ?? 'end');
  const step = shown === 'end' ? people.length : Math.max(0, people.findIndex((m) => m.id === shown));
  const one = people[step];
  const oneMark = one && meeting?.attendance[one.id];
  const oneBooks = one && (liveState?.members[one.id] ?? ctx.members[one.id]);
  const oneTurn = one && meeting?.turns[one.id];
  const onePaid = oneTurn && !undone(oneTurn) ? oneTurn : undefined;
  const oneOwes = (onePaid?.values.expected as Expected | undefined) ?? (one && oneBooks ? expectedFor(group, withoutTodayLoans(oneBooks, meeting?.loans ?? [], one.id)) : null);
  const oneDue = oneOwes ? oneOwes.savings + oneOwes.instalment + oneOwes.interest + oneOwes.fine : 0;
  const oneLeft = Math.max(0, oneDue - (onePaid && oneOwes ? paidDue(onePaid, oneOwes) : 0));
  const oneLoan = one && meeting?.loans.find((x) => x.member === one.id && x.values.decision === 'given');
  // what she can do now: the parts she still owes, a new loan only when she has none, a fine after a missed instalment
  const can = optionsFor(oneOwes, oneBooks, onePaid?.values, one ? lateRun[one.id] ?? 0 : 0);
  const tap = (text: string) => { tapped.current = text; getEar().type(text); setSum(''); setFining(false); };
  const goStep = (to: number) => {
    if (playing) return;
    const id = people[to]?.id ?? 'end';
    moving.current();
    setAt(id); setSum(''); setFining(false); setProofOpen(false); setListOpen(false);
    runnerRef.current?.look(id === 'end' ? null : id);
  };
  // the payment question is already the big button on her card
  const onCard = question?.kind === 'amount' && question.why.includes('due') && question.member === one?.id;
  const asking = !!question && choices.length > 0 && !onCard;
  // "how much loan?": the box on her card takes the loan amount and nothing else
  const loanSum = question?.kind === 'loan' && !asking;
  const boxName = loanSum ? `${t('loan', lang)} ₹` : fining ? `${t('fine', lang)} ₹` : OTHER[lang];
  // what was just written, item by item, in place of the spoken words
  const acts = runView?.reason === 'saved' ? runView.acts : [];
  const did = acts.length === 1 ? acts[0] : undefined;
  const savedParts = did?.do === 'loan' ? [`${did.months} ${MONTHS[lang]}`]
    : did?.do === 'pay' ? ([['savings', 'savings'], ['principal', 'instalment'], ['interest', 'interest'], ['fine', 'fine']] as const)
      .filter(([field]) => Number(did.values[field]) > 0).map(([field, word]) => `${t(word, lang)} ₹${inr(Number(did.values[field]))}`)
    : acts.length > 4 ? [] : acts.flatMap((act) => act.do === 'pay' ? [`${group.members.find((m) => m.id === act.member)?.name ?? ''} ₹${inr(paidSum({ values: { ...act.values } }))}`] : []);
  const header = <header className="live-head">
    <button type="button" className="live-icon" aria-label={t('home', lang)} onClick={() => ctx.go('home')}><Icon name="home" size={24} /></button>
    <h1>{group.name}</h1>
    {!closed && <button type="button" className="live-count" aria-expanded={listOpen} aria-label={label('members', lang)} onClick={() => setListOpen((open) => !open)}><Icon name="list" size={22} /> {Math.min(step + 1, people.length)} / {people.length}</button>}
  </header>;

  const cash = closed ? cashView(closed.totals.cash) : null;

  if (closed && cash) {
    return <section className="live-screen live-ended" aria-label={label('endTitle', lang)}>
      {header}
      <div className="live-stage">
        <div className="live-endcard">
          <div className="live-endhead">
            <span className="live-endicon"><Icon name="check" size={24} /></span>
            <h2>{label('endTitle', lang)}</h2>
          </div>
          <p className={'live-cash' + (cash.withdraw ? ' is-withdraw' : '')}>
            <span>{t(cash.withdraw ? 'withdraw' : 'cash', lang)}</span>
            <b>₹{inr(cash.amount)}</b>
          </p>
          <dl className="live-totals">{endRows(closed.totals, lang).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{name === t('presentCount', lang) ? value : '₹' + inr(value)}</dd></div>)}</dl>
          <div className="live-receipt"><span>{label('receipt', lang)}</span><b>{closed.code}</b></div>
          <button type="button" className="live-records" onClick={() => onRecords(closed.meetingId)}><Icon name="book" size={22} /> {t('records', lang)}</button>
        </div>
      </div>
      {!playing && <div className="page-mic"><button className={open ? 'on' : ''} aria-label={label(open ? 'stop' : 'listen', lang)} aria-pressed={open} onClick={tapListen}><Icon name={noMic ? 'alert' : 'mic'} size={28} /></button></div>}
    </section>;
  }

  return <section className={'live-screen' + (keyboard ? ' is-typing' : '')} aria-label={label('members', lang)}>
    {header}
    <div className="live-stage">
      <div className="live-mic">
        <button ref={levelCircle} type="button" className={'live-circle ear-' + earState + (runView?.thinking ? ' is-thinking' : '')} onClick={tapListen}
          aria-label={open ? `${listenStatus}. ${label('stop', lang)}` : label('listen', lang)} aria-pressed={open}>
          <span className="live-ring" aria-hidden="true" />
          <span className="live-circle-inner"><Icon name={noMic ? 'alert' : 'mic'} size={46} /><b>{listenStatus}</b></span>
        </button>
        <button type="button" className={'live-icon live-keyboard-toggle' + (keyboard ? ' on' : '')} onClick={() => setKeyboard((on) => !on)} aria-expanded={keyboard} aria-label={label('keyboard', lang)}><Icon name="keyboard" size={26} /></button>
      </div>
      {keyboard && <div className="live-keyboard-panel">
        {(noNet || noMic) && <p className="live-nonet" role="status">{noNet ? NO_NET[lang] : NO_MIC[lang]}</p>}
        <form onSubmit={submitTyped}><input aria-label={label('typeWords', lang)} placeholder={label('typeWords', lang)} value={typed} onChange={(e) => setTyped(e.target.value)} /></form>
      </div>}
      <div className={'live-answer' + (runView?.failed ? ' answer-failed' : runView?.reason === 'ignored' ? ' is-quiet' : '') + (earState === 'hearing' ? ' is-old' : '')} aria-live="polite">
        <span>{(one && sayLine && sayLine.replace(/[.!?,\s]+/g, ' ').trim().toLowerCase() === one.name.toLowerCase() ? '' : sayLine) || (untouched && pickText(line('whoHere'), lang))}</span>
        {(savedParts.length > 1 || (savedParts.length === 1 && !(sayLine ?? '').includes(savedParts[0]))) && <span className="live-parts">{savedParts.map((part) => <b key={part}>{part}</b>)}</span>}
        {asking && <div className="live-choices" role="group" aria-label={choiceLabel}>
          {choices.map((choice) => <button key={choice.text} className={choice.drop ? 'is-drop' : undefined} disabled={playing} onClick={() => { tapped.current = choice.text; typeLiveChoice(getEar(), choice); }}>{choice.label}</button>)}
        </div>}
      </div>
      {untouched && !playing && <button type="button" className="live-main" onClick={() => tap('everyone is present')}>✓ {ALL_HERE[lang]}</button>}
      <div className={'live-one' + (one && fresh.has(one.id) ? ' just-saved' : '') + (proofOpen && how ? ' has-proof' : '')}>
        {!one && !asking && <button type="button" className="live-main" disabled={playing} onClick={() => tap('close the meeting')}>{END[lang]}</button>}
        {one && <>
          <h2>{one.name}</h2>
          {oneMark === 'present' && oneOwes && !onePaid && !loanSum && <dl className="live-one-rows">
            {([['savings', oneOwes.savings], ['instalment', oneOwes.instalment], ['interest', oneOwes.interest], ['fine', oneOwes.fine]] as const).map(([key, n], i) =>
              <div key={key} className={n ? undefined : 'is-zero'}><dt>{i > 0 ? '+ ' : ''}{t(key, lang)}</dt><dd>₹{inr(n)}</dd></div>)}
            <div className="is-total"><dt>= {TOTAL[lang]}</dt><dd>₹{inr(oneDue)}</dd></div>
          </dl>}
          {oneMark === 'present' && oneOwes && onePaid && !loanSum && <dl className="live-one-rows is-done">
            {([['savings', 'savings'], ['instalment', 'principal'], ['interest', 'interest'], ['fine', 'fine']] as const).map(([key, vk]) => {
              const got = Number(onePaid.values[vk] ?? 0), owe = oneOwes[key];
              return <div key={key} className={!got && !owe ? 'is-zero' : got >= owe ? 'is-ok' : 'is-left'}><dt>{got && got >= owe ? '✓ ' : ''}{t(key, lang)}</dt><dd>₹{inr(got)}{owe > got && <small> / ₹{inr(owe)}</small>}</dd></div>;
            })}
          </dl>}
          <p className={'live-one-sum' + (onePaid ? ' is-paid' : oneMark === 'absent' ? ' is-absent' : '')}>
            {onePaid ? `✓ ${PAID[lang]} ${paidLabel(onePaid, lang)}` : oneMark === 'absent' ? detail[lang].absent : oneMark === 'present' ? (oneOwes && !loanSum ? '' : STEPS[lang].due.replace('{n}', inr(oneDue))) : detail[lang].unmarked}
            {onePaid && oneLeft > 0 && !oneOwes && <small>{STEPS[lang].due.replace('{n}', inr(oneLeft))}</small>}
            {oneLoan && <small>{t('loan', lang)} ₹{inr(Number(oneLoan.values.amount))}</small>}
          </p>
          {!asking && !playing && <>
            {oneMark !== 'present' && !loanSum && <div className="live-pair">
              <button type="button" className={untouched ? 'live-plain' : 'live-main'} onClick={() => tap(`${one.name} is present`)}>✓ {detail[lang].present}</button>
              {oneMark !== 'absent' && <button type="button" className="live-plain" onClick={() => { then.current = people[step + 1]?.id ?? 'end'; tap(`${one.name} is absent`); }}>{detail[lang].absent}</button>}
            </div>}
            {oneMark === 'present' && !loanSum && !onePaid && oneDue > 0 && <button type="button" className="live-main" disabled={!!runView?.thinking} onClick={() => tap(`${one.name} paid in full`)}>✓ {can.parts.length > 1 ? PAID[lang] : t('savings', lang)} ₹{inr(oneDue)}</button>}
            {oneMark === 'present' && !loanSum && <div className="live-can">
              {onePaid && can.parts.map((part) => <button key={part.key} type="button" disabled={!!runView?.thinking} onClick={() => tap(`${one.name} ${part.key} ${part.due}`)}><small>{t(part.key, lang)}</small>₹{inr(part.left)}</button>)}
              {can.fine && <button type="button" className={'is-fine' + (fining ? ' on' : '')} aria-pressed={fining} onClick={() => { setFining((on) => !on); setSum(''); }}>{t('fine', lang)}</button>}
              {can.loan && <button type="button" disabled={!!runView?.thinking} onClick={() => tap(`loan for ${one.name}`)}>{NEW_LOAN[lang] ?? `+ ${t('loan', lang)}`}</button>}
            </div>}
            {oneMark === 'present' && (loanSum || !onePaid || fining) && <form onSubmit={(e) => { e.preventDefault(); const n = Number(sum); if (n > 0) tap(loanSum ? String(n) : `${one.name} ${fining ? `fine ${n}` : n === oneDue ? 'paid in full' : oneOwes && oneDue > oneOwes.savings ? `paid ${n}` : `savings ${n}`}`); }}>
              <input key={fining ? 'fine' : loanSum ? 'loan' : 'sum'} autoFocus={fining} inputMode="numeric" aria-label={boxName} placeholder={boxName} value={sum} onChange={(e) => setSum(e.target.value.replace(/\D/g, '').slice(0, 7))} />
              {sum && <button type="submit" aria-label={t('yes', lang)}><Icon name="check" size={22} /></button>}
            </form>}
          </>}
        </>}
      </div>
      {!playing && <div className="live-nav">
        <button type="button" disabled={step === 0} onClick={() => goStep(step - 1)}>‹ {BACK[lang]}</button>
        <button type="button" className={onePaid ? 'is-go' : ''} disabled={!one} onClick={() => goStep(step + 1)}>{NEXT[lang]} ›</button>
      </div>}
      {how && lastSaved && <button type="button" className="live-how" aria-expanded={proofOpen} onClick={() => setProofOpen((open) => !open)}>
        <span>{HOW[lang].saved} <b>{receiptCode(lastSaved)}</b></span>
      </button>}
      {how && proofOpen && !keyboard && liveState && lastSaved && <ProofPanel lang={lang} log={liveState.log} heard={runView?.heard ?? ''} how={how} saved={!!lastSaved} asking={!!question} onClose={() => setProofOpen(false)} names={Object.fromEntries(group.members.map((m) => [m.id, m.name]))} />}
    </div>
    <div className={'live-member-list' + (listOpen ? ' is-open' : '')} aria-label={label('members', lang)}>
        {people.map((member) => {
          const attendance = meeting?.attendance[member.id];
          const saved = meeting?.turns[member.id];
          // a payment taken back leaves a zero correction: she still has to pay
          const entry = saved && !undone(saved) ? saved : undefined;
          const paid = !!entry;
          const loan = meeting?.loans.find((x) => x.member === member.id && x.values.decision === 'given');
          const books = liveState?.members[member.id] ?? ctx.members[member.id];
          const due = (entry?.values.expected as Expected | undefined) ?? (!paid && attendance === 'present' && books ? expectedFor(group, withoutTodayLoans(books, meeting?.loans ?? [], member.id)) : null);
          const dueSum = due ? due.savings + due.instalment + due.interest + due.fine : 0;
          // what she still has to pay: all of it before she pays, the rest after a part payment
          const owed = Math.max(0, dueSum - (entry && due ? paidDue(entry, due) : 0));
          // an older loan stays in sight from the first minute; one given today has its own line
          const loanLeft = books && !loan ? owedOf(books) : 0;
          const current = one?.id === member.id;
          return <button key={member.id} className={'live-member' + (current ? ' is-current' : '') + (fresh.has(member.id) ? ' just-saved' : '')}
            onClick={() => goStep(people.indexOf(member))} aria-current={current ? 'true' : undefined}>
            <span className={'live-mark ' + (paid ? 'paid' : attendance === 'present' ? 'present' : attendance === 'absent' ? 'absent' : 'unmarked')} aria-label={attendance === 'present' ? detail[lang].present : attendance === 'absent' ? detail[lang].absent : detail[lang].unmarked}>
              {attendance === 'present' ? '✓' : attendance === 'absent' ? '×' : '·'}
            </span>
            <span className="live-member-name">{member.name}{loan && <small className="is-loan">{t('loan', lang)} ₹{inr(Number(loan.values.amount))}</small>}
              {owed > 0 && !loan && <small className={paid ? 'is-short' : ''}>{STEPS[lang].due.replace('{n}', inr(owed))}</small>}</span>
            <span className="live-loan">{loanLeft > 0 && <><small>{t('loanLeft', lang)}</small> ₹{inr(loanLeft)}</>}</span>
            <span className="live-paid">{paid ? paidLabel(entry, lang) : ''}</span>
          </button>;
        })}
    </div>
    {hasVoiceLog && <aside className="live-log" aria-label={detail[lang].voiceLog}>
      <div className="live-log-head"><b>{detail[lang].voiceLog}</b><button className="live-copy" onClick={async () => { try { await navigator.clipboard?.writeText(JSON.stringify(voiceLog, null, 2)); setCopied(true); } catch { setCopied(false); } }}>{label(copied ? 'copied' : 'copyLog', lang)}</button></div>
      <ol>{voiceLog.map((line, i) => <li key={`${line.time}-${i}`}><time>{new Date(line.time).toLocaleTimeString()}</time><span>{line.heard}</span><code>{JSON.stringify(line.acts)}</code><small>{line.reason}</small></li>)}</ol>
    </aside>}
  </section>;
}
