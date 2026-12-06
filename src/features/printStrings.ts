// Words on the printed documents (minutes, passbook, bank sheet, LokOS sheet) in all ten languages.
// Each heading prints in the meeting language with the English words beside it.
import type { Lang } from '../ledger';

type Row = Record<Lang, string>;

export const PS = {
  group: { te: 'గ్రూపు', hi: 'समूह', en: 'Group', bn: 'দল', gu: 'જૂથ', kn: 'ಗುಂಪು', ml: 'ഗ്രൂപ്പ്', mr: 'गट', od: 'ଗୋଷ୍ଠୀ', ta: 'குழு' },
  president: { te: 'అధ్యక్షురాలు', hi: 'अध्यक्ष', en: 'President', bn: 'সভাপতি', gu: 'પ્રમુખ', kn: 'ಅಧ್ಯಕ್ಷರು', ml: 'പ്രസിഡന്റ്', mr: 'अध्यक्ष', od: 'ସଭାପତି', ta: 'தலைவர்' },
  secretary: { te: 'కార్యదర్శి', hi: 'सचिव', en: 'Secretary', bn: 'সচিব', gu: 'સચિવ', kn: 'ಕಾರ್ಯದರ್ಶಿ', ml: 'സെക്രട്ടറി', mr: 'सचिव', od: 'ସଚିବ', ta: 'செயலாளர்' },
  treasurer: { te: 'కోశాధికారి', hi: 'कोषाध्यक्ष', en: 'Treasurer', bn: 'কোষাধ্যক্ষ', gu: 'ખજાનચી', kn: 'ಖಜಾಂಚಿ', ml: 'ട്രഷറർ', mr: 'खजिनदार', od: 'କୋଷାଧ୍ୟକ୍ଷ', ta: 'பொருளாளர்' },
  signature: { te: 'సంతకం', hi: 'हस्ताक्षर', en: 'Signature', bn: 'স্বাক্ষর', gu: 'સહી', kn: 'ಸಹಿ', ml: 'ഒപ്പ്', mr: 'सही', od: 'ଦସ୍ତଖତ', ta: 'கையொப்பம்' },
  checkCode: { te: 'రికార్డు తనిఖీ కోడ్', hi: 'रिकॉर्ड जाँच कोड', en: 'Record check code', bn: 'রেকর্ড যাচাই কোড', gu: 'રેકોર્ડ ચકાસણી કોડ', kn: 'ದಾಖಲೆ ಪರಿಶೀಲನಾ ಕೋಡ್', ml: 'രേഖ പരിശോധന കോഡ്', mr: 'नोंद तपासणी कोड', od: 'ରେକର୍ଡ ଯାଞ୍ଚ କୋଡ୍', ta: 'பதிவு சரிபார்ப்பு குறியீடு' },
  meetingNo: { te: 'మీటింగ్ నంబర్', hi: 'बैठक संख्या', en: 'Meeting no.', bn: 'সভা নম্বর', gu: 'બેઠક નંબર', kn: 'ಸಭೆ ಸಂಖ್ಯೆ', ml: 'യോഗം നമ്പർ', mr: 'बैठक क्रमांक', od: 'ବୈଠକ ନମ୍ବର', ta: 'கூட்ட எண்' },
  bankSheet: { te: 'బ్యాంకు షీట్', hi: 'बैंक शीट', en: 'Bank sheet', bn: 'ব্যাংক শিট', gu: 'બેંક શીટ', kn: 'ಬ್ಯಾಂಕ್ ಶೀಟ್', ml: 'ബാങ്ക് ഷീറ്റ്', mr: 'बँक शीट', od: 'ବ୍ୟାଙ୍କ ସିଟ୍', ta: 'வங்கித் தாள்' },
  lokosSheet: { te: 'LokOS ఎంట్రీ షీట్', hi: 'LokOS एंट्री शीट', en: 'LokOS entry sheet', bn: 'LokOS এন্ট্রি শিট', gu: 'LokOS એન્ટ્રી શીટ', kn: 'LokOS ಎಂಟ್ರಿ ಶೀಟ್', ml: 'LokOS എൻട്രി ഷീറ്റ്', mr: 'LokOS एंट्री शीट', od: 'LokOS ଏଣ୍ଟ୍ରି ସିଟ୍', ta: 'LokOS பதிவுத் தாள்' },
  lokosNote: {
    te: 'LokOS లో కాపీ చేయడానికి సిద్ధం. ఇది LokOS కు కనెక్ట్ కాలేదు; మీ LokOS స్క్రీన్ వరుసతో సరిచూడండి.',
    hi: 'LokOS में कॉपी करने के लिए तैयार। यह LokOS से जुड़ा नहीं है; अपनी LokOS स्क्रीन के क्रम से मिलाइए।',
    en: 'Ready to copy into LokOS. Not connected to LokOS; check the order against your own LokOS screen.',
    bn: 'LokOS-এ কপি করার জন্য তৈরি। এটি LokOS-এর সঙ্গে যুক্ত নয়; আপনার LokOS স্ক্রিনের ক্রমের সঙ্গে মিলিয়ে নিন।',
    gu: 'LokOS માં નકલ કરવા તૈયાર. આ LokOS સાથે જોડાયેલું નથી; તમારી LokOS સ્ક્રીનના ક્રમ સાથે ચકાસો.',
    kn: 'LokOS ಗೆ ನಕಲಿಸಲು ಸಿದ್ಧ. ಇದು LokOS ಗೆ ಸಂಪರ್ಕ ಹೊಂದಿಲ್ಲ; ನಿಮ್ಮ LokOS ಪರದೆಯ ಕ್ರಮದೊಂದಿಗೆ ಹೋಲಿಸಿ.',
    ml: 'LokOS-ലേക്ക് പകർത്താൻ തയ്യാർ. ഇത് LokOS-മായി ബന്ധിപ്പിച്ചിട്ടില്ല; നിങ്ങളുടെ LokOS സ്ക്രീനിലെ ക്രമവുമായി ഒത്തുനോക്കുക.',
    mr: 'LokOS मध्ये कॉपी करण्यास तयार. हे LokOS शी जोडलेले नाही; तुमच्या LokOS स्क्रीनच्या क्रमाशी जुळवा.',
    od: 'LokOS ରେ କପି କରିବାକୁ ପ୍ରସ୍ତୁତ। ଏହା LokOS ସହ ଯୋଡ଼ା ହୋଇନାହିଁ; ଆପଣଙ୍କ LokOS ସ୍କ୍ରିନ୍ କ୍ରମ ସହ ମିଳାନ୍ତୁ।',
    ta: 'LokOS இல் நகலெடுக்கத் தயார். இது LokOS உடன் இணைக்கப்படவில்லை; உங்கள் LokOS திரையின் வரிசையுடன் சரிபாருங்கள்.',
  },
  total: { te: 'మొత్తం', hi: 'कुल', en: 'Total', bn: 'মোট', gu: 'કુલ', kn: 'ಒಟ್ಟು', ml: 'ആകെ', mr: 'एकूण', od: 'ମୋଟ', ta: 'மொத்தம்' },
  page: { te: 'పేజీ', hi: 'पृष्ठ', en: 'Page', bn: 'পৃষ্ঠা', gu: 'પાનું', kn: 'ಪುಟ', ml: 'പേജ്', mr: 'पान', od: 'ପୃଷ୍ଠା', ta: 'பக்கம்' },
  date: { te: 'తేదీ', hi: 'तारीख', en: 'Date', bn: 'তারিখ', gu: 'તારીખ', kn: 'ದಿನಾಂಕ', ml: 'തീയതി', mr: 'तारीख', od: 'ତାରିଖ', ta: 'தேதி' },
  member: { te: 'సభ్యురాలు', hi: 'सदस्य', en: 'Member', bn: 'সদস্য', gu: 'સભ્ય', kn: 'ಸದಸ್ಯೆ', ml: 'അംഗം', mr: 'सदस्य', od: 'ସଦସ୍ୟ', ta: 'உறுப்பினர்' },
  attendance: { te: 'హాజరు', hi: 'उपस्थिति', en: 'Attendance', bn: 'উপস্থিতি', gu: 'હાજરી', kn: 'ಹಾಜರಾತಿ', ml: 'ഹാജർ', mr: 'उपस्थिती', od: 'ଉପସ୍ଥିତି', ta: 'வருகை' },
  newLoan: { te: 'కొత్త అప్పు', hi: 'नया कर्ज़', en: 'New loan', bn: 'নতুন ঋণ', gu: 'નવી લોન', kn: 'ಹೊಸ ಸಾಲ', ml: 'പുതിയ വായ്പ', mr: 'नवीन कर्ज', od: 'ନୂଆ ଋଣ', ta: 'புதிய கடன்' },
  loanRepaid: { te: 'అప్పు తిరిగి చెల్లింపు', hi: 'कर्ज़ वापसी', en: 'Loan repaid', bn: 'ঋণ ফেরত', gu: 'લોન પરત', kn: 'ಸಾಲ ಮರುಪಾವತಿ', ml: 'വായ്പ തിരിച്ചടവ്', mr: 'कर्ज परतफेड', od: 'ଋଣ ଫେରସ୍ତ', ta: 'கடன் திருப்பம்' },
  meetings: { te: 'మీటింగులు', hi: 'बैठकें', en: 'Meetings', bn: 'সভাগুলি', gu: 'બેઠકો', kn: 'ಸಭೆಗಳು', ml: 'യോഗങ്ങൾ', mr: 'बैठका', od: 'ବୈଠକଗୁଡ଼ିକ', ta: 'கூட்டங்கள்' },
  printBtn: { te: 'A4 లో ప్రింట్', hi: 'A4 में प्रिंट', en: 'Print on A4', bn: 'A4 এ প্রিন্ট', gu: 'A4 માં પ્રિન્ટ', kn: 'A4 ನಲ್ಲಿ ಮುದ್ರಿಸಿ', ml: 'A4 ൽ പ്രിന്റ്', mr: 'A4 वर प्रिंट', od: 'A4 ରେ ପ୍ରିଣ୍ଟ', ta: 'A4 இல் அச்சிடு' },
  csvBtn: { te: 'LokOS CSV', hi: 'LokOS CSV', en: 'LokOS CSV', bn: 'LokOS CSV', gu: 'LokOS CSV', kn: 'LokOS CSV', ml: 'LokOS CSV', mr: 'LokOS CSV', od: 'LokOS CSV', ta: 'LokOS CSV' },
  wisprGet: { te: 'Wispr Flow పొందండి', hi: 'Wispr Flow पाइए', en: 'Get Wispr Flow', bn: 'Wispr Flow নিন', gu: 'Wispr Flow મેળવો', kn: 'Wispr Flow ಪಡೆಯಿರಿ', ml: 'Wispr Flow നേടുക', mr: 'Wispr Flow मिळवा', od: 'Wispr Flow ନିଅନ୍ତୁ', ta: 'Wispr Flow பெறுக' },
  wisprHint: {
    te: 'టైప్ బాక్స్‌లో Wispr కీబోర్డ్‌కు మారి మాట్లాడండి.\nఫోన్‌లో Wispr Flow ప్రస్తుతం iPhone కు మాత్రమే.',
    hi: 'टाइप बॉक्स में Wispr कीबोर्ड पर जाइए और बोलिए।\nफ़ोन पर Wispr Flow अभी सिर्फ़ iPhone के लिए है।',
    en: 'In the typed box, switch to the Wispr keyboard and speak.\nWispr Flow on phones is iPhone only for now.',
    bn: 'টাইপ বক্সে Wispr কীবোর্ডে যান এবং বলুন।\nফোনে Wispr Flow এখন শুধু iPhone-এর জন্য।',
    gu: 'ટાઇપ બોક્સમાં Wispr કીબોર્ડ પર જાઓ અને બોલો.\nફોન પર Wispr Flow હાલ ફક્ત iPhone માટે છે.',
    kn: 'ಟೈಪ್ ಬಾಕ್ಸ್‌ನಲ್ಲಿ Wispr ಕೀಬೋರ್ಡ್‌ಗೆ ಬದಲಿಸಿ ಮಾತನಾಡಿ.\nಫೋನ್‌ನಲ್ಲಿ Wispr Flow ಸದ್ಯ iPhone ಗೆ ಮಾತ್ರ.',
    ml: 'ടൈപ്പ് ബോക്സിൽ Wispr കീബോർഡിലേക്ക് മാറി സംസാരിക്കുക.\nഫോണിൽ Wispr Flow ഇപ്പോൾ iPhone-ന് മാത്രം.',
    mr: 'टाइप बॉक्समध्ये Wispr कीबोर्डवर जा आणि बोला.\nफोनवर Wispr Flow सध्या फक्त iPhone साठी आहे.',
    od: 'ଟାଇପ୍ ବକ୍ସରେ Wispr କିବୋର୍ଡକୁ ବଦଳାଇ କୁହନ୍ତୁ।\nଫୋନ୍‌ରେ Wispr Flow ଏବେ କେବଳ iPhone ପାଇଁ।',
    ta: 'தட்டச்சுப் பெட்டியில் Wispr விசைப்பலகைக்கு மாறிப் பேசுங்கள்.\nதொலைபேசியில் Wispr Flow இப்போது iPhone க்கு மட்டும்.',
  },
} satisfies Record<string, Row>;

export type PKey = keyof typeof PS;
export const ps = (k: PKey, lang: Lang) => PS[k][lang] ?? PS[k].en;
/** Local words with the English words beside them; one string when the language is English. */
export const bi = (local: string, en: string, lang: Lang) => (lang === 'en' ? local : `${local} / ${en}`);
