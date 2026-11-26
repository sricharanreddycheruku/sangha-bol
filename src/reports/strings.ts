import type { Lang } from '../ledger';

type Row = [string, string, string];
const IDX: Record<Lang, number> = { te: 0, hi: 1, en: 2 };

const S = {
  title: ['నివేదికలు', 'रिपोर्ट', 'Reports'],
  back: ['వెనక్కి', 'वापस', 'Back'],
  health: ['గ్రూప్ ఆరోగ్యం', 'समूह की सेहत', 'Group health'],
  pool: ['మొత్తం పొదుపు', 'कुल बचत', 'Savings pool'],
  outstanding: ['మిగిలిన అప్పులు', 'बाकी कर्ज़', 'Loans outstanding'],
  repay: ['తిరిగి చెల్లింపు', 'वापसी दर', 'Repayment rate'],
  repayNone: ['ఇంకా లేదు', 'अभी नहीं', 'Not yet'],
  cashIn: ['మొత్తం బ్యాంకులో వేసింది', 'बैंक में कुल जमा', 'Total deposited in bank'],
  cashOut: ['మొత్తం బ్యాంకు నుంచి తీసింది', 'बैंक से कुल निकाला', 'Total withdrawn from bank'],
  attendance: ['హాజరు', 'उपस्थिति', 'Attendance'],
  atRisk: ['2+ కిస్తీలు తప్పినవారు', '2+ किस्त चूकीं', 'Missed 2+ instalments'],
  nobody: ['ఎవరూ లేరు', 'कोई नहीं', 'Nobody'],
  missedN: ['తప్పినవి', 'चूकी', 'missed'],
  loanBook: ['అప్పుల పుస్తకం', 'कर्ज़ बही', 'Loan book'],
  noLoans: ['అప్పులు లేవు', 'कोई कर्ज़ नहीं', 'No loans yet'],
  colName: ['పేరు', 'नाम', 'Member'],
  colPrincipal: ['అసలు', 'मूलधन', 'Loan'],
  colMonths: ['నెలలు', 'महीने', 'Months'],
  colInstalment: ['కిస్తీ', 'किस्त', 'Instalment'],
  colInterest: ['వడ్డీ', 'ब्याज', 'Interest'],
  colPaid: ['కట్టింది', 'चुकाया', 'Paid'],
  colBalance: ['మిగిలింది', 'बाकी', 'Left'],
  colMissed: ['తప్పినవి', 'चूकी', 'Missed'],
  statusClosed: ['ముగిసింది', 'बंद', 'Closed'],
  statusEarly: ['ముందే ముగిసింది', 'जल्दी बंद', 'Closed early'],
  minutes: ['మీటింగ్ మినిట్స్', 'बैठक कार्यवृत्त', 'Meeting minutes'],
  noMeeting: ['మీటింగ్ లేదు', 'कोई बैठक नहीं', 'No meeting yet'],
  print: ['ప్రింట్', 'प्रिंट', 'Print'],
  share: ['షేర్', 'शेयर', 'Share'],
  copied: ['కాపీ అయింది', 'कॉपी हुआ', 'Copied'],
  restore: ['బ్యాకప్ నుంచి తిరిగి తెచ్చు', 'बैकअप से वापस लाएँ', 'Restore from backup'],
  restoreHint: ['కొత్త ఫోన్, అవే పుస్తకాలు: JSON బ్యాకప్ ఫైల్ ఎంచుకోండి', 'नया फ़ोन, वही बही: JSON बैकअप फ़ाइल चुनें', 'New phone, same books: choose the JSON backup file'],
  restoreAsk: ['ఈ ఫోన్‌లోని రికార్డులు ఈ బ్యాకప్‌తో మారిపోతాయి. కొనసాగాలా?', 'इस फ़ोन के रिकॉर्ड इस बैकअप से बदल जाएँगे। आगे बढ़ें?',
    'The records on this phone will be replaced by this backup. Continue?'],
  restoreYes: ['అవును, మార్చు', 'हाँ, बदलें', 'Yes, replace'],
  entries: ['ఎంట్రీలు', 'एंट्री', 'entries'],
  cancel: ['వద్దు', 'रद्द', 'Cancel'],
  restored: ['తిరిగి వచ్చింది', 'वापस आ गया', 'Restored'],
  errFile: ['ఇది సరైన బ్యాకప్ ఫైల్ కాదు', 'यह सही बैकअप फ़ाइल नहीं है', 'This is not a valid backup file'],
  errTamper: ['ఈ ఫైల్‌లో రికార్డులు మార్చబడ్డాయి. తిరిగి తేవడం ఆపేశాం', 'इस फ़ाइल के रिकॉर्ड बदले गए हैं। वापस लाना रोक दिया', 'The records in this file were changed. Restore stopped'],
  errGroup: ['గ్రూప్ వివరాలు మార్చబడ్డాయి. తిరిగి తేవడం ఆపేశాం', 'समूह का विवरण बदला गया है। वापस लाना रोक दिया', 'The group setup in this file was changed. Restore stopped'],
  errAt: ['ఎంట్రీ నంబర్', 'एंट्री नंबर', 'Entry number'],
  chainOk: ['రికార్డులు సురక్షితం', 'रिकॉर्ड सुरक्षित', 'Records intact'],
  chainBad: ['రికార్డులు మార్చబడ్డాయి', 'रिकॉर्ड बदले गए', 'Records were changed'],
} satisfies Record<string, Row>;

export type RKey = keyof typeof S;
export const rt = (k: RKey, lang: Lang) => S[k][IDX[lang]];
