import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button, Sheet, ToastProvider, useToast } from './components/ui';
import Accountant from './screens/Accountant';
import CadenceAgent from './components/CadenceAgent';
import Matching from './screens/Matching';
import Owner from './screens/Owner';
import ShopView from './screens/ShopView';
import { useStore } from './lib/store';
import { useTheme } from './lib/theme';
import { LANGS } from './lib/i18n';
import { checkAIHealth, type AIHealth } from './lib/ai';

const TABS = ['Owner', 'Accountant', 'Shop', 'Matching'] as const;

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-stone-ink dark:bg-gradient-to-br dark:from-emerald2-400 dark:to-aurora-green font-display text-base font-bold text-white dark:text-obsidian-900">C</span>
      <div className="leading-none">
        <h1 className="font-display text-base font-bold tracking-tight text-ink">Cadence</h1>
        <p className="mt-0.5 text-[10px] text-soft">Collections, on rhythm</p>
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

function LangSwitcher() {
  const { state, dispatch } = useStore();
  return (
    <div className="flex items-center overflow-hidden rounded-lg border border-stone-300 dark:border-white/10 bg-white dark:bg-white/5">
      {LANGS.map((l) => (
        <button
          key={l.id}
          onClick={() => dispatch({ t: 'lang', lang: l.id })}
          title={l.label}
          className={`px-2.5 py-1.5 text-xs font-semibold transition-colors ${
            state.lang === l.id
              ? 'bg-emerald2-500 text-white dark:text-obsidian-900'
              : 'text-soft hover:text-ink dark:hover:text-white'
          }`}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
}

function AppContent() {
  const [tab, setTab] = useState(0);
  const { state } = useStore();
  const toast = useToast();
  const [aiInfo, setAiInfo] = useState<AIHealth | null>(null);
  const [showAiModal, setShowAiModal] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>('openai/gpt-oss-20b');

  useEffect(() => {
    checkAIHealth().then((info) => {
      if (info) {
        setAiInfo(info);
        setSelectedModel(info.activeModel);
      }
    });
  }, []);

  const Screen = [Owner, Accountant, ShopView, Matching][tab];
  const badge = state.payments.filter((p) => p.state === 'review').length;
  const connected = !!aiInfo?.groqConnected;

  const StatusPill = (
    <button
      onClick={() => setShowAiModal(true)}
      className={`focus-ring flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all hover:scale-[1.02] ${
        connected
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
          : 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300'
      }`}
    >
      <span className={`inline-block h-2 w-2 rounded-full ${connected ? 'animate-pulse bg-emerald-500' : 'bg-amber-500'}`} />
      <span className="whitespace-nowrap">{connected ? `Groq LPU · ${selectedModel.split('/')[1] || selectedModel}` : 'Offline Prototype'}</span>
    </button>
  );

  const aiModal = showAiModal && (
    <Sheet title="Groq AI Backend Engine" onClose={() => setShowAiModal(false)}>
      <div className="space-y-4 text-sm">
        <div className={`surface-soft flex items-center gap-3 rounded-xl p-3 ${connected ? '' : ''}`}>
          <div className={`h-3 w-3 rounded-full ${connected ? 'animate-pulse bg-emerald-500' : 'bg-amber-500'}`} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">{connected ? 'Connected to Groq LPU Cloud' : 'Offline / Standalone Mode'}</p>
            <p className="text-xs text-muted">{connected ? 'Ultra-low latency inference engine active (~200ms responses)' : 'Backend offline. Run npm run dev:all to connect Groq.'}</p>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-soft">Active AI Model</label>
          <select
            value={selectedModel}
            onChange={(e) => { setSelectedModel(e.target.value); localStorage.setItem('cadence_ai_model', e.target.value); toast(`Active Model switched to ${e.target.value}`); }}
            className="focus-ring w-full rounded-lg border border-stone-300 dark:border-white/15 bg-white dark:bg-obsidian-700 p-2.5 text-sm text-ink dark:text-white"
          >
            <option value="openai/gpt-oss-20b">openai/gpt-oss-20b (Ultra-fast ~500 tokens/sec)</option>
            <option value="openai/gpt-oss-120b">openai/gpt-oss-120b (Flagship 120B Reasoning)</option>
            <option value="qwen/qwen3.8-27b">qwen/qwen3.8-27b (Multilingual)</option>
          </select>
          <p className="mt-1 text-xs text-soft">You can switch between Groq models without changing API keys!</p>
        </div>

        <div className="space-y-2 border-t border-stone-200 dark:border-white/10 pt-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-soft">Live AI Capabilities Enabled</p>
          <ul className="space-y-1 text-xs text-muted">
            <li><strong className="text-ink">Dynamic WhatsApp Reminders</strong>: Personalized vernacular Kannada/Tamil/Malayalam tone.</li>
            <li><strong className="text-ink">Intelligent Payment Matching</strong>: Reads fuzzy bank narrations and explains match logic.</li>
            <li><strong className="text-ink">Kirana Voice Note Parser</strong>: Extracts promised payment dates from voice notes.</li>
          </ul>
        </div>

        <Button onClick={() => setShowAiModal(false)} className="w-full mt-2">Done</Button>
      </div>
    </Sheet>
  );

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

          {/* Workspace tabs */}
          <nav className="ml-4 hidden items-center gap-1 sm:flex">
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
            <div className="hidden md:block"><LangSwitcher /></div>
            <ThemeToggle />
            {StatusPill}
          </div>
        </div>

        {/* Mobile tab row */}
        <div className="flex items-center gap-1 overflow-x-auto px-4 pb-2 sm:hidden">
          {TABS.map((label, k) => (
            <button
              key={label}
              onClick={() => setTab(k)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                tab === k ? 'bg-emerald-500/10 text-emerald2-600 dark:text-emerald-300' : 'text-soft'
              }`}
            >
              {label}
              {label === 'Matching' && badge > 0 && <span className="ml-1 rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{badge}</span>}
            </button>
          ))}
        </div>
      </header>

      {/* Main content */}
      <main className="relative mx-auto max-w-6xl px-4 py-6 lg:px-6 pb-24">
        {/* Mobile lang switcher */}
        <div className="mb-4 md:hidden"><LangSwitcher /></div>
        <Screen />
      </main>

      {aiModal}
      <CadenceAgent tab={tab} onNavigate={setTab} />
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
