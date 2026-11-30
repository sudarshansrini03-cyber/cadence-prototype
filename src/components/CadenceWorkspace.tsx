import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { balance } from '../lib/matching';
import { daysOverdue, inr, lakh } from '../lib/format';
import { shopSummary, useStore } from '../lib/store';
import { generateAIReminder } from '../lib/ai';
import { askCadence, GROQ_MODELS, type CadenceCommand } from '../lib/cadence';
import { useSessions, exportSessionJSON, type ExecResult, type ConversationSession, type SessionEntry } from '../lib/sessions';
import { OTHER_CUSTOMERS, COLLECTED_BASE } from '../data/sample';

const QUICK_PROMPTS = [
  'Who owes the most?',
  'Pull 60+ day dues',
  'Draft Kannada reminder',
  'Record ₹40,000 from Annapoorna',
  'Collection risk briefing',
  'Switch to gpt-oss-120b',
] as const;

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
        out.push({ kind: 'navigate', title: `Switched to ${c.tab[0].toUpperCase()}${c.tab.slice(1)}`, detail: 'Dashboard view changed.' });
        break;
      }
      case 'filter_aging': {
        const matched = state.invoices.filter((i) => balance(i) > 0 && agingBucket(i.due) === c.bucket);
        const rows = matched.map((i) => ({ label: `${i.shop} · Bill ${i.no} (${daysOverdue(i.due)}d late)`, value: inr(balance(i)) }));
        const total = matched.reduce((a, i) => a + balance(i), 0);
        out.push({ kind: 'filter', title: `${c.bucket} day dues`, detail: rows.length ? `Total ${lakh(total)} across ${rows.length} bills` : 'Nothing in this bucket — all clear.', rows });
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
          ? { kind: 'draft', title: `WhatsApp draft for ${target.shop.name} (${c.lang.toUpperCase()}${res.durationMs ? `, ${res.durationMs}ms` : ''})`, detail: res.message }
          : { kind: 'draft', title: 'Draft reminder', detail: 'Could not reach the Groq backend for the draft.' });
        break;
      }
      case 'upsert_invoice': {
        const invoice = { no: c.invoiceNo, shop: c.shop, date: c.invoiceDate, due: c.dueDate, amount: Number(c.amount), paid: 0 };
        dispatch({ t: 'addInvoice', invoice });
        out.push({ kind: 'ledger', title: `Ledger updated: Bill ${c.invoiceNo}`, detail: `${c.shop} · ${inr(Number(c.amount))} due ${c.dueDate}. The 3D aging chart now reflects this.` });
        break;
      }
      case 'run_match': {
        const pending = state.payments.filter((p) => p.state === 'pending').length;
        if (pending) dispatch({ t: 'runMatch' });
        out.push({ kind: 'match', title: 'Auto-match run', detail: pending ? `${pending} payment(s) processed. Check the Matching tab.` : 'No payments were waiting.' });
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
          kind: 'summary', title: 'Ledger snapshot', detail: `Outstanding ${lakh(outstanding)} · ${state.payments.filter((p) => p.state === 'pending').length} payments waiting`,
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
          title: `Payment recorded: ${inr(amt)} from ${shopName}`,
          detail: `${c.method.toUpperCase()} payment applied to oldest bills first. ${remaining > 0 ? `${inr(remaining)} still outstanding for ${shopName}.` : `${shopName} is now fully paid up.`} The 3D Owner pillars update live.`,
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
          title: 'Collection risk briefing',
          detail: `Total outstanding ${lakh(totalOutstanding)} · Recovery rate ${recoveryRate}% · ${state.payments.filter((p) => p.state === 'pending').length} payments pending. Top risk accounts ranked below.`,
          rows: topRisk,
        });
        break;
      }
      case 'switch_model': {
        const modelInfo = GROQ_MODELS.find((m) => m.id === c.model);
        onSwitchModel(c.model);
        out.push({ kind: 'model', title: `Model switched: ${modelInfo?.name ?? c.model}`, detail: `Active Groq model is now ${c.model}. Subsequent prompts will use this model for inference.` });
        break;
      }
    }
  }
  return dedupResults(out);
}

function chipText(kind: string): string {
  switch (kind) {
    case 'ledger': return 'Ledger updated';
    case 'draft': return 'Draft ready';
    case 'filter': return 'Filtered';
    case 'match': return 'Matched';
    case 'navigate': return 'Navigated';
    case 'payment': return 'Payment recorded';
    case 'insights': return 'Risk briefing';
    case 'model': return 'Model switched';
    default: return 'Snapshot';
  }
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
          <button
            onClick={(e) => { e.stopPropagation(); onExport(); }}
            title="Export session log (JSON)"
            className="rounded-md p-1 text-soft hover:text-emerald2-600 dark:hover:text-emerald-300"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
          </button>
          {confirmDel ? (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(); setConfirmDel(false); }}
              className="rounded-md bg-red-500/20 px-1.5 py-0.5 text-[9px] font-bold text-red-500 dark:text-red-300"
            >Del?</button>
          ) : (
            <button
              onClick={(e) => { e.stopPropagation(); setConfirmDel(true); }}
              title="Delete session"
              className="rounded-md p-1 text-soft hover:text-red-500"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export interface CadenceWorkspaceProps {
  onNavigate: (tab: number) => void;
  onBack: () => void;
}

export default function CadenceWorkspace({ onNavigate, onBack }: CadenceWorkspaceProps) {
  const { state, dispatch } = useStore();
  const { sessions, activeId, activeSession, setActiveId, createSession, deleteSession, appendEntry } = useSessions();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [liveReply, setLiveReply] = useState<string | null>(null);
  const [liveResults, setLiveResults] = useState<ExecResult[]>([]);
  const [activeModel, setActiveModel] = useState<string>(() => localStorage.getItem('cadence_ai_model') || 'openai/gpt-oss-20b');
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
    });
    setBusy(false);
    if (!res || !res.success) {
      const fallbackReply = 'Cadence could not reach the backend. Check the Groq connection and try again.';
      appendEntry(sessionId, { prompt, reply: fallbackReply, offline: true, results: [], timestamp: Date.now() });
      askLock.current = false;
      return;
    }
    if (res.switchedModel) handleSwitchModel(res.switchedModel);

    const results = await executeCommands(res.commands ?? [], { onNavigate, dispatch, state, onSwitchModel: handleSwitchModel });
    appendEntry(sessionId, { prompt, reply: res.reply, offline: !!res.offline, results, timestamp: Date.now() });
    setLiveReply(null);
    setLiveResults([]);
    askLock.current = false;
  };

  const modelLabel = GROQ_MODELS.find((m) => m.id === activeModel)?.name ?? activeModel;

  return (
    <div className="flex h-full w-full text-ink dark:text-white">
      {/* Collapsible session sidebar */}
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
              className="absolute left-0 top-0 z-20 flex h-full w-64 flex-col border-r border-stone-200 dark:border-white/8 bg-white dark:bg-obsidian-800/95 backdrop-blur-xl"
            >
              <div className="flex items-center justify-between border-b border-stone-200 dark:border-white/8 p-3">
                <p className="text-sm font-bold text-ink">Conversations</p>
                <button onClick={() => setSidebarOpen(false)} className="focus-ring rounded-md p-1 text-soft hover:text-ink">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
              </div>
              <div className="p-2.5">
                <button
                  onClick={() => { createSession(); setSidebarOpen(false); }}
                  className="focus-ring flex w-full items-center justify-center gap-2 rounded-lg bg-emerald2-500 px-3 py-2 text-sm font-bold text-white dark:text-obsidian-900 transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  <span className="text-base leading-none">+</span> New
                </button>
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto px-2.5 pb-2.5">
                {sessions.length === 0 && <p className="px-2 py-4 text-center text-xs text-soft">No conversations yet</p>}
                {sessions.map((s) => (
                  <SessionRow
                    key={s.id} session={s} active={s.id === activeId}
                    onSelect={() => { setActiveId(s.id); setSidebarOpen(false); }}
                    onDelete={() => deleteSession(s.id)}
                    onExport={() => exportSessionJSON(s)}
                  />
                ))}
              </div>
              <div className="border-t border-stone-200 dark:border-white/8 p-2.5">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-soft">Active model</p>
                <p className="text-[11px] text-muted">{modelLabel}</p>
                <p className="mt-2 text-[10px] leading-snug text-soft">Actions here update the dashboard behind you in real time.</p>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Chat area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-stone-200 dark:border-white/8 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setSidebarOpen(true)}
              title="Show conversations"
              className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-300 dark:border-white/10 bg-white dark:bg-white/5 text-soft hover:text-ink transition-colors"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
            </button>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-ink">{activeSession?.title ?? 'Cadence Workspace'}</p>
              <p className="text-[10px] text-soft">{activeSession ? `${activeSession.entries.length} messages` : 'Ready'} · {modelLabel}</p>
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

        <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto p-4">
          {activeSession && activeSession.entries.length === 0 && !busy && !liveReply && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
                <p className="text-sm text-muted">I&apos;m Cadence, your collections advisor. Ask me to pull overdue dues, draft WhatsApp reminders in Kannada, Tamil, or Malayalam, record payments, run a risk briefing, or switch AI models — I&apos;ll act on the live ledger behind you.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((q) => (
                  <button key={q} onClick={() => ask(q)} className="focus-ring rounded-full border border-stone-300 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald2-600 dark:hover:text-emerald-200">
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeSession?.entries.map((entry, i) => (
            <div key={i} className="space-y-2.5">
              <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-stone-100 dark:bg-white/5 p-3 text-sm text-ink">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-soft">You · {new Date(entry.timestamp).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}</p>
                {entry.prompt}
              </div>
              <div className={`rounded-xl border p-3 text-sm ${entry.offline ? 'border-amber-500/20 bg-amber-500/5 text-amber-700 dark:text-amber-200' : 'border-emerald-500/20 bg-emerald-500/5 text-emerald-800 dark:text-emerald-50'}`}>
                {entry.reply}
              </div>
              <AnimatePresence>
                {entry.results.map((r, k) => <ActionCard key={k} r={r} />)}
              </AnimatePresence>
            </div>
          ))}

          {busy && (
            <div className="flex items-center gap-2 text-sm text-soft">
              <span className="h-2 w-2 animate-ping rounded-full bg-emerald2-500" /> Thinking through the ledger…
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

        <div className="border-t border-stone-200 dark:border-white/10 p-3">
          <form
            onSubmit={(e) => { e.preventDefault(); ask(input); }}
            className="focus-within:border-emerald-500/50 flex items-center gap-2 rounded-xl border border-stone-300 dark:border-white/15 bg-white dark:bg-obsidian-700/80 p-1.5"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Cadence… e.g. 'Who owes the most?'"
              className="focus:outline-none min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm text-ink dark:text-white placeholder:text-soft"
            />
            <button type="submit" disabled={busy || !input.trim()} className="focus-ring rounded-lg bg-emerald2-500 px-3.5 py-2 text-sm font-bold text-white dark:text-obsidian-900 disabled:opacity-40">Run</button>
          </form>
        </div>
      </div>
    </div>
  );
}
