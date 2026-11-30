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

export interface CadenceAgentProps {
  tab: number;
  onNavigate: (k: number) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function CadenceAgent({ tab, onNavigate, open, onOpenChange }: CadenceAgentProps) {
  return (
    <>
      {/* Floating Ask Cadence pill — bottom right (hidden when panel is open) */}
      <AnimatePresence>
        {!open && (
          <motion.button
            key="cadence-pill"
            onClick={() => onOpenChange(true)}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.05 }}
            transition={{ type: 'spring', stiffness: 280, damping: 24 }}
            className="surface-card focus-ring fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-ink dark:text-white shadow-float md:bottom-6 md:right-6"
          >
            <span className="text-base text-emerald2-500 dark:text-emerald-400">✦</span>
            <span className="hidden sm:inline">Ask Cadence</span>
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <motion.div
            key="cadence-panel"
            variants={panelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            style={{ transformOrigin: 'bottom right' }}
            className="fixed bottom-20 right-4 z-50 h-[calc(100vh-120px)] w-[calc(100vw-32px)] max-w-[460px] overflow-hidden rounded-[20px] surface-card shadow-panel md:bottom-6 md:right-6 md:h-[calc(100vh-96px)]"
          >
            <CadenceWorkspace tab={tab} onNavigate={onNavigate} onBack={() => onOpenChange(false)} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
