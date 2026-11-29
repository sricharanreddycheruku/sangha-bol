import type { Lang } from '../ledger';

// Text of the speech-test screen (te / hi / en)
const S = {
  intro: { te: 'ఈ 9 మాటలను ఒక్కొక్కటి ఒకసారి, మామూలుగా చెప్పండి. మళ్ళీ చెప్పకండి.', hi: 'ये 9 वाक्य एक-एक बार, आम तरह से बोलें। दोहराएं नहीं।',
    en: 'Say each of these 9 phrases once, in your normal voice. Do not repeat them.' },
  tester: { te: 'మీ మొదటి పేరు', hi: 'आपका पहला नाम', en: 'Your first name' },
  phone: { te: 'ఫోన్ మోడల్', hi: 'फ़ोन का मॉडल', en: 'Phone model' },
  begin: { te: 'పరీక్ష మొదలుపెట్టండి', hi: 'जांच शुरू करें', en: 'Start the test' },
  phraseOf: { te: 'మాట {n}/{total}', hi: 'वाक्य {n}/{total}', en: 'Phrase {n} of {total}' },
  sayThis: { te: 'ఇది చెప్పండి', hi: 'यह बोलें', en: 'Say this' },
  tapMic: { te: 'నొక్కి మాట్లాడండి', hi: 'दबाकर बोलें', en: 'Tap and speak' },
  listening: { te: 'వింటున్నాను…', hi: 'सुन रहे हैं…', en: 'Listening…' },
  simNote: { te: 'టైప్ చేసే పద్ధతి: యాప్ ఏమి వింటుందో టైప్ చేయండి. ఒకటి కంటే ఎక్కువ అయితే | తో వేరు చేయండి.',
    hi: 'टाइप मोड: ऐप क्या सुनेगा, वह टाइप करें। एक से ज़्यादा हों तो | से अलग करें।', en: 'Typed mode: type what the app would hear. Separate several guesses with |.' },
  enter: { te: 'నమోదు చేయండి', hi: 'दर्ज करें', en: 'Enter' },
  heardIs: { te: 'యాప్ విన్నది', hi: 'ऐप ने सुना', en: 'The app heard' },
  otherGuesses: { te: 'ఇతర అంచనాలు', hi: 'दूसरे अनुमान', en: 'Other guesses' },
  passed: { te: 'అర్థమైంది', hi: 'समझ गया', en: 'Understood' },
  failed: { te: 'అర్థం కాలేదు', hi: 'समझ नहीं आया', en: 'Not understood' },
  autoSays: { te: 'యాప్ నిర్ణయం', hi: 'ऐप का नतीजा', en: 'App verdict' },
  changeIt: { te: 'ఫలితం తప్పైతే మార్చండి', hi: 'नतीजा गलत हो तो बदलें', en: 'Change the result if it is wrong' },
  nothing: { te: 'ఏమీ వినిపించలేదు', hi: 'कुछ सुनाई नहीं दिया', en: 'Nothing was heard' },
  retry: { te: 'మళ్ళీ ప్రయత్నించండి', hi: 'फिर कोशिश करें', en: 'Try again' },
  countMiss: { te: 'అర్థం కాలేదని లెక్కించండి', hi: 'न समझा गया गिनें', en: 'Count as not understood' },
  needNet: { te: 'మాట గుర్తింపుకు ఇంటర్నెట్ కావాలి', hi: 'आवाज़ पहचान के लिए इंटरनेट चाहिए', en: 'Speech recognition needs the internet' },
  micBlocked: { te: 'మైక్ బ్లాక్ అయింది. బ్రౌజర్ సెట్టింగ్స్‌లో అనుమతించండి', hi: 'माइक बंद है। ब्राउज़र सेटिंग में अनुमति दें', en: 'The microphone is blocked. Allow it in the browser settings' },
  noSupport: { te: 'ఈ బ్రౌజర్‌లో మాట గుర్తింపు లేదు. Chrome వాడండి', hi: 'इस ब्राउज़र में आवाज़ पहचान नहीं है। Chrome इस्तेमाल करें', en: 'Speech recognition is not available here. Use Chrome' },
  next: { te: 'తర్వాతి', hi: 'अगला', en: 'Next' },
  finish: { te: 'ముగించండి', hi: 'खत्म करें', en: 'Finish' },
  resultsTitle: { te: 'ఫలితాలు', hi: 'नतीजे', en: 'Results' },
  tally: { te: '{n} లో {ok} మొదటిసారే అర్థమయ్యాయి', hi: '{n} में से {ok} पहली बार में समझे गए', en: '{ok} of {n} understood on the first try' },
  evidenceMode: {te:'పరీక్ష విధానం',hi:'परीक्षण का तरीका',en:'Test mode'},
  evidenceTyped: {te:'టైప్ చేసిన అనుకరణ మాత్రమే',hi:'केवल टाइप किया हुआ अनुकरण',en:'Typed simulation — not real speech evidence'},
  evidenceVoice: {te:'మైక్రోఫోన్ పరీక్ష',hi:'माइक्रोफ़ोन परीक्षण',en:'Microphone test'},
  evidenceLatency: {te:'మొదటి ప్రయత్నం సమయం',hi:'पहले प्रयास का समय',en:'First-attempt recognition latency'},
  evidenceNoLatency: {te:'సమయం కొలవలేదు',hi:'समय नहीं मापा गया',en:'No measured latency'},
  evidenceAggregate: {te:'పేర్లు లేని ఫలితాలు డౌన్‌లోడ్',hi:'बिना नाम के नतीजे डाउनलोड करें',en:'Download anonymous evidence (JSON)'},
  evidencePrivacy: {te:'పరీక్ష కోడ్ వాడండి. పూర్తి CSV లో మాటలు ఉంటాయి.',hi:'परीक्षक कोड इस्तेमाल करें। पूरी CSV में कथन होते हैं।',en:'Use a tester code rather than a real name. Full CSV contains transcripts; anonymous JSON contains only counts and timings.'},
  allGood: { te: 'అన్నీ మొదటిసారే అర్థమయ్యాయి', hi: 'सब पहली बार में समझे गए', en: 'Everything was understood on the first try' },
  missed: { te: 'అర్థం కానివి', hi: 'जो समझ नहीं आए', en: 'Missed' },
  csv: { te: 'CSV డౌన్‌లోడ్', hi: 'CSV डाउनलोड', en: 'Download CSV' },
  share: { te: 'షేర్ చేయండి', hi: 'शेयर करें', en: 'Share' },
  again: { te: 'మళ్ళీ మొదలుపెట్టండి', hi: 'फिर से शुरू करें', en: 'Start over' },
  workedOther: { te: 'వేరే అంచనా సరిగా ఉంది', hi: 'दूसरा अनुमान सही था', en: 'another guess was right' },
} satisfies Record<string, Record<Lang, string>>;

export type StKey = keyof typeof S;

export function stx(k: StKey, lang: Lang, vars: Record<string, string | number> = {}): string {
  return S[k][lang].replace(/\{(\w+)\}/g, (_, v) => String(vars[v] ?? ''));
}
