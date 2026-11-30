import { ReactNode, createContext, useCallback, useContext, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`surface-card rounded-xl ${className}`}>{children}</div>;
}

/** Tactile 2.5D card: tilts toward the pointer with spring physics. */
export function TiltCard({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [5, -5]), { stiffness: 260, damping: 22 });
  const ry = useSpring(useTransform(mx, [0, 1], [-5, 5]), { stiffness: 260, damping: 22 });

  return (
    <motion.div
      ref={ref}
      onClick={onClick}
      onPointerMove={(e) => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        mx.set((e.clientX - r.left) / r.width);
        my.set((e.clientY - r.top) / r.height);
      }}
      onPointerLeave={() => { mx.set(0.5); my.set(0.5); }}
      whileHover={{ scale: 1.005 }}
      whileTap={onClick ? { scale: 0.99 } : undefined}
      style={{ rotateX: rx, rotateY: ry, transformStyle: 'preserve-3d', perspective: 900 }}
      className={`surface-card relative overflow-hidden rounded-xl ${className}`}
    >
      {children}
    </motion.div>
  );
}

export function Chip({ text }: { text: string }) {
  const t = text.toLowerCase();
  const cls = t.startsWith('paid') || t.startsWith('payment') || t.startsWith('matched')
    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-400/30'
    : t.startsWith('promised') || t.startsWith('needs')
      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 dark:border-amber-400/30'
      : t.startsWith('asked') || t.startsWith('no reply')
        ? 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 dark:border-red-400/30'
        : 'bg-stone-200/60 text-stone-600 dark:bg-white/8 dark:text-slate-300 border border-stone-300 dark:border-white/15';
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>{text}</span>;
}

export function Button({ children, onClick, kind = 'primary', disabled, className = '' }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'gold'; disabled?: boolean; className?: string }) {
  const k = kind === 'primary'
    ? 'bg-emerald2-500 text-white hover:bg-emerald2-600 dark:text-obsidian-900 dark:hover:bg-emerald2-400 shadow-sm'
    : kind === 'gold'
      ? 'bg-amber-400 text-obsidian-900 hover:bg-amber-300 shadow-sm'
      : 'border border-stone-300 dark:border-white/15 bg-white dark:bg-white/5 text-stone-ink dark:text-slate-100 hover:bg-stone-100 dark:hover:bg-white/10';
  return <button disabled={disabled} onClick={onClick} className={`focus-ring rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${k} ${className}`}>{children}</button>;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-ink/40 dark:bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div className="surface-card max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-2xl p-5 sm:rounded-2xl shadow-panel" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-ink">{title}</h3>
          <button aria-label="Close" onClick={onClose} className="focus-ring rounded-full p-1.5 text-soft hover:text-ink transition-colors">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const ToastCtx = createContext<(m: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState('');
  const show = useCallback((m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2400); }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          className="surface-card fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full px-5 py-2.5 text-sm font-medium text-ink shadow-float"
        >
          {msg}
        </motion.div>
      )}
    </ToastCtx.Provider>
  );
}
