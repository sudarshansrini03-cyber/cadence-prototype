import { useEffect, useRef, useState, type ChangeEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronsUpDown,
  Globe2,
  Info,
  Menu,
  Plus,
  Search,
  Settings2,
  Trash2,
  Upload,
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
  lakhs,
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
import { askAgent, type AgentAction } from "@/lib/cadence-agent";

const MODELS = [
  { id: "gpt-oss-20b", label: "Fast · gpt-oss-20b", subtitle: "Fast · Default" },
  { id: "gpt-oss-120b", label: "Deep · gpt-oss-120b", subtitle: "Reasoning" },
  { id: "qwen3.8-27b", label: "Vision · qwen3.8-27b", subtitle: "Screenshots & images" },
] as const;
const MODEL_LABEL: Record<string, string> = Object.fromEntries(
  MODELS.map((entry) => [entry.id, entry.label]),
);
const LANG_MAP: Record<string, Language> = {
  en: "English",
  kn: "ಕನ್ನಡ",
  ta: "தமிழ்",
  ml: "മലയാളം",
};
type Attachment = { name: string; dataUrl: string; thumbnail?: string };
const MAX_IMAGE_DATA_URL_LENGTH = 300 * 1024;

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The selected file could not be read."));
    reader.readAsDataURL(blob);
  });
}

async function canvasToDataUrl(canvas: HTMLCanvasElement, quality: number): Promise<string> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) =>
        result
          ? resolve(result)
          : reject(new Error("The selected image could not be compressed.")),
      "image/jpeg",
      quality,
    );
  });
  return readBlobAsDataUrl(blob);
}

async function compressImage(file: File): Promise<{ image: string; thumbnail: string }> {
  const image = new Image();
  const imageUrl = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("The selected image could not be decoded."));
      image.src = imageUrl;
    });

    let scale = Math.min(1, 1024 / image.naturalWidth, 1024 / image.naturalHeight);
    let quality = 0.8;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image compression is unavailable in this browser.");

    for (let attempt = 0; attempt < 20; attempt += 1) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const dataUrl = await canvasToDataUrl(canvas, quality);
      if (dataUrl.length < MAX_IMAGE_DATA_URL_LENGTH) {
        const thumbnailScale = Math.min(
          1,
          180 / image.naturalWidth,
          180 / image.naturalHeight,
        );
        canvas.width = Math.max(1, Math.round(image.naturalWidth * thumbnailScale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * thumbnailScale));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const thumbnail = await canvasToDataUrl(canvas, 0.65);
        return { image: dataUrl, thumbnail };
      }

      if (quality > 0.4) {
        quality = Math.max(0.4, quality - 0.1);
      } else {
        scale *= Math.max(
          0.1,
          Math.min(0.85, 0.9 * Math.sqrt(MAX_IMAGE_DATA_URL_LENGTH / dataUrl.length)),
        );
        quality = 0.8;
      }
    }

    throw new Error("The image could not be compressed below 300 KB.");
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPrompt: string;
  language: Language;
  onLanguageChange: (language: Language) => void;
  onSimulatePayment: () => void;
  onLogPayment: (value: number) => void;
  onNavigateRoom: (room: number) => void;
  onSwitchTheme: (theme: "light" | "dark") => void;
  appContext: Record<string, unknown>;
};
export function Concierge({
  open,
  onOpenChange,
  initialPrompt,
  language,
  onLanguageChange,
  onSimulatePayment,
  onLogPayment,
  onNavigateRoom,
  onSwitchTheme,
  appContext,
}: Props) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [settings, setSettings] = useState<IntelligenceSettings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [sidebar, setSidebar] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [input, setInput] = useState("");
  const [vaultInput, setVaultInput] = useState("");
  const [model, setModel] = useState<string>(MODEL_LABEL["gpt-oss-20b"]);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [googleOpen, setGoogleOpen] = useState(false);
  const [googleQuery, setGoogleQuery] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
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
    const storedThreads = threads.map((thread) => ({
      ...thread,
      messages: thread.messages.map((message) => {
        const storedMessage = { ...message };
        delete storedMessage.image;
        return storedMessage;
      }),
    }));
    let threadsToPersist = storedThreads;
    while (true) {
      try {
        localStorage.setItem("cadence-threads", JSON.stringify(threadsToPersist));
        localStorage.setItem("cadence-memory", JSON.stringify(memories));
        localStorage.setItem("cadence-settings", JSON.stringify(settings));
        setStorageError("");
        if (threadsToPersist.length < storedThreads.length) setThreads(threadsToPersist);
        break;
      } catch {
        if (!threadsToPersist.length) {
          setStorageError(
            "Browser storage is unavailable. Your latest changes have not been saved.",
          );
          break;
        }
        threadsToPersist = threadsToPersist.slice(0, -1);
      }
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
  async function readFile(file: File) {
    setUploadError("");
    try {
      const attachment = file.type.startsWith("image/")
        ? await compressImage(file)
        : { image: await readBlobAsDataUrl(file) };
      setAttachment({
        name: file.name,
        dataUrl: attachment.image,
        ...("thumbnail" in attachment ? { thumbnail: attachment.thumbnail } : {}),
      });
      if (file.type.startsWith("image/")) {
        setModel(MODEL_LABEL["qwen3.8-27b"]);
      }
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "The selected file could not be attached.",
      );
    }
  }
  function onPickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) readFile(file);
    event.target.value = "";
  }
  function searchGoogle() {
    const query = googleQuery.trim();
    if (query)
      window.open(
        `https://www.google.com/search?q=${encodeURIComponent(query)}`,
        "_blank",
        "noopener,noreferrer",
      );
  }
  function runActions(actions: AgentAction[]) {
    for (const action of actions) {
      const payload = (action.payload ?? {}) as Record<string, unknown>;
      switch (action.type) {
        case "navigate": {
          const room = String(payload.tab ?? "");
          const index = { pulse: 1, owner: 1, accountant: 2, callfirst: 2, shop: 3, shopwhatsapp: 3, matching: 4, automatch: 4 }[room.toLowerCase().replace(/[^a-z]/g, "")] as number | undefined;
          if (index) onNavigateRoom(index);
          break;
        }
        case "record_payment": {
          const amount = Number(payload.amount ?? 0);
          const method = String(payload.method ?? "cash");
          if (method === "upi") onSimulatePayment();
          if (amount > 0) onLogPayment(amount);
          break;
        }
        case "filter_aging":
          onNavigateRoom(1);
          break;
        case "draft_reminder": {
          const lang = LANG_MAP[String(payload.lang ?? "en")] ?? language;
          onLanguageChange(lang);
          onNavigateRoom(3);
          break;
        }
        case "upsert_invoice":
          onNavigateRoom(2);
          break;
        case "run_match":
          onNavigateRoom(4);
          break;
        case "switch_theme":
          if (payload.theme === "dark" || payload.theme === "light") onSwitchTheme(payload.theme);
          break;
        case "switch_language": {
          const lang = LANG_MAP[String(payload.lang ?? "")];
          if (lang) onLanguageChange(lang);
          break;
        }
        case "switch_model": {
          const id = String(payload.model ?? "");
          if (MODEL_LABEL[id]) setModel(MODEL_LABEL[id]);
          break;
        }
      }
    }
  }
  async function send(text = input) {
    const content = text.trim();
    if ((!content && !attachment) || !hydrated || pending) return;
    const thread: Thread = active ?? {
      id: crypto.randomUUID(),
      title: (content || attachment?.name || "New conversation").slice(0, 38),
      messages: [],
      createdAt: Date.now(),
    };
    const context = settings.autoMemory ? extractMemories(content, memories) : memories;
    if (settings.autoMemory) setMemories(context);
    const imageDataUrl = attachment?.dataUrl ?? null;
    const updated: Thread = {
      ...thread,
      title: thread.messages.length ? thread.title : (content || attachment?.name || "New conversation").slice(0, 38),
      messages: [
        ...thread.messages,
        {
          id: crypto.randomUUID(),
          role: "user",
          content: content || `Analyzed screenshot: ${attachment?.name}`,
          image: imageDataUrl ?? undefined,
          thumbnail: attachment?.thumbnail,
          hasImage: Boolean(attachment?.thumbnail),
        },
      ],
    };
    setThreads((old) =>
      old.some((item) => item.id === thread.id)
        ? old.map((item) => (item.id === thread.id ? updated : item))
        : addThread(old, updated),
    );
    setActiveId(thread.id);
    setInput("");
    setSidebar(false);
    setAttachment(null);
    setPending(true);
    setConnection("Connecting…");
    setSuggestedActions([]);
    let reply: string;
    try {
      const result = await askAgent({
        message: content,
        image: imageDataUrl,
        history: thread.messages.map(({ role, content: previousContent }) => ({
          role,
          content: previousContent,
        })),
        memory: context.map((memory) => memory.content),
        model: model.startsWith("Deep") ? "gpt-oss-120b" : model.startsWith("Vision") ? "qwen3.8-27b" : "gpt-oss-20b",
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
      setConnection(result.switchedModel ? `Switched to ${MODEL_LABEL[result.switchedModel] ?? result.switchedModel}` : "Agent connected");
      if (result.switchedModel && MODEL_LABEL[result.switchedModel]) setModel(MODEL_LABEL[result.switchedModel]);
      if (result.actions?.length) {
        runActions(result.actions);
        setSuggestedActions(result.actions.map((action) => action.type));
      }
    } catch {
      reply = `I could not reach the Cadence service just now. ${
        imageDataUrl
          ? "Your screenshot did not go through — please try again in a moment."
          : "Your message is saved in this thread; please try again in a moment."
      }`;
      setConnection("Connection failed");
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
                    <BookOpen />
                    Open Memory Vault
                  </DropdownMenuItem>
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
                <p>
                  {lakhs(appContext.outstanding as number ?? LEDGER.outstanding)} outstanding across
                  your shops · {lakhs(appContext.collectedToday as number ?? LEDGER.collected)}
                  collected today. Ask me who to call, or drop a receipt to record it.
                </p>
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
                    {(message.image || message.thumbnail) && (
                      <img
                        className="chat-image"
                        src={message.image || message.thumbnail}
                        alt="Attached screenshot"
                      />
                    )}
                    {message.hasImage && !message.image && !message.thumbnail && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
                        📷 Image attachment
                      </span>
                    )}
                    {message.role === "assistant" ? (
                      <div className="chat-markdown">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {message.content}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      message.content
                    )}
                  </div>
                ))}
                {pending && (
                  <p className="text-xs text-muted-foreground" role="status">
                    Cadence is considering your request…
                  </p>
                )}
                {suggestedActions.length > 0 && (
                  <p className="modal-note">
                    {suggestedActions.map((action) => action.replaceAll("_", " ")).join(" · ")}. Actions were applied to your live workspace.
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
            {uploadError && (
              <p className="storage-warning" role="alert">
                {uploadError}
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
                  placeholder={attachment ? `Ask about ${attachment.name}…` : "Ask Cadence..."}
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
                {attachment && (
                  <div className="attachment-preview">
                    <img src={attachment.dataUrl} alt={attachment.name} />
                    <span>{attachment.name}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Remove attachment"
                      aria-label="Remove attachment"
                      type="button"
                      onClick={() => setAttachment(null)}
                    >
                      <X />
                    </Button>
                  </div>
                )}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*,.pdf,.csv"
                  className="sr-only"
                  aria-hidden="true"
                  onChange={onPickFile}
                />
                {googleOpen && (
                  <div className="google-search">
                    <Search aria-hidden="true" />
                    <input
                      autoFocus
                      aria-label="Search Google"
                      placeholder="Search Google…"
                      value={googleQuery}
                      onChange={(event) => setGoogleQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          event.stopPropagation();
                          searchGoogle();
                        }
                        if (event.key === "Escape") {
                          event.stopPropagation();
                          setGoogleOpen(false);
                          setGoogleQuery("");
                        }
                      }}
                    />
                    <Button
                      variant="ghost"
                      title="Search Google"
                      aria-label="Search Google"
                      type="button"
                      onClick={searchGoogle}
                    >
                      Search
                      <ArrowUpRight />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Cancel search"
                      onClick={() => {
                        setGoogleOpen(false);
                        setGoogleQuery("");
                      }}
                    >
                      <X />
                    </Button>
                  </div>
                )}
                <div className="composer-controls">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Add files & more"
                        aria-label="Add files and more"
                        type="button"
                      >
                        <Plus />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem onSelect={() => fileInput.current?.click()}>
                        <Upload />
                        Upload files &amp; screenshots
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setGoogleOpen(true)}>
                        <Search />
                        Search Google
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
                      {MODELS.map((entry) => (
                        <DropdownMenuItem
                          key={entry.id}
                          onSelect={() => setModel(entry.label)}
                          data-active={model === entry.label}
                        >
                          <span className="flex flex-col">
                            <span>{entry.label}</span>
                            <span className="text-xs text-muted-foreground">{entry.subtitle}</span>
                          </span>
                        </DropdownMenuItem>
                      ))}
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
                {connection === "Connection failed"
                  ? "Cadence could not be reached. Your message is saved — try again shortly."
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
