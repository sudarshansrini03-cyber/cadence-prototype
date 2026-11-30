import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Button, Chip, Sheet, useToast } from '../components/ui';
import { balance } from '../lib/matching';
import { daysOverdue, fmtDate, inr } from '../lib/format';
import { ranked, useStore } from '../lib/store';
import type { Invoice } from '../types';

const CADENCE = ['Day -2: gentle reminder', 'Day 0: due-date reminder', 'Day +7: polite follow-up', 'Day +15: flag for a phone call'];

function parseCsv(text: string): Invoice[] | string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return 'The file is empty.';
  const head = lines[0].toLowerCase().split(',').map((h) => h.trim());
  const need = ['shop', 'invoice_no', 'invoice_date', 'amount', 'due_date'];
  if (need.some((n) => !head.includes(n))) return 'Columns must be: ' + need.join(', ');
  const idx = (n: string) => head.indexOf(n);
  const out: Invoice[] = [];
  for (const l of lines.slice(1)) {
    const c = l.split(',').map((x) => x.trim());
    const amount = Number(c[idx('amount')]);
    if (!c[idx('shop')] || !(amount > 0)) return 'Bad row: ' + l;
    out.push({ shop: c[idx('shop')], no: c[idx('invoice_no')], date: c[idx('invoice_date')], due: c[idx('due_date')], amount, paid: 0 });
  }
  return out;
}

export default function Accountant() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const list = ranked(state);
  const [open, setOpen] = useState<string | null>(null);
  const [cash, setCash] = useState('');
  const [showCad, setShowCad] = useState(false);
  const [on, setOn] = useState([true, true, true, true]);
  const [drag, setDrag] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const sel = list.find((x) => x.shop.name === open);

  const onFile = async (f?: File) => {
    if (!f) return;
    const r = parseCsv(await f.text());
    if (typeof r === 'string') return toast(r);
    dispatch({ t: 'import', invoices: r });
    toast(`Imported ${r.length} bills`);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Call-first ledger */}
        <div className="lg:col-span-2">
          <div className="mb-3 flex items-end justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">Call first</h2>
              <p className="text-sm text-soft">Today&apos;s list, most urgent first</p>
            </div>
          </div>

          <div className="surface-card rounded-xl overflow-hidden">
            {/* Desktop header */}
            <div className="hidden items-center gap-3 px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-soft border-b border-stone-200 dark:border-white/5 sm:flex">
              <span className="w-6">#</span>
              <span className="flex-1">Shop</span>
              <span className="w-32 text-right">Outstanding</span>
              <span className="w-14 text-right">Days</span>
              <span className="w-28 text-right">Status</span>
            </div>
            {list.length === 0 ? (
              <p className="px-4 py-6 text-sm text-soft">No open bills.</p>
            ) : (
              list.map((x, k) => (
                <motion.div
                  key={x.shop.name}
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.03 }}
                  onClick={() => { setOpen(x.shop.name); setCash(''); }}
                  className="ledger-row group cursor-pointer gap-3 px-4 py-3 transition-colors hover:bg-stone-100/70 dark:hover:bg-white/3"
                >
                  <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-200 dark:bg-white/10 text-xs font-bold text-stone-ink dark:text-white sm:flex">{k + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">{x.shop.name}</span>
                    <span className="tabular-nums block text-xs text-soft">{inr(x.outstanding)} &middot; {x.days}d overdue</span>
                  </span>
                  <span className="tabular-nums hidden w-32 text-right text-sm font-bold text-ink sm:block">{inr(x.outstanding)}</span>
                  <span className="tabular-nums hidden w-14 text-right text-sm text-muted sm:block">{x.days}d</span>
                  <span className="hidden w-28 justify-end sm:flex"><Chip text={x.shop.status} /></span>
                  <span className="sm:hidden"><Chip text={x.shop.status} /></span>
                </motion.div>
              ))
            )}
          </div>
        </div>

        {/* Side panel — always visible on desktop, collapsible on mobile */}
        <div className="space-y-4">
          {/* Mobile toggle for tools */}
          <button
            onClick={() => setShowTools(!showTools)}
            className="focus-ring flex w-full items-center justify-between rounded-lg border border-stone-300 dark:border-white/10 bg-white dark:bg-white/5 px-4 py-2.5 text-sm font-semibold text-ink lg:hidden"
          >
            Tools & Settings
            <span className="text-soft">{showTools ? '−' : '+'}</span>
          </button>

          <div className={`space-y-4 ${showTools ? 'block' : 'hidden lg:block'}`}>
            <div
              className={`surface-card relative flex min-h-[140px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-dashed p-5 text-center transition-colors ${drag ? 'border-emerald-500/40 bg-emerald-500/5' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0]); }}
              onClick={() => file.current?.click()}
            >
              <input ref={file} type="file" accept=".csv" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-emerald2-500 dark:text-emerald-400"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
              <p className="font-semibold text-ink text-sm">Import from Tally</p>
              <p className="text-xs text-soft">Drop your CSV export here or click to browse</p>
            </div>

            <div className="surface-card rounded-xl p-4">
              <button className="flex w-full items-center justify-between font-bold text-ink" onClick={() => setShowCad(!showCad)}>
                Reminder cadence <span className="text-soft">{showCad ? '−' : '+'}</span>
              </button>
              {showCad && (
                <div className="mt-3 space-y-2 text-sm">
                  {CADENCE.map((c, k) => (
                    <label key={c} className="flex items-center gap-3 text-muted">
                      <input type="checkbox" checked={on[k]} onChange={() => setOn(on.map((v, j) => (j === k ? !v : v)))} className="accent-emerald2-500" />
                      {c}
                    </label>
                  ))}
                  <p className="text-xs text-soft">Display only in this prototype. Nothing is scheduled.</p>
                </div>
              )}
            </div>

            <div className="text-center">
              <button className="text-xs text-soft underline hover:text-ink" onClick={() => { dispatch({ t: 'reset' }); toast('Sample data restored'); }}>Reset sample data</button>
            </div>
          </div>
        </div>
      </div>

      {sel && (
        <Sheet title={sel.shop.name} onClose={() => setOpen(null)}>
          <div className="mb-3 flex items-center justify-between">
            <span className="tabular-nums font-display text-2xl font-bold text-ink">{inr(sel.outstanding)}</span>
            <Chip text={sel.shop.status} />
          </div>
          <div className="mb-4 overflow-hidden rounded-lg border border-stone-200 dark:border-white/8">
            <div className="flex items-center gap-3 bg-stone-100 dark:bg-white/5 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-soft border-b border-stone-200 dark:border-white/5">
              <span className="flex-1">Bill</span>
              <span className="flex-1">Due</span>
              <span className="w-24 text-right">Balance</span>
            </div>
            {sel.open.map((i) => (
              <div key={i.no} className="ledger-row gap-3 px-3 py-2">
                <span className="flex-1 text-sm font-semibold text-ink">{i.no}</span>
                <span className="flex-1 text-sm text-muted">{fmtDate(i.due)} <span className="text-soft">({daysOverdue(i.due) > 0 ? daysOverdue(i.due) + 'd late' : 'not due'})</span></span>
                <span className="tabular-nums w-24 text-right text-sm font-bold text-ink">{inr(balance(i))}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button kind="ghost" onClick={() => toast(`Calling ${sel.shop.name}… (simulated)`)}>Call</Button>
            <Button onClick={() => { dispatch({ t: 'remind', shop: sel.shop.name }); toast('Reminder sent. See the Shop tab.'); setOpen(null); }}>Send reminder</Button>
          </div>
          <div className="mt-3 flex gap-2">
            <input value={cash} onChange={(e) => setCash(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Cash received (₹)" className="focus-ring min-w-0 flex-1 rounded-lg border border-stone-300 dark:border-white/15 bg-white dark:bg-obsidian-700 px-3 py-2 text-sm text-ink dark:text-white placeholder:text-soft" />
            <Button kind="gold" disabled={!cash || Number(cash) > sel.outstanding} onClick={() => { dispatch({ t: 'cash', shop: sel.shop.name, amount: Number(cash) }); toast('Cash logged'); setOpen(null); }}>Log cash</Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
