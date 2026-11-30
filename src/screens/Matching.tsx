import { useState } from 'react';
import { motion } from 'framer-motion';
import { Button, useToast } from '../components/ui';
import { balance } from '../lib/matching';
import { inr } from '../lib/format';
import { useStore } from '../lib/store';
import type { Payment } from '../types';
import { matchPaymentWithAI, type AIMatchResponse } from '../lib/ai';

function Review({ p }: { p: Payment }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const shops = [...new Set(state.invoices.filter((i) => balance(i) > 0).map((i) => i.shop))];
  const [shop, setShop] = useState(p.shop ?? '');
  const bills = state.invoices.filter((i) => i.shop === shop && balance(i) > 0).sort((a, b) => a.due.localeCompare(b.due));
  const [inv, setInv] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<AIMatchResponse['result'] | null>(null);

  const chosen = bills.some((b) => b.no === inv) ? inv : bills[0]?.no ?? '';

  const handleAskGroq = async () => {
    setAiLoading(true);
    const activeModel = localStorage.getItem('cadence_ai_model') || 'openai/gpt-oss-120b';
    const res = await matchPaymentWithAI({
      payment: { ref: p.ref, payer: p.payer, amount: p.amount, time: p.time },
      openInvoices: state.invoices.filter((i) => balance(i) > 0),
      model: activeModel,
    });
    setAiLoading(false);

    if (res && res.success && res.result) {
      setAiResult(res.result);
      if (res.result.matchedShop && shops.includes(res.result.matchedShop)) {
        setShop(res.result.matchedShop);
        if (res.result.matchedInvoiceNo) setInv(res.result.matchedInvoiceNo);
      }
      toast(`Groq analyzed payment in ${res.durationMs}ms`);
    } else {
      toast('Could not connect to Groq backend.');
    }
  };

  const handleConfirm = () => {
    if (!shop || !chosen) return;
    dispatch({ t: 'confirm', id: p.id, shop, invoice: chosen });
    toast(`Payment matched to ${shop} (Bill ${chosen}). Outstanding updated ✓`);
  };

  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-soft">Manual or AI Selection:</span>
        <button
          onClick={handleAskGroq}
          disabled={aiLoading}
          className="focus-ring flex items-center gap-1.5 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-semibold text-obsidian-900 transition-colors hover:bg-amber-300 disabled:opacity-50"
        >
          {aiLoading ? '⚡ Analyzing…' : '✨ Ask Groq AI'}
        </button>
      </div>

      {aiResult && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="space-y-1 rounded-lg border border-amber-500/20 bg-amber-500/10 p-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-600 dark:text-amber-300">Groq Recommendation:</span>
            <span className="rounded border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-200">{aiResult.confidence}% Confidence</span>
          </div>
          <p className="text-amber-700 dark:text-amber-100/90">{aiResult.reasoning}</p>
        </motion.div>
      )}

      <select value={shop} onChange={(e) => setShop(e.target.value)} className="focus-ring w-full rounded-lg border border-stone-300 dark:border-white/15 bg-white dark:bg-obsidian-700 px-3 py-2 text-sm text-ink dark:text-white" aria-label="Shop for this payment">
        <option value="">Pick a shop</option>{shops.map((s) => <option key={s}>{s}</option>)}
      </select>
      <select value={chosen} onChange={(e) => setInv(e.target.value)} disabled={!shop} className="focus-ring w-full rounded-lg border border-stone-300 dark:border-white/15 bg-white dark:bg-obsidian-700 px-3 py-2 text-sm text-ink dark:text-white" aria-label="Bill">
        {bills.map((b) => <option key={b.no} value={b.no}>Bill {b.no} &middot; {inr(balance(b))} due</option>)}
      </select>
      <Button kind="gold" disabled={!shop || !chosen} onClick={handleConfirm}>Confirm match</Button>
    </div>
  );
}

const STATE_BADGE: Record<Payment['state'], { text: string; cls: string }> = {
  pending: { text: 'Waiting', cls: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border border-cyan-500/20' },
  matched: { text: 'Matched', cls: 'bg-emerald-500/10 text-emerald2-600 dark:text-emerald-300 border border-emerald-500/20' },
  confirmed: { text: 'Matched', cls: 'bg-emerald-500/10 text-emerald2-600 dark:text-emerald-300 border border-emerald-500/20' },
  review: { text: 'Needs a person', cls: 'bg-red-500/10 text-red-600 dark:text-red-300 border border-red-500/20' },
};

export default function Matching() {
  const { state, dispatch } = useStore();
  const pending = state.payments.filter((p) => p.state === 'pending').length;
  const review = state.payments.filter((p) => p.state === 'review').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-ink">Incoming payments</h2>
          <p className="text-sm text-soft">{pending} waiting &middot; {review} need a person</p>
        </div>
        <Button disabled={!pending} onClick={() => dispatch({ t: 'runMatch' })}>Run auto-match</Button>
      </div>

      {/* Ledger-style payment rows */}
      <div className="surface-card rounded-xl overflow-hidden">
        {/* Desktop header */}
        <div className="hidden items-center gap-3 px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-soft border-b border-stone-200 dark:border-white/5 sm:flex">
          <span className="flex-1">Payer / Ref</span>
          <span className="w-28 text-right">Amount</span>
          <span className="w-28 text-right">Status</span>
        </div>
        {state.payments.length === 0 ? (
          <p className="px-4 py-6 text-sm text-soft">No payments yet. Use the Shop tab to simulate one.</p>
        ) : (
          state.payments.map((p, k) => {
            const badge = STATE_BADGE[p.state];
            return (
              <motion.div key={p.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.03 }} className="border-b border-stone-200 dark:border-white/5 last:border-b-0">
                <div className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{p.payer}</p>
                    <p className="tabular-nums text-xs text-soft">{p.ref} &middot; {p.time}</p>
                  </div>
                  {/* Mobile: amount + status stacked on right */}
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:hidden">
                    <span className="tabular-nums text-sm font-bold text-ink">{inr(p.amount)}</span>
                    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.text}</span>
                  </div>
                  {/* Desktop: separate columns */}
                  <span className="tabular-nums hidden w-28 text-right text-sm font-bold text-ink sm:block">{inr(p.amount)}</span>
                  <span className="hidden w-28 justify-end sm:flex">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.text}</span>
                  </span>
                </div>
                {(p.state === 'matched' || p.state === 'confirmed') && (
                  <div className="px-4 pb-3 text-xs text-muted">
                    <span className="font-semibold text-ink">{p.shop}</span> &middot; bill {p.invoices?.join(', ')}
                    <br /><span className="text-soft">{p.how}</span>
                  </div>
                )}
                {p.state === 'review' && (
                  <div className="px-4 pb-4">
                    <p className="mb-2 text-xs text-red-500 dark:text-red-300">{p.how}</p>
                    <Review p={p} />
                  </div>
                )}
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
}
