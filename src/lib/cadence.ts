export const THREAD_LIMIT = 10;
export type Language = "English" | "ಕನ್ನಡ" | "தமிழ்" | "മലയാളം";
export const LANGUAGES: Language[] = ["English", "ಕನ್ನಡ", "தமிழ்", "മലയാളം"];
export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  image?: string;
  images?: string[];
  thumbnail?: string;
  thumbnails?: string[];
  hasImage?: boolean;
};
export type Thread = {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt?: number;
};
export type Memory = { id: string; content: string; updatedAt: number };
export type IntelligenceSettings = { tone: string; language: Language; autoMemory: boolean };
export const DEFAULT_SETTINGS: IntelligenceSettings = {
  tone: "Warm & professional",
  language: "English",
  autoMemory: true,
};
export const SUGGESTIONS = [
  "Whom should Meena call first tonight?",
  "Draft Kannada reminder for Ganesh Provisions",
  "Simulate UPI payment for Invoice 1042",
];
export function greeting(hour: number): string {
  if (hour >= 5 && hour < 8) return "What's up, early bird?";
  if (hour >= 8 && hour < 12) return "Good morning, boss.";
  if (hour >= 12 && hour < 23) return "Where should we start?";
  return "Still awake, nightbird?";
}
export function addThread(threads: Thread[], thread: Thread): Thread[] {
  return [thread, ...threads.filter((item) => item.id !== thread.id)]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, THREAD_LIMIT);
}
export function extractMemories(text: string, existing: Memory[], now = Date.now()): Memory[] {
  const facts = text
    .split(/(?<=[.!?])\s+|\n/)
    .map((line) => line.trim())
    .flatMap((line): string[] => {
      if (!line || line.endsWith("?")) return [];

      const languagePreference = line.match(
        /^(?:i prefer (?:reminders? )?in|my preferred (?:reminder )?language is|always remind me in)\s+(English|Kannada|Tamil|Malayalam)[.!]?$/i,
      );
      if (languagePreference) {
        return [`Reminder language preference: ${languagePreference[1]}.`];
      }

      const responsePreference = line.match(
        /^i prefer\s+(concise|brief|detailed|warm|formal|friendly|direct)\s+(replies|responses|reminders)[.!]?$/i,
      );
      if (responsePreference) {
        return [`Response preference: ${responsePreference[1]} ${responsePreference[2]}.`];
      }

      const paymentPromise = line.match(
        /^([\p{Lu}][\p{L}\d&'. -]{1,39}?)\s+(?:promised to pay|will pay)\s+([^.!?]+)[.!]?$/u,
      );
      if (paymentPromise) {
        return [`Payment promise: ${paymentPromise[1].trim()} will pay ${paymentPromise[2].trim()}.`];
      }

      const creditRule = line.match(
        /^(?:max(?:imum)?\s+(\d+)\s+days? credit for\s+([\p{Lu}][\p{L}\d&'. -]{1,39})|([\p{Lu}][\p{L}\d&'. -]{1,39})\s+(?:has )?(?:a )?max(?:imum)? of\s+(\d+)\s+days? credit)[.!]?$/iu,
      );
      if (creditRule) {
        const days = creditRule[1] ?? creditRule[4];
        const shop = (creditRule[2] ?? creditRule[3]).trim();
        return [`Credit rule: Maximum ${days} days for ${shop}.`];
      }

      return [];
    });
  return facts.reduce<Memory[]>((memories, content, index) => {
    const found = memories.find((memory) => memory.content.toLowerCase() === content.toLowerCase());
    return found ? memories : [...memories, { id: `${now}-${index}`, content, updatedAt: now }];
  }, existing);
}
export const LEDGER = {
  outstanding: 4860000,
  collected: 240000,
  aging: [3120000, 1240000, 500000],
};
export const SHOPS = [
  { name: "Lakshmi Stores", amount: 180000, days: 52, note: "Promised 25 Nov", status: "warning" },
  { name: "Ganesh Provisions", amount: 120000, days: 41, note: "No reply yet", status: "danger" },
  {
    name: "Annapoorna Traders",
    amount: 90000,
    days: 38,
    note: "Part-paid ₹0.4 L",
    status: "success",
  },
  { name: "Mahadev Agencies", amount: 70000, days: 33, note: "Reminder sent", status: "neutral" },
] as const;
export function lakhs(value: number): string {
  return `₹${(value / 100000).toFixed(1)} L`;
}
export const WHATSAPP: Record<
  Language,
  { message: string; pay: string; date: string; call: string; greeting: string }
> = {
  English: {
    greeting: "Hello, Lakshmi Stores 👋",
    message:
      "A gentle reminder from ABC Distributors: Invoice #1042 for ₹36,500 was due on 25 Nov. Please let us know when you can make the payment. Thank you for your continued partnership.",
    pay: "Pay with UPI",
    date: "I will pay on a date",
    call: "Please call me",
  },
  ಕನ್ನಡ: {
    greeting: "ನಮಸ್ಕಾರ, ಲಕ್ಷ್ಮಿ ಸ್ಟೋರ್ಸ್ 👋",
    message:
      "ABC Distributors ನಿಂದ ಸೌಜನ್ಯದ ಜ್ಞಾಪನೆ: ₹36,500 ಮೊತ್ತದ ಇನ್‌ವಾಯ್ಸ್ #1042 ಪಾವತಿ ದಿನಾಂಕ 25 ನವೆಂಬರ್. ನೀವು ಯಾವಾಗ ಪಾವತಿಸಬಹುದು ಎಂದು ತಿಳಿಸಿ. ನಿಮ್ಮ ಸಹಕಾರಕ್ಕೆ ಧನ್ಯವಾದಗಳು.",
    pay: "UPI ಮೂಲಕ ಪಾವತಿಸಿ",
    date: "ಪಾವತಿ ದಿನಾಂಕ ತಿಳಿಸುತ್ತೇನೆ",
    call: "ದಯವಿಟ್ಟು ಕರೆ ಮಾಡಿ",
  },
  தமிழ்: {
    greeting: "வணக்கம், லட்சுமி ஸ்டோர்ஸ் 👋",
    message:
      "ABC Distributors இலிருந்து அன்பான நினைவூட்டல்: ₹36,500 தொகைக்கான விலைப்பட்டியல் #1042 நவம்பர் 25 அன்று செலுத்த வேண்டியது. எப்போது செலுத்த முடியும் என்பதைத் தெரிவிக்கவும். உங்கள் ஒத்துழைப்புக்கு நன்றி.",
    pay: "UPI மூலம் செலுத்துங்கள்",
    date: "செலுத்தும் தேதியை கூறுகிறேன்",
    call: "தயவுசெய்து அழைக்கவும்",
  },
  മലയാളം: {
    greeting: "നമസ്കാരം, ലക്ഷ്മി സ്റ്റോഴ്സ് 👋",
    message:
      "ABC Distributors-ൽ നിന്നുള്ള സൗഹൃദ ഓർമ്മപ്പെടുത്തൽ: ₹36,500 ന്റെ ഇൻവോയ്സ് #1042 നവംബർ 25-ന് അടയ്ക്കേണ്ടതായിരുന്നു. എപ്പോൾ പണമടയ്ക്കാൻ കഴിയുമെന്ന് അറിയിക്കുക. നിങ്ങളുടെ സഹകരണത്തിന് നന്ദി.",
    pay: "UPI വഴി അടയ്ക്കുക",
    date: "അടയ്ക്കുന്ന തീയതി അറിയിക്കാം",
    call: "ദയവായി വിളിക്കുക",
  },
};
export function readStored<T>(
  key: string,
  fallback: T,
  validate: (value: unknown) => value is T,
): T {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return validate(value) ? value : fallback;
  } catch {
    return fallback;
  }
}
export const isThreads = (value: unknown): value is Thread[] =>
  Array.isArray(value) &&
  value.every(
    (t) =>
      typeof t?.id === "string" &&
      typeof t?.title === "string" &&
      typeof t?.createdAt === "number" &&
      Array.isArray(t?.messages) &&
      t.messages.every(
        (m: Message) =>
          typeof m?.id === "string" &&
          (m?.role === "user" || m?.role === "assistant") &&
          typeof m?.content === "string",
      ),
  );
export const isMemories = (value: unknown): value is Memory[] =>
  Array.isArray(value) &&
  value.every(
    (m) =>
      typeof m?.id === "string" &&
      typeof m?.content === "string" &&
      typeof m?.updatedAt === "number",
  );
export const isSettings = (value: unknown): value is IntelligenceSettings =>
  typeof value === "object" &&
  value !== null &&
  "tone" in value &&
  typeof value.tone === "string" &&
  "language" in value &&
  LANGUAGES.includes(value.language as Language) &&
  "autoMemory" in value &&
  typeof value.autoMemory === "boolean";
