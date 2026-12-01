import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronsUpDown,
  Globe2,
  Info,
  Menu,
  Plus,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  addThread,
  DEFAULT_SETTINGS,
  extractMemories,
  greeting,
  isMemories,
  isSettings,
  isThreads,
  LANGUAGES,
  readStored,
  LEDGER,
  SHOPS,
  SUGGESTIONS,
  type IntelligenceSettings,
  type Language,
  type Memory,
  type Thread,
} from "@/lib/cadence";
import { Emblem } from "./emblem";
import { askAgent } from "@/lib/cadence-agent";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPrompt: string;
  language: Language;
  onLanguageChange: (language: Language) => void;
  onSimulatePayment: () => void;
  appContext: Record<string, unknown>;
};
export function Concierge({
  open,
  onOpenChange,
  initialPrompt,
  language,
  onLanguageChange,
  onSimulatePayment,
  appContext,
}: Props) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [settings, setSettings] = useState<IntelligenceSettings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [sidebar, setSidebar] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [input, setInput] = useState("");
  const [vaultInput, setVaultInput] = useState("");
  const [model, setModel] = useState("Fast · gpt-oss-20b");
  const [hello, setHello] = useState("Where should we start?");
  const [pending, setPending] = useState(false);
  const [connection, setConnection] = useState("Ready when you are");
  const [suggestedActions, setSuggestedActions] = useState<string[]>([]);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const active = threads.find((thread) => thread.id === activeId);

  useEffect(() => {
    const stored = readStored("cadence-threads", [], isThreads).slice(0, 10);
    setThreads(stored);
    setMemories(readStored("cadence-memory", [], isMemories));
    setSettings(readStored("cadence-settings", DEFAULT_SETTINGS, isSettings));
    setHydrated(true);
    setHello(greeting(new Date().getHours()));
    const timer = window.setInterval(() => setHello(greeting(new Date().getHours())), 60000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("cadence-threads", JSON.stringify(threads));
      localStorage.setItem("cadence-memory", JSON.stringify(memories));
      localStorage.setItem("cadence-settings", JSON.stringify(settings));
      setStorageError("");
    } catch {
      setStorageError(
        "Browser storage is full or unavailable. Your latest changes have not been saved.",
      );
    }
  }, [threads, memories, settings, hydrated]);
  useEffect(() => {
    if (open) {
      setInput(initialPrompt);
      setSidebar(false);
    }
  }, [open, initialPrompt]);
  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [active?.messages.length]);

  function newThread() {
    const thread: Thread = {
      id: crypto.randomUUID(),
      title: "New conversation",
      messages: [],
      createdAt: Date.now(),
    };
    setThreads((old) => addThread(old, thread));
    setActiveId(thread.id);
    setInput("");
    if (window.innerWidth < 640) setSidebar(false);
  }
  function previewReply(text: string, context: Memory[]) {
    if (/simulat|upi.*1042/i.test(text)) {
      onSimulatePayment();
      return "Sample payment received: ₹36,500 for Invoice #1042. The receipt is now ready in Auto-Match. No money has been transferred.";
    }
    if (/draft|reminder/i.test(text)) {
      const chosen = /kannada/i.test(text)
        ? "ಕನ್ನಡ"
        : /tamil/i.test(text)
          ? "தமிழ்"
          : /malayalam/i.test(text)
            ? "മലയാളം"
            : settings.language;
      return `Draft for Ganesh Provisions · ${chosen}\n\n${chosen === "ಕನ್ನಡ" ? "ನಮಸ್ಕಾರ, ಗಣೇಶ್ ಪ್ರೊವಿಷನ್ಸ್. ನಿಮ್ಮ ಬಾಕಿ ಮೊತ್ತ ₹1.2 ಲಕ್ಷಕ್ಕೆ ಸೌಜನ್ಯದ ಜ್ಞಾಪನೆ. ನಿಮಗೆ ಅನುಕೂಲವಾಗುವ ಪಾವತಿ ದಿನಾಂಕವನ್ನು ತಿಳಿಸಿ. ನಿಮ್ಮ ಸಹಕಾರಕ್ಕೆ ಧನ್ಯವಾದಗಳು. — ABC Distributors" : chosen === "தமிழ்" ? "வணக்கம், கணேஷ் புரொவிஷன்ஸ். உங்கள் நிலுவைத் தொகை ₹1.2 லட்சம் குறித்த அன்பான நினைவூட்டல். உங்களுக்கு வசதியான கட்டண தேதியைத் தெரிவிக்கவும். நன்றி. — ABC Distributors" : chosen === "മലയാളം" ? "നമസ്കാരം, ഗണേഷ് പ്രൊവിഷൻസ്. ₹1.2 ലക്ഷം കുടിശ്ശികയെക്കുറിച്ചുള്ള സൗഹൃദ ഓർമ്മപ്പെടുത്തൽ. സൗകര്യപ്രദമായ പണമടയ്ക്കൽ തീയതി അറിയിക്കുക. നന്ദി. — ABC Distributors" : "Hello Ganesh Provisions, a gentle reminder about your outstanding balance of ₹1.2 L. Could you please let us know a convenient payment date? Thank you for your continued partnership. — ABC Distributors"}\n\nDraft only. Nothing has been sent.`;
    }
    if (/call|first|tonight|overdue/i.test(text))
      return `Start with Lakshmi Stores: ₹1.8 L outstanding, 52 days overdue, with a promise for 25 Nov. Next, Ganesh Provisions: ₹1.2 L, 41 days overdue and no reply yet.\n\n${context.length ? `Saved context: ${context.at(-1)?.content}\n\n` : ""}These priorities use the sample ledger. The live agent connection is not available yet.`;
    if (/remember|prefer|promise|credit|rule/i.test(text))
      return settings.autoMemory
        ? "I’ve retained the business fact in your Memory Vault for future conversations on this browser. You can edit or remove it in Settings. The live agent connection is pending."
        : "Automatic memory is off. You can save this fact manually in Settings → Memory Vault. The live agent connection is pending.";
    if (/memory|know|context/i.test(text))
      return context.length
        ? `Your saved business context:\n\n${context.map((memory) => `• ${memory.content}`).join("\n")}\n\nStored on this browser; live agent connection pending.`
        : "Your Memory Vault is empty. Add a business fact in Settings, or mention a payment promise, reminder preference, or credit rule.";
    return "The Cadence agent is not connected in this checkout. I can show sample call priorities, draft a polite reminder, or simulate the ₹36,500 receipt for Invoice #1042. Your conversation is saved on this browser.";
  }
  async function send(text = input) {
    const content = text.trim();
    if (!content || !hydrated || pending) return;
    const thread: Thread = active ?? {
      id: crypto.randomUUID(),
      title: content.slice(0, 38),
      messages: [],
      createdAt: Date.now(),
    };
    const context = settings.autoMemory ? extractMemories(content, memories) : memories;
    if (settings.autoMemory) setMemories(context);
    const updated: Thread = {
      ...thread,
      title: thread.messages.length ? thread.title : content.slice(0, 38),
      messages: [...thread.messages, { id: crypto.randomUUID(), role: "user", content }],
    };
    setThreads((old) =>
      old.some((item) => item.id === thread.id)
        ? old.map((item) => (item.id === thread.id ? updated : item))
        : addThread(old, updated),
    );
    setActiveId(thread.id);
    setInput("");
    setSidebar(false);
    setPending(true);
    setConnection("Connecting…");
    setSuggestedActions([]);
    let reply: string;
    try {
      const result = await askAgent({
        message: content,
        history: thread.messages.map(({ role, content: previousContent }) => ({
          role,
          content: previousContent,
        })),
        memory: context.map((memory) => memory.content),
        model: model.includes("120b") ? "gpt-oss-120b" : "gpt-oss-20b",
        appContext: {
          ledger: LEDGER,
          shops: SHOPS,
          ...appContext,
          language,
          defaultReminderLanguage: settings.language,
          responseTone: settings.tone,
          localTime: new Date().toISOString(),
        },
      });
      reply = result.reply;
      setConnection("Agent connected");
      setSuggestedActions(result.actions?.map((action) => action.type) ?? []);
    } catch {
      reply = previewReply(content, context);
      setConnection("Preview fallback");
    }
    if (settings.autoMemory) setMemories((old) => extractMemories(reply, old));
    setThreads((old) =>
      old.map((item) =>
        item.id === thread.id
          ? {
              ...item,
              messages: [
                ...item.messages,
                { id: crypto.randomUUID(), role: "assistant", content: reply },
              ],
            }
          : item,
      ),
    );
    setPending(false);
  }
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent variant="workspace" aria-describedby="concierge-description">
          <DialogDescription id="concierge-description" className="sr-only">
            Cadence conversations, collection drafts, and business memory.
          </DialogDescription>
          {sidebar && (
            <aside className="ai-sidebar">
              <div className="sidebar-head">
                <Emblem />
                <span>Cadence</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto"
                  title="Close history"
                  aria-label="Close history"
                  onClick={() => setSidebar(false)}
                >
                  <X />
                </Button>
              </div>
              <Button
                variant="outline"
                className="new-thread"
                onClick={newThread}
                disabled={pending}
              >
                <Plus />
                New conversation
              </Button>
              <p className="sidebar-caption">RECENT CONVERSATIONS</p>
              <div className="thread-list">
                {threads.length === 0 && <p className="empty-history">No conversations yet.</p>}
                {threads.map((thread) => (
                  <div className="thread-row" data-active={activeId === thread.id} key={thread.id}>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setActiveId(thread.id);
                        if (window.innerWidth < 640) setSidebar(false);
                      }}
                    >
                      <span>{thread.title}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={pending}
                      size="icon"
                      title={`Delete ${thread.title}`}
                      aria-label={`Delete ${thread.title}`}
                      onClick={() => {
                        setThreads((old) => old.filter((item) => item.id !== thread.id));
                        if (activeId === thread.id) setActiveId(null);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="profile-trigger">
                    <span className="profile-avatar">S</span>
                    <span>
                      <strong>Sudarshan</strong>
                      <small>Cadence AI</small>
                    </span>
                    <ChevronsUpDown className="ml-auto" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="profile-menu">
                  <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                    <Settings2 />
                    Settings
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                    <Globe2 />
                    Language<span className="ml-auto text-xs">{settings.language}</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setLimitOpen(true)}>
                    <Info />
                    Thread Limit Info
                  </DropdownMenuItem>
                  <p className="menu-note">10 threads max · Unlimited Cross-Chat Memory</p>
                </DropdownMenuContent>
              </DropdownMenu>
            </aside>
          )}
          <div className="ai-main">
            <header className="ai-top">
              <Button
                variant="ghost"
                size="icon"
                title="Conversation history"
                aria-label="Conversation history"
                onClick={() => setSidebar(!sidebar)}
              >
                <Menu />
              </Button>
              <DialogTitle>Ask Cadence</DialogTitle>
              <span className="ml-auto text-[9px] text-muted-foreground" role="status">
                {connection}
              </span>
            </header>
            {!active?.messages.length ? (
              <div className="ai-empty">
                <Emblem className="ai-emblem" />
                <h3>{hello}</h3>
                <p>Live Tally telemetry &amp; cross-chat memory active</p>
                <p className="text-warning">Sample ledger · live connection pending</p>
                <div className="ai-suggestions">
                  {SUGGESTIONS.map((suggestion) => (
                    <Button
                      variant="suggestion"
                      key={suggestion}
                      disabled={pending}
                      onClick={() => send(suggestion)}
                    >
                      {suggestion}
                      <ArrowUpRight />
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="ai-messages">
                {active.messages.map((message) => (
                  <div className="chat-message" data-role={message.role} key={message.id}>
                    {message.role === "assistant" && (
                      <div className="chat-author">
                        <Emblem />
                        Cadence
                      </div>
                    )}
                    {message.content}
                  </div>
                ))}
                {pending && (
                  <p className="text-xs text-muted-foreground" role="status">
                    Cadence is considering your request…
                  </p>
                )}
                {suggestedActions.length > 0 && (
                  <p className="modal-note">
                    {suggestedActions.map((action) => action.replaceAll("_", " ")).join(" · ")}. No external action has been taken.
                  </p>
                )}
                <div ref={messagesEnd} />
              </div>
            )}
            {storageError && (
              <p className="storage-warning" role="alert">
                {storageError}
              </p>
            )}
            <div className="ai-composer-wrap">
              <form
                className="ai-composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  send();
                }}
              >
                <textarea
                  aria-label="Ask Cadence"
                  placeholder="Ask Cadence..."
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      send();
                    }
                  }}
                />
                <div className="composer-controls">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Quick actions"
                        aria-label="Quick actions"
                        type="button"
                      >
                        <Plus />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem
                        onSelect={() => setInput("Draft a polite reminder for Ganesh Provisions")}
                      >
                        Draft a reminder
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => setInput("Simulate UPI payment for Invoice 1042")}
                      >
                        Simulate receipt
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                        Open Memory Vault
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="suggestion" className="model-trigger">
                        {model}
                        <ChevronDown />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onSelect={() => setModel("Fast · gpt-oss-20b")}>
                        Fast · gpt-oss-20b
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setModel("Deep · gpt-oss-120b")}>
                        Deep · gpt-oss-120b
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button
                    type="submit"
                    size="icon"
                    aria-label="Send message"
                    title="Send message"
                    disabled={!input.trim() || !hydrated || pending}
                  >
                    <ArrowUp />
                  </Button>
                </div>
              </form>
              <p className="composer-note">
                {connection === "Preview fallback"
                  ? "Preview fallback · Sample ledger. No messages or payments are sent."
                  : "Ask Cadence · Verify payment details before taking action."}
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto">
          <DialogTitle>Ask Cadence Intelligence</DialogTitle>
          <DialogDescription>A little more personal. A little more considered.</DialogDescription>
          <div className="settings-fields">
            <label className="field">
              <span>Response Tone</span>
              <select
                value={settings.tone}
                onChange={(event) => setSettings({ ...settings, tone: event.target.value })}
              >
                <option>Warm &amp; professional</option>
                <option>Concise &amp; direct</option>
                <option>Gentle &amp; empathetic</option>
              </select>
            </label>
            <label className="field">
              <span>Default Reminder Language</span>
              <select
                value={settings.language}
                onChange={(event) => {
                  const next = event.target.value as Language;
                  setSettings({ ...settings, language: next });
                  onLanguageChange(next);
                }}
              >
                {LANGUAGES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="toggle-field">
              <span>Automatic memory extraction</span>
              <input
                type="checkbox"
                checked={settings.autoMemory}
                onChange={(event) => setSettings({ ...settings, autoMemory: event.target.checked })}
              />
            </label>
            <div className="vault-head">
              <h3>Memory Vault</h3>
              <Button
                variant="ghost"
                disabled={!memories.length}
                onClick={() => {
                  if (window.confirm("Clear all saved business memories? This cannot be undone."))
                    setMemories([]);
                }}
              >
                <Trash2 />
                Clear all
              </Button>
            </div>
            <div className="vault-list">
              {memories.length === 0 && <p className="vault-empty">No saved memories yet.</p>}
              {memories.map((memory) => (
                <div className="vault-entry field" key={memory.id}>
                  <input
                    aria-label="Business memory"
                    value={memory.content}
                    onChange={(event) =>
                      setMemories((old) =>
                        old.map((item) =>
                          item.id === memory.id
                            ? { ...item, content: event.target.value, updatedAt: Date.now() }
                            : item,
                        ),
                      )
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Delete memory"
                    aria-label="Delete memory"
                    onClick={() =>
                      setMemories((old) => old.filter((item) => item.id !== memory.id))
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
            <form
              className="vault-add field"
              onSubmit={(event) => {
                event.preventDefault();
                if (!vaultInput.trim()) return;
                setMemories((old) => [
                  ...old,
                  { id: crypto.randomUUID(), content: vaultInput.trim(), updatedAt: Date.now() },
                ]);
                setVaultInput("");
              }}
            >
              <input
                aria-label="New business memory"
                placeholder="Add a business fact…"
                value={vaultInput}
                onChange={(event) => setVaultInput(event.target.value)}
              />
              <Button
                size="icon"
                aria-label="Add memory"
                title="Add memory"
                disabled={!vaultInput.trim()}
              >
                <Plus />
              </Button>
            </form>
            <p className="modal-note">
              No memory-count limit. Saved on this browser, subject to its storage capacity. Tone
              and model preferences are included with every agent request.
            </p>
          </div>
          <Button variant="royal" onClick={() => setSettingsOpen(false)}>
            Done
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog open={limitOpen} onOpenChange={setLimitOpen}>
        <DialogContent>
          <DialogTitle>A considered conversation history</DialogTitle>
          <DialogDescription>10 threads max · Unlimited Cross-Chat Memory</DialogDescription>
          <p className="modal-note">
            Creating an eleventh thread removes the oldest conversation. Your Memory Vault remains
            separate and is not pruned with threads. There is no application limit on memory
            entries; your browser’s storage limit still applies.
          </p>
          <Button onClick={() => setLimitOpen(false)}>Understood</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
