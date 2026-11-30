import { motion } from 'framer-motion';
import { Chip } from '../components/ui';
import { balance } from '../lib/matching';
import { COLLECTED_BASE, OTHER_CUSTOMERS } from '../data/sample';
import { daysOverdue, inr, lakh } from '../lib/format';
import { ranked, useStore } from '../lib/store';

export default function Owner() {
  const { state } = useStore();
  const buckets = [...OTHER_CUSTOMERS];
  for (const i of state.invoices) {
    const b = balance(i); if (b <= 0) continue;
    const d = daysOverdue(i.due);
    buckets[d <= 30 ? 0 : d <= 60 ? 1 : 2] += b;
  }
  const total = buckets.reduce((a, b) => a + b, 0);
  const collected = COLLECTED_BASE + state.payments.filter((p) => p.state === 'matched' || p.state === 'confirmed').reduce((a, p) => a + p.amount, 0);
  const recoveryRate = total > 0 ? Math.round((collected / (collected + total)) * 100) : 0;
  const top = ranked(state).slice(0, 5);
  const ledger = [
    { label: '0–30 days', amount: buckets[0], color: '#10B981', bucket: '0-30' as const },
    { label: '31–60 days', amount: buckets[1], color: '#F59E0B', bucket: '31-60' as const },
    { label: '60+ days', amount: buckets[2], color: '#EF4444', bucket: '60+' as const },
  ];

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-soft">Outstanding</p>
          <p className="tabular-nums mt-1 font-display text-2xl font-bold text-ink">{lakh(total)}</p>
          <p className="mt-1 text-xs text-soft">across all aging buckets</p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-soft">Collected today</p>
          <p className="tabular-nums mt-1 font-display text-2xl font-bold text-emerald2-600 dark:text-emerald-300">{lakh(collected)}</p>
          <p className="mt-1 text-xs text-soft">recovered from outstanding book</p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-soft">Recovery rate</p>
          <p className="tabular-nums mt-1 font-display text-2xl font-bold text-ink">{recoveryRate}%</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-white/8">
            <motion.div className="h-full rounded-full bg-emerald2-500" initial={{ width: 0 }} animate={{ width: `${recoveryRate}%` }} transition={{ duration: 1, ease: 'easeOut' }} />
          </div>
        </div>
      </div>

      {/* Clickable aging progress bars */}
      <div className="surface-card rounded-xl p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-soft">Aging breakdown</p>
            <p className="mt-0.5 font-display text-lg font-bold text-ink">Outstanding by bucket</p>
          </div>
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald2-600 dark:text-emerald-300 border border-emerald-500/20">Live book</span>
        </div>
        <div className="mt-4 space-y-4">
          {ledger.map((b, k) => (
            <motion.button
              key={b.label}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: k * 0.08 }}
              className="focus-ring group w-full rounded-lg p-1 text-left transition-colors hover:bg-stone-100/60 dark:hover:bg-white/3"
            >
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2.5">
                  <span className="h-3 w-3 rounded-sm" style={{ background: b.color }} />
                  <span className="text-sm font-semibold text-ink">{b.label}</span>
                </div>
                <span className="tabular-nums text-sm font-bold text-ink">{inr(b.amount)}</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-white/8">
                <motion.div
                  className="h-full rounded-full transition-all group-hover:brightness-110"
                  style={{ background: b.color }}
                  initial={{ width: 0 }}
                  animate={{ width: `${total > 0 ? (b.amount / total) * 100 : 0}%` }}
                  transition={{ duration: 0.8, delay: k * 0.1 }}
                />
              </div>
            </motion.button>
          ))}
        </div>
      </div>

      {/* Follow-up-first ledger table */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="border-b border-stone-200 dark:border-white/8 px-4 py-3">
          <p className="font-display text-base font-bold text-ink">Follow up first</p>
          <p className="text-xs text-soft">Most urgent accounts ranked by overdue days and amount</p>
        </div>
        {top.length === 0 ? (
          <p className="px-4 py-6 text-sm text-soft">Everyone has paid up.</p>
        ) : (
          <div>
            {/* Desktop header */}
            <div className="hidden items-center gap-3 px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-soft border-b border-stone-200 dark:border-white/5 sm:flex">
              <span className="w-6">#</span>
              <span className="flex-1">Shop</span>
              <span className="w-28 text-right">Outstanding</span>
              <span className="w-14 text-right">Overdue</span>
              <span className="w-28 text-right">Status</span>
            </div>
            {top.map((x, k) => (
              <div key={x.shop.name} className="ledger-row gap-3 px-4 py-3 transition-colors hover:bg-stone-100/60 dark:hover:bg-white/3">
                <span className="hidden w-6 text-sm font-bold text-soft sm:block">{k + 1}</span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink">{x.shop.name}</span>
                  <span className="tabular-nums block text-xs text-soft">{inr(x.outstanding)} · {x.days}d overdue</span>
                </span>
                <span className="tabular-nums hidden w-28 text-right text-sm font-bold text-ink sm:block">{inr(x.outstanding)}</span>
                <span className="tabular-nums hidden w-14 text-right text-sm text-muted sm:block">{x.days}d</span>
                <span className="hidden w-28 justify-end sm:flex"><Chip text={x.shop.status} /></span>
                {/* Mobile: compact status below */}
                <span className="sm:hidden"><Chip text={x.shop.status} /></span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
