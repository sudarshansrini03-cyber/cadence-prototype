import { useCallback, useEffect, useState } from 'react';

export interface MemoryChip {
  id: string;
  text: string;
  category: 'promise' | 'payment' | 'preference' | 'note';
  createdAt: number;
}

const KEY = 'cadence_ai_memory_v1';
const MAX_CHIPS = 20;

function load(): MemoryChip[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch { /* ignore */ }
  return [];
}

function save(chips: MemoryChip[]) {
  try { localStorage.setItem(KEY, JSON.stringify(chips)); } catch { /* ignore */ }
}

function makeId(): string {
  return 'mem-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
}

export function useMemory() {
  const [chips, setChips] = useState<MemoryChip[]>(() => load());

  useEffect(() => { save(chips); }, [chips]);

  const addChip = useCallback((text: string, category: MemoryChip['category'] = 'note') => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setChips((prev) => {
      if (prev.some((c) => c.text.toLowerCase() === trimmed.toLowerCase())) return prev;
      const chip: MemoryChip = { id: makeId(), text: trimmed, category, createdAt: Date.now() };
      return [chip, ...prev].slice(0, MAX_CHIPS);
    });
  }, []);

  const removeChip = useCallback((id: string) => {
    setChips((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const clearAll = useCallback(() => setChips([]), []);

  return { chips, addChip, removeChip, clearAll };
}

/** Extract memory-worthy facts from a conversation turn and persist them. */
export function extractMemories(
  prompt: string,
  reply: string,
  commands: Array<Record<string, unknown>>,
  addChip: (text: string, category?: MemoryChip['category']) => void,
) {
  const p = prompt.toLowerCase();
  const facts: { text: string; category: MemoryChip['category'] }[] = [];

  // Promised payment dates
  for (const c of commands) {
    if (c.type === 'record_payment' && typeof c.shop === 'string' && typeof c.amount === 'number') {
      facts.push({ text: `${c.shop} paid ₹${c.amount.toLocaleString('en-IN')} via ${c.method}`, category: 'payment' });
    }
    if (c.type === 'draft_reminder' && typeof c.shopName === 'string') {
      const langLabel = c.lang === 'kn' ? 'Kannada' : c.lang === 'ta' ? 'Tamil' : c.lang === 'ml' ? 'Malayalam' : 'English';
      facts.push({ text: `Drafted ${langLabel} reminder for ${c.shopName}`, category: 'preference' });
    }
  }

  // Language preferences from prompt
  if (/kannada|kn\b/.test(p)) facts.push({ text: 'Prefers Kannada reminders', category: 'preference' });
  else if (/tamil|ta\b/.test(p)) facts.push({ text: 'Prefers Tamil reminders', category: 'preference' });
  else if (/malayalam|ml\b/.test(p)) facts.push({ text: 'Prefers Malayalam reminders', category: 'preference' });

  // Model switches
  if (/120b/.test(p)) facts.push({ text: 'Switched to GPT-OSS 120B model', category: 'note' });
  else if (/qwen/.test(p)) facts.push({ text: 'Switched to Qwen 3.8 27B model', category: 'note' });

  for (const f of facts) addChip(f.text, f.category);
}

/** Serialize memory chips into a compact string for the system prompt. */
export function memoryContext(chips: MemoryChip[]): string {
  if (chips.length === 0) return 'No saved memories yet.';
  return chips.map((c) => `- ${c.text}`).join('\n');
}
