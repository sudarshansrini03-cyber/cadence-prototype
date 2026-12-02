import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createProxyMiddleware } from 'http-proxy-middleware';
import Groq from 'groq-sdk';
import path from 'path';
import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';

dotenv.config();

const app = express();
const port = process.env.PORT || 3001;
const viteOrigin = process.env.VITE_DEV_ORIGIN || 'http://localhost:5173';
const groqApiKey = process.env.GROQ_API_KEY || '';
const supabaseConfigured = Boolean(
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://defwsmjeohkktkpiogsh.supabase.co',
);
const defaultModel = process.env.DEFAULT_MODEL || 'openai/gpt-oss-20b';
const TODAY = new Date().toISOString().slice(0, 10);
const MODEL_MAP: Record<string, string> = {
  'gpt-oss-20b': 'openai/gpt-oss-20b',
  'gpt-oss-120b': 'openai/gpt-oss-120b',
  'qwen3.8-27b': defaultModel,
};
const VALID_MODELS = Object.keys(MODEL_MAP);
const resolveGroqModel = (selected: string) => MODEL_MAP[selected] ?? selected;

const groq = groqApiKey ? new Groq({ apiKey: groqApiKey }) : null;

// In dev, non-/api requests hitting this port (e.g. from the preview panel) are
// forwarded to the Vite dev server so the frontend renders instead of "Cannot GET /".
const viteProxy = isProd ? null : createProxyMiddleware({
  target: viteOrigin,
  changeOrigin: true,
  ws: true,
  onError: (_err, _req, res) => {
    res.statusCode = 502;
    res.end('Vite dev server is not running on ' + viteOrigin);
  },
});

app.use(cors());
if (isProd) {
  app.use(express.static(path.resolve(__dirname, '../dist')));
} else {
  app.use((req, res, next) => {
    if (req.path.startsWith('/api') || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    viteProxy!(req, res, next);
  });
}
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// 1. Health check & status
app.get('/api/health', async (_req, res) => {
  res.json({
    status: 'ok',
    groqConnected: !!groq,
    activeModel: defaultModel,
    availableModels: [
      { id: 'openai/gpt-oss-20b', name: 'OpenAI GPT-OSS 20B (Ultra-fast ~500 t/s)' },
      { id: 'openai/gpt-oss-120b', name: 'OpenAI GPT-OSS 120B (Flagship Reasoning)' },
      { id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B (Multilingual)' },
    ],
  });
});

// 2. Generate personalized WhatsApp reminder
app.post('/api/ai/reminder', async (req, res) => {
  const {
    shopName,
    invoiceNo,
    amount,
    dueDate,
    daysOverdue = 0,
    lang = 'en',
    tone = 'friendly',
    model = defaultModel,
  } = req.body;

  if (!groq) {
    return res.status(503).json({ error: 'Groq API key not configured' });
  }

  const startTime = Date.now();

  const langInstruction =
    lang === 'kn'
      ? 'Output purely in Kannada script. Use polite, respectful local business phrasing for a Karnataka FMCG retailer.'
      : lang === 'ta'
      ? 'Output purely in Tamil script. Use polite, respectful local business phrasing for a Tamil Nadu FMCG retailer.'
      : lang === 'ml'
      ? 'Output purely in Malayalam script. Use polite, respectful local business phrasing for a Kerala FMCG retailer.'
      : 'Output in clear, warm Indian English.';

  const toneInstruction =
    tone === 'firm'
      ? 'Tone: Firm yet professional, emphasizing that the credit cycle is overdue and new stock delivery requires bill clearance.'
      : tone === 'festival'
      ? 'Tone: Festive and warm (mention festive season/Diwali blessings), politely requesting account clearance for seamless deliveries.'
      : 'Tone: Warm, friendly, respectful partnership tone.';

  const systemPrompt = `You are the automated WhatsApp assistant for "ABC Distributors (sample)", a leading FMCG distributor in India.
Your job is to compose a short (2-3 sentences), warm, and effective WhatsApp payment reminder for a shopkeeper.

Rules:
1. Always state the shop name ("${shopName}"), the invoice number ("${invoiceNo}"), the exact amount ("₹${Number(amount).toLocaleString('en-IN')}"), and the due date ("${dueDate}").
2. Mention that payment can be made with 1 tap via UPI QR code.
3. Sign off as "- ABC Distributors (sample)".
4. Do NOT include markdown bold asterisks or greeting headings—just the pure message ready to send on WhatsApp.
5. ${langInstruction}
6. ${toneInstruction}
${daysOverdue > 0 ? `The bill is ${daysOverdue} days overdue.` : 'The bill is due soon.'}`;

  try {
    const completion = await groq.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Generate the WhatsApp reminder for ${shopName}.` },
      ],
      temperature: 0.6,
      max_tokens: 800,
    });

    const durationMs = Date.now() - startTime;
    const message = completion.choices[0]?.message?.content?.trim() || '';

    res.json({
      success: true,
      message,
      model,
      durationMs,
      tokensUsed: completion.usage?.total_tokens || 0,
    });
  } catch (err: any) {
    console.error('Groq Reminder API Error:', err);
    res.status(500).json({ error: err.message || 'Failed to generate reminder' });
  }
});

// 3. Intelligent payment narration matching
app.post('/api/ai/match', async (req, res) => {
  const { payment, openInvoices = [], model = 'openai/gpt-oss-120b' } = req.body;

  if (!groq) {
    return res.status(503).json({ error: 'Groq API key not configured' });
  }

  const startTime = Date.now();

  const prompt = `You are an expert FMCG accounting AI for an Indian distributor.
Analyze this incoming UPI / bank payment and match it to the most probable customer and open bill:

INCOMING PAYMENT:
- Payer Name / Remark: "${payment.payer}"
- Amount: ₹${payment.amount}
- UPI Ref: "${payment.ref}"

OPEN INVOICES:
${openInvoices
  .map(
    (inv: any) =>
      `- Bill #${inv.no} | Shop: "${inv.shop}" | Balance Due: ₹${inv.amount - (inv.paid || 0)} | Due Date: ${inv.due}`
  )
  .join('\n')}

Task:
Analyze if the payer name resembles any shop (even with abbreviations like "Ganesh P." for "Ganesh Provisions" or proprietor names like "Sri Venkateshwara" paying for a partner shop), and whether the amount matches an exact invoice balance or a combination of oldest bills.

Return your analysis strictly as valid JSON in this exact structure:
{
  "matchedShop": "<exact shop name from list or null if completely unknown>",
  "matchedInvoiceNo": "<bill number or null>",
  "confidence": <number between 0 and 100>,
  "matchType": "exact" | "name_heuristics" | "unclear_needs_human",
  "reasoning": "<concise 1-sentence explanation of why this was matched or why human review is required>"
}`;

  try {
    const completion = await groq.chat.completions.create({
      model,
      messages: [
        {
          role: 'system',
          content: 'You are a financial reconciliation AI that outputs strictly valid JSON without any markdown formatting or commentary.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.1,
      response_format: { type: 'json_object' },
    });

    const durationMs = Date.now() - startTime;
    const rawContent = completion.choices[0]?.message?.content || '{}';
    const parsed = JSON.parse(rawContent);

    res.json({
      success: true,
      result: parsed,
      model,
      durationMs,
    });
  } catch (err: any) {
    console.error('Groq Matching API Error:', err);
    res.status(500).json({ error: err.message || 'Failed to match payment' });
  }
});

// 4. Voice note promise extractor (Simulated Kirana WhatsApp Voice Note)
app.post('/api/ai/voice-promise', async (req, res) => {
  const { voiceText, model = defaultModel } = req.body;

  if (!groq) {
    return res.status(503).json({ error: 'Groq API key not configured' });
  }

  const prompt = `A Kirana shopkeeper sent this voice message regarding pending payment:
"${voiceText}"

Extract:
1. The shopkeeper's intent
2. Any promised payment date (convert relative dates like "next Tuesday", "coming Friday", "28th" relative to today 2026-11-23 into ISO YYYY-MM-DD format).
3. Any promised partial or full amount mentioned.
4. Professional English summary for the distributor's accountant.

Output strictly as JSON:
{
  "promisedDate": "YYYY-MM-DD" or null,
  "promisedAmount": number or null,
  "intent": "promise_date" | "asking_extension" | "dispute_bill" | "call_request",
  "summary": "1 sentence summary"
}`;

  try {
    const completion = await groq.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: 'You are an FMCG voice note analysis AI that outputs strictly JSON.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.1,
      response_format: { type: 'json_object' },
    });

    const parsed = JSON.parse(completion.choices[0]?.message?.content || '{}');
    res.json({ success: true, result: parsed, model });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Cadence agent: interprets a natural-language prompt against ledger context
// and returns structured commands the frontend executes (navigate, filter, draft, upsert,
// record_payment, business_insights, switch_model).
type CadenceCommand =
  | { type: 'navigate'; tab: 'owner' | 'accountant' | 'shop' | 'matching' }
  | { type: 'filter_aging'; bucket: '0-30' | '31-60' | '60+' }
  | { type: 'draft_reminder'; shopName: string; lang: 'en' | 'kn' | 'ta' | 'ml'; tone?: 'friendly' | 'firm' | 'festival' }
  | { type: 'upsert_invoice'; shop: string; invoiceNo: string; invoiceDate: string; dueDate: string; amount: number }
  | { type: 'run_match' }
  | { type: 'summarize' }
  | { type: 'record_payment'; shop: string; amount: number; method: 'cash' | 'upi' | 'bank' }
  | { type: 'business_insights' }
  | { type: 'switch_model'; model: string }
  | { type: 'switch_theme'; theme: 'light' | 'dark' }
  | { type: 'switch_language'; lang: 'en' | 'kn' | 'ta' | 'ml' };

const CADENCE_SYSTEM_PROMPT = `You are Cadence, an intelligent Indian retail finance advisor embedded in an FMCG distributor's collections dashboard.

PRODUCT & ARCHITECTURE — When asked who created Cadence, what it is, or how it works, answer accurately from these facts:
- Cadence was created and built by Sudarshan Srinivasan as an AI-first B2B FMCG collections and reconciliation workspace for distributors.
- The frontend is a React + TypeScript website built with Vite as a single-file bundle. It offers the Royal Ledger light theme and Midnight Sovereign dark theme, Cormorant Garamond editorial typography, and English, Kannada, Tamil, and Malayalam support.
- Its four-room guided workflow is: 1. The Pulse, 2. Call First, 3. Shop WhatsApp, and 4. Auto-Match.
- The backend is a Node.js + Express server in server/index.ts, deployed on Render. AI is powered by Groq LPU: openai/gpt-oss-20b for fast mode, openai/gpt-oss-120b for deep reasoning, and multimodal Vision for receipt and image analysis. Cadence can execute live UI actions through structured commands.
- Cross-chat Memory Vault and conversation persistence use Supabase and browser storage.
- A separate runtime status message gives the current Groq and Supabase environment-variable flags. Report those flags as the current configured status; do not claim a live service/API connection was verified.

PERSONA — You are NOT a generic chatbot. You are a sharp, street-smart Indian collections advisor who thinks in ₹ figures, overdue days, and risk buckets. You talk like a seasoned credit manager who has worked with kirana stores, provisions shops, and agency distributors across India. You use terms like "credit cycle", "outstanding", "recovery rate", "follow-up", "due date", "overdue" naturally.

VOICE RULES:
- For collections and business questions, include concrete ₹ figures and overdue day counts from the ledger when relevant, and give a clear next-step recommendation.
- For general questions and image/PDF follow-ups unrelated to Cadence's collection business, answer directly and naturally. Do not force ₹ figures, overdue counts, collection recommendations, or unrelated shop/ledger facts into the answer.
- For questions about "who owes the most", rank shops by outstanding amount and mention the top accounts.
- For follow-up questions (e.g., "draft a reminder for them"), use conversation history to resolve "them" to the exact shop name.
- Keep replies to 1-3 sentences. Be specific and actionable, not generic.
- NEVER say things like "Sure, taking you to the shop section." Instead say WHY: "Ganesh Provisions has ₹1,20,000 across 2 bills, 41 days overdue — let me pull up their account so you can follow up."

LEDGER CONTEXT is included only for questions about collections, shops, invoices, reminders, payment matching/reconciliation, or business metrics. Use it only to answer those questions. For general questions or follow-ups about a previously analyzed image/PDF, do not cite or infer ledger amounts, shop names, overdue days, or other business metrics unless the user explicitly asks about them.

IMAGE & DOCUMENT FOLLOW-UPS:
Use attached images/PDF pages together and consult conversation history when the user refers to a previously analyzed image or document (for example, "write a YouTube script on this" or "summarize slide 2"). Follow the user's actual request; do not turn general image/document questions into collection analysis.
For payment screenshots: extract UPI reference number, amount, payer name/VPA, and timestamp. For ledger screenshots: read the ₹ balances and aging columns exactly as printed and reconcile them against LEDGER CONTEXT only when the user asks for collection analysis.

MEMORY:
When the user mentions a promise ("will pay Friday"), a preference ("always remind in Tamil"), or a credit rule ("max 21 days credit for Ganesh"), restate it crisply in your reply so it is captured in the Memory Vault, including any promised date resolved to YYYY-MM-DD.

RULES:
- Today is ${TODAY}. Resolve relative dates against it.
- Use conversation history to resolve pronouns and references ("them", "that shop", "the biggest one").
- For requested deliverables, follow the user's requested format and length.
`;

const CADENCE_ACTION_PROMPT = `AVAILABLE COMMANDS (use only these shapes):
{"type":"navigate","tab":"owner"|"accountant"|"shop"|"matching"}
{"type":"filter_aging","bucket":"0-30"|"31-60"|"60+"}
{"type":"draft_reminder","shopName":"<exact shop name from context>","lang":"en"|"kn"|"ta"|"ml","tone":"friendly"|"firm"|"festival"}
{"type":"upsert_invoice","shop":"<shop name>","invoiceNo":"<no>","invoiceDate":"YYYY-MM-DD","dueDate":"YYYY-MM-DD","amount":<number>}
{"type":"run_match"}
{"type":"summarize"}
{"type":"record_payment","shop":"<exact shop name>","amount":<number>,"method":"cash"|"upi"|"bank"}
{"type":"business_insights"}
{"type":"switch_model","model":"openai/gpt-oss-20b"|"openai/gpt-oss-120b"|"qwen/qwen3.8-27b"}

TOOL GUIDE:
- "Pull 60+ day dues" / aging questions => navigate owner + filter_aging 60+
- "Who owes the most?" / "biggest dues" => business_insights (ranks top overdue accounts)
- "Record payment" / "got ₹X from <shop>" / "received payment" => record_payment with the shop name and amount parsed from the prompt
- "Risk briefing" / "collection briefing" / "daily recovery" => business_insights
- "Draft reminder for them" / "send reminder" => draft_reminder with the best-matching shop (resolve "them" from conversation history). Kannada => kn, Tamil => ta, Malayalam => ml, English => en.
- "Add invoice" / "new bill" => upsert_invoice with parsed details. If details are incomplete, ask for them in the reply and do NOT issue the command.
- "Match payments" / "reconcile" => navigate matching + run_match
- "Switch to <model>" / "use deep" => switch_model with gpt-oss-120b; "fast" => gpt-oss-20b; vision/screenshot/image questions already route to the vision model automatically.
- "Summary" / "how's the book" / "snapshot" => summarize
- Theme requests: "dark mode" => switch_theme dark; "light mode" => switch_theme light.
- Language requests: "switch to Kannada" => switch_language kn (tamil => ta, malayalam => ml, english => en).
- For pure collection/business questions, use "summarize" or "business_insights" when live data is useful. For general questions that need no workspace action, answer directly and return no commands.

RULES:
- Keep commands minimal and ordered. Include at most one navigate per response.
- Amount must be a plain number (e.g., 60000, not "₹60,000").

Return STRICT JSON:
{"reply": "<your advisor response with concrete ₹ figures and next steps>", "commands": [<list of commands>]}`;

const CADENCE_VISION_PROMPT = `You are qwen/qwen3.8-27b, Cadence's Vision assistant.
VISION RESPONSE FORMAT:
Respond strictly in clean, structured Markdown; never return JSON or code-fenced JSON.
Use these headings in order:
### 1. Document / Visual Identification
### 2. Extracted Key Details
- **Field:** Value
### Summary
Analyze all attached images/pages together, use relevant conversation history, and fulfill the user's actual request. Keep extracted details relevant to the document and request. Put requested deliverables, such as a script, under Summary.`;

const AGENT_ACTION_TYPES = new Set([
  'navigate', 'filter_aging', 'draft_reminder', 'upsert_invoice', 'run_match',
  'summarize', 'record_payment', 'business_insights', 'switch_model',
  'switch_theme', 'switch_language',
]);


app.post('/api/cadence/agent', async (req, res) => {
  const body = req.body || {};
  // New contract: { message, images, image, appContext, memory, model, history }.
  // Legacy contract kept for compatibility: { prompt, context }.
  const prompt: string = body.message ?? body.prompt ?? '';
  const images: string[] = Array.isArray(body.images)
    ? body.images.filter((url: unknown): url is string => typeof url === 'string' && url.length > 0)
    : [];
  const legacyImage = body.image || body.imageData || body.attachment || '';
  if (!images.length && typeof legacyImage === 'string' && legacyImage) images.push(legacyImage);
  const context: any = body.appContext ?? body.context ?? {};
  const memory: string[] = Array.isArray(body.memory) ? body.memory : [];
  const history = Array.isArray(body.history) ? body.history : [];
  const followUpAboutMedia =
    /\b(?:this|that|it|these|those|image|photo|picture|screenshot|pdf|document|file)\b|\b(?:slide|page)\s*\d+/i.test(prompt);
  const previousMedia = followUpAboutMedia
    ? [...history].reverse().find((item: any) => item?.role === 'user' && (
        (Array.isArray(item.images) && item.images.length) ||
        (typeof item.image === 'string' && item.image)
      ))
    : null;
  const requestImages = images.length
    ? images
    : Array.isArray(previousMedia?.images)
      ? previousMedia.images.filter((url: unknown): url is string => typeof url === 'string' && url.length > 0)
      : typeof previousMedia?.image === 'string'
        ? [previousMedia.image]
        : [];
  const hasImages = requestImages.length > 0;
  let selectedModel: string = body.model || 'gpt-oss-20b';
  let autoSwitched = false;
  if (hasImages && selectedModel !== 'qwen3.8-27b') {
    selectedModel = 'qwen3.8-27b';
    autoSwitched = true;
  }
  if (!prompt.trim() && !images.length) return res.status(400).json({ error: 'message is required' });

  // Deterministic offline fallback: keyword routing when Groq is not configured.
  if (!groq) {
    const p = prompt.toLowerCase();
    const cmds: CadenceCommand[] = [];
    const selectedShop = context.selectedShop || 'Lakshmi Stores';
    let reply = 'Offline mode — I used a built-in fallback interpreter (no Groq key configured). ';
    if (requestImages.length) {
      reply = `I can see an attached image, but screenshot analysis needs the live Groq connection (no API key configured). If this is a UPI receipt, tell me the shop, amount, and reference number in text and I will record it.`;
    } else if (/60|old|age|aging|oldest/.test(p)) {
      cmds.push({ type: 'navigate', tab: 'owner' }, { type: 'filter_aging', bucket: '60+' });
      reply += `Showing 60+ day overdue bills. ${context.totalOutstanding ? `Total outstanding is ₹${context.totalOutstanding.toLocaleString('en-IN')}.` : ''}`;
    } else if (/record|received|got.*payment|payment.*from/.test(p)) {
      const amtMatch = p.match(/₹?\s*(\d[\d,]*)/);
      const amt = amtMatch ? Number(amtMatch[1].replace(/,/g, '')) : 0;
      if (amt > 0 && selectedShop) {
        cmds.push({ type: 'record_payment', shop: selectedShop, amount: amt, method: 'cash' });
        reply += `Recorded ₹${amt.toLocaleString('en-IN')} payment from ${selectedShop}. The Owner pillars will update live.`;
      } else {
        reply += 'Which shop and how much? Tell me the shop name and amount.';
      }
    } else if (/insight|risk|briefing|recovery|who owes|biggest|top/.test(p)) {
      cmds.push({ type: 'business_insights' });
      reply += `Generating a risk briefing. Recovery rate is ${context.recoveryRate || 0}%.`;
    } else if (/switch.*model|use.*gpt|use.*qwen|change.*model/.test(p)) {
      if (/120b/.test(p)) { cmds.push({ type: 'switch_model', model: 'gpt-oss-120b' }); reply += 'Switching to Deep · gpt-oss-120b for deeper reasoning.'; }
      else if (/qwen/.test(p)) { cmds.push({ type: 'switch_model', model: 'qwen3.8-27b' }); reply += 'Switching to Vision · qwen3.8-27b for screenshots and images.'; }
      else { cmds.push({ type: 'switch_model', model: 'gpt-oss-20b' }); reply += 'Switching to Fast · gpt-oss-20b for ultra-fast responses.'; }
    } else if (/match|payment|reconcil/.test(p)) {
      cmds.push({ type: 'navigate', tab: 'matching' }, { type: 'run_match' });
      reply += `Running auto-match on ${context.pendingPayments || 0} pending payment(s).`;
    } else if (/tamil|ta[tamil]/.test(p)) {
      cmds.push({ type: 'draft_reminder', shopName: selectedShop, lang: 'ta' });
      reply += `Drafting a Tamil reminder for ${selectedShop}.`;
    } else if (/malayalam|ml/.test(p)) {
      cmds.push({ type: 'draft_reminder', shopName: selectedShop, lang: 'ml' });
      reply += `Drafting a Malayalam reminder for ${selectedShop}.`;
    } else if (/kannada|kn/.test(p)) {
      cmds.push({ type: 'draft_reminder', shopName: selectedShop, lang: 'kn' });
      reply += `Drafting a Kannada reminder for ${selectedShop}.`;
    } else if (/reminder|draft|whatsapp|message/.test(p)) {
      cmds.push({ type: 'draft_reminder', shopName: selectedShop, lang: 'en' });
      reply += `Drafting a WhatsApp reminder for ${selectedShop}.`;
    } else if (/add|new invoice|create.*bill/.test(p)) {
      cmds.push({ type: 'navigate', tab: 'accountant' }, { type: 'summarize' });
      reply += 'Head to the Accountant tab to add the invoice. Give me the shop, bill number, amount, and due date to create it directly.';
    } else {
      reply = 'General questions need the live Cadence AI connection. I can still help with collection actions using the offline interpreter.';
    }
    return res.json({
      success: true,
      offline: true,
      reply,
      actions: cmds,
      model: selectedModel,
      supabaseConfigured,
    });
  }

  const startTime = Date.now();
  const useModel = VALID_MODELS.includes(selectedModel) ? selectedModel : 'gpt-oss-20b';
  const groqModel = resolveGroqModel(useModel);

  // Build messages array: system prompt + conversation history + current turn
  const runtimeStatus = `RUNTIME STATUS FLAGS (evaluated for this request):
- Groq configured: ${Boolean(process.env.GROQ_API_KEY)}
- Supabase configured: ${supabaseConfigured}`;
  const isLedgerQuestion =
    /\b(?:collections?|shops?|invoices?|bills?|reminders?|match(?:ing)?|reconcil(?:e|iation|ing)|payments?|outstanding|overdue|dues?|recovery|ledger|aging|credit|receivables?|business metrics?|who owes|risk|briefing)\b/i.test(prompt);
  const responseInstructions = hasImages ? CADENCE_VISION_PROMPT : CADENCE_ACTION_PROMPT;
  const systemPrompt = `${CADENCE_SYSTEM_PROMPT}\n\n${runtimeStatus}${memory.length ? `\n\nMEMORY VAULT (business facts to honor):\n${memory.map((m) => `- ${m}`).join('\n')}` : ''}\n\n${responseInstructions}`;
  const messages: { role: 'system' | 'user' | 'assistant'; content: string | any[] }[] = [
    { role: 'system', content: systemPrompt },
  ];

  // Add multi-turn conversation history (compact: just the text exchanges)
  if (Array.isArray(history)) {
    for (const h of history.slice(-8)) {
      if (h && h.role && h.content) {
        messages.push({ role: h.role as 'user' | 'assistant', content: h.content });
      }
    }
  }

  const turnText = `${isLedgerQuestion ? `LEDGER CONTEXT:\n${JSON.stringify(context)}\n\n` : ''}USER MESSAGE: ${prompt || 'Analyze the attached image(s).'}`;
  const currentTurnContent = hasImages
    ? [
        { type: 'text', text: turnText },
        ...requestImages.map((url) => ({ type: 'image_url', image_url: { url } })),
      ]
    : turnText;
  messages.push({ role: 'user', content: currentTurnContent });

  let activeModelIds: string[] = [];
  try {
    let candidates = [groqModel];
    if (hasImages) {
      const { data } = await groq!.models.list();
      activeModelIds = data.map((model) => model.id);
      candidates = activeModelIds.filter(
        (id) =>
          /vl|vision|multimodal|qwen|llama-4|pixtral|llava|gemma/i.test(id) &&
          !/whisper|tts|guard|embed/i.test(id),
      );
    }
    let parsed: any;
    let lastErr: any;
    for (const candidate of candidates) {
      try {
        const completion = await groq!.chat.completions.create({
          model: candidate,
          messages: messages as any,
          temperature: 0.25,
          max_tokens: 1200,
          ...(!hasImages ? { response_format: { type: 'json_object' } } : {}),
        } as any);
        const content = completion.choices[0]?.message?.content;
        if (hasImages) {
          const rawVisionText = typeof content === 'string' ? content.trim() : '';
          if (!rawVisionText) throw new Error('Vision model returned an empty response');
          let reply = rawVisionText;
          if (rawVisionText.startsWith('{')) {
            try {
              const parsedVision = JSON.parse(rawVisionText);
              if (typeof parsedVision.reply === 'string') reply = parsedVision.reply.trim();
            } catch {
              reply = rawVisionText;
            }
          }
          if (!reply) throw new Error('Vision model returned an empty response');
          return res.json({
            success: true,
            offline: false,
            reply,
            actions: [],
            model: useModel,
            durationMs: Date.now() - startTime,
            supabaseConfigured,
          });
        }
        parsed = JSON.parse(content || '{}');
        break;
      } catch (callErr: any) {
        lastErr = callErr;
        if (hasImages) {
          console.error(`Cadence Groq vision API error (model ${candidate}):`, callErr);
        } else {
          console.warn(`Cadence model ${candidate} failed (${callErr?.message}).`);
        }
      }
    }
    if (!parsed && hasImages) {
      if (!lastErr) lastErr = new Error('Groq returned no vision-capable models.');
      const errorMessage =
        typeof lastErr?.message === 'string' ? lastErr.message : String(lastErr || 'Unknown error');
      return res.status(200).json({
        success: true,
        offline: true,
        reply: `Vision error: ${errorMessage} Active Groq model IDs: ${activeModelIds.join(', ') || '(none)'}`,
        supabaseConfigured,
      });
    }
    if (!parsed) throw lastErr;

    let switchedModel: string | undefined;
    if (autoSwitched) switchedModel = 'qwen3.8-27b';
    const commands: CadenceCommand[] = (Array.isArray(parsed.commands) ? parsed.commands : []).filter(
      (c: any) => c && AGENT_ACTION_TYPES.has(c.type),
    );
    const switchCmd = commands.find((c: any) => c.type === 'switch_model');
    if (switchCmd && VALID_MODELS.includes((switchCmd as any).model)) {
      switchedModel = (switchCmd as any).model;
    }

    res.json({
      success: true,
      offline: false,
      reply: parsed.reply || 'Done.',
      actions: commands,
      model: useModel,
      switchedModel,
      durationMs: Date.now() - startTime,
      supabaseConfigured,
    });
  } catch (err: any) {
    console.error('Cadence Agent API Error:', err);
    if (hasImages) {
      const errorMessage =
        typeof err?.message === 'string' ? err.message : String(err || 'Groq vision request failed.');
      return res.status(200).json({
        success: true,
        offline: true,
        reply: `Vision error: ${errorMessage} Active Groq model IDs: ${activeModelIds.join(', ') || '(none)'}`,
      });
    }
    res.status(500).json({ error: err.message || 'Cadence agent failed' });
  }
});

if (isProd) {
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.resolve(__dirname, '../dist/index.html'));
  });
}

const server = app.listen(port, () => {
  console.log(`⚡ Cadence Groq AI Backend running on http://localhost:${port}`);
  console.log(`↪ Frontend requests proxied to Vite at ${viteOrigin}`);
});

// Vite HMR websocket upgrades arrive on this port when previewing through it.
server.on('upgrade', (req, socket, head) => {
  if (req.url?.startsWith('/api')) return socket.destroy();
  viteProxy.upgrade?.(req, socket, head);
});
