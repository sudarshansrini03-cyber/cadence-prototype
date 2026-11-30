import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { balance } from '../lib/matching';
import { daysOverdue, inr, lakh } from '../lib/format';
import { shopSummary, useStore } from '../lib/store';
import { generateAIReminder } from '../lib/ai';
import { askCadence, GROQ_MODELS, type CadenceCommand } from '../lib/cadence';
import { useSessions, exportSessionJSON, type ExecResult, type ConversationSession, type SessionEntry } from '../lib/sessions';
import { useMemory, extractMemories, type MemoryChip } from '../lib/memory';
import { OTHER_CUSTOMERS, COLLECTED_BASE } from '../data/sample';

// ─── Tab-aware starter pills ─────────────────────────────────────────────
const TAB_PROMPTS: Record<number, string[]> = {
  0: ['Who needs a call right now?', "Summarize today's overdue risk", 'How much is outstanding across 60+ days?'],
  1: ['Pull 60+ day dues', 'Record ₹40,000 from Annapoorna', 'Who should I call first today?'],
  2: ['Draft a Kannada reminder for Ganesh Provisions', 'Draft a Tamil reminder for Lakshmi Stores', 'Record ₹25,000 from Mahadev'],
  3: ['Run auto-match on pending payments', 'Which payments need a person?', 'Summarize the matching queue'],
};

// ─── Time-of-day greeting ────────────────────────────────────────────────
function greeting(): string {
  const h = new Date().getHours();
  if (h < 6) return "What's on your mind, early bird?";
  if (h < 12) return 'Good morning, boss.';
  if (h < 17) return 'Afternoon check-in?';
  if (h < 21) return 'Evening review — how did the day go?';
  return "Wrapping up today's book?";
}

// ─── Command execution (unchanged logic, rewritten action detail voice) ──
function agingBucket(due: string): '0-30' | '31-60' | '60+' {
  const d = daysOverdue(due);
  return d <= 30 ? '0-30' : d <= 60 ? '31-60' : '60+';
}

function dedupResults(results: ExecResult[]): ExecResult[] {
  const out: ExecResult[] = [];
  for (const r of results) {
    const prev = out[out.length - 1];
    if (prev && prev.kind === r.kind && prev.title === r.title && prev.detail === r.detail) continue;
    out.push(r);
  }
  return out;
}

interface ExecParams {
  onNavigate: (k: number) => void;
  dispatch: ReturnType<typeof useStore>['dispatch'];
  state: ReturnType<typeof useStore>['state'];
  onSwitchModel: (model: string) => void;
}

async function executeCommands(cmds: CadenceCommand[], { onNavigate, dispatch, state, onSwitchModel }: ExecParams): Promise<ExecResult[]> {
  const out: ExecResult[] = [];
  for (const c of cmds) {
    switch (c.type) {
      case 'navigate': {
        const idx = ({ owner: 0, accountant: 1, shop: 2, matching: 3 } as const)[c.tab];
        onNavigate(idx);
        break;
      }
      case 'filter_aging': {
        const matched = state.invoices.filter((i) => balance(i) > 0 && agingBucket(i.due) === c.bucket);
        const rows = matched.map((i) => ({ label: `${i.shop} · Bill ${i.no} (${daysOverdue(i.due)}d late)`, value: inr(balance(i)) }));
        const total = matched.reduce((a, i) => a + balance(i), 0);
        out.push({ kind: 'filter', title: `${c.bucket} day dues`, detail: rows.length ? `${lakh(total)} across ${rows.length} bills` : 'Nothing in this bucket — all clear.', rows });
        break;
      }
      case 'draft_reminder': {
        const sums = shopSummary(state);
        const target = sums.find((x) => x.shop.name.toLowerCase() === c.shopName.toLowerCase()) ?? sums.find((x) => x.outstanding > 0);
        const oldest = target?.open[0];
        if (!oldest) { out.push({ kind: 'draft', title: 'Draft reminder', detail: `No open bills for ${c.shopName}.` }); break; }
        const res = await generateAIReminder({
          shopName: target.shop.name, invoiceNo: oldest.no, amount: balance(oldest), dueDate: oldest.due,
          daysOverdue: daysOverdue(oldest.due), lang: c.lang, tone: c.tone ?? 'friendly',
          model: localStorage.getItem('cadence_ai_model') || undefined,
        });
        out.push(res?.success
          ? { kind: 'draft', title: `WhatsApp draft · ${target.shop.name} (${c.lang.toUpperCase()}${res.durationMs ? `, ${res.durationMs}ms` : ''})`, detail: res.message }
          : { kind: 'draft', title: 'Draft reminder', detail: 'Could not reach the Groq backend for the draft.' });
        break;
      }
      case 'upsert_invoice': {
        const invoice = { no: c.invoiceNo, shop: c.shop, date: c.invoiceDate, due: c.dueDate, amount: Number(c.amount), paid: 0 };
        dispatch({ t: 'addInvoice', invoice });
        out.push({ kind: 'ledger', title: `Bill ${c.invoiceNo} added`, detail: `${c.shop} · ${inr(Number(c.amount))} due ${c.dueDate}. Pillars updated live.` });
        break;
      }
      case 'run_match': {
        const pending = state.payments.filter((p) => p.state === 'pending').length;
        if (pending) dispatch({ t: 'runMatch' });
        out.push({ kind: 'match', title: 'Auto-match run', detail: pending ? `${pending} payment(s) processed` : 'No payments were waiting.' });
        break;
      }
      case 'summarize': {
        const buckets = [...OTHER_CUSTOMERS];
        for (const i of state.invoices) {
          const b = balance(i);
          if (b > 0) {
            const d = daysOverdue(i.due);
            buckets[d <= 30 ? 0 : d <= 60 ? 1 : 2] += b;
          }
        }
        const outstanding = buckets.reduce((a, b) => a + b, 0);
        out.push({
          kind: 'summary', title: 'Ledger snapshot', detail: `${lakh(outstanding)} outstanding · ${state.payments.filter((p) => p.state === 'pending').length} payments waiting`,
          rows: [
            { label: '0–30 days', value: lakh(buckets[0]) },
            { label: '31–60 days', value: lakh(buckets[1]) },
            { label: '60+ days', value: lakh(buckets[2]) },
          ],
        });
        break;
      }
      case 'record_payment': {
        const shopName = c.shop;
        const amt = Number(c.amount);
        dispatch({ t: 'cash', shop: shopName, amount: amt });
        const remaining = state.invoices
          .filter((i) => i.shop === shopName)
          .reduce((a, i) => a + Math.max(0, balance(i)), 0);
        out.push({
          kind: 'payment',
          title: `${inr(amt)} recorded from ${shopName}`,
          detail: remaining > 0 ? `${inr(remaining)} still outstanding for ${shopName}.` : `${shopName} is fully paid up. Pillars updated.`,
        });
        break;
      }
      case 'business_insights': {
        const sums = shopSummary(state)
          .filter((x) => x.outstanding > 0)
          .sort((a, b) => b.outstanding - a.outstanding);
        const totalOutstanding = sums.reduce((a, x) => a + x.outstanding, 0) + OTHER_CUSTOMERS.reduce((a, b) => a + b, 0);
        const collectedToday = COLLECTED_BASE + state.payments.filter((p) => p.state === 'matched' || p.state === 'confirmed').reduce((a, p) => a + p.amount, 0);
        const recoveryRate = totalOutstanding > 0 ? Math.round((collectedToday / (collectedToday + totalOutstanding)) * 100) : 0;
        const topRisk = sums.slice(0, 4).map((x) => ({ label: `${x.shop.name} · ${x.days}d overdue`, value: inr(x.outstanding) }));
        out.push({
          kind: 'insights',
          title: 'Risk briefing',
          detail: `${lakh(totalOutstanding)} outstanding · ${recoveryRate}% recovery · ${state.payments.filter((p) => p.state === 'pending').length} pending. Top risk accounts below.`,
          rows: topRisk,
        });
        break;
      }
      case 'switch_model': {
        const modelInfo = GROQ_MODELS.find((m) => m.id === c.model);
        onSwitchModel(c.model);
        out.push({ kind: 'model', title: `Switched to ${modelInfo?.name ?? c.model}`, detail: `Now using ${c.model} for inference.` });
        break;
      }
    }
  }
  return dedupResults(out);
}

// ─── UI helpers ───────────────────────────────────────────────────────────
function chipText(kind: string): string {
  const map: Record<string, string> = {
    ledger: 'Ledger updated', draft: 'Draft ready', filter: 'Filtered', match: 'Matched',
    navigate: 'Navigated', payment: 'Payment recorded', insights: 'Risk briefing', model: 'Model switched',
    summary: 'Snapshot',
  };
  return map[kind] ?? 'Snapshot';
}

function chipClass(kind: string): string {
  const map: Record<string, string> = {
    ledger: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border border-emerald-500/20',
    draft: 'bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/20',
    filter: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border border-cyan-500/20',
    match: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border border-emerald-500/20',
    navigate: 'bg-stone-200/60 text-stone-600 dark:bg-white/8 dark:text-slate-300 border border-stone-300 dark:border-white/10',
    payment: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border border-emerald-500/20',
    insights: 'bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/20',
    model: 'bg-purple-500/10 text-purple-600 dark:text-purple-300 border border-purple-500/20',
  };
  return map[kind] ?? map.navigate;
}

function ActionCard({ r }: { r: ExecResult }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="surface-soft rounded-xl p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">{r.title}</p>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${chipClass(r.kind)}`}>{chipText(r.kind)}</span>
      </div>
      <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{r.detail}</p>
      {r.rows && (
        <ul className="mt-2 divide-y divide-stone-200 dark:divide-white/5 border-t border-stone-200 dark:border-white/5">
          {r.rows.map((row) => (
            <li key={row.label} className="flex justify-between py-1.5 text-xs"><span className="text-soft">{row.label}</span><span className="tabular-nums font-semibold text-ink">{row.value}</span></li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}

// ─── Memory chip in sidebar ───────────────────────────────────────────────
const CHIP_COLORS: Record<MemoryChip['category'], string> = {
  promise: 'border-cyan-500/20 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300',
  payment: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300',
  preference: 'border-purple-500/20 bg-purple-500/10 text-purple-600 dark:text-purple-300',
  note: 'border-stone-300 dark:border-white/10 bg-stone-100 dark:bg-white/5 text-stone-600 dark:text-slate-300',
};

function MemoryChipRow({ chip, onRemove }: { chip: MemoryChip; onRemove: () => void }) {
  return (
    <span className={`group inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${CHIP_COLORS[chip.category]}`}>
      <span className="max-w-[180px] truncate">{chip.text}</span>
      <button onClick={onRemove} className="shrink-0 rounded-full p-0.5 opacity-60 transition-opacity hover:opacity-100" title="Forget this">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </span>
  );
}

// ─── Session row ──────────────────────────────────────────────────────────
function SessionRow({ session, active, onSelect, onDelete, onExport }: {
  session: ConversationSession; active: boolean; onSelect: () => void; onDelete: () => void; onExport: () => void;
}) {
  const [confirmDel, setConfirmDel] = useState(false);
  const dateStr = new Date(session.updatedAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
  const timeStr = new Date(session.updatedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });

  return (
    <div
      onClick={onSelect}
      className={`group cursor-pointer rounded-lg border p-2.5 transition-all ${active ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-stone-200 dark:border-white/8 bg-white/50 dark:bg-white/3 hover:border-stone-300 dark:hover:border-white/15'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className={`truncate text-xs font-semibold ${active ? 'text-emerald2-600 dark:text-emerald-200' : 'text-ink'}`}>{session.title}</p>
          <p className="mt-0.5 text-[10px] text-soft">{dateStr} · {timeStr} · {session.entries.length} msg</p>
        </div>
        <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <button onClick={(e) => { e.stopPropagation(); onExport(); }} title="Export session log" className="rounded-md p-1 text-soft hover:text-emerald2-600 dark:hover:text-emerald-300">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
          </button>
          {confirmDel ? (
            <button onClick={(e) => { e.stopPropagation(); onDelete(); setConfirmDel(false); }} className="rounded-md bg-red-500/20 px-1.5 py-0.5 text-[9px] font-bold text-red-500 dark:text-red-300">Del?</button>
          ) : (
            <button onClick={(e) => { e.stopPropagation(); setConfirmDel(true); }} title="Delete session" className="rounded-md p-1 text-soft hover:text-red-500">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────
export interface CadenceWorkspaceProps {
  tab: number;
  onNavigate: (tab: number) => void;
  onBack: () => void;
}

export default function CadenceWorkspace({ tab, onNavigate, onBack }: CadenceWorkspaceProps) {
  const { state, dispatch } = useStore();
  const { sessions, activeId, activeSession, setActiveId, createSession, deleteSession, appendEntry } = useSessions();
  const { chips, addChip, removeChip, clearAll } = useMemory();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [liveReply, setLiveReply] = useState<string | null>(null);
  const [liveResults, setLiveResults] = useState<ExecResult[]>([]);
  const [activeModel, setActiveModel] = useState<string>(() => localStorage.getItem('cadence_ai_model') || 'openai/gpt-oss-20b');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const askLock = useRef(false);

  useEffect(() => {
    if (!activeId && sessions.length === 0) createSession();
  }, [activeId, sessions.length, createSession]);

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }, [liveResults, liveReply, busy, activeSession?.entries.length]);

  const handleSwitchModel = (model: string) => {
    localStorage.setItem('cadence_ai_model', model);
    setActiveModel(model);
  };

  const ask = async (prompt: string) => {
    if (!prompt.trim() || busy || askLock.current) return;
    askLock.current = true;
    let sessionId = activeId;
    if (!sessionId) sessionId = createSession();

    const history: SessionEntry[] = activeSession ? activeSession.entries : [];

    setBusy(true);
    setInput('');
    setLiveReply(null);
    setLiveResults([]);
    const res = await askCadence({
      prompt,
      state,
      model: localStorage.getItem('cadence_ai_model') || undefined,
      history,
      memory: chips,
    });
    setBusy(false);
    if (!res || !res.success) {
      const fallbackReply = "Couldn't reach the backend. Check the Groq connection and try again.";
      appendEntry(sessionId, { prompt, reply: fallbackReply, offline: true, results: [], timestamp: Date.now() });
      askLock.current = false;
      return;
    }
    if (res.switchedModel) handleSwitchModel(res.switchedModel);

    const results = await executeCommands(res.commands ?? [], { onNavigate, dispatch, state, onSwitchModel: handleSwitchModel });
    appendEntry(sessionId, { prompt, reply: res.reply, offline: !!res.offline, results, timestamp: Date.now() });

    // Auto-extract memories from this turn
    extractMemories(prompt, res.reply, res.commands ?? [], addChip);

    setLiveReply(null);
    setLiveResults([]);
    askLock.current = false;
  };

  const modelShort = activeModel.split('/')[1] ?? activeModel;
  const starterPrompts = TAB_PROMPTS[tab] ?? TAB_PROMPTS[0];
  const threadQuota = Math.min(100, Math.round((sessions.length / 50) * 100));

  return (
    <div className="flex h-full w-full text-ink dark:text-white">
      {/* ─── Workspace & Memory slide-over ─────────────────────────────── */}
      <AnimatePresence initial={false}>
        {sidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="absolute inset-0 z-10 bg-stone-ink/20 dark:bg-black/50"
            />
            <motion.aside
              initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              className="absolute left-0 top-0 z-20 flex h-full w-72 flex-col border-r border-stone-200 dark:border-white/8 bg-white dark:bg-obsidian-800/95 backdrop-blur-xl"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-stone-200 dark:border-white/8 p-3">
                <p className="text-sm font-bold text-ink">Workspace & Memory</p>
                <button onClick={() => setSidebarOpen(false)} className="focus-ring rounded-md p-1 text-soft hover:text-ink">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
              </div>

              {/* Thread Quota */}
              <div className="border-b border-stone-200 dark:border-white/8 p-3">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-soft">
                  <span>Thread Quota</span>
                  <span>{sessions.length}/50</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-white/8">
                  <div className="h-full rounded-full bg-emerald2-500 transition-all" style={{ width: `${threadQuota}%` }} />
                </div>
              </div>

              {/* New conversation */}
              <div className="p-2.5">
                <button
                  onClick={() => { createSession(); setSidebarOpen(false); }}
                  className="focus-ring flex w-full items-center justify-center gap-2 rounded-lg bg-emerald2-500 px-3 py-2 text-sm font-bold text-white dark:text-obsidian-900 transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  <span className="text-base leading-none">+</span> New Thread
                </button>
              </div>

              {/* Sessions */}
              <div className="flex-1 space-y-1.5 overflow-y-auto px-2.5 pb-2.5">
                <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-soft">Threads</p>
                {sessions.length === 0 && <p className="px-2 py-3 text-center text-xs text-soft">No threads yet</p>}
                {sessions.map((s) => (
                  <SessionRow
                    key={s.id} session={s} active={s.id === activeId}
                    onSelect={() => { setActiveId(s.id); setSidebarOpen(false); }}
                    onDelete={() => deleteSession(s.id)}
                    onExport={() => exportSessionJSON(s)}
                  />
                ))}
              </div>

              {/* Memory section */}
              <div className="border-t border-stone-200 dark:border-white/8 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-soft">Memory</p>
                  {chips.length > 0 && (
                    <button onClick={clearAll} className="text-[10px] font-semibold text-soft underline hover:text-red-500">Clear All</button>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {chips.length === 0 ? (
                    <p className="text-[11px] text-soft">No memories yet. I'll pick up facts as we talk.</p>
                  ) : (
                    chips.map((chip) => <MemoryChipRow key={chip.id} chip={chip} onRemove={() => removeChip(chip.id)} />)
                  )}
                </div>
                <p className="mt-2 text-[10px] leading-snug text-soft">Saved facts are injected into every AI call for continuity.</p>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* ─── Chat area ─────────────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-stone-200 dark:border-white/8 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setSidebarOpen(true)}
              title="Workspace & Memory"
              className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-300 dark:border-white/10 bg-white dark:bg-white/5 text-soft hover:text-ink transition-colors"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
            </button>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-ink">{activeSession?.title ?? 'Cadence'}</p>
              <p className="text-[10px] text-soft">{activeSession ? `${activeSession.entries.length} msg` : 'Ready'} · {modelShort}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {activeSession && (
              <button
                onClick={() => exportSessionJSON(activeSession)}
                title="Export session log"
                className="focus-ring flex items-center gap-1.5 rounded-lg border border-stone-300 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-muted transition-colors hover:text-ink"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
              </button>
            )}
            <button
              onClick={onBack}
              title="Close"
              className="focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-stone-300 dark:border-white/10 bg-white dark:bg-white/5 text-soft hover:text-ink transition-colors"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
        </header>

        {/* Chat stream */}
        <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto p-4">
          {/* ─── Neuro Twin empty state ───────────────────────────────── */}
          {activeSession && activeSession.entries.length === 0 && !busy && !liveReply && (
            <div className="flex h-full flex-col items-center justify-center px-2 text-center">
              {/* Glowing spark icon */}
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 200, damping: 18 }}
                className="relative mb-4"
              >
                <div className="absolute inset-0 animate-pulse rounded-full bg-emerald2-500/20 blur-xl" />
                <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-emerald2-400 to-purple-500 text-2xl font-bold text-white shadow-lg">
                  ✦
                </div>
              </motion.div>

              <p className="font-display text-lg font-bold text-ink">{greeting()}</p>
              <p className="mt-1 text-xs text-soft">Live ledger &amp; cross-chat memory active</p>

              {/* Tab-aware starter pills */}
              <div className="mt-6 w-full max-w-sm space-y-2">
                {starterPrompts.map((q, k) => (
                  <motion.button
                    key={q}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 + k * 0.06 }}
                    onClick={() => ask(q)}
                    className="focus-ring w-full rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-white/5 px-4 py-3 text-left text-sm font-medium text-ink transition-all hover:border-emerald-500/40 hover:bg-emerald-500/5"
                  >
                    {q}
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          {/* ─── Conversation entries ────────────────────────────────── */}
          {activeSession?.entries.map((entry, i) => (
            <div key={i} className="space-y-2.5">
              <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-stone-100 dark:bg-white/5 p-3 text-sm text-ink">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-soft">You · {new Date(entry.timestamp).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}</p>
                {entry.prompt}
              </div>
              <div className={`rounded-xl border p-3 text-sm ${entry.offline ? 'border-amber-500/20 bg-amber-500/5 text-amber-700 dark:text-amber-200' : 'border-emerald-500/20 bg-emerald-500/5 text-emerald-800 dark:text-emerald-50'}`}>
                <div className="whitespace-pre-wrap">{entry.reply}</div>
              </div>
              <AnimatePresence>
                {entry.results.map((r, k) => <ActionCard key={k} r={r} />)}
              </AnimatePresence>
            </div>
          ))}

          {busy && (
            <div className="flex items-center gap-2 text-sm text-soft">
              <span className="h-2 w-2 animate-ping rounded-full bg-emerald2-500" /> Thinking…
            </div>
          )}

          {liveReply && !busy && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-800 dark:text-emerald-50">{liveReply}</div>
          )}

          {liveResults.length > 0 && !busy && (
            <AnimatePresence>
              {liveResults.map((r, k) => <ActionCard key={k} r={r} />)}
            </AnimatePresence>
          )}
        </div>

        {/* ─── Gemini-style input composer ──────────────────────────── */}
        <div className="border-t border-stone-200 dark:border-white/10 p-3">
          <form
            onSubmit={(e) => { e.preventDefault(); ask(input); }}
            className="focus-within:border-emerald-500/50 relative flex items-end gap-2 rounded-2xl border border-stone-300 dark:border-white/15 bg-white dark:bg-obsidian-700/80 p-2"
          >
            {/* Quick-action + button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowQuickMenu(!showQuickMenu)}
                title="Quick actions"
                className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-300 dark:border-white/10 bg-stone-100 dark:bg-white/5 text-soft transition-colors hover:text-ink hover:bg-stone-200 dark:hover:bg-white/10"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
              </button>
              <AnimatePresence>
                {showQuickMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="absolute bottom-11 left-0 z-10 w-52 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-obsidian-800 p-1.5 shadow-panel"
                  >
                    {starterPrompts.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => { ask(q); setShowQuickMenu(false); }}
                        className="block w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-stone-100 dark:hover:bg-white/5"
                      >
                        {q}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Cadence..."
              className="focus:outline-none min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-ink dark:text-white placeholder:text-soft"
            />

            {/* Model selector + Run */}
            <div className="flex shrink-0 items-center gap-1.5">
              <select
                value={activeModel}
                onChange={(e) => handleSwitchModel(e.target.value)}
                title="Switch model"
                className="focus-ring rounded-lg border border-stone-300 dark:border-white/10 bg-stone-100 dark:bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-muted dark:text-slate-300"
              >
                {GROQ_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>{m.id.split('/')[1] ?? m.id}</option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="focus-ring flex h-9 w-9 items-center justify-center rounded-xl bg-emerald2-500 text-white dark:text-obsidian-900 transition-colors hover:bg-emerald2-600 disabled:opacity-40 disabled:cursor-not-allowed"
                title="Run"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
