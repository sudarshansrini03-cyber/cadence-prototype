import { useEffect, useRef, useState, type ChangeEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronsUpDown,
  Globe2,
  Info,
  Menu,
  PanelLeftClose,
  Plus,
  Pencil,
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
  THREAD_LIMIT,
  type IntelligenceSettings,
  type Language,
  type Memory,
  type Thread,
} from "@/lib/cadence";
import { supabase } from "@/lib/supabase";
import { Emblem } from "./emblem";
import { askAgent, type AgentAction } from "@/lib/cadence-agent";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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
type Attachment = {
  id: string;
  fileId: string;
  name: string;
  sourceFile: File;
  pageNumber?: number;
  dataUrl: string;
  thumbnail: string;
};
type ImageCompression = { maxDimension: number; quality: number };
const MAX_IMAGE_DATA_URL_LENGTH = 300 * 1024;
const MAX_SAVED_THREADS = THREAD_LIMIT;

function safeThread(thread: Thread): Thread {
  return {
    ...thread,
    messages: thread.messages.map((message) => {
      const storedMessage = { ...message };
      if (!storedMessage.thumbnails?.length && storedMessage.thumbnail) {
        storedMessage.thumbnails = [storedMessage.thumbnail];
      }
      delete storedMessage.image;
      delete storedMessage.images;
      delete storedMessage.thumbnail;
      return storedMessage;
    }),
  };
}

function threadSignature(thread: Thread): string {
  const { id, title, messages } = safeThread(thread);
  return JSON.stringify({ id, title, messages });
}

function timestamp(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function parseRemoteThread(row: unknown): Thread | null {
  if (typeof row !== "object" || row === null) return null;
  const value = row as Record<string, unknown>;
  const updatedAt = timestamp(value.updated_at);
  const candidate: unknown = {
    id: value.id,
    title: value.title,
    messages: value.messages,
    createdAt: updatedAt,
    updatedAt,
  };
  const candidates = [candidate];
  if (!isThreads(candidates)) return null;
  return safeThread(candidates[0]);
}

function parseRemoteMemory(row: unknown): Memory | null {
  if (typeof row !== "object" || row === null) return null;
  const value = row as Record<string, unknown>;
  const candidate: unknown = {
    id: value.id,
    content: value.content,
    updatedAt: timestamp(value.updated_at),
  };
  const candidates = [candidate];
  if (!isMemories(candidates)) return null;
  return candidates[0];
}

function mergeThreads(local: Thread[], remote: Thread[]): Thread[] {
  const merged = new Map<string, Thread>();
  for (const thread of [...local, ...remote]) {
    const current = merged.get(thread.id);
    const threadTime = thread.updatedAt ?? thread.createdAt;
    const currentTime = current ? current.updatedAt ?? current.createdAt : -1;
    if (!current || threadTime >= currentTime) merged.set(thread.id, thread);
  }
  return [...merged.values()]
    .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))
    .slice(0, MAX_SAVED_THREADS);
}

function mergeMemories(local: Memory[], remote: Memory[]): Memory[] {
  const merged = new Map<string, Memory>();
  for (const memory of [...local, ...remote]) {
    const current = merged.get(memory.id);
    if (!current || memory.updatedAt >= current.updatedAt) merged.set(memory.id, memory);
  }
  return [...merged.values()];
}

function imageCompressionForCount(count: number): ImageCompression {
  if (count <= 1) return { maxDimension: 896, quality: 0.78 };
  if (count <= 3) return { maxDimension: 576, quality: 0.72 };
  return { maxDimension: 448, quality: 0.68 };
}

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

async function compressImage(
  file: File,
  { maxDimension, quality: initialQuality }: ImageCompression,
): Promise<{ image: string; thumbnail: string }> {
  const image = new Image();
  const imageUrl = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("The selected image could not be decoded."));
      image.src = imageUrl;
    });

    let scale = Math.min(1, maxDimension / image.naturalWidth, maxDimension / image.naturalHeight);
    let quality = initialQuality;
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
        quality = initialQuality;
      }
    }

    throw new Error("The image could not be compressed below 300 KB.");
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

async function renderPdf(
  file: File,
  fileId: string,
  compression: ImageCompression,
  selectedPages = Array.from({ length: 5 }, (_, index) => index + 1),
): Promise<Attachment[]> {
  const pdf = await getDocument({ data: await file.arrayBuffer() }).promise;
  const attachments: Attachment[] = [];
  try {
    for (const pageNumber of selectedPages.filter((number) => number <= pdf.numPages)) {
      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale =
        compression.maxDimension / Math.max(baseViewport.width, baseViewport.height);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("PDF rendering is unavailable in this browser.");
      await page.render({ canvasContext: context, viewport }).promise;
      const dataUrl = await canvasToDataUrl(canvas, compression.quality);

      const thumbnailScale = Math.min(1, 180 / Math.max(canvas.width, canvas.height));
      const thumbnailCanvas = document.createElement("canvas");
      thumbnailCanvas.width = Math.max(1, Math.round(canvas.width * thumbnailScale));
      thumbnailCanvas.height = Math.max(1, Math.round(canvas.height * thumbnailScale));
      const thumbnailContext = thumbnailCanvas.getContext("2d");
      if (!thumbnailContext) throw new Error("PDF preview is unavailable in this browser.");
      thumbnailContext.drawImage(
        canvas,
        0,
        0,
        thumbnailCanvas.width,
        thumbnailCanvas.height,
      );
      const thumbnail = await canvasToDataUrl(thumbnailCanvas, 0.65);
      attachments.push({
        id: crypto.randomUUID(),
        fileId,
        name: `${file.name} · page ${pageNumber}`,
        sourceFile: file,
        pageNumber,
        dataUrl,
        thumbnail,
      });
      canvas.width = 0;
      canvas.height = 0;
      thumbnailCanvas.width = 0;
      thumbnailCanvas.height = 0;
    }
  } finally {
    await pdf.destroy();
  }
  return attachments;
}

async function getAttachmentCount(file: File): Promise<number> {
  if (file.type.startsWith("image/")) return 1;
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    throw new Error("Choose an image or PDF file.");
  }
  const pdf = await getDocument({ data: await file.arrayBuffer() }).promise;
  try {
    return Math.min(pdf.numPages, 5);
  } finally {
    await pdf.destroy();
  }
}

async function reprocessAttachments(
  attachments: Attachment[],
  compression: ImageCompression,
): Promise<Attachment[]> {
  const groups = new Map<string, Attachment[]>();
  for (const attachment of attachments) {
    groups.set(attachment.fileId, [...(groups.get(attachment.fileId) ?? []), attachment]);
  }
  const reprocessed: Attachment[] = [];
  for (const group of groups.values()) {
    const first = group[0];
    if (first.pageNumber !== undefined) {
      const pages = await renderPdf(
        first.sourceFile,
        first.fileId,
        compression,
        group.map((attachment) => attachment.pageNumber ?? 1),
      );
      reprocessed.push(
        ...pages.map((page) => ({
          ...page,
          id: group.find((attachment) => attachment.pageNumber === page.pageNumber)?.id ?? page.id,
        })),
      );
    } else {
      const { image, thumbnail } = await compressImage(first.sourceFile, compression);
      reprocessed.push({ ...first, dataUrl: image, thumbnail });
    }
  }
  return reprocessed;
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
  const [syncError, setSyncError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [sidebar, setSidebar] = useState(false);
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [hoveredThreadId, setHoveredThreadId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [memoryVaultOpen, setMemoryVaultOpen] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [input, setInput] = useState("");
  const [vaultInput, setVaultInput] = useState("");
  const [model, setModel] = useState<string>(MODEL_LABEL["gpt-oss-20b"]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [googleOpen, setGoogleOpen] = useState(false);
  const [googleQuery, setGoogleQuery] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const [hello, setHello] = useState("Where should we start?");
  const [pending, setPending] = useState(false);
  const [connection, setConnection] = useState("Ready when you are");
  const [suggestedActions, setSuggestedActions] = useState<string[]>([]);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const cancelRenameOnBlur = useRef(false);
  const syncedThreadIds = useRef(new Set<string>());
  const threadSignatures = useRef(new Map<string, string>());
  const syncedMemoryIds = useRef(new Set<string>());
  const memorySignatures = useRef(new Map<string, string>());
  const syncQueue = useRef(Promise.resolve());
  const loadError = useRef(false);
  const active = threads.find((thread) => thread.id === activeId);

  useEffect(() => {
    let cancelled = false;
    const storedThreads = readStored("cadence-threads", [], isThreads);
    const storedMemories = readStored("cadence-memory", [], isMemories);
    setSettings(readStored("cadence-settings", DEFAULT_SETTINGS, isSettings));
    setHello(greeting(new Date().getHours()));
    const timer = window.setInterval(() => setHello(greeting(new Date().getHours())), 60000);
    async function hydrate() {
      try {
        const [threadResult, memoryResult] = await Promise.all([
          supabase.from("cadence_threads").select("id, title, messages, updated_at")
            .order("updated_at", { ascending: false }).limit(MAX_SAVED_THREADS),
          supabase.from("cadence_memories").select("id, content, updated_at")
            .order("updated_at", { ascending: false }),
        ]);
        if (cancelled) return;
        const remoteThreads = (threadResult.data ?? [])
          .map(parseRemoteThread).filter((thread): thread is Thread => thread !== null);
        const remoteMemories = (memoryResult.data ?? [])
          .map(parseRemoteMemory).filter((memory): memory is Memory => memory !== null);
        syncedThreadIds.current = new Set(remoteThreads.map((thread) => thread.id));
        threadSignatures.current = new Map(
          remoteThreads.map((thread) => [thread.id, threadSignature(thread)]),
        );
        syncedMemoryIds.current = new Set(remoteMemories.map((memory) => memory.id));
        memorySignatures.current = new Map(
          remoteMemories.map((memory) => [
            memory.id,
            JSON.stringify({ id: memory.id, content: memory.content }),
          ]),
        );
        setThreads(mergeThreads(storedThreads, remoteThreads));
        setMemories(mergeMemories(storedMemories, remoteMemories));
        const errors = [threadResult.error?.message, memoryResult.error?.message].filter(Boolean);
        loadError.current = errors.length > 0;
        setSyncError(errors.length ? `Supabase load failed: ${errors.join("; ")}` : "");
      } catch (error) {
        if (!cancelled) {
          loadError.current = true;
          setThreads(storedThreads.slice(0, MAX_SAVED_THREADS));
          setMemories(storedMemories);
          setSyncError(
            `Supabase load failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      } finally {
        if (!cancelled) setHydrated(true);
      }
    }
    void hydrate();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    const storedThreads = threads.map(safeThread);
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
    if (!hydrated) return;
    const currentThreads = threads.map(safeThread);
    const currentMemories = memories;
    const task = syncQueue.current.then(async () => {
      const errors: string[] = [];
      try {
        const currentThreadIds = new Set(currentThreads.map((thread) => thread.id));
        for (const id of syncedThreadIds.current) {
          if (currentThreadIds.has(id)) continue;
          const { error } = await supabase.from("cadence_threads").delete().eq("id", id);
          if (error) throw new Error(`Could not delete conversation: ${error.message}`);
          syncedThreadIds.current.delete(id);
          threadSignatures.current.delete(id);
        }
        for (const thread of currentThreads) {
          const signature = threadSignature(thread);
          if (threadSignatures.current.get(thread.id) === signature) continue;
          const { error } = await supabase.from("cadence_threads").upsert({
            id: thread.id,
            title: thread.title,
            messages: thread.messages,
            updated_at: new Date(thread.updatedAt ?? Date.now()).toISOString(),
          });
          if (error) throw new Error(`Could not save conversation: ${error.message}`);
          syncedThreadIds.current.add(thread.id);
          threadSignatures.current.set(thread.id, signature);
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }

      try {
        const currentMemoryIds = new Set(currentMemories.map((memory) => memory.id));
        for (const id of syncedMemoryIds.current) {
          if (currentMemoryIds.has(id)) continue;
          const { error } = await supabase.from("cadence_memories").delete().eq("id", id);
          if (error) throw new Error(`Could not delete memory: ${error.message}`);
          syncedMemoryIds.current.delete(id);
          memorySignatures.current.delete(id);
        }
        for (const memory of currentMemories) {
          const signature = JSON.stringify({ id: memory.id, content: memory.content });
          if (memorySignatures.current.get(memory.id) === signature) continue;
          const { error } = await supabase.from("cadence_memories").upsert({
            id: memory.id,
            content: memory.content,
            updated_at: new Date(memory.updatedAt).toISOString(),
          });
          if (error) throw new Error(`Could not save memory: ${error.message}`);
          syncedMemoryIds.current.add(memory.id);
          memorySignatures.current.set(memory.id, signature);
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }

      if (errors.length) throw new Error(errors.join("; "));
      if (!loadError.current) setSyncError("");
    });
    syncQueue.current = task.catch((error: unknown) => {
      setSyncError(
        `Supabase sync failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }, [threads, memories, hydrated]);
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
      updatedAt: Date.now(),
    };
    setThreads((old) => addThread(old, thread));
    setActiveId(thread.id);
    setInput("");
    setAttachments([]);
    if (window.innerWidth < 640) setSidebar(false);
  }
  function startRename(thread: Thread) {
    cancelRenameOnBlur.current = false;
    setRenamingThreadId(thread.id);
    setRenameDraft(thread.title);
  }
  function saveRename(threadId: string) {
    const title = renameDraft.trim();
    if (title) {
      setThreads((old) =>
        old.map((thread) =>
          thread.id === threadId ? { ...thread, title, updatedAt: Date.now() } : thread,
        ),
      );
    }
    setRenamingThreadId(null);
  }
  function cancelRename() {
    cancelRenameOnBlur.current = true;
    setRenamingThreadId(null);
  }
  async function readFile(
    file: File,
    fileId: string,
    compression: ImageCompression,
  ): Promise<Attachment[]> {
    if (file.type.startsWith("image/")) {
      const { image, thumbnail } = await compressImage(file, compression);
      return [{
        id: crypto.randomUUID(),
        fileId,
        name: file.name,
        sourceFile: file,
        dataUrl: image,
        thumbnail,
      }];
    }
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      return renderPdf(file, fileId, compression);
    }
    throw new Error("Choose an image or PDF file.");
  }
  async function onPickFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    setUploadError("");
    const existingFileIds = new Set(attachments.map((attachment) => attachment.fileId));
    const remaining = Math.max(0, 5 - existingFileIds.size);
    const acceptedFiles = files.slice(0, remaining);
    const errors: string[] = [];
    if (files.length > acceptedFiles.length) {
      errors.push("A message can include up to 5 files.");
    }
    if (!acceptedFiles.length) {
      setUploadError(errors.join(" "));
      return;
    }

    const preparedFiles: Array<{ file: File; fileId: string; count: number }> = [];
    for (const file of acceptedFiles) {
      try {
        preparedFiles.push({
          file,
          fileId: crypto.randomUUID(),
          count: await getAttachmentCount(file),
        });
      } catch (error) {
        errors.push(
          `${file.name}: ${
            error instanceof Error ? error.message : "The selected file could not be attached."
          }`,
        );
      }
    }
    const compression = imageCompressionForCount(
      attachments.length + preparedFiles.reduce((count, item) => count + item.count, 0),
    );
    let resizedExisting: Attachment[];
    try {
      resizedExisting = await reprocessAttachments(attachments, compression);
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "The existing attachments could not be resized.",
      );
      return;
    }
    const loadedAttachments: Attachment[] = [];
    for (const { file, fileId } of preparedFiles) {
      try {
        loadedAttachments.push(...(await readFile(file, fileId, compression)));
      } catch (error) {
        errors.push(
          `${file.name}: ${
            error instanceof Error ? error.message : "The selected file could not be attached."
          }`,
        );
      }
    }
    if (loadedAttachments.length) {
      setAttachments([...resizedExisting, ...loadedAttachments]);
      setModel(MODEL_LABEL["qwen3.8-27b"]);
    } else if (resizedExisting.length !== attachments.length) {
      setAttachments(resizedExisting);
    }
    setUploadError(errors.join(" "));
  }
  async function removeAttachment(id: string) {
    const remaining = attachments.filter((attachment) => attachment.id !== id);
    try {
      setAttachments(
        await reprocessAttachments(remaining, imageCompressionForCount(remaining.length)),
      );
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "The remaining attachments could not be resized.",
      );
    }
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
    if ((!content && !attachments.length) || !hydrated || pending) return;
    const attachmentNames = [...new Set(attachments.map((attachment) => attachment.name))];
    const thread: Thread = active ?? {
      id: crypto.randomUUID(),
      title: (content || attachmentNames[0] || "New conversation").slice(0, 38),
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const context = settings.autoMemory ? extractMemories(content, memories) : memories;
    if (settings.autoMemory) setMemories(context);
    const imageDataUrls = attachments.map((attachment) => attachment.dataUrl);
    const recentHistory = thread.messages.slice(-8);
    const mostRecentMedia = [...recentHistory]
      .reverse()
      .find((message) => message.images?.length || message.image);
    const updated: Thread = {
      ...thread,
      updatedAt: Date.now(),
      title: thread.messages.length
        ? thread.title
        : (content || attachmentNames[0] || "New conversation").slice(0, 38),
      messages: [
        ...thread.messages,
        {
          id: crypto.randomUUID(),
          role: "user",
          content: content || `Analyzed attachment: ${attachmentNames.join(", ")}`,
          images: imageDataUrls,
          thumbnails: attachments.map((attachment) => attachment.thumbnail),
          hasImage: Boolean(attachments.length),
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
    setAttachments([]);
    setPending(true);
    setConnection("Connecting…");
    setSuggestedActions([]);
    let reply: string;
    try {
      const result = await askAgent({
        message: content,
        images: imageDataUrls,
        history: recentHistory.map((message) => ({
          role: message.role,
          content: message.content,
          ...(imageDataUrls.length === 0 && message === mostRecentMedia
            ? message.images?.length
              ? { images: message.images }
              : message.image
                ? { image: message.image }
                : {}
            : {}),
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
        imageDataUrls.length
          ? "Your image or PDF pages did not go through — please try again in a moment."
          : "Your message is saved in this thread; please try again in a moment."
      }`;
      setConnection("Connection failed");
    }
    setThreads((old) =>
      old.map((item) =>
        item.id === thread.id
          ? {
              ...item,
              updatedAt: Date.now(),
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
        <DialogContent
          variant="workspace"
          className="[&>button:last-child]:hidden"
          aria-describedby="concierge-description"
        >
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
                  className="ml-auto h-8 w-8 rounded-md border border-border/60 bg-card/60"
                  title="Close sidebar"
                  aria-label="Close sidebar"
                  onClick={() => setSidebar(false)}
                >
                  <PanelLeftClose style={{ width: 16, height: 16 }} />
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
                  <div
                    className="thread-row group relative"
                    data-active={activeId === thread.id}
                    key={thread.id}
                    onMouseEnter={() => setHoveredThreadId(thread.id)}
                    onMouseLeave={() => setHoveredThreadId(null)}
                  >
                    {renamingThreadId === thread.id ? (
                      <input
                        autoFocus
                        aria-label={`Rename ${thread.title}`}
                        className="h-7 min-w-0 flex-1 rounded border border-border bg-background px-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        value={renameDraft}
                        onChange={(event) => setRenameDraft(event.target.value)}
                        onBlur={() => {
                          if (cancelRenameOnBlur.current) {
                            cancelRenameOnBlur.current = false;
                            return;
                          }
                          saveRename(thread.id);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            saveRename(thread.id);
                          } else if (event.key === "Escape") {
                            event.preventDefault();
                            cancelRename();
                          }
                        }}
                      />
                    ) : (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setActiveId(thread.id);
                          if (window.innerWidth < 640) setSidebar(false);
                        }}
                        onDoubleClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          startRename(thread);
                        }}
                      >
                        <span>{thread.title.trim() || "New conversation"}</span>
                      </Button>
                    )}
                    <div
                      className={`absolute right-0 top-0 flex opacity-0 pointer-events-none transition-opacity group-hover:opacity-100 group-hover:pointer-events-auto ${
                        hoveredThreadId === thread.id || renamingThreadId === thread.id
                          ? "opacity-100 pointer-events-auto"
                          : ""
                      }`}
                    >
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-[26px] w-[26px] shrink-0"
                        title={`Rename ${thread.title}`}
                        aria-label={`Rename ${thread.title}`}
                        disabled={pending || renamingThreadId === thread.id}
                        onClick={() => startRename(thread)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={pending}
                        size="icon"
                        className="h-[26px] w-[26px] shrink-0"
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
                  <DropdownMenuItem onSelect={() => setMemoryVaultOpen(true)}>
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
              <Button
                variant="ghost"
                size="icon"
                title="Close Ask Cadence"
                aria-label="Close Ask Cadence"
                onClick={() => onOpenChange(false)}
              >
                <ChevronDown />
              </Button>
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
                    {(message.thumbnails?.length || message.thumbnail || message.image) && (
                      <div className="mb-2 grid max-w-full grid-cols-2 gap-2 sm:grid-cols-3">
                        {(message.thumbnails?.length
                          ? message.thumbnails
                          : [message.thumbnail || message.image!]
                        ).map((thumbnail, index) => (
                          <img
                            className="chat-image"
                            style={{
                              width: "100%",
                              maxWidth: "100%",
                              maxHeight: "180px",
                              marginBottom: 0,
                            }}
                            src={thumbnail}
                            alt={`Attached image ${index + 1}`}
                            key={`${message.id}-image-${index}`}
                          />
                        ))}
                      </div>
                    )}
                    {message.hasImage &&
                      !message.image &&
                      !message.images?.length &&
                      !message.thumbnail &&
                      !message.thumbnails?.length && (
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
            {syncError && (
              <p className="storage-warning" role="alert">
                {syncError}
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
                {attachments.length > 0 && (
                  <div className="mb-3 flex max-w-full gap-2 overflow-x-auto pb-1">
                    {attachments.map((attachment) => (
                      <div className="relative h-16 w-16 shrink-0" key={attachment.id}>
                        <img
                          className="h-full w-full rounded-md border object-cover"
                          src={attachment.thumbnail}
                          alt={attachment.name}
                          title={attachment.name}
                        />
                        <Button
                          className="absolute -right-1 -top-1 h-6 w-6 rounded-full"
                          variant="ghost"
                          size="icon"
                          title={`Remove ${attachment.name}`}
                          aria-label={`Remove ${attachment.name}`}
                          type="button"
                          onClick={() => removeAttachment(attachment.id)}
                        >
                          <X />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <textarea
                  aria-label="Ask Cadence"
                  placeholder={
                    attachments.length
                      ? `Ask about ${attachments.length} attachment${attachments.length === 1 ? "" : "s"}…`
                      : "Ask Cadence..."
                  }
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
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*,application/pdf"
                  multiple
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
                    disabled={(!input.trim() && !attachments.length) || !hydrated || pending}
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
            <Button
              variant="ghost"
              className="justify-start text-destructive"
              onClick={() => {
                if (
                  window.confirm(
                    "Clear all saved conversations? This cannot be undone.",
                  )
                ) {
                  setThreads([]);
                  setActiveId(null);
                  setSettingsOpen(false);
                }
              }}
            >
              <Trash2 />
              Reset / Clear Saved Threads
            </Button>
          </div>
          <Button variant="royal" onClick={() => setSettingsOpen(false)}>
            Done
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog open={memoryVaultOpen} onOpenChange={setMemoryVaultOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto">
          <DialogTitle>Memory Vault</DialogTitle>
          <DialogDescription>Saved business facts and preferences.</DialogDescription>
          <div className="vault-head">
            <h3>Saved facts</h3>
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
            Synced with Supabase and saved on this browser.
          </p>
          <Button variant="royal" onClick={() => setMemoryVaultOpen(false)}>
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
