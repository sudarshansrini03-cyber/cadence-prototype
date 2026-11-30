import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ToastProvider } from './components/ui';
import Accountant from './screens/Accountant';
import CadenceAgent from './components/CadenceAgent';
import Matching from './screens/Matching';
import Owner from './screens/Owner';
import ShopView from './screens/ShopView';
import { useStore } from './lib/store';
import { useTheme } from './lib/theme';
import { LANGS } from './lib/i18n';
import type { Lang } from './types';

const TABS = ['Owner', 'Accountant', 'Shop', 'Matching'] as const;

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-stone-ink dark:bg-gradient-to-br dark:from-emerald2-400 dark:to-aurora-green font-display text-base font-bold text-white dark:text-obsidian-900">C</span>
      <div className="leading-none">
        <h1 className="font-display text-base font-bold tracking-tight text-ink">Cadence</h1>
        <p className="mt-0.5 text-[10px] text-soft hidden sm:block">Collections, on rhythm</p>
      </div>
    </div>
  );
}

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button
      onClick={toggle}
      aria-label="Toggle theme"
      className="focus-ring flex h-9 w-9 items-center justify-center rounded-lg border border-stone-300 dark:border-white/10 bg-white dark:bg-white/5 text-stone-ink dark:text-amber-300 transition-colors hover:bg-stone-100 dark:hover:bg-white/10"
    >
      <AnimatePresence mode="wait">
        {theme === 'light' ? (
          <motion.svg key="sun" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.2 }} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </motion.svg>
        ) : (
          <motion.svg key="moon" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }} transition={{ duration: 0.2 }} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </motion.svg>
        )}
      </AnimatePresence>
    </button>
  );
}

function LangDropdown() {
  const { state, dispatch } = useStore();
  const current = LANGS.find((l) => l.id === state.lang) ?? LANGS[0];
  return (
    <select
      value={state.lang}
      onChange={(e) => dispatch({ t: 'lang', lang: e.target.value as Lang })}
      aria-label="Language"
      className="focus-ring h-9 rounded-lg border border-stone-300 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 text-sm font-semibold text-ink dark:text-white cursor-pointer"
    >
      {LANGS.map((l) => (
        <option key={l.id} value={l.id}>{l.label}</option>
      ))}
    </select>
  );
}

function AppContent() {
  const [tab, setTab] = useState(0);
  const { state } = useStore();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const Screen = [Owner, Accountant, ShopView, Matching][tab];
  const badge = state.payments.filter((p) => p.state === 'review').length;

  return (
    <div className="relative min-h-screen">
      {/* Aurora ambient clouds — dark mode only */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden dark:block hidden">
        <div className="aurora-cloud" style={{ width: 480, height: 480, top: -120, left: '15%', background: '#6D28D9', opacity: 0.14 }} />
        <div className="aurora-cloud" style={{ width: 520, height: 520, top: '30%', right: -140, background: '#10B981', opacity: 0.12 }} />
        <div className="aurora-cloud" style={{ width: 440, height: 440, bottom: -120, left: '5%', background: '#F59E0B', opacity: 0.10 }} />
        <div className="aurora-cloud" style={{ width: 380, height: 380, top: '50%', left: '45%', background: '#6D28D9', opacity: 0.08 }} />
      </div>

      {/* Sticky top header */}
      <header className="sticky top-0 z-30 border-b border-stone-200 dark:border-white/8 bg-alabaster-50/90 dark:bg-obsidian-900/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 lg:px-6">
          <Logo />

          {/* Desktop workspace tabs */}
          <nav className="ml-4 hidden items-center gap-1 md:flex">
            {TABS.map((label, k) => (
              <button
                key={label}
                onClick={() => setTab(k)}
                className={`relative rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                  tab === k ? 'text-emerald2-600 dark:text-emerald-300' : 'text-soft hover:text-ink dark:hover:text-white'
                }`}
              >
                {label}
                {label === 'Matching' && badge > 0 && (
                  <span className="ml-1.5 rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{badge}</span>
                )}
                {tab === k && <motion.span layoutId="tab-underline" className="absolute inset-x-2 -bottom-[1px] h-0.5 rounded-full bg-emerald2-500 dark:bg-emerald-400" />}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2.5">
            <LangDropdown />
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main content — shifts right on desktop when drawer is open */}
      <main
        className={`relative mx-auto max-w-6xl px-4 py-6 pb-28 md:pb-8 lg:px-6 transition-[margin] duration-300 ease-out ${
          drawerOpen ? 'lg:mr-[480px]' : 'lg:mr-0'
        }`}
      >
        <Screen />
      </main>

      {/* Mobile fixed bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-stone-200 dark:border-white/8 bg-alabaster-50/95 dark:bg-obsidian-900/90 backdrop-blur-xl md:hidden">
        {TABS.map((label, k) => (
          <button
            key={label}
            onClick={() => setTab(k)}
            className={`relative flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-semibold transition-colors ${
              tab === k ? 'text-emerald2-600 dark:text-emerald-300' : 'text-soft'
            }`}
          >
            {label}
            {label === 'Matching' && badge > 0 && (
              <span className="absolute right-1/4 top-1 rounded-full bg-red-500 px-1.5 text-[9px] font-bold text-white">{badge}</span>
            )}
            {tab === k && <motion.span layoutId="mobile-tab-bar" className="absolute inset-x-3 -top-[1px] h-0.5 rounded-full bg-emerald2-500 dark:bg-emerald-400" />}
          </button>
        ))}
      </nav>

      <CadenceAgent tab={tab} onNavigate={setTab} open={drawerOpen} onOpenChange={setDrawerOpen} />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}
