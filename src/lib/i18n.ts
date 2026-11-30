import type { Lang } from '../types';
import { DISTRIBUTOR } from '../data/sample';
import { fmtDate, inr } from './format';

const T = {
  en: {
    hi: 'Namaste!',
    body: (inv: string, amt: string, d: string, past: boolean) => `A friendly reminder: invoice ${inv} for ${amt} ${past ? 'was' : 'is'} due on ${d}. Thank you for your business.`,
    upi: 'Pay with UPI',
    date: 'I will pay on a date',
    call: 'Please call me',
    simulatePay: 'Simulate payment received',
    confirm: 'Confirm',
  },
  kn: {
    hi: 'ನಮಸ್ಕಾರ!',
    body: (inv: string, amt: string, d: string, past: boolean) => `ಸ್ನೇಹಪೂರ್ವಕ ಜ್ಞಾಪನೆ: ಬಿಲ್ ${inv}, ಮೊತ್ತ ${amt}, ಪಾವತಿ ದಿನಾಂಕ ${d} ${past ? 'ಆಗಿತ್ತು' : 'ಆಗಿದೆ'}. ನಿಮ್ಮ ವ್ಯಾಪಾರಕ್ಕೆ ಧನ್ಯವಾದಗಳು.`,
    upi: 'UPI ಮೂಲಕ ಪಾವತಿಸಿ',
    date: 'ನಾನು ದಿನಾಂಕದಂದು ಪಾವತಿಸುತ್ತೇನೆ',
    call: 'ದಯವಿಟ್ಟು ಕರೆ ಮಾಡಿ',
    simulatePay: 'ಪಾವತಿ ಸ್ವೀಕರಿಸಿದ ಅನುಕರಣೆ',
    confirm: 'ದೃಢೀಕರಿಸಿ',
  },
  ta: {
    hi: 'வணக்கம்!',
    body: (inv: string, amt: string, d: string, past: boolean) => `நட்பு நினைவூட்டல்: பில் ${inv}, தொகை ${amt}, கட்டண தேதி ${d} ${past ? 'ஆகும்' : 'ஆகிறது'}. உங்கள் வணிகத்திற்கு நன்றி.`,
    upi: 'UPI மூலம் செலுத்தவும்',
    date: 'நான் ஒரு தேதி குறிப்பிடுகிறேன்',
    call: 'தயவுசெய்து எனக்கு அழைக்கவும்',
    simulatePay: 'பணம் பெற்றதை உருவகப்படுத்து',
    confirm: 'உறுதிப்படுத்து',
  },
  ml: {
    hi: 'നമസ്കാരം!',
    body: (inv: string, amt: string, d: string, past: boolean) => `സൗഹൃദ ഓർമ്മപ്പെടുത്തൽ: ബിൽ ${inv}, തുക ${amt}, അടയ്ക്കേണ്ട തീയതി ${d} ${past ? 'ആയിരുന്നു' : 'ആണ്'}. നിങ്ങളുടെ വ്യാപാരത്തിന് നന്ദി.`,
    upi: 'UPI വഴി അടയ്ക്കുക',
    date: 'ഞാൻ ഒരു തീയതി പറയാം',
    call: 'ദയവായി എനിക്ക് വിളിക്കുക',
    simulatePay: 'പണമുണ്ടെന്ന് അനുകരിക്കുക',
    confirm: 'സ്ഥിരീകരിക്കുക',
  },
} as const;

export const LANGS: { id: Lang; label: string; short: string }[] = [
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'kn', label: 'ಕನ್ನಡ', short: 'ಕ' },
  { id: 'ta', label: 'தமிழ்', short: 'த' },
  { id: 'ml', label: 'മലയാളം', short: 'മ' },
];

export function reminderText(lang: Lang, inv: { no: string; due: string }, amount: number, past: boolean) {
  const t = T[lang];
  return `${t.hi} ${t.body(inv.no, inr(amount), fmtDate(inv.due), past)} - ${DISTRIBUTOR}`;
}
export const labels = (lang: Lang) => T[lang];
