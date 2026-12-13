// Short spoken lines for the open mic, in every language the app has. Each line is one short sentence
// with {slots}. The seven added languages are word-list work and have not been read by a native speaker.
import type { Texts } from '../lang';

type Vars = Record<string, string | number>;
type Row = Texts;

const row = (en: string, te: string, hi: string, bn: string, mr: string, ta: string, kn: string, od: string, ml: string, gu: string): Row =>
  ({ en, te, hi, bn, mr, ta, kn, od, ml, gu });

const LINES = {
  balance: row('{name} savings {s}, loan left {l}', '{name} పొదుపు {s}, అప్పు బాకీ {l}', '{name} बचत {s}, बाकी कर्ज़ {l}', '{name} সঞ্চয় {s}, বাকি ঋণ {l}', '{name} बचत {s}, बाकी कर्ज {l}', '{name} சேமிப்பு {s}, மீதி கடன் {l}', '{name} ಉಳಿತಾಯ {s}, ಉಳಿದ ಸಾಲ {l}', '{name} ସଞ୍ଚୟ {s}, ବାକି ଋଣ {l}', '{name} സമ്പാദ്യം {s}, ബാക്കി വായ്പ {l}', '{name} બચત {s}, બાકી લોન {l}'),
  loanStays: row('Loan stays in the book. Change it in Records.', 'అప్పు లెక్కలో ఉంది. రికార్డుల్లో మార్చండి.', 'कर्ज़ दर्ज है। रिकॉर्ड में बदलें।', 'ঋণ লেখা আছে। রেকর্ডে বদলান।', 'कर्ज नोंदले आहे. रेकॉर्डमध्ये बदला.', 'கடன் பதிவில் உள்ளது. பதிவுகளில் மாற்றவும்.', 'ಸಾಲ ದಾಖಲಾಗಿದೆ. ದಾಖಲೆಗಳಲ್ಲಿ ಬದಲಿಸಿ.', 'ଋଣ ଲେଖା ଅଛି। ରେକର୍ଡରେ ବଦଳାନ୍ତୁ।', 'വായ്പ രേഖയിലുണ്ട്. രേഖകളിൽ മാറ്റുക.', 'લોન નોંધાઈ છે. રેકોર્ડમાં બદલો.'),
  saved: row('{name} {n} saved', '{name} {n} నమోదు అయింది', '{name} {n} दर्ज हुआ', '{name} {n} জমা হলো', '{name} {n} नोंदवले', '{name} {n} பதிவானது', '{name} {n} ದಾಖಲಾಯಿತು', '{name} {n} ଲେଖାହେଲା', '{name} {n} രേഖപ്പെടുത്തി', '{name} {n} નોંધાયું'),
  savedLeft: row('{name} {n} saved, {left} left', '{name} {n} చెల్లింపు, {left} మిగిలింది', '{name} {n} जमा, {left} बाकी', '{name} {n} জমা, বাকি {left}', '{name} {n} जमा, {left} बाकी', '{name} {n} செலுத்தியது, {left} மீதி', '{name} {n} ಪಾವತಿ, {left} ಬಾಕಿ', '{name} {n} ଦେଲେ, {left} ବାକି', '{name} {n} അടച്ചു, {left} ബാക്കി', '{name} {n} ભર્યા, {left} બાકી'),
  notMember: row('{name} is not in this group', '{name} ఈ సంఘంలో లేరు', '{name} इस समूह में नहीं हैं', '{name} এই দলে নেই', '{name} या गटात नाहीत', '{name} இந்தக் குழுவில் இல்லை', '{name} ಈ ಗುಂಪಿನಲ್ಲಿ ಇಲ್ಲ', '{name} ଏହି ଦଳରେ ନାହାନ୍ତି', '{name} ഈ സംഘത്തിൽ ഇല്ല', '{name} આ જૂથમાં નથી'),
  owesNow: row('{name}: {n} to pay', '{name}: {n} కట్టాలి', '{name}: {n} देना है', '{name}: {n} দিতে হবে', '{name}: {n} भरायचे', '{name}: {n} செலுத்த வேண்டும்', '{name}: {n} ಕಟ್ಟಬೇಕು', '{name}: {n} ଦେବାକୁ ଅଛି', '{name}: {n} അടയ്ക്കണം', '{name}: {n} ભરવાના'),
  collected: row('Collected: {n}', 'వసూలైంది: {n}', 'जमा हुआ: {n}', 'জমা: {n}', 'जमा: {n}', 'வசூல்: {n}', 'ಸಂಗ್ರಹ: {n}', 'ଆଦାୟ: {n}', 'പിരിവ്: {n}', 'વસૂલ: {n}'),
  fixed: row('{name} {n} corrected', '{name} {n} సరిచేశాను', '{name} {n} सुधारा', '{name} {n} ঠিক করা হলো', '{name} {n} दुरुस्त केले', '{name} {n} திருத்தினேன்', '{name} {n} ಸರಿಪಡಿಸಿದೆ', '{name} {n} ସଜାଗଲା', '{name} {n} തിരുത്തി', '{name} {n} સુધાર્યું'),
  savedMany: row('{n} saved, {total} in all', '{n} మంది నమోదు, మొత్తం {total}', '{n} दर्ज, कुल {total}', '{n} জন জমা, মোট {total}', '{n} नोंदवले, एकूण {total}', '{n} பேர் பதிவு, மொத்தம் {total}', '{n} ಮಂದಿ ದಾಖಲು, ಒಟ್ಟು {total}', '{n} ଜଣ ଲେଖାହେଲା, ମୋଟ {total}', '{n} പേർ, ആകെ {total}', '{n} નોંધાયા, કુલ {total}'),
  present1: row('{name} present', '{name} ఉన్నారు', '{name} हाज़िर', '{name} উপস্থিত', '{name} हजर', '{name} வந்தார்', '{name} ಇದ್ದಾರೆ', '{name} ଉପସ୍ଥିତ', '{name} ഉണ്ട്', '{name} હાજર'),
  absent1: row('{name} absent', '{name} రాలేదు', '{name} गैरहाज़िर', '{name} অনুপস্থিত', '{name} गैरहजर', '{name} வரவில்லை', '{name} ಬಂದಿಲ್ಲ', '{name} ଅନୁପସ୍ଥିତ', '{name} വന്നില്ല', '{name} ગેરહાજર'),
  counts: row('{p} present, {a} absent', '{p} మంది ఉన్నారు, {a} మంది లేరు', '{p} हाज़िर, {a} गैरहाज़िर', '{p} উপস্থিত, {a} অনুপস্থিত', '{p} हजर, {a} गैरहजर', '{p} பேர் வந்தனர், {a} பேர் இல்லை', '{p} ಹಾಜರು, {a} ಗೈರು', '{p} ଉପସ୍ଥିତ, {a} ଅନୁପସ୍ଥିତ', '{p} ഹാജർ, {a} ഇല്ല', '{p} હાજર, {a} ગેરહાજર'),
  allHere: row('{p} present', '{p} మంది ఉన్నారు', '{p} हाज़िर', '{p} জন উপস্থিত', '{p} हजर', '{p} பேர் வந்தனர்', '{p} ಮಂದಿ ಹಾಜರು', '{p} ଜଣ ଉପସ୍ଥିତ', '{p} പേർ ഹാജർ', '{p} હાજર'),
  already: row('Already marked', 'ఇప్పటికే నమోదైంది', 'पहले से दर्ज है', 'আগেই লেখা আছে', 'आधीच नोंदवले आहे', 'ஏற்கனவே பதிவு', 'ಈಗಾಗಲೇ ದಾಖಲಾಗಿದೆ', 'ଆଗରୁ ଲେଖାଅଛି', 'നേരത്തേ രേഖപ്പെടുത്തി', 'પહેલેથી નોંધાયું'),
  whichName: row('Which one: {names}?', 'ఎవరు: {names}?', 'कौन: {names}?', 'কে: {names}?', 'कोण: {names}?', 'யார்: {names}?', 'ಯಾರು: {names}?', 'କିଏ: {names}?', 'ആര്: {names}?', 'કોણ: {names}?'),
  isIt: row('Is it {name}?', '{name} అవునా?', '{name} है क्या?', '{name} কি?', '{name} का?', '{name}தானா?', '{name} ಹೌದಾ?', '{name} କି?', '{name} ആണോ?', '{name} છે?'),
  who: row('Who is it?', 'ఎవరు?', 'कौन?', 'কে?', 'कोण?', 'யார்?', 'ಯಾರು?', 'କିଏ?', 'ആര്?', 'કોણ?'),
  howMuch: row('{name}, how much?', '{name}, ఎంత?', '{name}, कितना?', '{name}, কত?', '{name}, किती?', '{name}, எவ்வளவு?', '{name}, ಎಷ್ಟು?', '{name}, କେତେ?', '{name}, എത്ര?', '{name}, કેટલું?'),
  sure: row('{name} {field} {n}. Yes?', '{name} {field} {n}. అవునా?', '{name} {field} {n}। हाँ?', '{name} {field} {n}। হ্যাঁ?', '{name} {field} {n}. हो?', '{name} {field} {n}. ஆமா?', '{name} {field} {n}. ಹೌದಾ?', '{name} {field} {n}। ହଁ?', '{name} {field} {n}. അതെ?', '{name} {field} {n}. હા?'),
  sureAll: row('{name} total {n}. Yes?', '{name} మొత్తం {n}. అవునా?', '{name} कुल {n}। हाँ?', '{name} মোট {n}। হ্যাঁ?', '{name} एकूण {n}. हो?', '{name} மொத்தம் {n}. ஆமா?', '{name} ಒಟ್ಟು {n}. ಹೌದಾ?', '{name} ମୋଟ {n}। ହଁ?', '{name} ആകെ {n}. അതെ?', '{name} કુલ {n}. હા?'),
  owes: row('{name}, heard {heard}. Save only {n} owed?', '{name}, {heard} విన్నాను. బాకీ {n} మాత్రమే రాయాలా?', '{name}, {heard} सुना। सिर्फ बकाया {n} दर्ज करें?', '{name} বাকি মাত্র {n}। হ্যাঁ?', '{name} चे फक्त {n} बाकी. हो?', '{name} பாக்கி {n} மட்டும். ஆமா?', '{name} ಬಾಕಿ {n} ಮಾತ್ರ. ಹೌದಾ?', '{name} ବାକି {n} ମାତ୍ର। ହଁ?', '{name} ബാക്കി {n} മാത്രം. അതെ?', '{name} બાકી માત્ર {n}. હા?'),
  whichField: row('{name}, {n} for which item?', '{name}, {n} దేనికి?', '{name}, {n} किस मद में?', '{n}: কোন টাকা?', '{n}: कोणती रक्कम?', '{n}: எந்தத் தொகை?', '{n}: ಯಾವ ಮೊತ್ತ?', '{n}: କେଉଁ ଟଙ୍କା?', '{n}: ഏത് തുക?', '{n}: કઈ રકમ?'),
  absentPay: row('Mark {name} present and save?', '{name} వచ్చారని రాసి సేవ్ చేయాలా?', '{name} को हाज़िर करके दर्ज करें?', '{name} উপস্থিত লিখে জমা করব?', '{name} हजर करून नोंदवू का?', '{name} வந்ததாக பதிவு செய்யவா?', '{name} ಹಾಜರೆಂದು ದಾಖಲಿಸಲೇ?', '{name} ଉପସ୍ଥିତ ଲେଖି ରଖିବି?', '{name} ഹാജരെന്ന് രേഖപ്പെടുത്തട്ടെ?', '{name} હાજર લખી નોંધું?'),
  gone: row('{name} has left the group', '{name} సంఘం నుంచి వెళ్ళారు', '{name} समूह छोड़ चुकी हैं', '{name} দল ছেড়েছেন', '{name} गट सोडला आहे', '{name} குழுவிலிருந்து விலகிவிட்டார்', '{name} ಗುಂಪು ಬಿಟ್ಟಿದ್ದಾರೆ', '{name} ଗୋଷ୍ଠୀ ଛାଡ଼ିଛନ୍ତି', '{name} സംഘം വിട്ടു', '{name} જૂથ છોડી ગયા છે'),
  undone: row('{name} cleared. How much?', '{name} తీసేశాను. ఎంత కట్టారు?', '{name} हटाया। कितना दिया?', '{name} বাতিল। কত দিয়েছেন?', '{name} काढले. किती दिले?', '{name} நீக்கினேன். எவ்வளவு?', '{name} ತೆಗೆದೆ. ಎಷ್ಟು?', '{name} କଢ଼ାଗଲା। କେତେ?', '{name} ഒഴിവാക്കി. എത്ര?', '{name} કાઢ્યું. કેટલું?'),
  leftList: row('Left: {names}', 'మిగిలినవారు: {names}', 'बाकी: {names}', 'বাকি: {names}', 'बाकी: {names}', 'மீதி: {names}', 'ಬಾಕಿ: {names}', 'ବାକି: {names}', 'ബാക്കി: {names}', 'બાકી: {names}'),
  leftMore: row('Left: {names} and {n} more', 'మిగిలినవారు: {names}, ఇంకా {n} మంది', 'बाकी: {names} और {n}', 'বাকি: {names} আরও {n}', 'बाकी: {names} आणि {n} जण', 'மீதி: {names} மேலும் {n} பேர்', 'ಬಾಕಿ: {names} ಮತ್ತು {n} ಜನ', 'ବାକି: {names} ଓ ଆଉ {n} ଜଣ', 'ബാക്കി: {names}, {n} പേർ കൂടി', 'બાકી: {names} અને {n} વધુ'),
  leftCount: row('Left: {n} more to pay, including {names}', 'ఇంకా {n} మంది కట్టాలి, వారిలో {names}', 'अभी {n} को देना है, इनमें {names}', 'এখনও {n} জন বাকি, তাঁদের মধ্যে {names}', 'अजून {n} बाकी, त्यात {names}', 'இன்னும் {n} பேர், அதில் {names}', 'ಇನ್ನೂ {n} ಜನ, ಅವರಲ್ಲಿ {names}', 'ଆଉ {n} ଜଣ ବାକି, ସେମାନଙ୍କ ମଧ୍ୟରେ {names}', 'ഇനി {n} പേർ, അവരിൽ {names}', 'હજી {n} બાકી, તેમાં {names}'),
  whoHere: row('Who is here today?', 'ఈ రోజు ఎవరెవరు వచ్చారు?', 'आज कौन-कौन आया है?', 'আজ কে কে এসেছেন?', 'आज कोण कोण आले आहेत?', 'இன்று யார் யார் வந்திருக்கிறார்கள்?', 'ಇಂದು ಯಾರು ಯಾರು ಬಂದಿದ್ದಾರೆ?', 'ଆଜି କିଏ କିଏ ଆସିଛନ୍ତି?', 'ഇന്ന് ആരൊക്കെ വന്നു?', 'આજે કોણ કોણ આવ્યું છે?'),
  leftNone: row('No one is left', 'ఎవరూ మిగలలేదు', 'कोई बाकी नहीं', 'কেউ বাকি নেই', 'कोणी बाकी नाही', 'யாரும் மீதி இல்லை', 'ಯಾರೂ ಬಾಕಿ ಇಲ್ಲ', 'କେହି ବାକି ନାହାନ୍ତି', 'ആരും ബാക്കിയില്ല', 'કોઈ બાકી નથી'),
  closeAsk: row('Close? {names} not paid', 'ముగించాలా? {names} కట్టలేదు', 'बंद करें? {names} ने नहीं दिया', 'শেষ করব? {names} দেননি', 'बंद करू का? {names} यांनी दिले नाही', 'முடிக்கவா? {names} கொடுக்கவில்லை', 'ಮುಗಿಸಲೇ? {names} ಕೊಟ್ಟಿಲ್ಲ', 'ବନ୍ଦ କରିବି? {names} ଦେଇନାହାନ୍ତି', 'അവസാനിപ്പിക്കട്ടെ? {names} കൊടുത്തില്ല', 'બંધ કરું? {names} એ આપ્યું નથી'),
  closeMore: row('Close? {names}, {n} more not paid', 'ముగించాలా? {names}, ఇంకా {n} మంది కట్టలేదు', 'बंद करें? {names}, और {n} ने नहीं दिया', 'শেষ করব? {names}, আরও {n} জন দেননি', 'बंद करू का? {names}, आणखी {n} जणांनी दिले नाही', 'முடிக்கவா? {names}, மேலும் {n} பேர் கொடுக்கவில்லை', 'ಮುಗಿಸಲೇ? {names}, ಇನ್ನೂ {n} ಜನ ಕೊಟ್ಟಿಲ್ಲ', 'ବନ୍ଦ କରିବି? {names}, ଆଉ {n} ଜଣ ଦେଇନାହାନ୍ତି', 'അവസാനിപ്പിക്കട്ടെ? {names}, {n} പേർ കൂടി കൊടുത്തില്ല', 'બંધ કરું? {names}, વધુ {n} એ આપ્યું નથી'),
  closeNone: row('Close the meeting?', 'మీటింగ్ ముగించాలా?', 'मीटिंग बंद करें?', 'সভা শেষ করব?', 'सभा बंद करू का?', 'கூட்டத்தை முடிக்கவா?', 'ಸಭೆ ಮುಗಿಸಲೇ?', 'ସଭା ବନ୍ଦ କରିବି?', 'യോഗം അവസാനിപ്പിക്കട്ടെ?', 'સભા બંધ કરું?'),
  closed: row('Meeting closed', 'మీటింగ్ ముగిసింది', 'मीटिंग बंद हुई', 'সভা শেষ', 'सभा बंद झाली', 'கூட்டம் முடிந்தது', 'ಸಭೆ ಮುಗಿಯಿತು', 'ସଭା ବନ୍ଦ ହେଲା', 'യോഗം കഴിഞ്ഞു', 'સભા બંધ થઈ'),
  loanWho: row('Loan for whom?', 'అప్పు ఎవరికి?', 'कर्ज़ किसे?', 'ঋণ কার জন্য?', 'कर्ज कोणाला?', 'கடன் யாருக்கு?', 'ಸಾಲ ಯಾರಿಗೆ?', 'ଋଣ କାହାକୁ?', 'വായ്പ ആർക്ക്?', 'લોન કોને?'),
  loanAmt: row('{name}, how much loan?', '{name}, ఎంత అప్పు?', '{name}, कितना कर्ज़?', '{name}, কত ঋণ?', '{name}, किती कर्ज?', '{name}, எவ்வளவு கடன்?', '{name}, ಎಷ್ಟು ಸಾಲ?', '{name}, କେତେ ଋଣ?', '{name}, എത്ര വായ്പ?', '{name}, કેટલી લોન?'),
  loanMonths: row('{name}, how many months?', '{name}, ఎన్ని నెలలు?', '{name}, कितने महीने?', '{name}, কত মাস?', '{name}, किती महिने?', '{name}, எத்தனை மாதம்?', '{name}, ಎಷ್ಟು ತಿಂಗಳು?', '{name}, କେତେ ମାସ?', '{name}, എത്ര മാസം?', '{name}, કેટલા મહિના?'),
  loanRead: row('{name}: {amt} for {n} months. Yes?', '{name}: {amt}, {n} నెలలు. అవునా?', '{name}: {amt}, {n} महीने। हाँ?', '{name}: {amt}, {n} মাস। হ্যাঁ?', '{name}: {amt}, {n} महिने. हो?', '{name}: {amt}, {n} மாதம். ஆமா?', '{name}: {amt}, {n} ತಿಂಗಳು. ಹೌದಾ?', '{name}: {amt}, {n} ମାସ। ହଁ?', '{name}: {amt}, {n} മാസം. അതെ?', '{name}: {amt}, {n} મહિના. હા?'),
  loanSaved: row('{name} loan {amt} noted', '{name} అప్పు {amt} నమోదు', '{name} कर्ज़ {amt} दर्ज', '{name} ঋণ {amt} লেখা হলো', '{name} कर्ज {amt} नोंदवले', '{name} கடன் {amt} பதிவு', '{name} ಸಾಲ {amt} ದಾಖಲು', '{name} ଋଣ {amt} ଲେଖାହେଲା', '{name} വായ്പ {amt} രേഖപ്പെടുത്തി', '{name} લોન {amt} નોંધી'),
  loanOpen: row('{name} still has a loan', '{name} కి ఇంకా అప్పు ఉంది', '{name} का कर्ज़ बाकी है', '{name} এর ঋণ বাকি', '{name} चे कर्ज बाकी आहे', '{name} கடன் இன்னும் உள்ளது', '{name} ಸಾಲ ಬಾಕಿ ಇದೆ', '{name} ଋଣ ବାକି ଅଛି', '{name} ന് വായ്പ ബാക്കിയുണ്ട്', '{name} ની લોન બાકી છે'),
  loanQuorum: row('Too few members here for a loan', 'అప్పుకు సరిపడా సభ్యులు లేరు', 'कर्ज़ के लिए सदस्य कम हैं', 'ঋণের জন্য সদস্য কম', 'कर्जासाठी सदस्य कमी आहेत', 'கடனுக்கு உறுப்பினர் போதாது', 'ಸಾಲಕ್ಕೆ ಸದಸ್ಯರು ಸಾಲದು', 'ଋଣ ପାଇଁ ସଦସ୍ୟ କମ୍', 'വായ്പയ്ക്ക് അംഗങ്ങൾ പോരാ', 'લોન માટે સભ્યો ઓછા છે'),
  markHere: row('{name} is marked absent. Mark present?', '{name} రాలేదని ఉంది. హాజరు వేయాలా?', '{name} गैरहाज़िर हैं। हाज़िर लगाएँ?', '{name} অনুপস্থিত। উপস্থিত লিখব?', '{name} गैरहजर आहेत. हजर लावू?', '{name} வரவில்லை. வருகை பதியவா?', '{name} ಗೈರು. ಹಾಜರಿ ಹಾಕಲೇ?', '{name} ଅନୁପସ୍ଥିତ। ଉପସ୍ଥିତ ଲେଖିବି?', '{name} ഹാജരില്ല. ഹാജർ രേഖപ്പെടുത്തട്ടേ?', '{name} ગેરહાજર છે. હાજરી પૂરું?'),
  loanLeader: row("A leader's loan needs two other yes", 'నాయకురాలి అప్పుకు ఇద్దరి అంగీకారం కావాలి', 'नेता के कर्ज़ में दो और हाँ चाहिए', 'নেত্রীর ঋণে আরও দুজনের হ্যাঁ লাগবে', 'नेत्याच्या कर्जाला आणखी दोघांची संमती हवी', 'தலைவர் கடனுக்கு இருவர் சம்மதம் வேண்டும்', 'ನಾಯಕರ ಸಾಲಕ್ಕೆ ಇಬ್ಬರ ಒಪ್ಪಿಗೆ ಬೇಕು', 'ନେତାଙ୍କ ଋଣକୁ ଆଉ ଦୁଇଜଣଙ୍କ ହଁ ଦରକାର', 'നേതാവിന്റെ വായ്പയ്ക്ക് രണ്ടുപേരുടെ സമ്മതം വേണം', 'નેતાની લોન માટે બે વધુની હા જોઈએ'),
  ok: row('OK', 'సరే', 'ठीक है', 'ঠিক আছে', 'ठीक आहे', 'சரி', 'ಸರಿ', 'ଠିକ୍ ଅଛି', 'ശരി', 'ઠીક છે'),
} as const;

export type LineKey = keyof typeof LINES;

/** The four amount words, for "Lakshmi savings 10,000. Yes?" */
export const FIELD_WORDS: Record<'savings' | 'principal' | 'interest' | 'fine', Row> = {
  savings: row('savings', 'పొదుపు', 'बचत', 'সঞ্চয়', 'बचत', 'சேமிப்பு', 'ಉಳಿತಾಯ', 'ସଞ୍ଚୟ', 'സമ്പാദ്യം', 'બચત'),
  principal: row('instalment', 'వాయిదా', 'किस्त', 'কিস্তি', 'हप्ता', 'தவணை', 'ಕಂತು', 'କିସ୍ତି', 'തവണ', 'હપ્તો'),
  interest: row('interest', 'వడ్డీ', 'ब्याज', 'সুদ', 'व्याज', 'வட்டி', 'ಬಡ್ಡಿ', 'ସୁଧ', 'പലിശ', 'વ્યાજ'),
  fine: row('fine', 'జరిమానా', 'जुर्माना', 'জরিমানা', 'दंड', 'அபராதம்', 'ದಂಡ', 'ଜରିମାନା', 'പിഴ', 'દંડ'),
};

const LANG_KEYS = ['en', 'te', 'hi', 'bn', 'mr', 'ta', 'kn', 'od', 'ml', 'gu'] as const;

/** Fill a line in every language. A slot that is itself a Texts is filled per language. */
export function line(key: LineKey, vars: Record<string, string | number | Texts> = {}): Texts {
  const base = LINES[key] as Row;
  const out: Record<string, string> = {};
  for (const l of LANG_KEYS) {
    out[l] = (base[l] ?? base.en).replace(/\{(\w+)\}/g, (_, k: string) => {
      const v = vars[k];
      if (v === undefined) return '';
      return typeof v === 'object' ? (v[l] ?? v.en) : String(v);
    });
  }
  return out as unknown as Texts;
}

export type { Vars };
