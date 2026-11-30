import type { Lang } from '../ledger';
import { ABOUT_FACTS as F } from '../about';
import { PACKS, isExtra, LANGS, type CoreLang } from '../lang';

export interface AboutSection { head: string; body: string[]; unchecked?: boolean }

const n = F.corpus, f = F.corpusFloor, k = F.tamperTests;
const h = F.heldout2;
const pct = (x: number) => (Math.round(x / h.total * 1000) / 10).toFixed(1);

const CORE: Record<CoreLang, { title: string; sections: AboutSection[] }> = {
  te: {
    title: 'ఈ యాప్ గురించి, మీ డేటా గురించి',
    sections: [
      { head: 'మీ డేటా ఎక్కడ ఉంటుంది', body: [
        'మీ సంఘం, సభ్యులు, మీటింగ్ రికార్డులు, సెట్టింగ్స్ ఈ ఫోన్ బ్రౌజర్‌లోనే (IndexedDB) సేవ్ అవుతాయి.',
        '"మరో ఫోన్ / ల్యాప్‌టాప్‌లో వాడండి" ఆన్ చేయకపోతే మా సర్వర్‌లో ఏమీ సేవ్ కాదు. సర్వర్ యాప్ ఫైళ్లను మాత్రమే పంపిస్తుంది.'] },
      { head: 'ఫోన్ నుంచి బయటకు వెళ్లేవి', body: [
        'మీ మాట ఆన్‌లైన్‌లోనే అక్షరాలుగా మారుతుంది. సర్వర్‌లో Sarvam కీ ఉంటే (హోమ్‌లో "మైక్: సర్వం"), మీ గొంతు ఆడియో, సభ్యుల పేర్లు మా సర్వర్ ద్వారా Sarvam AI కి వెళ్తాయి. కీ లేకపోతే మీ బ్రౌజర్ ఆడియోను తన సర్వీస్‌కు (Chrome లో Google, Edge లో Microsoft) పంపుతుంది. ఆ సర్వీసులు మా చేతిలో లేవు.',
        'చదివి వినిపించడం: కీ ఉంటే ఆ మాటలు మా సర్వర్ ద్వారా Sarvam కి వెళ్లి గొంతుగా వస్తాయి. కీ లేకపోతే ఫోన్ బ్రౌజర్ గొంతు, కొన్ని రికార్డ్ చేసిన మాటలు వాడుతుంది.',
        'యాప్‌కు ఒక వాక్యం అర్థం కాకపోతే, ఆ వాక్యం, సభ్యుల పేర్లు ఒకసారి మా సర్వర్ ద్వారా Gemini కి (దాని కీ లేకపోతే Sarvam చాట్ మోడల్‌కు) వెళ్తాయి. అది ఇచ్చిన అంకెలు ఎప్పుడూ చదివి వినిపిస్తాం, మీరు సరే అన్నాకే సేవ్ అవుతాయి.',
        'మా సర్వర్ వీటిలో ఏదీ దాచదు, రాసిపెట్టుకోదు. అకౌంట్లు లేవు, వేరే ట్రాకింగ్ లేదు.',
        'సెట్టింగ్స్‌లో "మరో ఫోన్ / ల్యాప్‌టాప్‌లో వాడండి" ఆన్ చేస్తేనే (మొదట ఆఫ్), సంఘం పుస్తకం మా సర్వర్‌లో ఉంటుంది, రెండు ఫోన్లు దాన్ని చూసుకోగలవు. లింక్ ఉన్నవారు చూడగలరు. ఆపితే ఈ ఫోన్ పంపడం ఆగుతుంది.',
        'వాట్సాప్: "వాట్సాప్‌లో పంపండి" నొక్కితేనే మినిట్స్ లేదా ఒక రసీదు వాట్సాప్‌లో తెరుచుకుంటుంది. మీరు అక్కడ పంపు నొక్కే వరకు ఏదీ వెళ్లదు.'] },
      { head: 'ఇంటర్నెట్ లేకుండా', body: [
        'ఒకసారి యాప్ లోడ్ అయ్యాక కీప్యాడ్, పుస్తకాలు, రిపోర్టులు, రసీదు చెక్ ఇంటర్నెట్ లేకుండా పనిచేస్తాయి.',
        'మాట ద్వారా చెప్పడానికి ఇంటర్నెట్ కావాలి.'] },
      { head: 'మేము ఎలా చెక్ చేశాం', body: [
        `తెలుగు, హిందీ, ఇంగ్లీష్‌లో ${n} వాక్యాల జాబితాను (టైప్ చేసిన మాటలు, నిజమైన గొంతు కాదు) యాప్ సరిగ్గా అర్థం చేసుకుంటుందో లేదో ఆటోమేటిక్ టెస్టులు చూస్తాయి. ${f}% కంటే తక్కువ అర్థమైతే టెస్ట్ ఫెయిల్ అవుతుంది.`,
        `రెండవ పరీక్షలో ${h.total} వాక్యాలు మార్పులకు ముందే రాసి లాక్ చేశాం: మొదటి సారి ${h.first}/${h.total} (${pct(h.first)}%), ఒక మార్పు తర్వాత ${h.after}/${h.total} (${pct(h.after)}%), ఆడియో పరీక్ష మార్పుల తర్వాత ${h.now}/${h.total} (${pct(h.now)}%; ఆడియో వాక్యాలు ఈ జాబితా నుండే తీశాం, కాబట్టి ఇది ఇక కొత్త పరీక్ష కాదు). ఇవి కూడా టైప్ చేసిన మాటలే, నిజమైన గొంతు కాదు. ఇంకా కొన్ని అర్థం కాని మాటలు ఉన్నాయి. మొదటి 181 వాక్యాల జాబితా ఇప్పుడు డెవ్ డేటా; అది కార్పస్‌తో కలుస్తుంది కాబట్టి దాన్ని కొత్తది అనం.`,
        `${k} ట్యాంపర్ టెస్టులు సేవ్ అయిన నమోదులను మార్చి లేదా తీసివేసి, చైన్ చెక్ లేదా రసీదు చెక్ పట్టుకుంటుందో చూస్తాయి.`,
        'రికార్డులు హాష్ చైన్‌తో కలిసి ఉంటాయి, కాబట్టి మధ్యలో మార్చినా లేదా తీసేసినా తెలిసిపోతుంది. చివరి నమోదులను కత్తిరిస్తే చైన్ పట్టుకోదు; సభ్యురాలు తన రసీదు చెక్ చేసినప్పుడే తెలుస్తుంది.',
        'ప్రతి మీటింగ్ మొదలైనప్పుడు సంఘం వివరాల (పేర్లు, మొదటి నిల్వలు, వడ్డీ రేటు, జరిమానా) ప్రత్యేక హాష్ గుర్తు కూడా సేవ్ అవుతుంది. ఆ తర్వాత సంఘం వివరాలు మార్చినా, '
          + 'లేదా అలాంటి బ్యాకప్ ఫైల్ మార్చినా, హెచ్చరిక వస్తుంది. పాత వెర్షన్‌లో చేసిన పుస్తకాలకు ఈ గుర్తు ఉండదు, వాటిలో సంఘం వివరాలకు రక్షణ లేదు. అన్ని హాష్‌లను '
          + 'మళ్లీ లెక్కించి మార్చేవారిని సభ్యుల రసీదులే పట్టిస్తాయి.'] },
      { head: 'ఇంకా చెక్ చేయనివి', unchecked: true, body: [
        'నిజమైన సంఘం సభ్యులు దీన్ని వాడడం',
        'శబ్దం ఉన్న గదిలో, నిజమైన ఫోన్లలో మాట సరిగ్గా వినడం',
        'తక్కువ ధర ఫోన్లలో వేగం',
        'రెండు నిజమైన ఫోన్ల మధ్య సింక్ (బ్రౌజర్ టెస్టుల్లో మాత్రమే చూశాం)'] },
    ],
  },
  hi: {
    title: 'इस ऐप और आपके डेटा के बारे में',
    sections: [
      { head: 'आपका डेटा कहां रहता है', body: [
        'आपका ग्रुप, सदस्य, बैठक के रिकॉर्ड और सेटिंग इसी फोन के ब्राउज़र (IndexedDB) में सेव होते हैं।',
        '"दूसरे फ़ोन / लैपटॉप पर चलाएँ" चालू न करें तो हमारे सर्वर पर कुछ सेव नहीं होता। सर्वर सिर्फ ऐप की फाइलें भेजता है।'] },
      { head: 'फोन से बाहर क्या जाता है', body: [
        'आपकी बात ऑनलाइन ही शब्दों में बदलती है। सर्वर पर Sarvam कुंजी हो (होम पर "माइक: सर्वम"), तो आपकी आवाज़ का ऑडियो और सदस्यों के नाम हमारे सर्वर से होकर Sarvam AI को जाते हैं। कुंजी न हो तो आपका ब्राउज़र ऑडियो अपनी सर्विस (Chrome में Google, Edge में Microsoft) को भेजता है। उन सर्विसों पर हमारा कंट्रोल नहीं है।',
        'बोलकर सुनाना: कुंजी हो तो वह पाठ हमारे सर्वर से Sarvam को जाता है और आवाज़ बनकर आता है। कुंजी न हो तो ब्राउज़र की आवाज़ और कुछ रिकॉर्ड की हुई बातें।',
        'ऐप कोई वाक्य न समझे, तो वह वाक्य और सदस्यों के नाम एक बार हमारे सर्वर से Gemini को (उसकी कुंजी न हो तो Sarvam चैट मॉडल को) जाते हैं। उसकी दी हुई रकम हमेशा पढ़कर सुनाई जाती है और आपके हां कहने पर ही सेव होती है।',
        'हमारा सर्वर इनमें से कुछ नहीं रखता, न लॉग करता है। कोई अकाउंट या एनालिटिक्स नहीं है।',
        'सेटिंग में "दूसरे फ़ोन / लैपटॉप पर चलाएँ" चालू करने पर ही (शुरू में बंद), समूह का खाता हमारे सर्वर पर रहता है और दोनों डिवाइस उसे बाँटते हैं। लिंक वाले इसे देख सकते हैं। बंद करने पर यह डिवाइस भेजना बंद कर देता है।',
        'व्हाट्सऐप: "व्हाट्सऐप पर भेजें" दबाने पर ही कार्यवृत्त या एक रसीद व्हाट्सऐप में खुलती है। आप वहां भेजें न दबाएं, तब तक कुछ नहीं जाता।'] },
      { head: 'बिना इंटरनेट', body: [
        'ऐप एक बार खुल जाने के बाद कीपैड, बही, रिपोर्ट और रसीद जांच बिना इंटरनेट चलते हैं।',
        'बोलकर बताने के लिए इंटरनेट चाहिए।'] },
      { head: 'हम कैसे जांचते हैं', body: [
        `तेलुगु, हिंदी और अंग्रेज़ी के ${n} वाक्यों की सूची (टाइप किया हुआ पाठ, असली आवाज़ नहीं) ऑटोमैटिक टेस्ट ऐप के पार्सर से चलाते हैं। ${f}% से कम समझ आए तो टेस्ट फेल हो जाता है।`,
        `दूसरी परीक्षा सूची के ${h.total} वाक्य पार्सर बदलने से पहले लिखकर लॉक किए: पहली बार ${h.first}/${h.total} (${pct(h.first)}%), एक पार्सर बदलाव के बाद ${h.after}/${h.total} (${pct(h.after)}%), ऑडियो परीक्षा के सुधारों के बाद ${h.now}/${h.total} (${pct(h.now)}%; ऑडियो वाक्य इसी सूची से लिए, इसलिए अब यह नई परीक्षा नहीं)। ये भी टाइप किया पाठ हैं, असली आवाज़ नहीं। कुछ गलतियां बाकी हैं। पहली 181 वाक्यों की सूची अब डेव डेटा है; वह कॉर्पस से मिलती है, इसलिए उसे नई नहीं कहते।`,
        `${k} टैंपर टेस्ट सेव की गई एंट्री बदलते या हटाते हैं और देखते हैं कि चेन जांच या रसीद जांच उसे पकड़ती है या नहीं।`,
        'रिकॉर्ड हैश चेन से जुड़े हैं, इसलिए बीच में बदलाव या हटाना पकड़ में आता है। आखिरी एंट्री काट देने को चेन नहीं पकड़ती; वह तब पता चलता है जब कोई सदस्य अपनी रसीद जांचती है।',
        'हर बैठक शुरू होते समय समूह के विवरण (नाम, शुरुआती बचत और कर्ज़, ब्याज दर, जुर्माना) की एक पहचान भी सेव होती है। उसके बाद समूह का विवरण या ऐसी बैकअप फ़ाइल '
          + 'बदलने पर चेतावनी आती है। पुराने संस्करण की बही में यह पहचान नहीं है, उनमें समूह का विवरण सुरक्षित नहीं है। सारे हैश दोबारा बनाकर बदलने वाले को सदस्यों '
          + 'की रसीदें ही पकड़ती हैं।'] },
      { head: 'जो अभी जांचा नहीं गया', unchecked: true, body: [
        'असली स्वयं सहायता समूह की सदस्यों का इसे इस्तेमाल करना',
        'शोर वाले कमरे में, असली फोन पर बोली पहचानने की सटीकता',
        'सस्ते फोन पर रफ्तार',
        'दो असली फोन के बीच लाइव सिंक (सिर्फ ब्राउज़र टेस्ट में जांचा)'] },
    ],
  },
  en: {
    title: 'About this app and your data',
    sections: [
      { head: 'Where your data is', body: [
        "Your group, members, meeting records and settings are saved in this phone's browser storage (IndexedDB).",
        'Nothing is saved on our server unless you turn on "Use on another device". Otherwise the server only sends the app files.'] },
      { head: 'What leaves the phone', body: [
        'Your voice is turned into text online. If this server has a Sarvam key (home shows "Mic: Sarvam"), the audio and the member names go through our server to Sarvam AI. Without the key, your browser sends the audio to its own service (Google in Chrome, Microsoft in Edge). We do not control those services.',
        "Read-back: with the key, the text to be read goes through our server to Sarvam, which returns the voice. Without it, the browser's voice and a few recorded prompts are used.",
        'A sentence the app cannot read is sent once, with the member names, through our server to Gemini (or to a Sarvam chat model when there is no Gemini key). The amounts it gives are always read back and saved only after your yes.',
        'Our server keeps and logs none of this. There are no accounts and no analytics.',
        'Only if you turn on "Use on another device" in Settings (off at first), the group books are kept on our server so two devices share them. Anyone with the link can see them. Turning it off stops this device sending.',
        'WhatsApp: the minutes or one receipt open in WhatsApp only when you tap "Send on WhatsApp". Nothing goes until you press send there.'] },
      { head: 'What works without internet', body: [
        'Once the app has loaded, the keypad, the books, the reports and the receipt check work without internet.',
        'Speaking to the app needs internet.'] },
      { head: 'How we check it', body: [
        `Automated tests run a list of ${n} Telugu, Hindi and English phrases (typed text, not real voices) through the app's parser. The test fails if fewer than ${f}% are understood.`,
        `A second list of ${h.total} phrases was written before any parser change and locked: ${h.first}/${h.total} (${pct(h.first)}%) on the first run, ${h.after}/${h.total} (${pct(h.after)}%) after one parser round, and ${h.now}/${h.total} (${pct(h.now)}%) after the audio-test fixes (not blind any more: the audio phrases came from this list). Also typed text, not real voices, and some misses remain. The earlier list of 181 phrases is now dev data; it overlaps the corpus, so we no longer call it unseen.`,
        `${k} tamper tests change or remove saved entries and check that the chain check or the receipt check catches it.`,
        'Records are linked in a hash chain, so a change or removal in the middle is detected. Cutting entries off the end is not caught by the chain; it shows only when a member checks her receipt.',
        'Each meeting also saves a fingerprint of the group setup (names, opening balances, rate, fine). If the saved setup, or a backup file made after a meeting, '
          + 'is edited afterwards, the warning shows. Books made by an older version have no fingerprint, so their group setup is not covered. Someone who edits the '
          + 'setup and re-hashes every entry is caught only by member receipts.'] },
      { head: 'Not checked yet', unchecked: true, body: [
        'Use by real self-help group members',
        'Voice accuracy on real phones in noisy rooms',
        'Speed on low-end phones',
        'Live sync between two real phones (checked only in browser tests)'] },
    ],
  },
};

/** The other languages have a shorter text; its last section is the list of what has not been checked yet. */
const extra = (l: Lang) => {
  const a = isExtra(l) ? PACKS[l]?.about : undefined;
  return a ? { title: a.title, sections: a.sections.map((s, i, all): AboutSection => (i === all.length - 1 ? { ...s, unchecked: true } : s)) } : CORE.en;
};

export const ABOUT = Object.fromEntries(LANGS.map((l) => [l, isExtra(l) ? extra(l) : CORE[l as CoreLang]])) as Record<Lang, { title: string; sections: AboutSection[] }>;
