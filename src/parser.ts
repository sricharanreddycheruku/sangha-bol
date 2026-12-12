import { HI_BELOW_100 } from './speechtest/numwords';
import { EXTRA_PURPOSES, EXTRA_SYNONYMS } from './lang/lexicon';
import { TE_REGIONAL_PURPOSES, TE_REGIONAL_SYNONYMS } from './lang/te_regional';

export type Field = 'savings' | 'instalment' | 'interest' | 'fine' | 'loan';
export type Cmd =
  | 'yes' | 'no' | 'present' | 'absent' | 'repeat' | 'next' | 'balance'
  | 'start' | 'close' | 'given' | 'nextmonth' | 'refuse' | 'sendfile' | 'all'
  | 'passbook' | 'months' | 'want' | 'for' | 'rupee' | 'percent' | 'year' | 'pause' | 'left';

export type Kind = 'num' | 'mult' | 'field' | 'cmd';
/** `exact` words are matched as written only, never by sound, so a new language cannot disturb the fuzzy matching of the others. */
export interface Syn { kind: Kind; key: string; words: string[]; exact?: boolean }

// One synonym table: Telugu script, romanised Telugu, Hindi, English.
export const DEFAULT_SYNONYMS: Syn[] = [
  { kind: 'num', key: '1.25', words: ['सवा', 'sava'] },
  { kind: 'num', key: '0', words: ['సున్నా', 'సున్న', 'జీరో', 'sunna', 'sunnaa', 'zero', 'shunya', 'शून्य', 'सिफर', 'sifar'] },
  { kind: 'num', key: '0.5', words: ['saadhe', 'sadhe', 'sade', 'साढ़े', 'साढे', 'साड़े', 'aadha', 'adha', 'आधा', 'ara', 'అర'] }
  ,{ kind: 'num', key: '0.75', words: ['paune', 'pone', 'पौने', 'ముప్పావు', 'muppavu'] },
  { kind: 'num', key: '1', words: ['ఒకటి', 'ఒక', 'ఒక్క', 'okati', 'oka', 'okka', 'ek', 'एक', 'one', 'వన్'] },
  { kind: 'num', key: '2', words: ['రెండు', 'rendu', 'do', 'दो', 'two', 'టూ'] },
  { kind: 'num', key: '3', words: ['మూడు', 'moodu', 'mudu', 'teen', 'तीन', 'three', 'త్రీ'] },
  { kind: 'num', key: '4', words: ['నాలుగు', 'naalugu', 'nalugu', 'chaar', 'चार', 'four', 'ఫోర్'] },
  { kind: 'num', key: '5', words: ['ఐదు', 'అయిదు', 'aidu', 'ayidu', 'paanch', 'panch', 'पांच', 'पाँच', 'five', 'ఫైవ్'] },
  { kind: 'num', key: '6', words: ['ఆరు', 'aaru', 'chhe', 'छह', 'six', 'సిక్స్'] },
  { kind: 'num', key: '7', words: ['ఏడు', 'edu', 'yedu', 'saat', 'सात', 'seven', 'సెవెన్'] },
  { kind: 'num', key: '8', words: ['ఎనిమిది', 'enimidi', 'aath', 'आठ', 'eight', 'ఎయిట్'] },
  { kind: 'num', key: '9', words: ['తొమ్మిది', 'tommidi', 'nau', 'नौ', 'nine', 'నైన్'] },
  { kind: 'num', key: '10', words: ['పది', 'padi', 'padhi', 'das', 'dus', 'dass', 'दस', 'ten', 'టెన్'] },
  { kind: 'num', key: '11', words: ['పదకొండు', 'padakondu', 'gyarah', 'ग्यारह', 'eleven'] },
  { kind: 'num', key: '12', words: ['పన్నెండు', 'pannendu', 'barah', 'बारह', 'twelve'] },
  { kind: 'num', key: '13', words: ['పదమూడు', 'padamoodu', 'terah', 'तेरह', 'thirteen'] },
  { kind: 'num', key: '14', words: ['పద్నాలుగు', 'పధ్నాలుగు', 'padnaalugu', 'padnalugu', 'chaudah', 'चौदह', 'fourteen'] },
  { kind: 'num', key: '15', words: ['పదిహేను', 'padihenu', 'padihaenu', 'pandrah', 'पंद्रह', 'fifteen'] },
  { kind: 'num', key: '16', words: ['పదహారు', 'padahaaru', 'padaharu', 'solah', 'सोलह', 'sixteen'] },
  { kind: 'num', key: '17', words: ['పదిహేడు', 'padihedu', 'satrah', 'सत्रह', 'seventeen'] },
  { kind: 'num', key: '18', words: ['పద్దెనిమిది', 'paddenimidi', 'atharah', 'अठारह', 'eighteen'] },
  { kind: 'num', key: '19', words: ['పంతొమ్మిది', 'pantommidi', 'unnis', 'उन्नीस', 'nineteen'] },
  { kind: 'num', key: '20', words: ['ఇరవై', 'ఇరవయ్యి', 'iravai', 'iravayyi', 'bees', 'बीस', 'twenty', 'ట్వంటీ', 'ఇరువది', 'iruvadi'] },
  { kind: 'num', key: '30', words: ['ముప్పై', 'ముప్పయ్యి', 'muppai', 'muppayyi', 'tees', 'तीस', 'thirty', 'థర్టీ', 'ముప్పది', 'muppadi'] },
  { kind: 'num', key: '40', words: ['నలభై', 'నలభయ్యి', 'నలబై', 'nalabhai', 'nalabai', 'nalabhayyi', 'chaalis', 'चालीस', 'forty', 'ఫార్టీ', 'నలుబది', 'nalubadi'] },
  { kind: 'num', key: '50', words: ['యాభై', 'యాభయ్యి', 'yabhai', 'yabhayyi', 'yabai', 'yaabhai', 'pachaas', 'पचास', 'fifty', 'ఫిఫ్టీ', 'యాబది', 'yaabadi', 'yabadi'] },
  { kind: 'num', key: '60', words: ['అరవై', 'అరవయ్యి', 'aravai', 'aravayyi', 'saath', 'साठ', 'sixty', 'సిక్స్టీ', 'అరువది', 'aruvadi'] },
  { kind: 'num', key: '70', words: ['డెబ్బై', 'డెబ్భై', 'డెబ్భయ్యి', 'debbai', 'debbhai', 'debbhayyi', 'sattar', 'सत्तर', 'seventy', 'సెవెంటీ', 'డెబ్బది', 'debbadi'] },
  { kind: 'num', key: '80', words: ['ఎనభై', 'ఎనభయ్యి', 'enabhai', 'enabhayyi', 'assi', 'अस्सी', 'eighty', 'ఎయిటీ', 'ఎనుబది', 'enubadi'] },
  { kind: 'num', key: '90', words: ['తొంభై', 'తొంభయ్యి', 'tombhai', 'tombhayyi', 'nabbe', 'नब्बे', 'ninety', 'నైంటీ', 'తొంబది', 'tombadi'] },
  { kind: 'num', key: '25', words: ['pachchis', 'pacchis', 'पच्चीस', 'పాతిక', 'paatika', 'pathika'] },
  // "noota" + "iravai" run together the way it is said
  { kind: 'num', key: '120', words: ['నూటిరవై', 'nootiravai'] },
  { kind: 'num', key: '75', words: ['pachhattar', 'pachattar', 'पचहत्तर'] },
  { kind: 'num', key: '1.5', words: ['ఒకటిన్నర', 'okatinnara', 'రూపాయిన్నర', 'rupayinnara', 'rupaayinnara', 'dedh', 'डेढ़', 'डेढ'] },
  { kind: 'num', key: '2.5', words: ['రెండున్నర', 'rendunnara', 'dhai', 'adhai', 'ढाई'] },
  { kind: 'num', key: '3.5', words: ['మూడున్నర', 'moodunnara'] },
  { kind: 'num', key: '4.5', words: ['నాలుగున్నర', 'nalugunnara', 'naalugunnara'] },
  { kind: 'num', key: '5.5', words: ['ఐదున్నర', 'అయిదున్నర', 'aidunnara', 'ayidunnara'] },
  { kind: 'num', key: '6.5', words: ['ఆరున్నర', 'aarunnara'] },
  { kind: 'num', key: '7.5', words: ['ఏడున్నర', 'edunnara'] },
  { kind: 'num', key: '8.5', words: ['ఎనిమిదిన్నర', 'enimidinnara'] },
  { kind: 'num', key: '9.5', words: ['తొమ్మిదిన్నర', 'tommidinnara'] },
  { kind: 'num', key: '10.5', words: ['పదిన్నర', 'padinnara'] },
  { kind: 'num', key: '200', words: ['రెండొందలు', 'రెండొందల', 'rendondalu', 'rendondala'] },
  { kind: 'num', key: '300', words: ['మూడొందలు', 'మూడొందల', 'moodondalu', 'moodondala'] },
  { kind: 'num', key: '400', words: ['నాలుగొందలు', 'నాలుగొందల', 'nalugondalu', 'nalugondala'] },
  { kind: 'num', key: '500', words: ['ఐదొందలు', 'ఐదొందల', 'అయిదొందలు', 'aidondalu', 'aidondala', 'ఐనూరు', 'ఐన్నూరు', 'ainooru', 'ainnooru'] },
  { kind: 'num', key: '600', words: ['ఆరొందలు', 'ఆరొందల', 'arondalu', 'arondala'] },
  { kind: 'num', key: '700', words: ['ఏడొందలు', 'ఏడొందల', 'edondalu', 'edondala'] },
  { kind: 'num', key: '800', words: ['ఎనిమిదొందలు', 'ఎనిమిదొందల', 'enimidondalu', 'enimidondala'] },
  { kind: 'num', key: '900', words: ['తొమ్మిదొందలు', 'తొమ్మిదొందల', 'tommidondalu', 'tommidondala'] },
  { kind: 'mult', key: '100', words: ['వంద', 'వందా', 'vanda', 'వంతలు', 'వంతల', 'vantalu', 'vantala', 'నూరు', 'నూట', 'నూటి', 'nooru', 'noota', 'nooti', 'sau', 'सौ', 'హండ్రెడ్', 'హండ్రేడ్', 'hundred', 'hundreds'] },
  { kind: 'mult', key: '1000', words: ['వెయ్యి', 'veyyi', 'వేలు', 'velu', 'వేల', 'వేయి', 'vela', 'veyi', 'hazaar', 'hazar', 'hajaar', 'हज़ार', 'हजार', 'థౌజండ్', 'థౌసండ్', 'thousand'] },
  { kind: 'mult', key: '100000', words: ['లక్ష', 'లక్షా', 'laksha', 'lakh', 'lakhs', 'लाख'] },
  { kind: 'field', key: 'savings', words: ['పొదుపు', 'podupu', 'bachat', 'बचत', 'savings', 'saving', 'సేవింగ్స్', 'సేవింగ్', 'పోదుపు', 'podhupu', 'పొదుప', 'పొదుపా', 'podupa', 'పొత్తు', 'pottu'] },
  { kind: 'field', key: 'instalment', words: ['వాయిదా', 'vaayida', 'vayida', 'vaidha', 'vaida', 'vayidha', 'vaayidha', 'మాయదా', 'మాయిదా', 'మాయిద', 'మాయిడ', 'mayada', 'maayada', 'mayida', 'maayida', 'కిస్తీ', 'kisthi', 'kisht', 'किस्त', 'किश्त', 'कश्त', 'क़िस्त', 'क़िश्त', 'क़श्त', 'emi', 'ఈఎంఐ', 'ఇ ఎం ఐ', 'instalment', 'installment', 'ఇన్స్టాల్మెంట్', 'kist', 'kishtu', 'కంతు', 'kantu', 'kanthu',
    // "loan repayment 500" is the instalment, not a field of its own
    'loan repayment', 'loan repay', 'loan payment', 'loan instalment', 'loan installment', 'loan emi', 'loan kist', 'loan vayida', 'loan vaayida', 'repayment', 'repay',
    'appu vayida', 'appu vaayida', 'appu kisthi', 'అప్పు వాయిదా', 'అప్పు కిస్తీ', 'లోన్ వాయిదా', 'లోన్ కిస్తీ', 'లోన్ రీపేమెంట్', 'రీపేమెంట్', 'అప్పు చెల్లింపు', 'అప్పు చెల్లింపు',
    'लोन किस्त', 'लोन की किस्त', 'कर्ज़ किस्त', 'कर्ज की किस्त', 'कर्ज़ की किस्त', 'कर्ज़ वापसी', 'लोन वापसी', 'loan ki kist', 'karz ki kist', 'loan wapasi'] },
  { kind: 'field', key: 'interest', words: ['వడ్డీ', 'వడ్డి', 'vaddi', 'బడ్డీ', 'బడ్డి', 'baddi', 'baddee', 'byaaj', 'byaj', 'ब्याज', 'interest'] },
  { kind: 'field', key: 'loan', words: ['అప్పు', 'appu', 'karz', 'karza', 'कर्ज़', 'कर्ज', 'loan', 'లోన్', 'రుణం', 'runam', 'लोन', 'ऋण'] },
  { kind: 'field', key: 'fine', words: ['జరిమానా', 'jarimana', 'jurmana', 'जुर्माना', 'fine', 'పెనాల్టీ', 'penalty'] },
  { kind: 'cmd', key: 'yes', words: ['సరే', 'సయి', 'sare', 'haan', 'हाँ', 'हां', 'yes', 'అవును', 'avunu', 'సరేనండి', 'sarenandi', 'అవునండి', 'avunandi', 'అలాగే', 'alaage', 'alage', 'ఓకే', 'ok', 'okay', 'theek hai', 'ठीक है', 'ji haan', 'జీ హా', 'all as due', 'as due', 'అన్నీ', 'అన్ని', 'anni', 'annii',
    // "that is right, write it": the read-back is agreed
    'సరిగ్గా ఉంది', 'సరిగానే ఉంది', 'sariga undi', 'sarigga undi', 'sariganey undi', 'రాసుకోండి', 'రాయండి', 'raasukondi', 'rasukondi', 'raayandi', 'rayandi',
    'likh lo', 'likh lijiye', 'लिख लो', 'लिख लीजिए', 'लिख लीजिये', 'save karo', 'save kar do', 'सेव करो', 'सेव कर दो', 'save it', 'save that', 'write it', 'write it down',
    'రైట్', 'perfect', 'exactly', 'aunu', 'haanji', 'हाँजी', 'ओके', 'bilkul', 'बिल्कुल'] },
  { kind: 'cmd', key: 'no', words: ['కాదు', 'కాదండి', 'kaadu', 'kadu', 'kaadandi', 'nahi', 'nahin', 'नहीं', 'नही', 'galat', 'गलत', 'no',
    // "change that to 150", "badal do", "maarchandi": the amount read back is to be replaced
    'not that', 'change it', 'change that', 'change it to', 'change that to', 'make it', 'make that', 'badlo', 'badal do', 'बदलो', 'बदल दो', 'badal dijiye', 'बदल दीजिए',
    'maarchu', 'marchu', 'maarchandi', 'marchandi', 'మార్చు', 'మార్చండి', 'adi kaadu', 'అది కాదు', 'vo nahi', 'वो नहीं',
    // "correct it", "sari cheyyandi", "gadbad hai": the line read back is wrong
    'correct it', 'correct that', 'sari cheyyandi', 'sari cheyyi', 'సరిచేయండి', 'సరి చేయండి', 'गड़बड़', 'gadbad', 'nah', 'mistake', 'undo', 'wrong', 'incorrect',
    // "sorry I mean 300": the amount just said is taken back
    'sorry i mean', 'सॉरी मेरा मतलब', 'sorry mera matlab'] },
  { kind: 'cmd', key: 'present', words: ['ఉన్నాను', 'ఉన్నా', 'ఉన్నానండి', 'ఉన్నానండీ', 'ఉన్నాం', 'ఉన్నారు', 'unnanu', 'unnaanu', 'unnanandi', 'unnaam', 'unnaaru', 'unna', 'వచ్చాను', 'vachhanu', 'vachanu', 'వచ్చింది', 'వచ్చిందండి', 'vachindi', 'vacchindi', 'vachindandi', 'హాజరు', 'హాజరున్నాను', 'వచ్చానండి', 'vachanandi', 'आई है', 'aayi hai', 'hajaru', 'haazir', 'hazir', 'maujood', 'मौजूद', 'yahan hoon', 'यहाँ हूँ', 'हाज़िर', 'हाजिर', 'उपस्थित', 'upasthit', 'present', 'here', 'aa gayi', 'aa gayee', 'aa gaya', 'आ गई', 'आ गयी', 'आ गया'] },
  { kind: 'cmd', key: 'absent', words: ['రాలేదు', 'రాలేదండి', 'రాలేదండీ', 'రాలేదమ్మా', 'రాలే', 'లేరు', 'leru', 'లేదు', 'ledu', 'ledhu', 'gairhajaru', 'గైర్హాజరు', 'nahi aayi', 'nahi aaya', 'नहीं आई', 'नहीं आया', 'aayi nahi', 'aaya nahi', 'aaye nahi', 'आई नहीं', 'आया नहीं', 'आए नहीं', 'आयी नहीं', 'raale', 'raaledu', 'raledu', 'raadu',
    // "nahi aa payi" (could not come), "nahi aayegi" (will not come)
    'वो नहीं आई', 'वो नहीं आयी', 'वह नहीं आई', 'वह नहीं आयी', 'vo nahi aayi', 'woh nahi aayi', 'wo nahi aayi', 'nahi aa payi', 'nahi aa paayi', 'aa nahi payi', 'aa nahi paayi', 'nahi aayegi', 'nahi aayengi', 'aayegi nahi', 'नहीं आ पाई', 'नहीं आ पायी', 'नहीं आएगी', 'नहीं आयेगी', 'raaledandi', 'raledandi', 'సెలవు', 'సెలవులో', 'selavu', 'selavulo', 'छुट्टी', 'chutti', 'chhutti', 'on leave', 'absent', 'gairhaazir', 'gairhazir', 'गैरहाजिर', 'गैरहाज़िर', 'ग़ैरहाज़िर', 'is sick', 'sick today', 'leave lo undi', 'gone to town', 'went to town', 'bimar hai', 'बीमार है', 'unwell', 'not well'] },
  { kind: 'cmd', key: 'repeat', words: ['malli cheppu', 'మళ్ళీ చెప్పు', 'మళ్లీ చెప్పు', 'మళ్ళీ ఒకసారి చెప్పు', 'మళ్ళీ చెప్పండి', 'మళ్లీ చెప్పండి', 'malli cheppandi', 'phir se', 'dobara boliye', 'ఇంకోసారి చెప్పు', 'inkosari cheppu', 'inkosari cheppandi', 'ఇంకోసారి చెప్పండి', 'फिर से', 'phir se bolo', 'say that again', 'once again', 'once more', 'say again', 'repeat',
    'ఇంకోసారి', 'ఇంకొకసారి', 'inkosari', 'inkokasari', 'malli okasari', 'మళ్ళీ ఒకసారి', 'phir bolo', 'फिर बोलो', 'fir se', 'fir se bolo', 'dobara', 'दोबारा', 'come again', 'pardon',
    'వినపడలేదు', 'vinapadaledu', 'सुनाई नहीं दिया', 'sunai nahi diya', "didn't hear", 'didn t hear', 'did not hear',
    // the same "one more time" family the meaning list below knows
    'మరోసారి', 'మరొకసారి', 'marosari', 'marokasari'] },
  { kind: 'cmd', key: 'next', words: ['తర్వాతి', 'tarvati', 'tarvaati', 'తర్వాత', 'తరువాత', 'tarvata', 'taruvata', 'తరువాతి', 'agla', 'अगला', 'నెక్స్ట్', 'next'] },
  { kind: 'cmd', key: 'pause', words: ['ఆగు', 'ఆపు', 'aagu', 'aapu', 'ruko', 'रुको', 'ruk jao', 'रुक जाओ', 'aagandi', 'ఆగండి', 'hold on', 'wait', 'pause', 'stop', 'रुकिए', 'rukiye', 'one minute', 'just a minute', 'ek minute', 'एक मिनट'] },
  { kind: 'cmd', key: 'balance', words: ['naa balance entha', 'నా బ్యాలెన్స్ ఎంత',
    // "Lakshmi appu inka entha undi": a question about what she owes, never a new loan
    'అప్పు ఇంకా ఎంత', 'అప్పు ఎంత ఉంది', 'అప్పు ఎంత బాకీ', 'ఇంకా ఎంత బాకీ', 'బాకీ ఎంత', 'బాకీ ఇంకా ఎంత', 'appu inka entha', 'appu entha undi', 'baki entha', 'baaki entha',
    'कितना बाकी', 'कितना बाक़ी', 'बाकी कितना', 'कर्ज कितना बाकी', 'कितना कर्ज बाकी', 'kitna baki', 'kitna baaki', 'how much loan is left', 'loan left', 'balance', 'బ్యాలెన్స్', 'బ్యాలెన్సు', 'బాలెన్స్', 'బ్యాలన్స్', 'बैलेंस', 'बैलेन्स'] },
  { kind: 'cmd', key: 'left', words: ['inka evaru migilaru', 'ఇంకా ఎవరు మిగిలారు', 'ఇంకెవరు మిగిలారు', 'inkevaru migilaru', 'evaru migilaru', 'ఎవరు మిగిలారు', 'ఎవరు మిగిలి ఉన్నారు',
    'kaun baaki hai', 'kaun baki hai', 'कौन बाकी है', 'कौन बाक़ी है', 'कौन बचा है', 'kaun bacha hai', 'who is left', "who's left", 'who are left', 'who is remaining', 'who is pending'] },
  { kind: 'cmd', key: 'start', words: ['meeting modalu pettu', 'మీటింగ్ మొదలు పెట్టు', 'మీటింగ్ మొదలుపెట్టు', 'మీటింగ్ స్టార్ట్', 'మీటింగ్ మొదలెట్టు', 'మొదలెట్టు', 'మొదలు పెడదాం', 'మొదలుపెడదాం', 'స్టార్ట్', 'meeting start', 'start', 'మొదలు పెట్టు', 'మొదలు పెట్టండి', 'మొదలుపెట్టు', 'మొదలుపెట్టండి', 'modalu pettandi', 'modalupettu', 'meeting shuru karo', 'meeting start karo', 'meeting shuru', 'मीटिंग शुरू करो', 'शुरू करो', 'शुरू करें', 'start meeting', 'begin meeting'] },
  { kind: 'cmd', key: 'close', words: ['meeting mugimpu', 'meeting close', 'మీటింగ్ క్లోజ్', 'క్లోజ్', 'మీటింగ్ అయిపోయింది', 'మీటింగ్ ముగిసింది', 'మీటింగ్ ముగింపు', 'meeting ayipoyindi', 'meeting aipoyindi', 'meeting mugisindi', 'meeting ayipoyindi',  'ముగింపు', 'ముగించు', 'ముగించండి', 'ముగిద్దాం', 'ముగిద్దామండి', 'mugiddam', 'mugiddamandi', 'mugimpu', 'meeting khatam', 'meeting khatam karo', 'मीटिंग खत्म', 'मीटिंग बंद', 'खत्म करो', 'close meeting', 'end meeting', 'meeting end', 'close the meeting', 'end the meeting', 'meeting mugiddam', 'మీటింగ్ ముగిద్దాం', 'మీటింగ్ ముగించు', 'meeting band karo', 'meeting band', 'मीटिंग बंद करो', 'मीटिंग खत्म करो', 'मीटिंग ख़त्म करो'] },
  { kind: 'cmd', key: 'given', words: ['ivvandi', 'ఇవ్వండి', 'ఇవ్వు', 'ఇద్దాం', 'ఇస్తాం', 'iddam', 'istam', 'de do', 'दे दो', 'दें', 'give', 'ivvachu', 'ఇవ్వచ్చు', 'dijiye', 'दीजिए', 'दीजिये',
    'ఇచ్చేయండి', 'ఇచ్చెయ్యండి', 'ఇచ్చేయి', 'ichheyandi', 'icheyandi', 'ichcheyandi', 'ichheyyandi', 'approve', 'approved', 'sanction', 'sanctioned'] },
  { kind: 'cmd', key: 'nextmonth', words: ['vachhe nela', 'vache nela', 'వచ్చే నెల', 'agle mahine', 'अगले महीने', 'next month', 'next week', 'agle hafte', 'अगले हफ्ते', 'vachhe vaaram', 'వచ్చే వారం'] },
  { kind: 'cmd', key: 'refuse', words: ['vaddu', 'వద్దు', 'cancel', 'refuse', 'క్యాన్సిల్', 'ivvoddu', 'ivvaddu', 'ఇవ్వొద్దు', 'nahi dena', 'nahin dena', 'mat dena', 'न दें', 'न दो', 'नहीं देना', 'ivvaddu', 'ఇవ్వద్దు', 'వద్దండి', 'mat do', 'मत दो', 'मादो', 'मद्दो', 'maado', 'maddo', 'ivvakandi', 'ఇవ్వకండి', 'ivvaku', 'ఇవ్వకు', 'ivvoddandi', 'ఇవ్వొద్దండి', 'mat dijiye', 'मत दीजिए', 'मत दीजिये', 'mat dijie', 'मत देना', 'nahi dijiye', 'नहीं दीजिए'] },
  { kind: 'cmd', key: 'sendfile', words: ['file pampu', 'ఫైల్ పంపు', 'ఫైల్ పంపండి', 'ఫైల్ షేర్ చెయ్యి', 'file pampandi', 'file bhejo', 'फ़ाइल भेजो', 'फाइल भेजो', 'फाइल भेज दो', 'फ़ाइल भेज दो', 'file bhej do', 'send file', 'send the file'] },
  { kind: 'cmd', key: 'passbook', words: ['passbook', 'pass book', 'పాస్బుక్', 'పాస్ బుక్', 'पासबुक', 'पास बुक'] },
  { kind: 'cmd', key: 'months', words: ['nelalu', 'నెలలు', 'masalu', 'మాసాలు', 'nelala', 'నెలల', 'nela', 'నెల', 'months', 'month', 'mahine', 'महीने'] },
  { kind: 'cmd', key: 'want', words: ['kavali', 'కావాలి', 'కావలి', 'kaavali', 'chahiye', 'चाहिए', 'want', 'need'] },
  { kind: 'cmd', key: 'for', words: ['kosam', 'కోసం', 'liye', 'लिए', 'for'] },
  { kind: 'cmd', key: 'rupee', words: ['rupaayi', 'rupayi', 'రూపాయి', 'rupayala', 'రూపాయల', 'rupee', 'rupees', 'rupaye', 'रुपये', 'రూపాయలు', 'rupayalu', 'rupaayalu', 'rupaya', 'रुपया', 'रुपए', 'rupaiya', 'rupya'] },
  { kind: 'cmd', key: 'percent', words: ['శాతం', 'shaatam', 'shatam', 'percent', 'per cent', 'प्रतिशत', 'pratishat', 'parsent', 'persent', 'పర్సెంట్', 'परसेंट', 'pratishatam'] },
  { kind: 'cmd', key: 'year', words: ['సంవత్సరం', 'సంవత్సరాలు', 'ఏడాది', 'ఏళ్ళు', 'ఏళ్లు', 'ellu', 'yellu', 'samvatsaram', 'edaadi', 'year', 'years', 'saal', 'साल', 'वर्ष'] },
];

export const PURPOSES: Record<string, string> = {
  ...EXTRA_PURPOSES,
  ...TE_REGIONAL_PURPOSES,
  gedhe: 'buffalo', aavu: 'cow', pelliki: 'wedding', పెళ్లికి: 'wedding',
  polam: 'farming', పొలం: 'farming', vyaparam: 'business',
  ఆసుపత్రి: 'medical', చికిత్స: 'medical', mandhula: 'medical',
  mekala: 'goats', మేకల: 'goats', mekalu: 'goats', బకరీ: 'goats', bakri: 'goats', बकरी: 'goats', goats: 'goats', goat: 'goats',
  gedelu: 'buffalo', గేదెలు: 'buffalo', గేదెల: 'buffalo', gedela: 'buffalo', బర్రెలు: 'buffalo', బర్రెల: 'buffalo', burrelu: 'buffalo', burrela: 'buffalo', bhains: 'buffalo', buffalo: 'buffalo', buffaloes: 'buffalo',
  గేదె: 'buffalo', gede: 'buffalo', బర్రె: 'buffalo', burre: 'buffalo', school: 'education', ఆవు: 'cow', avu: 'cow',
  chaduvu: 'education', చదువు: 'education', padhai: 'education', education: 'education', studies: 'education',
  vaidyam: 'medical', వైద్యం: 'medical', ilaaj: 'medical', medical: 'medical', hospital: 'medical',
  pelli: 'wedding', పెళ్లి: 'wedding', shaadi: 'wedding', wedding: 'wedding', marriage: 'wedding',
  vyapaaram: 'business', వ్యాపారం: 'business', dukaan: 'business', business: 'business', shop: 'business',
  dukan: 'business', dukanam: 'business', దుకాణం: 'business', kirana: 'business', కిరాణా: 'business', किराना: 'business',
  aspatal: 'medical', अस्पताल: 'medical', దవాఖానా: 'medical',
  beej: 'farming', बीज: 'farming', khaad: 'farming', खाद: 'farming', vittanalu: 'farming', విత్తనాలు: 'farming', eruvulu: 'farming', ఎరువులు: 'farming', seeds: 'farming', fertiliser: 'farming', fertilizer: 'farming', tractor: 'farming', ట్రాక్టర్: 'farming',
  vyavasayam: 'farming', వ్యవసాయం: 'farming', kheti: 'farming', farming: 'farming', farm: 'farming',
  avula: 'cow', ఆవుల: 'cow', cow: 'cow', cows: 'cow', गाय: 'cow',
  पढ़ाई: 'education', पढाई: 'education', शिक्षा: 'education', इलाज: 'medical', शादी: 'wedding', दुकान: 'business', व्यापार: 'business',
  स्कूल: 'education', फीस: 'education', फ़ीस: 'education', స్కూల్: 'education', స్కూలు: 'education', ఫీజు: 'education', fees: 'education', fee: 'education',
  दवाई: 'medical', दवा: 'medical', dawai: 'medical', खेती: 'farming', भैंस: 'buffalo', भैंसें: 'buffalo', भैंसों: 'buffalo', बकरियों: 'goats',
};

// ---------- normalisation & transliteration ----------
const TE_CONS: Record<string, string> = {
  క: 'k', ఖ: 'kh', గ: 'g', ఘ: 'gh', ఙ: 'n', చ: 'ch', ఛ: 'chh', జ: 'j', ఝ: 'jh', ఞ: 'n',
  ట: 't', ఠ: 'th', డ: 'd', ఢ: 'dh', ణ: 'n', త: 't', థ: 'th', ద: 'd', ధ: 'dh', న: 'n',
  ప: 'p', ఫ: 'ph', బ: 'b', భ: 'bh', మ: 'm', య: 'y', ర: 'r', ల: 'l', వ: 'v', శ: 'sh',
  ష: 'sh', స: 's', హ: 'h', ళ: 'l', ఱ: 'r',
};
const TE_VOW: Record<string, string> = {
  అ: 'a', ఆ: 'aa', ఇ: 'i', ఈ: 'ee', ఉ: 'u', ఊ: 'oo', ఋ: 'ru', ఎ: 'e', ఏ: 'e', ఐ: 'ai', ఒ: 'o', ఓ: 'o', ఔ: 'au',
};
const TE_SIGN: Record<string, string> = {
  'ా': 'aa', 'ి': 'i', 'ీ': 'ee', 'ు': 'u', 'ూ': 'oo', 'ృ': 'ru', 'ె': 'e', 'ే': 'e', 'ై': 'ai', 'ొ': 'o', 'ో': 'o', 'ౌ': 'au',
};
const TE_DIGITS = '౦౧౨౩౪౫౬౭౮౯';
// Devanagari, so Hindi speech can be compared with names and words kept in Latin letters
const DV_CONS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh',
  ष: 'sh', स: 's', ह: 'h', ळ: 'l',
};
const DV_VOW: Record<string, string> = { अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ru', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऎ: 'e', ऒ: 'o' };
const DV_SIGN: Record<string, string> = { 'ॆ': 'e', 'ॊ': 'o', 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ru', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o' };

// Bengali, Gujarati, Odia, Tamil, Kannada and Malayalam keep the Devanagari letter order, so each letter is read as its Devanagari twin
const DEV_TWIN: [number, number][] = [[0x980, 0x9ff], [0xa80, 0xaff], [0xb00, 0xb7f], [0xb80, 0xbff], [0xc80, 0xcff], [0xd00, 0xd79]];
const CHILLU: Record<number, string> = { 0xd7a: 'ण', 0xd7b: 'न', 0xd7c: 'र', 0xd7d: 'ल', 0xd7e: 'ळ', 0xd7f: 'क' };
const devTwin = (c: string) => {
  const cp = c.codePointAt(0)!;
  if (cp < 0x980 || cp > 0xd7f) return c;
  if (CHILLU[cp]) return CHILLU[cp];
  const r = DEV_TWIN.find(([a, b]) => cp >= a && cp <= b);
  return r ? String.fromCodePoint(cp - (r[0] & ~0x7f) + 0x900) : c;
};

export function transliterate(s: string): string {
  let out = '';
  const ch = [...s].map(devTwin);
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    const nx = ch[i + 1];
    if (DV_CONS[c]) {
      out += DV_CONS[c];
      if (nx === '्') { i++; continue; }
      if (nx === '़') i++;
      const sg = ch[i + 1];
      if (sg && DV_SIGN[sg]) { out += DV_SIGN[sg]; i++; continue; }
      // a bare consonant at the end of a word carries no vowel in Hindi
      if (sg && /[\p{L}\p{M}]/u.test(sg)) out += 'a';
    } else if (DV_VOW[c]) out += DV_VOW[c];
    else if (c === 'ं' || c === 'ँ') out += 'n';
    else if (c === '़' || c === '्') continue;
    else if (TE_CONS[c]) {
      out += TE_CONS[c];
      if (nx === '్') { i++; continue; }
      if (nx && TE_SIGN[nx]) { out += TE_SIGN[nx]; i++; continue; }
      out += 'a';
    } else if (TE_VOW[c]) out += TE_VOW[c];
    else if (c === 'ం') out += 'm';
    else if (c === 'ః') out += 'h';
    else if (TE_SIGN[c] || c === '్') continue;
    else out += c;
  }
  return out;
}

export function normalise(text: string): string {
  let t = text.toLowerCase().replace(/[‌‍]/g, '');
  t = t.replace(/[౦-౯]/g, (d) => String(TE_DIGITS.indexOf(d))).replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
  // Bengali, Gujarati, Odia, Tamil, Kannada and Malayalam digits all sit at offset 6 of their block
  t = t.replace(/[\u09E6-\u09EF\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0CE6-\u0CEF\u0D66-\u0D6F]/g, (d) => String((d.codePointAt(0)! - 6) & 0xf));
  t = t.replace(/[₹]/g, ' ').replace(/\brs\b\.?/g, ' ');
  // Keep a minus even when the amount is typed next to a label or currency symbol.
  t = t.replace(/(^|[\s:(,])[-−–]\s*(?=\d)/g, '$1 minus ');
  // Only remove genuine thousands separators, in either 1,25,000 or 125,000 form.
  t = t.replace(/\d+(?:,\d+)+/g, (digits) => {
    const grouped = /^\d{1,3}(?:,\d{3})+$/.test(digits) || /^\d{1,2}(?:,\d{2})+,\d{3}$/.test(digits);
    return grouped ? digits.replace(/,/g, '') : digits;
  });
  // "వాయిదా500", "500rupees", "5k": a word stuck to a number is two words
  t = t.replace(/([\p{L}\p{M}])(?=\d)/gu, '$1 ').replace(/(\d)(?=\p{L})/gu, '$1 ').replace(/(\d) k\b/g, '$1 thousand');
  t = t.replace(/%/g, ' percent ');
  t = t.replace(/(\d)\.(?=\d)/g, '$1§');
  t = t.replace(/[,;.!?।]/g, ' , ');
  t = t.replace(/[^\p{L}\p{M}\p{N}\s,§]/gu, ' ').replace(/§/g, '.');
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Sound-alike form of romanised text, so spellings that sound the same compare equal:
 * Lakshmi / Laxmi / Latchmi, Venkayamma / Venkamma, aidu / ayidu, vaddi / vaddee.
 */
export function phon(s: string): string {
  let t = s.toLowerCase();
  t = t.replace(/x/g, 'ks').replace(/ksh/g, 'ks').replace(/tch/g, 'c').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/f/g, 'p');
  t = t.replace(/([bcdgjkpstz])h/g, '$1');
  t = t.replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u');
  t = t.replace(/([aeiou])m(?=[^aeiou\s])/g, '$1n');
  t = t.replace(/(.)\1+/g, '$1');
  return t;
}

export function lev(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

// ---------- lexicon ----------
interface Lex {
  single: Map<string, Syn>;
  phrases: { toks: string[]; syn: Syn }[];
  latin: [string, Syn][];
  soundMatches: Map<string, Syn | null>;
}
let current: Lex | null = null;
let extra: Syn[] = [];

export function setExtraSynonyms(list: Syn[]) { extra = list; current = null; }

// the group's member names by sound: "Bhavani" is a name, never a misheard "baavan" (52)
let memberSounds = new Set<string>();
let memberNames: string[] = [];
export function setMemberNames(names: string[]) {
  memberNames = [...names];
  memberSounds = new Set(names.flatMap((n) => normalise(n).split(' ')).filter(Boolean).map((w) => phon(/[a-z]/.test(w) ? w : transliterate(w))));
}

/** Parse editable lines like "podhupu = savings": each line maps a spoken word to a known meaning. */
export function parseSynonymLines(text: string): Syn[] {
  const out: Syn[] = [];
  for (const line of text.split('\n')) {
    const [w, k] = line.split('=').map((x) => x?.trim());
    if (!w || !k) continue;
    const base = DEFAULT_SYNONYMS.find((s) => s.key === k || s.words.includes(k.toLowerCase()));
    if (base) out.push({ kind: base.kind, key: base.key, words: [w.toLowerCase()] });
  }
  return out;
}

function lex(): Lex {
  if (current) return current;
  const single = new Map<string, Syn>();
  const phrases: Lex['phrases'] = [];
  const latin: [string, Syn][] = [];
  // every Hindi number word 1-99, so none of them has to be listed by hand above
  const hindi: Syn[] = HI_BELOW_100.slice(1).map((w, i) => ({ kind: 'num', key: String(i + 1), words: [w] }));
  for (const syn of [...extra, ...DEFAULT_SYNONYMS, ...hindi, ...EXTRA_SYNONYMS, ...TE_REGIONAL_SYNONYMS]) {
    for (const w of syn.words) {
      const nw = normalise(w);
      const toks = nw.split(' ');
      if (toks.length > 1) phrases.push({ toks, syn });
      else if (!single.has(nw)) single.set(nw, syn);
      const lat = /[a-z]/.test(nw) ? nw : transliterate(nw);
      if (toks.length === 1 && !syn.exact) latin.push([phon(lat), syn]);
    }
  }
  phrases.sort((a, b) => b.toks.length - a.toks.length);
  current = { single, phrases, latin, soundMatches: new Map() };
  return current;
}

const SUFFIXES = ['ల', 'లు', 'కి', 'కు', 'ని', 'ను', 'la', 'lu', 'ki', 'ku', 'ni', 'nu'];

/** Look up one token: exact, then suffix-stripped, then closest romanised match. */
// "ఆమె వాయిదా 800 కట్టింది": who paid and the verb for paying are not commands ("కట్టింది" sounds near "కాదండి")
const PAY_WORDS = new Set(['ఆమె', 'ame', 'aame', 'కట్టింది', 'కట్టారు', 'కట్టాను', 'కట్టిన', 'కట్టు', 'కట్టండి', 'kattindi', 'kattaru', 'kattanu', 'kattandi',
  'ఇచ్చింది', 'ఇచ్చారు', 'ఇచ్చాను', 'ichindi', 'icchindi', 'ichharu', 'icharu', 'ichanu', 'చెల్లించింది', 'చెల్లించారు', 'chellinchindi', 'chellincharu',
  'दिया', 'दिए', 'दी', 'diya', 'diye', 'jama', 'जमा', 'paid', 'gave', 'pays']);

export function lookup(tok: string): Syn | null {
  const L = lex();
  const hit = L.single.get(tok);
  if (hit) return hit;
  if (PAY_WORDS.has(tok)) return null;
  for (const s of SUFFIXES) {
    if (tok.length > s.length + 2 && tok.endsWith(s)) {
      const h = L.single.get(tok.slice(0, -s.length));
      if (h) return h;
    }
  }
  // a loan purpose such as "पढ़ाई" (sounds like "padi") is never a number
  if (PURPOSES[tok] || PURPOSES[transliterate(tok)]) return null;
  const lat = phon(/[a-z]/.test(tok) ? tok : transliterate(tok));
  if (lat.length < 4 || /\d/.test(lat)) return null;
  if (memberSounds.has(lat) || SUFFIXES.some((x) => lat.endsWith(x) && memberSounds.has(lat.slice(0, -x.length)))) return null;
  if (splitNumbers(tok)) return null;
  if (L.soundMatches.has(lat)) return L.soundMatches.get(lat) ?? null;
  let limit = lat.length >= 7 ? 2 : lat.length >= 5 ? 1 : 0;
  let best: Syn | null = null, bestD = limit + 1;
  for (const [w, syn] of L.latin) {
    if (Math.abs(w.length - lat.length) > Math.min(limit, bestD)) continue;
    // a short word heard as a number may differ by one changed letter, not an added one ("बारिश" is not "बाईस")
    if (lat.length < 7 && w.length !== lat.length && isAmount(syn)) continue;
    const d = lev(lat, w);
    // a money word heard badly ("ఆయిదా" for "వాయిదా") must never become a number, so a tie goes to the other word
    if (d < bestD || (d === bestD && best && isAmount(best) && !isAmount(syn))) { bestD = d; best = syn; }
  }
  // short words only match on sound, longer ones may differ by one or two letters
  if (best && best.kind === 'cmd' && (best.key === 'no' || best.key === 'yes' || best.key === 'present' || best.key === 'absent')) limit = Math.min(limit, 1);
  const match = bestD <= limit ? best : null;
  if (L.soundMatches.size >= 512) L.soundMatches.clear();
  L.soundMatches.set(lat, match);
  return match;
}

const isAmount = (s: Syn) => s.kind === 'num' || s.kind === 'mult';

/** True when the word is exactly a number, money or command word (no sound-alike guessing), so it cannot be part of a name. */
export function knownWord(w: string): boolean {
  const L = lex();
  const n = normalise(w);
  return L.single.has(n) || L.phrases.some((p) => p.toks.length === 1 && p.toks[0] === n);
}

/** Number word with an optional ending, no fuzzy matching. */
function numberWord(w: string): Syn | null {
  const L = lex();
  for (const cand of [w, ...SUFFIXES.filter((s) => w.length > s.length + 1 && w.endsWith(s)).map((s) => w.slice(0, -s.length))]) {
    const h = L.single.get(cand);
    if (h && (h.kind === 'num' || h.kind === 'mult')) return h;
  }
  return null;
}

/** "పదివేల" = padi + vela, "రెండువందలు" = rendu + vandalu. Null unless every piece is a number word. */
export function splitNumbers(w: string): Syn[] | null {
  const go = (rest: string): Syn[] | null => {
    if (!rest) return [];
    for (let i = rest.length; i >= 2; i--) {
      const h = numberWord(rest.slice(0, i));
      if (!h) continue;
      const tail = go(rest.slice(i));
      if (tail) return [h, ...tail];
    }
    return null;
  };
  const parts = go(w);
  return parts && parts.length > 1 ? parts : null;
}

const HALF_ENDS = ['న్నర', 'nnara'];
const JOINED_YEARS: Record<string, number> = {
  ఒకేడాది: 1, okedaadi: 1,
  రెండేళ్ళు: 2, రెండేళ్లు: 2, rendellu: 2,
  మూడేళ్ళు: 3, మూడేళ్లు: 3, moodellu: 3,
  నాలుగేళ్ళు: 4, నాలుగేళ్లు: 4, nalugellu: 4,
  ఐదేళ్ళు: 5, ఐదేళ్లు: 5, aidellu: 5,
};

export type Tok =
  | { t: 'num'; v: number } | { t: 'mult'; v: number } | { t: 'field'; f: Field }
  | { t: 'cmd'; c: Cmd; en?: true } | { t: 'sep' } | { t: 'word'; w: string };

const CUT_HUNDRED = new Set(['వన', 'వం', 'వంద్', 'వండి', 'వంత', 'vana', 'vam', 'vandi', 'vanta']);

// A request to fill the dues has its own command and cannot confirm a read-back.
const POSSESSIVE_TAIL = new Set(['ది', 'di']);
const PRESENT_EXACT = new Set(['వచ్చింది', 'vachindi', 'vacchindi', 'ochesindi']);
const ALL_DUE = /^(?:(?:అన్నీ|అన్ని)(?: వేసెయ్| వేయి| రాసుకో)?(?: అక్కా)?|(?:anni|annee)(?: raasko| raasey| vesey)?(?: akka)?|सब due भर दो|सारी रकम डाल दो(?: दीदी)?)$/;

// The phrase matcher allows one changed, missing, or extra character.
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length >= b.length)) === b.slice(i + Number(b.length >= a.length));
}

// Normalisation splits apostrophes: "doesn't need" arrives as "doesn t need".
const DECLINED_LOAN = /(?:^| )(?:(?:never|not|don t|doesn t|didn t|dont|doesnt|didnt) (?:need|want)(?! to(?: |$))|(?:avasaram|avasyaram) (?:ledu|ledhu)|(?:akkarledu|akkarledhu)|అవసరం లేదు|అక్కర్లేదు|అక్కరలేదు|(?:nahi|nahin) (?:chahiye|chahie)|(?:chahiye|chahie) (?:nahi|nahin)|(?:नहीं|नही) चाहिए|चाहिए (?:नहीं|नही))(?= |$)/;

const POLITE_DO = new Set(['kijiye', 'kijie', 'keejiye', 'कीजिए', 'कीजिये', 'कीजिऐ', 'చేయండి', 'చెయ్యండి', 'cheyandi', 'cheyyandi', 'చేయి', 'చెయ్యి', 'cheyi', 'cheyyi']);
// "ok wait", "theek hai, ruko": a wait said with a yes holds the read-back
const WAITS = /\b(wait|ruko|rukiye|ruk jao|hold on|aagu|aagandi|aapu|aapandi)\b|रुको|रुकिए|रुक जाओ|ఆగు|ఆగండి|ఆపు|ఆపండి/i;
const WHAT_WORDS = new Set(['ఏమిటి', 'ఏంటి', 'ఎంటి', 'ఏమిటండి', 'ఏంటండి', 'emiti', 'enti', 'entandi']);
export function tokenize(text: string, fuzzyNumbers?: WeakSet<Tok>): Tok[] {
  // "she is not here", "did not come" mean absent; "present" or "here" alone must not survive them
  const normalized = normalise(text);
  if (DECLINED_LOAN.test(normalized)) return [{ t: 'cmd', c: 'refuse' }];
  if (ALL_DUE.test(normalized.replace(/(?: ,)+$/, ''))) return [{ t: 'cmd', c: 'all' }];
  const spoken = normalized.replace(/(?:\bnot|\bnt|\b(?:did|does|do|has|have|is|was|had)n t|(?<!\w)n t) (?:here|present|come|came|coming)\b/g, 'absent')
    // "do not give" is a refusal; it must never read as the word "give"
    .replace(/\b(?:do not|don t|dont|do nt|not|no|won t|wont|never|can t|cant|cannot|can not) (?:give|lend|approve|sanction)\b/g, 'vaddu')
    // "ivvandi kaadu", "give no": a no right beside the give word is a refusal
    .replace(/(?:^| )(?:give|ivvandi|ఇవ్వండి|ivvachu|ఇవ్వచ్చు|de do|दे दो|dijiye|दीजिए|दीजिये) (?:kaadu|kadu|కాదు|no|not|nahi|nahin|नहीं|नही)(?= |$)/g, ' vaddu').split(' ').filter(Boolean);
  const L = lex();
  // a word split by the recogniser ("pod upu"): two pieces that are not words themselves make one money word
  const words: string[] = [];
  for (let i = 0; i < spoken.length; i++) {
    const joined = spoken[i + 1] === undefined ? '' : spoken[i] + spoken[i + 1];
    if (joined.length >= 6 && L.single.get(joined)?.kind === 'field' && !L.single.has(spoken[i]) && !L.single.has(spoken[i + 1])) { words.push(joined); i++; }
    else words.push(spoken[i]);
  }
  const out: Tok[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === ',') { out.push({ t: 'sep' }); continue; }
    // "shuru kijiye" (please start): kijiye is one letter from dijiye (give) but only means "please do"
    // "aaru velu cheyandi" (make it 6000): cheyandi is one letter from icheyandi (give) but only means "please do"
    if (POLITE_DO.has(w)) { out.push({ t: 'word', w }); continue; }
    let matched = false;
    for (const p of L.phrases) {
      if (p.toks.every((pt, k) => words[i + k] && (words[i + k] === pt || (pt.length >= 4 && withinOneEdit(words[i + k], pt))))) {
        out.push(toTok(p.syn));
        i += p.toks.length - 1;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    // "two hundred and fifty": the "and" joins the number, it does not end it
    const last = out[out.length - 1];
    if ((w === 'and' || w === 'aur') && last && last.t === 'mult' && last.v >= 100 && words[i + 1] && (/^\d/.test(words[i + 1]) || lookup(words[i + 1])?.kind === 'num')) continue;
    // "one and a half thousand": the half goes onto the number before it
    if (w === 'and' && last && last.t === 'num' && Number.isInteger(last.v) && last.v < 100) {
      const k = words[i + 1] === 'a' ? i + 2 : i + 1;
      if (words[k] === 'half') { out[out.length - 1] = { t: 'num', v: last.v + 0.5 }; i = k; continue; }
    }
    if (/^\d+(?:\.\d+)?$/.test(w)) { out.push({ t: 'num', v: Number(w) }); continue; }
    // "paise" is close to "pause" by sound, so keep it as a word for the amount guard
    if (PAISE.has(w)) { out.push({ t: 'word', w }); continue; }
    // "పొదుపు వన", "సేవింగ్స్ వం ది", "సేవింగ్స్ వండి": "vanda" cut short, taken as 100 only right after a money word
    if (CUT_HUNDRED.has(w) && last?.t === 'field') { out.push({ t: 'mult', v: 100 }); if (['ది', 'di', 'da', 'ద'].includes(words[i + 1])) i++; continue; }
    // "छह हज़ार कर दो" (make it 6000): the "दो" after "कर" is the verb, not the number 2
    if ((w === 'दो' || w === 'do') && (words[i - 1] === 'कर' || words[i - 1] === 'kar')) { out.push({ t: 'word', w }); continue; }
    if (PRESENT_EXACT.has(w)) { out.push({ t: 'cmd', c: 'present' }); continue; }
    if (JOINED_YEARS[w]) { out.push({ t: 'num', v: JOINED_YEARS[w] }, { t: 'cmd', c: 'year' }); continue; }
    // After a stated amount, "Bhavani di" says whose money it is. Keep the
    // possessive name even when its sound is close to a Hindi number.
    // "ఏడాదిన్నర" = a year and a half; before the sound match, which would hear it as "పదిన్నర" (10.5)
    const yearHalf = HALF_ENDS.find((e) => w.length > e.length + 1 && w.endsWith(e));
    const yearWord = yearHalf ? L.single.get(w.slice(0, -yearHalf.length)) : undefined;
    if (yearWord?.kind === 'cmd' && yearWord.key === 'year') { out.push({ t: 'num', v: 1.5 }, toTok(yearWord)); continue; }
    // the recogniser often splits it: "edadi nara", "ఏడాది నర"
    if (['nara', 'nnara', 'నర', 'న్నర'].includes(words[i + 1] ?? '')) {
      const y = lookup(w);
      if (y?.kind === 'cmd' && y.key === 'year') { out.push({ t: 'num', v: 1.5 }, toTok(y)); i++; continue; }
    }
    // "ఏమిటి ఇది" (what is this): a question word, never a number by sound (ఏమిటి is close to ఎనభై, 80)
    if (WHAT_WORDS.has(w)) { out.push({ t: 'word', w }); continue; }
    const syn = lookup(w);
    const followsAmount = last?.t === 'num' || last?.t === 'mult';
    const possessiveName = syn && isAmount(syn) && followsAmount && POSSESSIVE_TAIL.has(words[i + 1]) && !numberWord(w);
    if (syn && !possessiveName) {
      const token = toTok(syn);
      if (fuzzyNumbers && isAmount(syn) && !numberWord(w)) fuzzyNumbers.add(token);
      out.push(token);
      continue;
    }
    // "వెయ్యిన్నర" = one and a half thousand, "పదకొండున్నర" = 11.5
    const half = HALF_ENDS.find((e) => w.length > e.length + 1 && w.endsWith(e));
    const base = half ? numberWord(w.slice(0, -half.length)) : null;
    if (base) { out.push(...(base.kind === 'mult' ? [{ t: 'num', v: 1.5 } as Tok, toTok(base)] : [{ t: 'num', v: Number(base.key) + 0.5 } as Tok])); continue; }
    const parts = splitNumbers(w);
    if (parts) out.push(...parts.map(toTok)); else out.push({ t: 'word', w });
  }
  // A polite "sare" before an explicit refusal or deferral cannot confirm a pending loan.
  const postpones = out.some((k) => k.t === 'cmd' && k.c === 'nextmonth');
  const refuses = out.some((k) => k.t === 'cmd' && k.c === 'refuse');
  // "not 100, 200": a "not" right before an amount says that amount is wrong
  const notNum = out.map((k, i): Tok => (k.t === 'word' && k.w === 'not' && (out[i + 1]?.t === 'num' || out[i + 1]?.t === 'mult') ? { t: 'cmd', c: 'no', en: true } : k));
  // "not correct", "not ok": a not before a yes word is a no
  const tokens = notNum.map((k, i): Tok => { const n = notNum[i + 1]; return k.t === 'word' && k.w === 'not' && n?.t === 'cmd' && n.c === 'yes' ? { t: 'cmd', c: 'no', en: true } : k; });
  // "avunu kaadu kaadu", "theek hai ruko", "ok wait": a no, a wait, a repeat or a refusal outweighs a yes in the same sentence
  const stops = tokens.some((k) => k.t === 'cmd' && (k.c === 'no' || k.c === 'pause' || k.c === 'repeat'));
  if (!postpones && !refuses && !stops && !WAITS.test(text)) return tokens;
  return tokens.filter((k) => k.t !== 'cmd' || (k.c !== 'yes' && !(postpones && !refuses && k.c === 'given')));
}

function toTok(s: Syn): Tok {
  if (s.kind === 'num') return { t: 'num', v: Number(s.key) };
  if (s.kind === 'mult') return { t: 'mult', v: Number(s.key) };
  if (s.kind === 'field') return { t: 'field', f: s.key as Field };
  return { t: 'cmd', c: s.key as Cmd };
}

/** Sum a run of number tokens: "rendu vandala yabhai" = 250, "padi vela" = 10000. */
export function sumNumber(run: Tok[]): number {
  // "ఐదు వందలు ఐదు వందలు" and "1000 1000": the same amount said twice, not added
  const h = run.length / 2;
  if (Number.isInteger(h) && run.slice(0, h).every((k, i) => JSON.stringify(k) === JSON.stringify(run[h + i]))) run = run.slice(0, h);
  let total = 0, cur = 0, prevUnit = false, half = false, prevMult = 0;
  for (let i = 0; i < run.length; i++) {
    const k = run[i], nx = run[i + 1];
    // "sava do sau" = 225, "paune do sau" = 175: a quarter on or off the number that follows
    if (k.t === 'num' && (k.v === 1.25 || k.v === 0.75) && nx?.t === 'num' && nx.v >= 1) { run[i + 1] = { t: 'num', v: nx.v + (k.v === 1.25 ? 0.25 : -0.25) }; continue; }
    // "aadha lakh", "ara laksha": half of the multiplier
    if (k.t === 'num' && k.v === 0.5 && nx?.t === 'mult') { cur = 0.5; continue; }
    // "vanda vanda" is one hundred said twice, not a hundred hundreds
    if (k.t === 'mult' && k.v === prevMult) continue;
    prevMult = k.t === 'mult' ? k.v : 0;
    if (k.t === 'num') {
      // "saadhe teen sau": the half goes onto the number that follows it
      if (k.v === 0.5) { half = true; continue; }
      // "two fifty", "one twenty five": a single digit before a tens word means hundreds
      if (cur >= 1 && cur <= 9 && Number.isInteger(cur) && k.v >= 20 && k.v <= 90 && k.v % 10 === 0 && prevUnit) cur = cur * 100 + k.v;
      else cur += k.v;
      prevUnit = k.v >= 1 && k.v <= 9;
      if (half) { cur += 0.5; half = false; }
    }
    else if (k.t === 'mult') {
      prevUnit = false;
      if (k.v === 100) cur = (cur || 1) * 100;
      else { total += (cur || 1) * k.v; cur = 0; }
    }
  }
  return total + cur;
}

export function parseNumber(text: string): number | null {
  if (/\d\s*,\s*\d/.test(normalise(text)) || splitRate(text).doubt) return null;
  const run = tokenize(text).filter((k) => k.t === 'num' || k.t === 'mult');
  return run.length ? sumNumber(run) : null;
}

export interface Parsed {
  fields: Partial<Record<Field, number>>;
  corrections: { from: number; to: number; field?: Field }[];
  loose: number[];
  cmds: Cmd[];
  words: string[];
  /**
   * Why the amounts cannot be trusted: 'negative', 'paise', 'fraction' (not whole rupees), 'unresolved' (a money word
   * with no amount) or 'unclear' (a small number before a word not understood). Ask again when set.
   */
  doubt: string[];
}

const NUMERIC_RANGE = /\p{Nd}(?:\s*[-−–—]\s*|\s+(?:to|or|se|ya|से|या|నుంచి|లేదా|nunchi|leda)\s+)₹?\s*\p{Nd}|\bbetween\s+₹?\s*\p{Nd}+\s+and\s+₹?\s*\p{Nd}/iu;
// "half a year", "aadha saal": six months, not the year it would otherwise be read as
const HALF_YEAR = /(?:^|\s)(?:half|aadha|adha|आधा) (?:a |an )?(?:year|saal|साल)(?=\s|$)/gi;
const UNSAFE_AMOUNTS = new Set(['negative', 'paise', 'fraction', 'ambiguous-thousand', 'conflicting-amount', 'negated-payment', 'amount-range', 'conflicting-rate', 'rejected-rate', 'invalid-rate']);

export function hasUnsafeAmount(parsed: Parsed): boolean {
  return parsed.doubt.some((d) => UNSAFE_AMOUNTS.has(d));
}

const PAISE = new Set(['paise', 'paisa', 'paisalu', 'paisal', 'పైసలు', 'పైసా', 'పైసల', 'पैसे', 'पैसा']);
const MINUS = new Set(['minus', 'negative', 'మైనస్', 'माइनस']);

/** Drop an amount that has a sign or is in paise: it is not a plain rupee amount, so it is reported instead. */
function guardAmounts(toks: Tok[]): { toks: Tok[]; doubt: string[] } {
  const doubt: string[] = [];
  const out = [...toks];
  const isNum = (k?: Tok) => !!k && (k.t === 'num' || k.t === 'mult');
  for (let i = 0; i < out.length; i++) {
    const k = out[i];
    if (k.t === 'word' && MINUS.has(k.w) && isNum(out[i + 1])) {
      let j = i + 1;
      while (isNum(out[j])) j++;
      out.splice(i, j - i);
      doubt.push('negative');
      i--;
    } else if (k.t === 'word' && PAISE.has(k.w) && isNum(out[i - 1])) {
      let j = i;
      while (isNum(out[j - 1])) j--;
      out.splice(j, i - j + 1);
      doubt.push('paise');
      i = j - 1;
    }
  }
  return { toks: out, doubt };
}

/**
 * "100 savings 1000 instalment", "she paid 100 savings": when the first amount
 * comes before any money word, each number belongs to the money word after it.
 * Put the word first so the rest of the parser sees "savings 100 instalment 1000".
 */
/**
 * "appu 20000 lo 12 nelalaki", "loan 20000 mein 12 mahinon": the number right before a months word is the term of the
 * loan, not an amount. Only in a loan sentence that already named an amount before it, so "appu 500 nela" keeps 500.
 */
function dropLoanTerm(toks: Tok[]): Tok[] {
  if (!toks.some((k) => k.t === 'field' && k.f === 'loan')) return toks;
  const out = [...toks];
  for (let i = out.length - 1; i > 0; i--) {
    const k = out[i];
    if (k.t !== 'cmd' || (k.c !== 'months' && k.c !== 'year')) continue;
    let j = i - 1;
    while (j >= 0 && (out[j].t === 'num' || out[j].t === 'mult')) j--;
    if (j === i - 1) continue;
    // "loan 20000 12 months", "padi vela padi nelalu": in one run of numbers, what follows the last hundred or thousand is the term
    let b = i - 1;
    while (b > j && !((out[b] as { v: number }).v >= 100)) b--;
    const from = b > j && b < i - 1 ? b + 1 : j + 1;
    if (from === j + 1 && !out.slice(0, j + 1).some((x) => x.t === 'num' || x.t === 'mult')) continue;
    out.splice(from, i - from + 1);
    i = from;
  }
  return out;
}

function fieldFirst(toks: Tok[]): Tok[] {
  const first = toks.find((k) => k.t !== 'sep' && k.t !== 'word');
  if (!first || (first.t !== 'num' && first.t !== 'mult')) return toks;
  if (!toks.some((k) => k.t === 'field') || toks.some((k) => k.t === 'cmd' && k.c === 'no')) return toks;
  // "100 వాయిదా 500 వడ్డీ 50": an amount after the last money word means the words come first after all
  const lastField = toks.map((k) => k.t).lastIndexOf('field');
  if (toks.slice(lastField + 1).some((k) => k.t === 'num' || k.t === 'mult')) return toks;
  const out: Tok[] = [];
  let buf: Tok[] = [];
  for (const k of toks) {
    if (k.t === 'num' || k.t === 'mult') buf.push(k);
    else if (k.t === 'cmd' && k.c === 'rupee') continue;
    else if (k.t === 'field') { out.push(k, ...buf); buf = []; }
    else { out.push(...buf, k); buf = []; }
  }
  return [...out, ...buf];
}

// A denied payment may name the expected amount or mention a partial payment.
const DENIED_PAYMENT = /(?:^| )(?:did not pay|didn t pay|didnt pay|not paid|hasn t paid|hasnt paid|haven t paid|havent paid|never paid|paid (?:nothing|no)|kattaledu|kattaledhu|kattaled|kattale|కట్టలేదు|కట్టలేదండి|చెల్లించలేదు|jama (?:nahi|nahin)|(?:nahi|nahin) jama|जमा (?:नहीं|नही)|(?:नहीं|नही) जमा)(?= |$)/;

/**
 * Fields from one utterance. A number counts only after a money word,
 * unless exactly one field was asked for.
 */
// a paying verb: kattanu, kattesa, paid, jama, chukaya, bhar diya, vapas
// "vanda takkuva", "sau kam karo", "50 more": a change to an amount, not the amount itself
const RELATIVE = /(?:^| )(?:takkuva|thakkuva|తక్కువ|ekkuva|yekkuva|ఎక్కువ|kam|कम|zyada|jyada|ziyada|ज़्यादा|ज्यादा|less|more|extra|ఎక్స్ట్రా|ఎక్స్‌ట్రా|అదనంగా|అదనపు|adanamga|adanapu|अतिरिक्त|atirikt|एक्स्ट्रा)(?= |$)/;
const PAID = /(?:^| )(?:katt\S*|కట్ట\S*|కట్టే\S*|paid|repaid|pay|paying|returned|jama|जमा|chuka\S*|चुका\S*|bhara|bhar|भरा|भर|lautaya|लौटा\S*|wapas|vapas|वापस)(?= |$)/;
// part payments: "500 of the 1000", "500 out of 1000", "1000 lo 500", "1000 mein se 500" say what she paid out of what was due;
// only the smaller amount, the one paid, is kept. When the first is not the larger, both stay and the read-back asks.
const PART_OF = /(\d+) (?:out of|of)(?: the)? (\d+)/g;
// "appu 20000 lo 12 nelalu": a number before a months word is the loan's term, never a part paid
const TERM_AFTER = '(?!\\d| (?:nela\\S*|nelal\\S*|నెల\\S*|masa\\S*|మాస\\S*|month\\S*|mahin\\S*|महीन\\S*|saal|sal|साल|year\\S*|samvatsar\\S*|సంవత్సర\\S*)(?= |$))';
const PART_IN = new RegExp('(\\d+) (?:lo|లో|loo|mein se|me se|में से|मे से|mein|में) (\\d+)' + TERM_AFTER, 'g');
// "hazaar mein se paanch sau", "five hundred out of one thousand", "rendu velalo veyyi": amounts said in words
// on both sides of the joining word become digits first, so the rules above apply to them as well
const PART_JOIN = /^(?:out of|of the|of|lo|లో|loo|mein se|me se|में से|मे से)$/;
const numWords = (ws: string[]) => (ws.length && ws.every((w) => parseNumber(w) !== null) ? parseNumber(ws.join(' ')) : null);
function partDigits(text: string): string {
  const ws = text.split(/\s+/).flatMap((w) => (/..(lo|లో)$/.test(w) && parseNumber(w.slice(0, -2)) !== null ? [w.slice(0, -2), 'lo'] : [w]));
  for (let i = 1; i < ws.length - 1; i++) {
    const span = PART_JOIN.test(ws[i] + ' ' + ws[i + 1]) ? 2 : PART_JOIN.test(ws[i]) ? 1 : 0;
    if (!span) continue;
    let a = 0, b = 0, an: number | null = null, bn: number | null = null;
    for (let k = 1; k <= Math.min(4, i); k++) { const n = numWords(ws.slice(i - k, i)); if (n !== null) { a = k; an = n; } }
    for (let k = 1; k <= Math.min(4, ws.length - i - span); k++) { const n = numWords(ws.slice(i + span, i + span + k)); if (n !== null) { b = k; bn = n; } }
    if (!a || !b) continue;
    return [...ws.slice(0, i - a), String(an), ...ws.slice(i, i + span), String(bn), ...ws.slice(i + span + b)].join(' ');
  }
  return text;
}
export const partPaid = (text: string) => partDigits(text)
  .replace(PART_OF, (s, a, b) => (Number(a) < Number(b) ? a : s))
  .replace(PART_IN, (s, a, b) => (Number(b) < Number(a) ? b : s));
export function parseUtterance(text0: string, asked?: Field): Parsed {
  const text = partPaid(text0);
  if (NUMERIC_RANGE.test(text)) {
    return { fields: {}, corrections: [], loose: [], cmds: [], words: [], doubt: ['amount-range'] };
  }
  const normalized = normalise(text);
  if (DENIED_PAYMENT.test(normalized)) {
    return { fields: {}, corrections: [], loose: [], cmds: [], words: [], doubt: ['negated-payment'] };
  }
  // "vaddi nootiki okka rupayi" names a rate: the interest heard is that number, and the read-back asks about it
  const sr = splitRate(text);
  if (sr.doubt) return { fields: {}, corrections: [], loose: [], cmds: [], words: [], doubt: [sr.doubt] };
  if (sr.marked && sr.rate !== null) {
    const p = parseUtterance(sr.rest, asked);
    if (p.fields.interest === undefined) p.fields.interest = Math.round(sr.rate * 10000) / 100;
    return p;
  }
  // After an explicit rupee unit, "veyi" is the verb "put".
  const withUnit = normalized.replace(/(రూపాయి|రూపాయలు|rupaayi|rupayi|rupayalu) (వేయి|veyi)((?: ,)*)$/, '$1$3');
  const fuzzy = new WeakSet<Tok>();
  const g = guardAmounts(tokenize(withUnit, fuzzy));
  // In a correction, "aidu veyi" can mean either "put five" or "five thousand".
  if (/(?:^| )(?:వేయి|veyi)(?: ,)*$/.test(withUnit)) {
    const amounts = g.toks.filter((k) => k.t !== 'sep');
    const beforeThousand = amounts[amounts.length - 2];
    if (beforeThousand?.t === 'num' && beforeThousand.v > 0 && beforeThousand.v < 10
      && amounts.some((k) => k.t === 'cmd' && k.c === 'no')) {
      return { fields: {}, corrections: [], loose: [], cmds: [], words: [], doubt: [...g.doubt, 'ambiguous-thousand'] };
    }
  }
  if (RELATIVE.test(withUnit) && g.toks.some((k) => k.t === 'num' || k.t === 'mult')) {
    return { fields: {}, corrections: [], loose: [], cmds: [], words: [], doubt: [...g.doubt, 'relative'] };
  }
  const toks = dropLoanTerm(fieldFirst(g.toks));
  const res: Parsed = { fields: {}, corrections: [], loose: [], cmds: [], words: [], doubt: g.doubt };
  let field: Field | null = null;
  let run: Tok[] = [];
  let pendingWrong: { v: number; f: Field | null } | null = null;
  // "two hundred, not one hundred": the amount before an English "not" is the right one
  let keepRight: { v: number; f: Field | null } | null = null;
  let lastNum: { v: number; f: Field | null } | null = null;
  const conflicting = new Set<Field>();
  // "not 100, 200": a no before the first amount; that amount is wrong only if a second one follows
  let preNo = false, anyNum = false, preWrong = false;
  // a small number right before a word not understood ("4 వన్నెలు" for "4 వందలు") may be a misheard hundred
  let smallThenWord = false;

  const flush = (moreNums = false) => {
    if (!run.length) return;
    const v = sumNumber(run);
    run = [];
    // "किस्त 852.50": the recognizer ran two amounts into one; a rupee amount is always whole
    if (!Number.isInteger(v)) { res.doubt.push('fraction'); lastNum = null; field = null; return; }
    lastNum = { v, f: field };
    anyNum = true;
    if (keepRight) {
      const right: { v: number; f: Field | null } = keepRight;
      keepRight = null; lastNum = null; field = null;
      // "two hundred, not one": the one is a hundred
      const from = v < 10 && right.v >= 100 ? v * (right.v % 1000 === 0 ? 1000 : 100) : v;
      res.corrections.push({ from, to: right.v, field: right.f ?? undefined });
      return;
    }
    if (preNo && !pendingWrong) {
      pendingWrong = { v, f: field };
      preNo = false; preWrong = true; lastNum = null; field = null;
      res.cmds = res.cmds.filter((c) => c !== 'no');
      return;
    }
    if (pendingWrong) {
      // "bachat 100 not 100 make 200": the repeated wrong number right after "not" waits for the new number
      if (!preWrong && v === pendingWrong.v && moreNums) return;
      preWrong = false;
      const wrong = pendingWrong.v;
      const knownField = pendingWrong.f ?? field;
      const matches = knownField ? [] : (Object.keys(res.fields) as Field[]).filter((k) => res.fields[k] === wrong);
      const inferred = matches.length === 1 ? matches[0] : undefined;
      res.corrections.push({ from: wrong, to: v, field: knownField ?? inferred });
      if (inferred) delete res.fields[inferred];
      pendingWrong = null;
      field = null;
      return;
    }
    if (!field) { res.loose.push(v); return; }
    // A repeated figure is fine. Two different figures without a correction need a repeat.
    const previous = res.fields[field];
    if (previous !== undefined && previous !== v) {
      conflicting.add(field);
      delete res.fields[field];
    }
    if (!conflicting.has(field)) res.fields[field] = v;
    field = null;
  };

  for (let i = 0; i < toks.length; i++) {
    const k = toks[i];
    if (k.t === 'num' || k.t === 'mult') { run.push(k); continue; }
    const after = run.length > 0;
    flush(toks.slice(i + 1).some((x) => x.t === 'num' || x.t === 'mult'));
    const ln0 = lastNum as { v: number } | null;
    if (after && k.t === 'word' && ln0 && ln0.v < 10) smallThenWord = true;
    if (k.t === 'field') {
      if (field) res.doubt.push('unresolved');
      field = k.f;
    } else if (k.t === 'cmd') {
      if (k.c === 'no' && lastNum) {
        // "vanda kaadu, rendu vandalu": the last number was wrong
        const ln: { v: number; f: Field | null } = lastNum;
        if (ln.f && res.fields[ln.f] === ln.v) delete res.fields[ln.f];
        else res.loose = res.loose.filter((x) => x !== ln.v);
        if (k.en && rightBeforeNot(toks, i + 1, ln.v)) keepRight = ln; else pendingWrong = ln;
        lastNum = null;
      } else {
        if (k.c === 'no' && !anyNum) preNo = true;
        res.cmds.push(k.c);
      }
    } else if (k.t === 'word') res.words.push(k.w);
  }
  flush();
  if (field && !res.doubt.includes('unresolved')) res.doubt.push('unresolved');
  if (conflicting.size) res.doubt.push('conflicting-amount');
  if (pendingWrong && preWrong) {
    // "no, 200": only one amount, so it is the new one
    const pw: { v: number; f: Field | null } = pendingWrong;
    if (pw.f) res.fields[pw.f] = pw.v; else res.loose.push(pw.v);
  }
  if (pendingWrong) res.cmds.push('no');

  // "వెయ్యి అప్పు కట్టాను", "I paid 1000 loan": paying toward the loan is the instalment, never a new loan
  if (res.fields.loan !== undefined && res.fields.instalment === undefined && PAID.test(normalized)) {
    res.fields.instalment = res.fields.loan;
    delete res.fields.loan;
  }

  // "आज बारिश हुई थी": one number guessed from a sound-alike among other words is not an amount said
  const amountToks = g.toks.filter((k) => k.t === 'num' || k.t === 'mult');
  if (amountToks.length === 1 && fuzzy.has(amountToks[0]) && res.words.length >= 2 && res.loose.length === 1
    && !Object.keys(res.fields).length && !res.corrections.length) res.loose = [];
  // one loose number and a field was asked for: the number belongs to that field
  if (asked && res.loose.length === 1 && Object.keys(res.fields).length === 0 && smallThenWord) res.doubt.push('unclear');
  else if (asked && res.loose.length === 1 && Object.keys(res.fields).length === 0) {
    res.fields[asked] = res.loose[0];
    res.loose = [];
  }
  return res;
}

/** "400, not 500": one other amount right after the "not" and none after it. "100 not 100 make 200" is not this. */
function rightBeforeNot(toks: Tok[], start: number, before: number): boolean {
  const run: Tok[] = [];
  let i = start;
  while (toks[i] && (toks[i].t === 'num' || toks[i].t === 'mult')) run.push(toks[i++]);
  if (!run.length || sumNumber([...run]) === before) return false;
  return !toks.slice(i).some((k) => k.t === 'num' || k.t === 'mult');
}

/**
 * "కాదు, 400" said to the read-back: when the member gave one field, the lone amount replaces that field
 * instead of asking which field it is for.
 */
export function correctAtConfirm(p: Parsed, field?: Field): Parsed {
  if (!field || !p.cmds.includes('no') || p.loose.length !== 1 || Object.keys(p.fields).length || p.corrections.length) return p;
  return { ...p, fields: { [field]: p.loose[0] }, loose: [], cmds: p.cmds.filter((c) => c !== 'no') };
}

// Command words by meaning, so "కొత్త మీటింగ్", "nayi baithak" and "open the meeting" all start a meeting.
// Compared on the romanised sound-alike form; a word of 4 or more letters also matches longer words that start with it,
// unless it ends in $ ("sure$" must not match the name Surekha).
// `meeting` words only count when a meeting word is said too: "band" alone is not "close the meeting".
const MEETING_WORDS = ['meeting', 'meting', 'miting', 'mitting', 'sabha', 'samavesam', 'baithak', 'baitak'];
// `who` words, when given, must be said too: "kitna baaki hai" asks about money, "kaun baaki hai" about members.
const MEANS: Partial<Record<Cmd, { words?: string[]; meeting?: string[]; who?: string[] }>> = {
  start: {
    words: ['start', 'begin', 'modal', 'prarambh', 'praramb', 'arambh', 'shuru', 'shuroo'],
    meeting: ['open', 'kholo', 'kholiye', 'chalu', 'kotta', 'kotha', 'new', 'nayi', 'nai', 'naee', 'naya', 'pettu', 'pettandi'],
  },
  close: {
    words: ['clos', 'mugi', 'khatam', 'khatm', 'samapt', 'finish', 'kloj', 'kloz'],
    meeting: ['end', 'ended', 'band', 'bandh', 'over', 'done', 'aipoy', 'ayipoy', 'aipoi', 'ayipoi'],
  },
  yes: { words: ['sare', 'avun', 'alage', 'alaage', 'ok', 'okay', 'yes', 'yeah', 'yep', 'sure$', 'correct$', 'correcte$', 'right$', 'sahi$', 'bilkul', 'avnu$', 'sari$', 'karekt', 'haan', 'haa', 'ha', 'thik', 'theek'] },
  no: { words: ['kaadand', 'kaadamm', 'tappu', 'tappand', 'no', 'nope', 'wrong', 'incorrect', 'galat', 'galti', 'kaadu$', 'kaadhu$', 'nahi', 'nahin'] },
  next: { words: ['tarvat', 'taruvat', 'next', 'agla', 'agli', 'aage'] },
  repeat: { words: ['repeat', 'inkosar', 'inkokasar', 'marokasar', 'marosar', 'dobar', 'dubar', 'again', 'malli$', 'phir', 'fir'] },
  balance: { words: ['balanc', 'balens', 'byalen', 'bailen'] },
  left: { words: ['migil', 'baaki', 'baki$', 'bacha', 'bache', 'left$', 'remain', 'pending'], who: ['evar', 'evvar', 'yevar', 'inkevar', 'kaun', 'kon$', 'who', 'whos$'] },
};
const soundOf = (s: string) => phon(s.replace(/\$$/, '')) + (s.endsWith('$') ? '$' : '');
const meetingPhon = MEETING_WORDS.map(phon);
const DECISIONS = new Set<Cmd>(['yes', 'no', 'refuse', 'nextmonth', 'given', 'all', 'present', 'absent']);
const sounds = (w: string, list: string[]) => list.some((s) => (s.endsWith('$') ? w === s.slice(0, -1) : w === s || (s.length >= 4 && w.startsWith(s))));
function meansCmd(text: string, c: Cmd): boolean {
  const m = MEANS[c];
  if (!m) return false;
  const n = normalise(text);
  if (c === 'no' && /\bnot (?:correct|right)\b|\bsahi nahi/.test(n)) return true;
  if (c === 'next' && /\bmove on\b/.test(n)) return true;
  // "sahi nahi", "theek nahi": a no beside a yes word is a no
  if (c === 'yes' && meansCmd(text, 'no')) return false;
  const words = n.split(' ').filter((w) => w && w !== ',').map((w) => phon(transliterate(w)));
  if (m.who && !words.some((w) => sounds(w, m.who!.map(soundOf)))) return false;
  if (words.some((w) => sounds(w, (m.words ?? []).map(soundOf)))) return true;
  return !!m.meeting && words.some((w) => sounds(w, meetingPhon)) && words.some((w) => sounds(w, m.meeting!.map(soundOf)));
}

/** True if the text contains this command (any language, script or close variant). */
// "no change", "marpu ledu", "koi baat nahi", "parvaledu": a no-word that agrees. It is a yes only on its own, at the end or
// beside yes words; anything else after it ("no change savings 200", "no problem fix it") is read as usual.
const HARMLESS_NO = /\b(?:no (?:change|changes|problem)|(?:sare |sari )?marpu ledu|maarpu ledu|badl?aa?v nahi[n]?|koi baat nahi[n]?|parvaa?ledu|paravaa?ledu)\b|कोई बदलाव नहीं|बदलाव नहीं|कोई बात नहीं|మార్పు లేదు|పర్వాలేదు/gi;
export function harmlessYes(text: string): boolean {
  if (!text.match(HARMLESS_NO)) return false;
  const rest = text.replace(HARMLESS_NO, ' ').replace(/[.,!?।]/g, ' ').trim();
  if (!rest) return true;
  const toks = tokenize(rest).filter((k) => k.t !== 'sep');
  return toks.length > 0 && toks.every((k) => k.t === 'cmd' && k.c === 'yes');
}

export function hasCmd(text: string, c: Cmd): boolean {
  if (harmlessYes(text)) return c === 'yes';
  const cmds = tokenize(text).filter((k) => k.t === 'cmd');
  // a decision the word list heard (yes, no, refuse, next month, give) is never overruled by meaning
  const decided = cmds.some((k) => k.t === 'cmd' && DECISIONS.has(k.c));
  // "vachindi ledu": a came word with a not-came word is never present
  if (c === 'present' && cmds.some((k) => k.t === 'cmd' && k.c === 'absent')) return false;
  // "ok wait", "sare aagandi", "haan, phir se": a wait or a repeat beside a yes is never a yes
  if (c === 'yes' && (WAITS.test(text) || cmds.some((k) => k.t === 'cmd' && (k.c === 'pause' || k.c === 'repeat' || k.c === 'no')))) return false;
  const found = cmds.some((k) => k.t === 'cmd' && k.c === c) || (!decided && meansCmd(text, c));
  return found && ((c !== 'yes' && c !== 'given') || !hasUnsafeAmount(parseUtterance(text)));
}

/**
 * Of up to 5 recognizer guesses, pick the one that parses best. The amount due is never used to
 * settle a disagreement about what was paid. When the guesses disagree on a payment
 * amount or member ('amount'), on present against absent ('attendance') or on yes against no ('consent'),
 * `ambiguous` says so and `choices` holds the differing guesses: ask the secretary to choose.
 */
export function chooseAlternative(alts: string[], _expected: Partial<Record<Field, number>>, asked?: Field, members = memberNames) {
  let best = { text: alts[0] ?? '', parsed: parseUtterance(alts[0] ?? '', asked), score: -Infinity };
  const all = alts.map((a) => ({ a, p: parseUtterance(a, asked) }));
  for (const { a, p } of all) {
    const score = Object.keys(p.fields).length * 10 + p.cmds.length * 5 + p.corrections.length * 10 - p.loose.length * 5 - p.words.length - p.doubt.length * 10;
    if (score > best.score) best = { text: a, parsed: p, score };
  }
  const amount = (x: Parsed) => JSON.stringify([Object.entries(x.fields).sort(), x.corrections.map((c) => [c.field, c.from, c.to]), x.loose]);
  const has = (c: Cmd) => all.filter((x) => x.p.cmds.includes(c));
  let ambiguous: 'amount' | 'attendance' | 'consent' | null = null;
  let differing = all;
  const money = all.filter((x) => Object.keys(x.p.fields).length || x.p.loose.length || x.p.corrections.length);
  const memberChoices = new Map<string, (typeof money)[number]>();
  if (members.length && money.length > 1) {
    for (const choice of money) {
      const name = paymentMember(choice.a, members, choice.p).best;
      if (name && !memberChoices.has(name)) memberChoices.set(name, choice);
    }
  }
  const unsafe = all.filter((x) => hasUnsafeAmount(x.p));
  const affirmative = all.filter((x) => !hasUnsafeAmount(x.p) && (money.includes(x) || x.p.cmds.includes('yes') || x.p.cmds.includes('all')));
  if (unsafe.length && affirmative.length) {
    ambiguous = 'amount';
    differing = all.filter((x) => unsafe.includes(x) || affirmative.includes(x));
  } else if (memberChoices.size > 1) {
    ambiguous = 'amount';
    differing = [...memberChoices.values(), ...money];
  } else if (new Set(money.map((x) => amount(x.p))).size > 1 && money.some((x, k) => money.some((y, l) => l > k && amountsClash(x.p, y.p)))) { ambiguous = 'amount'; differing = money; }
  else if (has('present').length && has('absent').length) { ambiguous = 'attendance'; differing = [...has('present'), ...has('absent')]; }
  else if (all.some((x) => x.p.cmds.includes('given') && x.p.cmds.includes('refuse')) || (has('given').length && has('refuse').length)) { ambiguous = 'consent'; differing = [...has('given'), ...has('refuse')]; }
  else {
    const yes = has('yes'), no = [...has('no'), ...has('refuse'), ...has('nextmonth')];
    if (yes.length && no.length) { ambiguous = 'consent'; differing = [...yes, ...no]; }
    else if (has('given').length && has('nextmonth').length) { ambiguous = 'consent'; differing = [...has('given'), ...has('nextmonth')]; }
  }
  const choices = [...new Set(differing.map((x) => x.a))].slice(0, 3);
  return { ...best, ambiguous, choices };
}

/** Two readings clash when they disagree on a named payment or on an unassigned amount. */
function amountsClash(a: Parsed, b: Parsed): boolean {
  const finalFields = (p: Parsed) => {
    const fields = { ...p.fields };
    for (const c of p.corrections) if (c.field) fields[c.field] = c.to;
    return fields;
  };
  const left = finalFields(a), right = finalFields(b);
  const leftKeys = Object.keys(left) as Field[];
  const shared = leftKeys.filter((f) => right[f] !== undefined);
  if (shared.some((f) => left[f] !== right[f])) return true;
  if (!shared.length && leftKeys.length && Object.keys(right).length) return true;
  if (a.corrections.length && b.corrections.length && JSON.stringify(a.corrections) !== JSON.stringify(b.corrections)) return true;
  if (a.loose.length && b.loose.length) return JSON.stringify(a.loose) !== JSON.stringify(b.loose);
  // A bare amount can be a partial transcript of the labeled reading, but only if it matches.
  const bare = leftKeys.length ? b : a;
  const labeled = leftKeys.length ? left : right;
  const stated = Object.values(labeled);
  return !!stated.length && bare.loose.some((n) => !stated.includes(n));
}

// filler that is never a purpose: "a loan of 5000 for a goat"
function refusesLoan(toks: Tok[]): boolean {
  return toks.some((tok) => tok.t === 'cmd' && tok.c === 'refuse');
}

function isCorrectionToken(token?: Tok): boolean {
  return token?.t === 'cmd' && token.c === 'no';
}

function rejectsPreviousNumber(toks: Tok[], start: number): boolean {
  for (let i = start; i < toks.length; i++) {
    const tok = toks[i];
    if (tok.t === 'sep' || (tok.t === 'cmd' && tok.c === 'rupee')) continue;
    return isCorrectionToken(tok);
  }
  return false;
}

const PARTICLES = new Set(['के', 'का', 'की', 'को', 'ke', 'ka', 'ki', 'ko', 'a', 'an', 'the', 'of', 'for', 'loan', 'rupees', 'rupee']);

/** Hindi "karz do chhah mahine": right after the loan word and before a small number, "do" is "give", not 2. "karz do hazaar" stays 2,000. */
const giveNotTwo = (text: string) => text.replace(/(^|\s)(लोन|कर्ज|कर्ज़|क़र्ज़|क़र्ज|ऋण|उधार|loan|karz|karja|karj|udhaar)\s+(दो|do)\s+(\S+)/giu, (all, gap, loan, _give, next) => {
  const [n] = tokenize(next);
  return n?.t === 'num' && n.v < 100 ? `${gap}${loan} ${next}` : all;
});

/**
 * Loan request: "naaku padi vela appu kavali, mekala kosam" -> 10000, goats.
 * A number that comes right before "months" is the term, not the amount.
 */
export function parseLoanRequest(text: string): { amount: number | null; purpose: string; months?: number; rate?: number } {
  if (NUMERIC_RANGE.test(text)) return { amount: null, purpose: '' };
  text = giveNotTwo(text);
  // the rate is taken out first, so "vaddi okka rupayi" is never the amount or the term
  const sr = splitRate(text);
  if (sr.doubt) return { amount: null, purpose: '' };
  text = sr.rest;
  const fuzzyNumbers = new WeakSet<Tok>();
  const toks = tokenize(text, fuzzyNumbers);
  if (refusesLoan(toks) || guardAmounts(toks).doubt.length) return { amount: null, purpose: '' };
  const norm = normalise(text).split(' ');
  const amounts = new Set<number>();
  const weakAmounts = new Set<number>();
  let heardAmount = false;
  const takeAmount = (run: Tok[], rejected = false) => {
    // A lone fuzzy hit can be a member name. An exact word or a multiword figure has stronger evidence.
    const weak = run.length === 1 && fuzzyNumbers.has(run[0]);
    if (!weak) heardAmount = true;
    if (!rejected) (weak ? weakAmounts : amounts).add(sumNumber(run));
  };
  const terms = new Set<number>();
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].t !== 'num' && toks[i].t !== 'mult') continue;
    const run: Tok[] = [];
    while (i < toks.length && (toks[i].t === 'num' || toks[i].t === 'mult')) run.push(toks[i++]);
    const nx = toks[i];
    const isTerm = nx && nx.t === 'cmd' && (nx.c === 'months' || nx.c === 'year');
    if (isTerm) {
      // "padi vela padi nelalu": the group after the last hundred or thousand is the term, what is before it is the amount
      let b = run.length - 1;
      while (b >= 0 && !((run[b] as { v: number }).v >= 100)) b--;
      const split = b >= 0 && b < run.length - 1 ? b + 1 : 0;
      if (!rejectsPreviousNumber(toks, i + 1)) {
        terms.add(sumNumber(run.slice(split)) * (nx.c === 'year' ? 12 : 1));
      }
      if (split) takeAmount(run.slice(0, split));
    }
    else takeAmount(run, rejectsPreviousNumber(toks, i));
    i--;
  }
  let purpose = '';
  const idx = toks.findIndex((k) => k.t === 'cmd' && k.c === 'for');
  if (idx > 0) {
    // "mekala kosam" has the purpose before the word, "for goats" after it
    for (const k of [toks[idx - 1], toks[idx + 1], toks[idx - 2]]) {
      const raw = k && k.t === 'word' ? k.w : '';
      purpose = PURPOSES[raw] ?? PURPOSES[transliterate(raw)] ?? '';
      if (purpose) break;
    }
  }
  if (!purpose) for (const w of norm) if (PURPOSES[w]) purpose = PURPOSES[w];
  if (!purpose && idx > 0) {
    // not a known purpose: keep the word as said, but not a particle such as "ke"
    const w = [toks[idx - 1], toks[idx - 2]].find((k) => k && k.t === 'word' && !PARTICLES.has(k.w));
    const before = w && w.t === 'word' ? w.w : '';
    // "I need 10000 for repairs": the purpose follows "for"
    const words: string[] = [];
    for (const k of toks.slice(idx + 1, idx + 4)) {
      if (k.t !== 'word') break;
      if (!PARTICLES.has(k.w)) words.push(k.w);
    }
    const after = words.join(' ');
    // English puts it after "for", Telugu and Hindi before "kosam" and "liye"
    // "needs 10000 for 10 months": nothing after "for", and the word before it is not a purpose
    purpose = /(?:^| )for(?= |$)/.test(normalise(text)) ? after : before || after;
  }
  // "for a year" with no number in front of it
  if (!terms.size && toks.some((k, i) => k.t === 'cmd' && k.c === 'year' && !rejectsPreviousNumber(toks, i + 1))) terms.add(12);
  const candidates = heardAmount ? amounts : weakAmounts;
  const [principal] = candidates;
  const [term] = terms;
  const amount = candidates.size === 1 && Number.isSafeInteger(principal) ? principal : null;
  const months = terms.size === 1 && Number.isSafeInteger(term) && term > 0 ? term : undefined;
  const out: { amount: number | null; purpose: string; months?: number; rate?: number } = months === undefined ? { amount, purpose } : { amount, purpose, months };
  if (sr.rate !== null) out.rate = sr.rate;
  return out;
}

/**
 * A loan being asked for, not a payment: "Saraswathi wants a loan of 10000", "appu kavali",
 * "5000 for school fees 5 months". A bare "appu 500" is not one: it may be the instalment.
 */
export function isLoanRequest(text: string): boolean {
  const toks = tokenize(text);
  if (refusesLoan(toks)) return false;
  const loanWord = toks.some((k) => k.t === 'field' && k.f === 'loan');
  const want = toks.some((k) => k.t === 'cmd' && k.c === 'want') || /\b(wants|needs)\b/i.test(text);
  if (loanWord && want) return true;
  if (toks.some((k) => k.t === 'field' && k.f === 'instalment')) return false;
  const req = parseLoanRequest(text);
  const term = req.months !== undefined;
  return (loanWord && (term || !!req.purpose)) || (term && !!req.purpose && !!req.amount);
}

/** Answer to "enni nelalu?": "padi nelalu" -> 10; "oka samvatsaram" and "edaadi" -> 12. */
export function parseMonths(text0: string): number | null {
  const text = text0.replace(HALF_YEAR, ' 6 months');
  if (NUMERIC_RANGE.test(text)) return null;
  const sr = splitRate(text);
  if (sr.doubt) return null;
  const toks = tokenize(sr.rest);
  if (refusesLoan(toks) || guardAmounts(toks).doubt.length) return null;
  let replacement = 0;
  for (let i = 0; i < toks.length; i++) {
    if (isCorrectionToken(toks[i])) replacement = i + 1;
  }
  // a number with "months" or "years" after it is the term; next to one, a bare hundred or more is the amount said
  // again, so "padi vela padi nelalu" is 10 months, not 10010, while "10, 12 months" still asks
  const terms = new Set<number>(), bare = new Set<number>();
  for (let i = replacement; i < toks.length; i++) {
    const tok = toks[i];
    if (tok.t === 'cmd' && tok.c === 'year') { terms.add(12); continue; }
    if (tok.t !== 'num' && tok.t !== 'mult') continue;
    const run: Tok[] = [];
    while (i < toks.length && (toks[i].t === 'num' || toks[i].t === 'mult')) run.push(toks[i++]);
    const unit = toks[i];
    if (unit?.t === 'cmd' && (unit.c === 'year' || unit.c === 'months')) {
      let b = run.length - 1;
      while (b >= 0 && !((run[b] as { v: number }).v >= 100)) b--;
      terms.add(sumNumber(b >= 0 && b < run.length - 1 ? run.slice(b + 1) : run) * (unit.c === 'year' ? 12 : 1));
    } else { bare.add(sumNumber(run)); i--; }
  }
  const unit = terms.size > 0;
  bare.forEach((v) => { if (!unit || v < 100) terms.add(v); });
  const [months] = terms;
  return terms.size === 1 && Number.isSafeInteger(months) && months > 0 ? months : null;
}

// "nootiki", "vandaku", "sau pe": per hundred, so the number after it is a rate, not an amount
const PER_HUNDRED = new Set(['nootiki', 'nutiki', 'nuthiki', 'నూటికి', 'nootiki', 'vandaki', 'vandaku', 'vandhaki', 'వందకి', 'వందకు', 'saikda', 'saikra', 'सैकड़ा', 'सैकडा', 'sekda']);
// words that sit inside a rate phrase without changing it
const RATE_FILL = new Set(['ki', 'ku', 'pe', 'par', 'per', 'पे', 'पर', 'ka', 'ke', 'की', 'का', 'के', 'a', 'an', 'every', 'on', 'కి', 'కు', 'chopuna', 'choppuna', 'చొప్పున',
  'nelaki', 'neleki', 'nelaku', 'నెలకి', 'నెలకు', 'mahina', 'mahine', 'महीना', 'month', 'monthly', 'har', 'हर', 'andi', 'అండి', 'amma', 'అమ్మా', 'aa', 'ante', 'అంటే']);
const QUARTER = new Set(['pavala', 'paavala', 'pavla', 'పావలా', 'పావల']);

/**
 * The monthly rate named in a sentence and the sentence without it: "Padma ki 10000 appu, vaddi okka rupayi, 10 nelalu"
 * gives 0.01 and "Padma ki 10000 appu , , 10 nelalu". A rate needs "vaddi", "percent" or "per hundred" next to it;
 * "okka rupayi vaddi", "nootiki rendu rupayalu", "1.5 percent", "rupayi pavala vaddi" (1.25) all count. Over 5% a month is
 * not taken as a rate. `marked` is true when "percent" or "nootiki", "sau pe" was said, so the number is surely a rate.
 */
type RateSplit = {
  rate: number | null;
  rest: string;
  marked: boolean;
  doubt?: 'conflicting-rate' | 'rejected-rate' | 'invalid-rate';
};

export function splitRate(text: string): RateSplit {
  const normalized = normalise(text);
  const none = { rate: null, rest: text, marked: false };
  if (DECLINED_LOAN.test(normalized)) return none;
  const words = normalized.split(' ').filter(Boolean);
  if (NUMERIC_RANGE.test(text) || (words.some((w) => MINUS.has(w)) && guardAmounts(tokenize(text)).doubt.includes('negative'))) return none;
  type Seg = { k: 'num' | 'int' | 'pct' | 'ph' | 'rs' | 'fill' | 'other'; from: number; to: number; v?: number; toks?: Tok[]; hundred?: boolean; soft?: boolean };
  const segs: Seg[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    let k: Seg['k'] = 'other', toks: Tok[] | undefined;
    if (PER_HUNDRED.has(w)) k = 'ph';
    else if (QUARTER.has(w)) { k = 'num'; toks = [{ t: 'num', v: 0.25 }]; }
    else if (w !== ',') {
      const t = tokenize(w);
      if (t.length && t.every((x) => x.t === 'num' || x.t === 'mult')) { k = 'num'; toks = t; }
      else if (t.length === 1 && t[0].t === 'field' && t[0].f === 'interest') k = 'int';
      else if (t.length === 1 && t[0].t === 'cmd' && t[0].c === 'percent') k = 'pct';
      else if (t.length === 1 && t[0].t === 'cmd' && t[0].c === 'rupee') k = 'rs';
      else if (RATE_FILL.has(w)) k = 'fill';
    }
    const last = segs[segs.length - 1];
    if (k === 'num' && last?.k === 'num' && last.to === i) { last.to = i + 1; last.toks!.push(...toks!); continue; }
    segs.push({ k, from: i, to: i + 1, toks });
  }
  for (const s of segs) {
    if (s.k !== 'num') continue;
    let t = s.toks!;
    // "noota okka rupayi" after vaddi: one rupee per hundred, not 101
    if (t.length > 1 && t[0].t === 'mult' && t[0].v === 100) { t = t.slice(1); s.hundred = true; }
    s.v = sumNumber([...t]);
    // "sau pe", "100 ki": a hundred on its own is the "per hundred", never the rate
    if (s.v === 100) { s.k = 'ph'; s.soft = true; }
  }
  const isMarker = (s: Seg) => s.k === 'int' || s.k === 'pct' || (s.k === 'ph' && !s.soft);
  const inSpan = (s: Seg) => s.k !== 'other';
  const readRate = (start: number) => {
    let a = start;
    while (a < segs.length && !isMarker(segs[a])) a++;
    if (a === segs.length) return null;
    let lo = a, hi = a, num = -1;
    // A following rate must not borrow the preceding rate's percent marker.
    if (segs[a].k === 'pct' && a > start && segs[a - 1].k === 'num') num = lo = a - 1;
    for (let j = a; j < segs.length && inSpan(segs[j]); j++) {
      if (segs[j].k === 'num') { if (num >= 0) break; num = j; }
      hi = j;
    }
    if (num < 0) {
      for (let j = a - 1; j >= start && inSpan(segs[j]); j--) {
        if (segs[j].k === 'num') { if (num >= 0) break; num = j; }
        lo = j;
      }
    }
    while (lo < hi && segs[lo].k === 'fill') lo++;
    while (hi > lo && segs[hi].k === 'fill') hi--;
    const span = segs.slice(lo, hi + 1);
    const rs = span.findIndex((s) => s.k === 'rs');
    if (num < 0 && rs < 0) return null;
    let value = num < 0 ? 1 : segs[num].v!;
    if (num >= 0 && value < 1 && rs >= 0 && lo + rs < num) value += 1;
    const marked = span.some((s) => s.k === 'pct' || (s.k === 'ph' && (!s.soft || span.some((f) => f.k === 'fill'))));
    // Unmarked interest over five may be a rupee payment and must remain in the sentence.
    if (!marked && !(value > 0 && value <= 5)) return null;
    return { lo, hi, value, marked };
  };

  const rates = new Set<number>();
  const rest: string[] = [];
  let marked = false, rejected = false, start = 0, wordStart = 0;
  for (let r = readRate(start); r; r = readRate(start)) {
    rest.push(...words.slice(wordStart, segs[r.lo].from), ',');
    start = r.hi + 1;
    wordStart = segs[r.hi].to;
    while (words[wordStart] === ',') wordStart++;
    if (hasCmd(words[wordStart] ?? '', 'no')) {
      rejected = true;
      wordStart++;
      while (start < segs.length && segs[start].from < wordStart) start++;
      continue;
    }
    rates.add(r.value);
    marked ||= r.marked;
  }
  if (rates.size > 1) return { ...none, doubt: 'conflicting-rate' };
  if (!rates.size) return rejected ? { ...none, doubt: 'rejected-rate' } : none;
  const [value] = rates;
  if (!(value > 0 && value <= 5)) return { ...none, doubt: 'invalid-rate' };
  rest.push(...words.slice(wordStart));
  return { rate: Math.round(value * 100) / 10000, rest: rest.join(' ').replace(/^(?: ?,)+ ?|(?: ?,)+ ?$/g, '').trim(), marked };
}

/** Monthly rate as a fraction: "rupaayi vaddi" = 1% = 0.01, "rendu rupayala vaddi" = 2%, "1.5 percent" = 0.015. */
export function parseRate(text: string): number | null {
  return hasCmd(text, 'refuse') ? null : splitRate(text).rate;
}

// ---------- member names ----------
const HONORIFICS = new Set(['garu', 'gari', 'akka', 'ama', 'madam', 'mam', 'ji', 'didi', 'behen', 'sister', 'aunty', 'bhabhi']);
const HONORIFIC_ENDS = ['garu', 'gaaru', 'akka', 'akkaa', 'amma'];

/** Sound-alike key for a name in any script. `stem` is without "garu", "akka" or "amma" ending the word. */
function nameKey(w: string): { stem: string; full: string } {
  let full = phon(/[a-z]/.test(w) ? w : transliterate(w)).replace(/y$/, 'i');
  // "వెంకాయమ్మగారు": the respect word comes off first, then the "-amma" ending
  for (const e of ['garu', 'gari']) if (full.length > e.length + 2 && full.endsWith(e)) full = full.slice(0, -e.length);
  let stem = full;
  for (const e of HONORIFIC_ENDS) {
    const pe = phon(e);
    if (full.length > pe.length + 2 && full.endsWith(pe)) { stem = full.slice(0, -pe.length); break; }
  }
  return { stem, full };
}

// "raayandi" (write it), "ani" (that), "aaj" (today): common words that sound near a short name such as Rani or Anjamma
const NOT_NAMES = new Set(['raayandi', 'rayandi', 'raayi', 'rayi', 'raayu', 'raasuko', 'rasuko', 'raasko', 'rasko', 'raasukondi', 'rasukondi', 'raasi', 'rasi',
  'రాయండి', 'రాయి', 'రాయు', 'రాసుకో', 'రాసుకోండి', 'రాసి', 'ani', 'అని', 'andi', 'andee', 'అండి', 'అండీ', 'garu', 'గారు', 'amma', 'అమ్మ', 'అమ్మా',
  'aaj', 'आज', 'likho', 'likhiye', 'likh', 'लिखो', 'लिखिए', 'लिख', 'hai', 'hain', 'है', 'हैं'].map((w) => nameKey(w).full));

// A missing or extra letter ("Venkamma" for "Venkayamma") costs less than a wrong one ("Sunitha" for "Sujatha").
function nameDist(a: string, b: string): number {
  // a name cut short at the end ("Kavya" for "Kavitha") is another name, not a dropped letter
  if (a !== b && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) >= 2) return Math.abs(a.length - b.length);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j * 0.7);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i * 0.7];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 0.7, cur[j - 1] + 0.7, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

const VOWELS = /[aeiouy]/;
function differentStart(a: string, b: string): boolean {
  const x = a[0], y = b[0];
  if (!x || !y || x === y) return false;
  if ((x === 'h' && VOWELS.test(y)) || (y === 'h' && VOWELS.test(x)) || (VOWELS.test(x) && VOWELS.test(y))) return false;
  return !((x === 'k' && y === 'c') || (x === 'c' && y === 'k'));
}

// Farther than this and nobody is named: better to ask again than to credit the wrong member.
const NAME_LIMIT = 0.3;
const DATIVE = /(గారికి|గారికీ|కి|కు|కీ|gaariki|gariki|ki|ku|kee)$/;
const NAME_TAILS = new Set(['garu', 'gaaru', 'gari', 'gariki', 'gaariki', 'గారు', 'గారికి', 'గారి', 'ji', 'जी', 'को', 'ko', 'ki', 'ku', 'కి', 'కు']);

/** The sentence without the member's name and the respect or "to" words after it, so the name is never read as the purpose. */
export function withoutName(text: string, name: string): string {
  return text.split(/\s+/).filter((w) => w && !NAME_TAILS.has(w.toLowerCase()) && matchName(w, [name]).best !== name).join(' ');
}

export interface NameMatch {
  best: string | null;
  close: string[];
  /** Two or more names sound the same as what was heard: ask "which one?" and offer `close`. */
  ambiguous: boolean;
}

/**
 * Closest member names to what was heard (any script). `best` is set only when one name
 * is clearly the match; otherwise `close` has the candidates to ask about.
 */
export function matchName(heard: string, names: string[]): NameMatch {
  const exact = new Set(names.flatMap((n) => normalise(n).split(' ')));
  const words = normalise(heard).split(' ').filter((w) => w !== ',' && (exact.has(w) || !NOT_NAMES.has(nameKey(w).full)));
  const keys = words.map(nameKey).filter((k) => k.full && !HONORIFICS.has(k.full));
  const joined = keys.map((k) => k.stem).join('');
  // "రానికి", "Rani ko": the word for "to" is also tried off, so a short name still matches
  for (const w of words) {
    const bare = w.replace(DATIVE, '');
    if (bare !== w && bare.length >= 2) keys.push(nameKey(bare));
  }
  const scored = names.map((n) => {
    const nameWords = normalise(n).split(' ').filter(Boolean).map(nameKey);
    const fullName = { stem: nameWords.map((k) => k.stem).join(''), full: nameWords.map((k) => k.full).join('') };
    let d = 99;
    for (const k of [...keys, { stem: joined, full: keys.map((x) => x.full).join('') }]) {
      for (const cand of [fullName, ...nameWords]) {
        if (!cand.stem || !k.stem) continue;
        // a bare first name matches a full name only if the heard word is that name part
        const scale = cand === fullName ? 1 : 1.15;
        // a different first sound ("Parvathi" for "Saraswathi") is rarely the same name said badly
        const first = differentStart(k.stem, cand.stem) ? 0.1 : 0;
        d = Math.min(d, nameDist(k.stem, cand.stem) / Math.max(cand.stem.length, k.stem.length, 1) * scale + first);
        // "-amma" on both sides is weak evidence, so matching the whole word costs extra
        d = Math.min(d, nameDist(k.full, cand.full) / Math.max(cand.full.length, k.full.length, 1) * scale + 0.1 + first);
      }
    }
    return { n, d };
  }).sort((a, b) => a.d - b.d);
  // a full name said in full beats a shared first name, even with other words around it ("Chinna Lakshmi savings 100")
  if (keys.length > 1) {
    const stems = keys.map((k) => k.stem).join(' ');
    const said = (n: string) => {
      const parts = normalise(n).split(' ').filter(Boolean).map((x) => nameKey(x).stem);
      return parts.join('') === joined ? 99 : parts.length > 1 && (' ' + stems + ' ').includes(' ' + parts.join(' ') + ' ') ? parts.length : 0;
    };
    const hits = scored.map((s) => ({ n: s.n, w: said(s.n) })).filter((h) => h.w);
    const most = Math.max(0, ...hits.map((h) => h.w));
    const exact = hits.filter((h) => h.w === most);
    if (exact.length === 1) return { best: exact[0].n, close: [exact[0].n], ambiguous: false };
  }
  const near = scored.filter((s) => s.d <= NAME_LIMIT);
  const top = scored[0], second = scored[1];
  const tie = !!top && !!second && second.d <= NAME_LIMIT && second.d - top.d < 0.1;
  return {
    best: near.length && !tie ? top.n : null,
    close: (tie ? near : scored).slice(0, 3).map((s) => s.n),
    ambiguous: tie,
  };
}

/**
 * A loan sentence with or without the member: "సరస్వతికి పది వేలు అప్పు గేదె కోసం" -> Saraswathi, 10000, buffalo.
 * The name is matched first and taken out, then the rest is the request. `close` is filled only when a word
 * sounds like a member and no amount was said, so "padi velu" alone never offers a name.
 */
export function parseLoanSentence(text: string, names: string[]) {
  if (hasCmd(text, 'refuse')) return { name: null, amount: null, purpose: '', close: [] };
  const r = paymentMember(text, names);
  const name = r.best;
  const req = parseLoanRequest(name ? withoutName(text, name) : text);
  const asksWho = !!req.amount || hasCmd(text, 'yes') || tokenize(text).some((k) => k.t === 'field' && k.f === 'loan');
  return { name, ...req, close: name || asksWho ? [] : r.close };
}

/** The member in a payment, allowing an explicitly corrected name. */
export function paymentMember(heard: string, members: string[], parsed = parseUtterance(heard)) {
  const pick = (part: string) => matchName(parseUtterance(part).words.join(' '), members);
  const clauses = normalise(heard).split(/ (?:kaadu|kaadhu|kadu|kadhu|కాదు|nahi|nahin|नहीं|नही|not|no|actually) /);
  for (let i = clauses.length - 1; i > 0; i--) {
    const first = pick(clauses[i - 1]).best, second = pick(clauses[i]);
    if (first && second.best && second.best !== first) return second;
  }
  return matchName(parsed.words.join(' '), members);
}

// "Slower" and "help" count only as the whole sentence, so a payment line that happens to hold one of
// these words is never taken for them, and the fuzzy word list stays as it was.
const SLOWER = new Set(['slower', 'slow', 'slowly', 'slow down', 'speak slowly', 'more slowly', 'speak slower',
  'నెమ్మదిగా', 'నెమ్మదిగా చెప్పు', 'నెమ్మదిగా చెప్పండి', 'మెల్లగా', 'మెల్లగా చెప్పు', 'mellaga', 'nemmadiga', 'nemmadiga cheppu',
  'धीरे', 'धीरे बोलो', 'धीरे बोलिए', 'धीरे से बोलो', 'और धीरे', 'dheere', 'dheere bolo', 'dhire bolo']);
const HELP = new Set(['help', 'what can i say', 'what do i say', 'what should i say',
  'సహాయం', 'ఏమి చెప్పాలి', 'ఏం చెప్పాలి', 'ఏమని చెప్పాలి', 'sahayam', 'emi cheppali', 'em cheppali',
  'मदद', 'क्या बोलूँ', 'क्या बोलूं', 'क्या बोलना है', 'madad', 'kya bolun', 'kya bolna hai']);
// "change language to Hindi", "హిందీలో మాట్లాడు", "हिंदी में बोलो": the whole sentence asks for another language
const LANG_WORDS: Record<string, string[]> = {
  te: ['telugu', 'తెలుగు', 'तेलुगु', 'तेलगु'],
  hi: ['hindi', 'హిందీ', 'హింది', 'हिंदी', 'हिन्दी'],
  en: ['english', 'ఇంగ్లీష్', 'ఇంగ్లిష్', 'ఆంగ్లం', 'इंग्लिश', 'अंग्रेज़ी', 'अंग्रेजी'],
  bn: ['bengali', 'bangla', 'বাংলা'], mr: ['marathi', 'मराठी'], ta: ['tamil', 'தமிழ்'], kn: ['kannada', 'ಕನ್ನಡ'],
  od: ['odia', 'oriya', 'ଓଡ଼ିଆ'], ml: ['malayalam', 'മലയാളം'], gu: ['gujarati', 'ગુજરાતી'],
};
const LANG_FRAME = [
  /^(?:please )?(?:change|switch|set)(?: the)? (?:language )?(?:to|into) (\S+)(?: language)?(?: please)?$/,
  /^(?:please )?(?:speak|talk|say it|continue)(?: in)? (\S+)(?: language)?(?: please)?$/,
  /^(\S+?) ?(?:లో|lo) (?:మాట్లాడు|మాట్లాడండి|చెప్పు|చెప్పండి|matladu|matladandi|cheppu|cheppandi)$/,
  /^(?:భాష|bhasha) (\S+)$/,
  /^(\S+) (?:में|mein|me) (?:बोलो|बोलिए|बोलिये|बात करो|बात कीजिए|bolo|boliye|baat karo)$/,
  /^(?:भाषा|bhasha) (\S+)(?: करो| कीजिए| karo)?$/,
  /^(\S+) (?:language|భాష|भाषा)$/,
];
/** The language a whole sentence asks to switch to, or null. */
export function langAsk(text: string): string | null {
  const t = text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const re of LANG_FRAME) {
    const w = re.exec(t)?.[1];
    if (!w) continue;
    const word = w.replace(/(?:లో|lo)$/, '');
    for (const [l, ws] of Object.entries(LANG_WORDS)) if (ws.includes(word)) return l;
  }
  return null;
}
// "go back", "venakki vellu", "vapas jao": one step back; "undo that", "teeseyi", "hatao": take back what was just saved.
// Only a whole sentence counts, so "mundu" in "mundu nela" or "pichla" in "pichla baaki" is never a step back.
const BACK_RE = [
  /^(?:wait |sorry )?(?:please )?(?:go |move |take me |one step |step )?back(?: please)?$/,
  /^(?:go (?:back )?to )?(?:the )?(?:previous|last|earlier)(?: (?:one|member|person|lady|name|step|screen|turn|page))?(?: please)?$/,
  /^(?:the )?(?:one|member|lady) before(?: (?:this|her|this one))?$/,
  /^(?:వెనక్కి|వెనక్కు|venakki|venakku)(?: (?:వెళ్ళు|వెళ్లు|వెళ్ళండి|వెళ్లండి|వెళ్దాం|పో|పోదాం|రండి|vellu|vellandi|veldam|po|podam))?$/,
  /^(?:ముందు|ఇంతకు ముందు|mundu|intaku mundu) ?(?:మనిషి|ఆమె|వాళ్ళు|వాళ్లు|వారు|అమ్మ|పేరు|manishi|aame|vallu|varu|amma|peru)$/,
  /^(?:ఇంతకు ముందుది|ముందుది|intaku mundudi|mundudi)$/,
  /^(?:वापस|पीछे|vapas|wapas|vaapas|peeche|pichhe)(?: (?:जाओ|चलो|जाइए|जाइये|जाएँ|जाएं|jao|chalo|jaiye))?$/,
  /^(?:पिछला|पिछली|पिछले|pichla|pichhla|pichli|pichhli|pichle)(?: (?:वाली|वाला|सदस्य|बारी|नाम|wali|wala|baari))?$/,
];
const UNDO_RE = [
  /^(?:please )?undo(?: (?:that|it|this|the last(?: one)?|last))?(?: please)?$/,
  /^(?:తీసేయ్|తీసెయ్|తీసేయి|తీసెయ్యి|తీసేయండి|తీసెయ్యండి|teesey|teeseyi|teeseyyi|teeseyandi|తీసేయ్ అది|అది తీసేయ్)$/,
  /^(?:రద్దు|raddu)(?: (?:చేయి|చెయ్యి|చేయండి|చెయ్యండి|cheyyi|cheyandi))?$/,
  /^(?:हटाओ|हटा दो|hatao|hata do|रद्द करो|radd karo|undo करो|undo karo)$/,
];
/**
 * "go back", "previous member", "venakki vellu", "vapas jao": a step back; "undo that", "teeseyi", "hatao": the last save
 * is taken back for correcting. Null for anything else.
 */
export function backAsk(text: string): 'back' | 'undo' | null {
  const t = text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
  if (UNDO_RE.some((re) => re.test(t))) return 'undo';
  return BACK_RE.some((re) => re.test(t)) ? 'back' : null;
}
/** "go back to Lakshmi", "Lakshmi daggiriki vellu", "Lakshmi par vapas jao": the words naming who to go back to, else null. */
export function backToWho(text: string): string | null {
  const t = text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
  const m = /^(?:go |move |take me )?back to (.+)$/.exec(t)
    ?? /^(?:వెనక్కి |venakki )?(.+?) (?:దగ్గరికి|దగ్గరకి|daggiriki|daggaraki) (?:వెనక్కి |venakki )?(?:వెళ్ళు|వెళ్లు|వెళ్ళండి|వెళ్దాం|vellu|vellandi|veldam)$/.exec(t)
    ?? /^(?:वापस |vapas |wapas )?(.+?) (?:पर|पे|के पास|par|pe|ke paas) (?:वापस |vapas |wapas )?(?:जाओ|चलो|jao|chalo)$/.exec(t);
  return m ? m[1].trim() : null;
}
// "cancel", "vaddu", "rehne do", "forget it": what was heard and not yet saved is dropped. A whole sentence only.
const CANCEL_RE = /^(?:please )?(?:cancel|cancel (?:it|that|this)|forget (?:it|that)|scratch that|delete (?:it|that|this)(?: entry)?|clear (?:it|that)|start again|cancel (?:karo|kar do|cheyyi|cheyandi|chey)|క్యాన్సిల్|క్యాన్సిల్ (?:చేయి|చెయ్యి|చేయండి|చెయ్యండి)|వద్దు|వద్దండి|vaddu|vaddandi|అది వద్దు|adi vaddu|మళ్ళీ మొదలు|రహనే దో|रहने दो|rehne do|rehne dijiye|छोड़ो|छोड़ दो|chhodo|chhod do|कैंसल|कैंसल करो|मिटाओ|mitao)(?: please)?$/;
export const cancelAsk = (text: string): boolean => CANCEL_RE.test(text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim());
// "what did you hear", "emi vinnavu", "kya suna": the last words heard are said back
const HEARD_RE = /^(?:what did (?:you|it) hear|what was heard|what did you (?:get|understand)|what did i say|ఏమి విన్నావు|ఏం విన్నావు|ఏమి వినిపించింది|నేనేం చెప్పాను|emi vinnavu|em vinnavu|क्या सुना|तुमने क्या सुना|आपने क्या सुना|मैंने क्या कहा|kya suna|kya suna aapne)$/;
export const heardAsk = (text: string): boolean => HEARD_RE.test(text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim());
/** A request about the voice itself: say it slower, or say what can be said here. */
export function voiceAsk(text: string): 'slower' | 'help' | null {
  const t = text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
  return SLOWER.has(t) ? 'slower' : HELP.has(t) ? 'help' : null;
}
