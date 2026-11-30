import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import CadenceWorkspace from './CadenceWorkspace';

// macOS Genie-style transition into the bottom-right pill
const panelVariants = {
  initial: { opacity: 0, scale: 0.02, y: 0, x: '0%' },
  animate: {
    opacity: 1, scale: 1, y: 0, x: 0,
    transition: { type: 'spring' as const, stiffness: 220, damping: 26, mass: 0.9 },
  },
  exit: {
    opacity: 0, scale: 0.05,
    transition: { type: 'spring' as const, stiffness: 280, damping: 30, mass: 0.7 },
  },
};

export default function CadenceAgent({ tab, onNavigate }: { tab: number; onNavigate: (k: number) => void }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Floating Ask Cadence pill — bottom right */}
      <motion.button
        onClick={() => setOpen(true)}
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.96 }}
        className="surface-card focus-ring fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-ink dark:text-white shadow-float"
      >
        <span className="text-base text-emerald2-500 dark:text-emerald-400">✦</span>
        <span className="hidden sm:inline">Ask Cadence</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="cadence-panel"
            variants={panelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            style={{ transformOrigin: 'bottom right' }}
            className="fixed bottom-6 right-6 z-50 h-[calc(100vh-96px)] w-[calc(100vw-32px)] max-w-[460px] overflow-hidden rounded-[20px] surface-card shadow-panel"
          >
            <CadenceWorkspace tab={tab} onNavigate={onNavigate} onBack={() => setOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
