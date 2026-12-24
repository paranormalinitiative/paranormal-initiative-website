import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent as ReactClipboardEvent, CSSProperties, DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Archive, Bold, BookOpen, ChevronDown, ChevronRight, Clock3, Download, Eraser, FileArchive, FileText, FolderOpen, FolderPlus, GripVertical, Heading2, Highlighter, ImagePlus, Italic, Link2, List, ListChecks, ListOrdered, Maximize2, Minimize2, MoreHorizontal, Paperclip, Palette, PanelLeftClose, PanelLeftOpen, Quote, Redo2, RotateCcw, Save, Search, SeparatorHorizontal, Star, Strikethrough, Table2, Trash2, Underline, Undo2, X } from "lucide-react";
import { downloadPodcastProject } from "./projectExport";
import { chooseProjectFolder, loadProjectFolder, supportsLocalProjectFolders, syncProjectToLocalFolder, type LocalProjectFolderRecord } from "./projectFolderSync";

type NoteStatus = "active" | "archived" | "trash";
type NotesCollection = { id: string; parentId: string | null; name: string; collectionType: string; createdAt: string; updatedAt: string };
type NoteAttachment = { id: string; noteId: string; fileName: string; contentType: string; size: number; uploadedAt: string; url: string };
type NoteRecord = {
  id: string;
  collectionId: string | null;
  trashCollectionId: string | null;
  title: string;
  titleMode: "automatic" | "manual";
  bodyHtml: string;
  bodyText: string;
  status: NoteStatus;
  favorite: boolean;
  pinned: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  attachments: NoteAttachment[];
};
type NoteRevision = { id: string; version: number; title: string; bodyHtml: string; bodyText: string; createdAt: string };
type SaveState = "idle" | "saving" | "saved" | "error";

const NOTE_DRAFT_KEY = "studioflow.notes.draft.v1";
const NOTE_RESTORE_FALLBACK_NOTICE = "Note restored to All Notes because its original folder no longer exists.";
const NOTE_LAYOUT_KEY = "studioflow.notes.layout.v1";
const NOTE_COLLECTION_SELECTION_KEY = "studioflow.notes.collection-selection.v1";
const NOTE_EXPANDED_COLLECTIONS_KEY = "studioflow.notes.expanded-collections.v1";

type NotesLayout = { organizationCollapsed: boolean; libraryWidth: number };
type TableAction = "insert" | "add-row" | "add-column" | "delete-row" | "delete-column" | "delete-table";

function readNotesLayout(): NotesLayout {
  if (typeof window === "undefined") return { organizationCollapsed: false, libraryWidth: 320 };
  try {
    const saved = JSON.parse(window.localStorage.getItem(NOTE_LAYOUT_KEY) || "null") as Partial<NotesLayout> | null;
    return {
      organizationCollapsed: saved?.organizationCollapsed === true,
      libraryWidth: Math.min(520, Math.max(250, Number(saved?.libraryWidth) || 320)),
    };
  } catch {
    return { organizationCollapsed: false, libraryWidth: 320 };
  }
}

function readSelectedCollection(): string {
  if (typeof window === "undefined") return "all";
  try { return window.localStorage.getItem(NOTE_COLLECTION_SELECTION_KEY) || "all"; } catch { return "all"; }
}

function readExpandedCollections(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const saved = JSON.parse(window.localStorage.getItem(NOTE_EXPANDED_COLLECTIONS_KEY) || "[]");
    return new Set(Array.isArray(saved) ? saved.filter((value): value is string => typeof value === "string") : []);
  } catch { return new Set(); }
}

function sanitizeHtml(html: string): string {
  if (typeof window === "undefined") return html;
  const documentCopy = new DOMParser().parseFromString(html, "text/html");
  documentCopy.querySelectorAll("script,style,iframe,object,embed,form,textarea,select,button,meta,link").forEach((node) => node.remove());
  documentCopy.querySelectorAll("*").forEach((element) => {
    [...element.attributes].forEach((attribute) => {
      if (attribute.name.toLowerCase().startsWith("on")) element.removeAttribute(attribute.name);
      if ((attribute.name === "href" || attribute.name === "src") && !/^(?:https?:\/\/|\/api\/notes\/attachments\/)/i.test(attribute.value.trim())) element.setAttribute(attribute.name, "#");
    });
  });
  return documentCopy.body.innerHTML;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] || character);
}

function noteText(html: string): string {
  if (typeof window === "undefined") return html.replace(/<[^>]+>/g, " ").trim();
  const node = document.createElement("div");
  node.innerHTML = sanitizeHtml(html);
  return (node.textContent || "").replace(/\s+/g, " ").trim();
}

function automaticTitleFromHtml(html: string): string {
  if (typeof window === "undefined") return "New Note";
  const node = document.createElement("div");
  node.innerHTML = sanitizeHtml(html).replace(/<br\s*\/?>(?=.)/gi, "\n").replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, "\n");
  const text = (node.innerText || node.textContent || "").replace(/\u00a0/g, " ");
  const firstLine = text.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).find(Boolean) || "";
  return firstLine.slice(0, 80).trim() || "New Note";
}

function focusRichEditor(editor: HTMLDivElement, position: "start" | "end"): void {
  editor.focus({ preventScroll: true });
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(position === "start");
  selection.removeAllRanges();
  selection.addRange(range);
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "" : date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

async function notesRequest<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const response = await fetch(input, { credentials: "same-origin", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || `Notes request failed (${response.status})`), { code: data.code, payload: data });
  return data as T;
}

function useNotesData() {
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [collections, setCollections] = useState<NotesCollection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await notesRequest<{ notes: NoteRecord[]; collections: NotesCollection[] }>("/api/notes?status=all");
      setNotes(data.notes || []);
      setCollections(data.collections || []);
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Notes could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  return { notes, setNotes, collections, setCollections, loading, error, refresh };
}

function ToolbarButton({ icon, label, shortcut, active, onClick, onMouseDown }: { icon: ReactNode; label: string; shortcut?: string; active?: boolean; onClick: () => void; onMouseDown?: (event: ReactMouseEvent<HTMLButtonElement>) => void }) {
  return <button className={`notes-toolbar-button ${active ? "active" : ""}`} type="button" aria-label={shortcut ? `${label} (${shortcut})` : label} aria-pressed={active || undefined} title={shortcut ? `${label} (${shortcut})` : label} onMouseDown={onMouseDown || ((event) => event.preventDefault())} onClick={onClick}>{icon}</button>;
}

function ToolbarMenu({ label, icon, open, onToggle, children }: { label: string; icon: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return <div className="notes-toolbar-menu-wrap"><button className={`notes-toolbar-menu-button ${open ? "active" : ""}`} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} title={label} onMouseDown={(event) => event.preventDefault()} onClick={onToggle}>{icon}<ChevronDown size={12} aria-hidden="true" /></button>{open && <div className="notes-toolbar-menu" role="menu" aria-label={label}>{children}</div>}</div>;
}

function NotesToolbar({ onCommand, onLink, onResearchReference, onTableAction, onFind, onUploadImages, onUploadAttachments, activeFormats, blockFormat, alignment }: { onCommand: (command: string, value?: string) => void; onLink: () => void; onResearchReference: () => void; onTableAction: (action: TableAction) => void; onFind: () => void; onUploadImages: (files: FileList) => void; onUploadAttachments: (files: FileList) => void; activeFormats: Record<string, boolean>; blockFormat: string; alignment: string }) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const toggleMenu = (menu: string) => setOpenMenu((current) => current === menu ? null : menu);
  const menuItem = (label: string, onClick: () => void) => <button type="button" role="menuitem" onMouseDown={(event) => event.preventDefault()} onClick={() => { onClick(); setOpenMenu(null); }}>{label}</button>;
  return <div className="notes-editor-toolbar" role="toolbar" aria-label="Rich text formatting">
    <div className="notes-toolbar-group" aria-label="History">
      <ToolbarButton icon={<Undo2 size={16} />} label="Undo" shortcut="Ctrl+Z" onClick={() => onCommand("undo")} />
      <ToolbarButton icon={<Redo2 size={16} />} label="Redo" shortcut="Ctrl+Y" onClick={() => onCommand("redo")} />
    </div>
    <span className="notes-toolbar-separator" aria-hidden="true" />
    <div className="notes-toolbar-group" aria-label="Text formatting">
      <ToolbarButton icon={<Bold size={16} />} label="Bold" shortcut="Ctrl+B" active={activeFormats.bold} onClick={() => onCommand("bold")} />
      <ToolbarButton icon={<Italic size={16} />} label="Italic" shortcut="Ctrl+I" active={activeFormats.italic} onClick={() => onCommand("italic")} />
      <ToolbarButton icon={<Underline size={16} />} label="Underline" shortcut="Ctrl+U" active={activeFormats.underline} onClick={() => onCommand("underline")} />
      <ToolbarButton icon={<Strikethrough size={16} />} label="Strikethrough" active={activeFormats.strikeThrough} onClick={() => onCommand("strikeThrough")} />
    </div>
    <span className="notes-toolbar-separator" aria-hidden="true" />
    <div className="notes-toolbar-group" aria-label="Structure">
      <ToolbarMenu label="Heading style" icon={<Heading2 size={16} />} open={openMenu === "heading"} onToggle={() => toggleMenu("heading")}>{menuItem("Normal text", () => onCommand("formatBlock", "p"))}{menuItem("Heading 1", () => onCommand("formatBlock", "h1"))}{menuItem("Heading 2", () => onCommand("formatBlock", "h2"))}{menuItem("Heading 3", () => onCommand("formatBlock", "h3"))}</ToolbarMenu>
      <ToolbarButton icon={<List size={16} />} label="Bulleted list" active={activeFormats.insertUnorderedList} onClick={() => onCommand("insertUnorderedList")} />
      <ToolbarButton icon={<ListOrdered size={16} />} label="Numbered list" active={activeFormats.insertOrderedList} onClick={() => onCommand("insertOrderedList")} />
      <ToolbarButton icon={<ListChecks size={16} />} label="Checklist" active={activeFormats.checklist} onClick={() => onCommand("insertChecklist")} />
    </div>
    <span className="notes-toolbar-separator" aria-hidden="true" />
    <div className="notes-toolbar-group" aria-label="Paragraph">
      <ToolbarMenu label="Alignment" icon={alignment === "justifyCenter" ? <AlignCenter size={16} /> : alignment === "justifyRight" ? <AlignRight size={16} /> : alignment === "justifyFull" ? <AlignJustify size={16} /> : <AlignLeft size={16} />} open={openMenu === "alignment"} onToggle={() => toggleMenu("alignment")}>{menuItem("Align left", () => onCommand("justifyLeft"))}{menuItem("Center", () => onCommand("justifyCenter"))}{menuItem("Align right", () => onCommand("justifyRight"))}{menuItem("Justify", () => onCommand("justifyFull"))}</ToolbarMenu>
      <ToolbarButton icon={<Quote size={16} />} label="Block quote" active={activeFormats.blockquote} onClick={() => onCommand("formatBlock", "blockquote")} />
      <ToolbarButton icon={<SeparatorHorizontal size={16} />} label="Horizontal divider" onClick={() => onCommand("insertHorizontalRule")} />
    </div>
    <span className="notes-toolbar-separator" aria-hidden="true" />
    <div className="notes-toolbar-group" aria-label="Insert">
      <ToolbarButton icon={<Link2 size={16} />} label="Insert link" onClick={onLink} />
      <ToolbarButton icon={<BookOpen size={16} />} label="Insert research reference" onClick={onResearchReference} />
      <ToolbarMenu label="Table" icon={<Table2 size={16} />} open={openMenu === "table"} onToggle={() => toggleMenu("table")}>{menuItem("Insert table", () => onTableAction("insert"))}{menuItem("Add row", () => onTableAction("add-row"))}{menuItem("Add column", () => onTableAction("add-column"))}{menuItem("Delete row", () => onTableAction("delete-row"))}{menuItem("Delete column", () => onTableAction("delete-column"))}{menuItem("Delete table", () => onTableAction("delete-table"))}</ToolbarMenu>
      <ToolbarButton icon={<ImagePlus size={16} />} label="Insert photograph" onClick={() => imageInputRef.current?.click()} />
      <input ref={imageInputRef} className="notes-hidden-file-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={(event) => { if (event.target.files) onUploadImages(event.target.files); event.currentTarget.value = ""; }} />
      <ToolbarButton icon={<Paperclip size={16} />} label="Attach file" onClick={() => attachmentInputRef.current?.click()} />
      <input ref={attachmentInputRef} className="notes-hidden-file-input" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,.doc,.docx,.txt,.md,audio/*" onChange={(event) => { if (event.target.files) onUploadAttachments(event.target.files); event.currentTarget.value = ""; }} />
    </div>
    <span className="notes-toolbar-separator" aria-hidden="true" />
    <div className="notes-toolbar-group notes-toolbar-appearance" aria-label="Appearance">
      <ToolbarMenu label="Highlight color" icon={<Highlighter size={16} />} open={openMenu === "highlight"} onToggle={() => toggleMenu("highlight")}>{menuItem("Yellow highlight", () => onCommand("hiliteColor", "#fff2a8"))}{menuItem("Blue highlight", () => onCommand("hiliteColor", "#bcd1ff"))}{menuItem("Remove highlight", () => onCommand("hiliteColor", "transparent"))}</ToolbarMenu>
      <ToolbarMenu label="Text color" icon={<Palette size={16} />} open={openMenu === "color"} onToggle={() => toggleMenu("color")}>{menuItem("Default text", () => onCommand("foreColor", "inherit"))}{menuItem("Blue text", () => onCommand("foreColor", "#bcd1ff"))}{menuItem("Warm text", () => onCommand("foreColor", "#ffd28a"))}</ToolbarMenu>
      <ToolbarButton icon={<Eraser size={16} />} label="Clear formatting" onClick={() => onCommand("removeFormat")} />
    </div>
    <span className="notes-toolbar-separator" aria-hidden="true" />
    <div className="notes-toolbar-group">
      <ToolbarButton icon={<Search size={16} />} label="Find and replace" shortcut="Ctrl+F" active={activeFormats.findOpen} onClick={onFind} />
      <ToolbarMenu label="More editing tools" icon={<MoreHorizontal size={16} />} open={openMenu === "more"} onToggle={() => toggleMenu("more")}>{menuItem("Use automatic title", () => onCommand("automaticTitle"))}{menuItem("Remove research reference", () => onCommand("removeResearchReference"))}{menuItem("Clear formatting", () => onCommand("removeFormat"))}{menuItem("Undo", () => onCommand("undo"))}{menuItem("Redo", () => onCommand("redo"))}</ToolbarMenu>
    </div>
    <span className="notes-toolbar-format-status" aria-live="polite">{blockFormat !== "p" ? blockFormat.toUpperCase() : "TEXT"}</span>
  </div>;
}

export function NotesSidebar({ onOpenWorkspace }: { onOpenWorkspace: () => void }) {
  const { notes, loading, error } = useNotesData();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visible = notes.filter((note) => note.status === "active" && (!search.trim() || `${note.title} ${note.bodyText}`.toLowerCase().includes(search.toLowerCase())));
  const selected = visible.find((note) => note.id === selectedId) || visible[0] || null;
  return <div className="studio-notes-sidebar-panel">
    <div className="notes-sidebar-header"><div><span className="notes-eyebrow">Private workspace</span><h2>Notes</h2></div><FileText size={20} /></div>
    <label className="notes-sidebar-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search notes" aria-label="Search notes" /></label>
    {error && <p className="notes-inline-error" role="alert">{error}</p>}
    <div className="notes-sidebar-list">{loading ? <p className="notes-muted">Loading notes…</p> : visible.length === 0 ? <p className="notes-muted">No notes yet. Open the workspace to create one.</p> : visible.slice(0, 30).map((note) => <button className={`notes-sidebar-note ${selected?.id === note.id ? "selected" : ""}`} type="button" key={note.id} onClick={() => setSelectedId(note.id)}><strong>{note.title}</strong><span>{note.bodyText.slice(0, 90) || "Empty note"}</span></button>)}</div>
    {selected && <article className="notes-sidebar-reader"><h3>{selected.title}</h3><div className="notes-rendered-content" dangerouslySetInnerHTML={{ __html: sanitizeHtml(selected.bodyHtml) }} />{selected.attachments.length > 0 && <div className="notes-sidebar-attachments">{selected.attachments.map((attachment) => attachment.contentType.startsWith("image/") ? <img key={attachment.id} src={attachment.url} alt={attachment.fileName} /> : <a key={attachment.id} href={attachment.url} target="_blank" rel="noreferrer">{attachment.fileName}</a>)}</div>}</article>}
    <button className="wide-action" type="button" onClick={onOpenWorkspace}>Open Notes</button>
    <p className="notes-sidebar-private">Private to your account. Notes never enter the program canvas or recording output.</p>
  </div>;
}

export function NotesView() {
  const { notes, setNotes, collections, setCollections, loading, error, refresh } = useNotesData();
  const [selectedCollection, setSelectedCollection] = useState(() => readSelectedCollection());
  const [expandedCollections, setExpandedCollections] = useState<Set<string>>(() => readExpandedCollections());
  const [openCollectionMenu, setOpenCollectionMenu] = useState<string | null>(null);
  const [projectFiles, setProjectFiles] = useState<NotesCollection | null>(null);
  const [projectExportState, setProjectExportState] = useState<"idle" | "preparing" | "ready" | "error">("idle");
  const [projectExportMessage, setProjectExportMessage] = useState("");
  const [projectExportCounts, setProjectExportCounts] = useState<{ episodes: number; notes: number; attachments: number; omitted: number } | null>(null);
  const [localProjectFolder, setLocalProjectFolder] = useState<LocalProjectFolderRecord | null>(null);
  const [localFolderState, setLocalFolderState] = useState<"idle" | "selecting" | "syncing" | "ready" | "error">("idle");
  const [localFolderMessage, setLocalFolderMessage] = useState("");
  const [collectionView, setCollectionView] = useState<"active" | "favorites" | "recent" | "archived" | "trash">("active");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"updated" | "created" | "title">("updated");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftTitleMode, setDraftTitleMode] = useState<"automatic" | "manual">("manual");
  const [draftHtml, setDraftHtml] = useState("");
  const [draftCollection, setDraftCollection] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState("");
  const [restoreNotice, setRestoreNotice] = useState("");
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [revisions, setRevisions] = useState<NoteRevision[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [draftRecovery, setDraftRecovery] = useState(false);
  const initialLayout = useMemo(() => readNotesLayout(), []);
  const [organizationCollapsed, setOrganizationCollapsed] = useState(initialLayout.organizationCollapsed);
  const [libraryWidth, setLibraryWidth] = useState(initialLayout.libraryWidth);
  const [focusMode, setFocusMode] = useState(false);
  const [resizingLibrary, setResizingLibrary] = useState(false);
  const [activeFormats, setActiveFormats] = useState<Record<string, boolean>>({});
  const [blockFormat, setBlockFormat] = useState("p");
  const [alignment, setAlignment] = useState("justifyLeft");
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [imageToolbarPosition, setImageToolbarPosition] = useState<{ top: number; left: number } | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const editorPanelRef = useRef<HTMLElement | null>(null);
  const selectedNote = notes.find((note) => note.id === selectedId) || null;
  const selectedNoteIsTrashed = selectedNote?.status === "trash";
  const dirtyRef = useRef(false);
  const saveSequenceRef = useRef(0);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  const attachmentIdsRef = useRef<string[]>([]);
  const showRestoreNotice = useCallback((message: string) => setRestoreNotice(message), []);

  useEffect(() => {
    try { window.localStorage.setItem(NOTE_LAYOUT_KEY, JSON.stringify({ organizationCollapsed, libraryWidth } satisfies NotesLayout)); } catch { /* best effort */ }
  }, [organizationCollapsed, libraryWidth]);

  useEffect(() => {
    try { window.localStorage.setItem(NOTE_COLLECTION_SELECTION_KEY, selectedCollection); } catch { /* best effort */ }
  }, [selectedCollection]);

  useEffect(() => {
    try { window.localStorage.setItem(NOTE_EXPANDED_COLLECTIONS_KEY, JSON.stringify([...expandedCollections])); } catch { /* best effort */ }
  }, [expandedCollections]);

  useEffect(() => {
    if (selectedCollection !== "all" && collections.length > 0 && !collections.some((collection) => collection.id === selectedCollection)) setSelectedCollection("all");
  }, [collections, selectedCollection]);

  const refreshToolbarState = useCallback(() => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection?.anchorNode || !editor.contains(selection.anchorNode)) return;
    const commandState = (command: string) => { try { return document.queryCommandState(command); } catch { return false; } };
    let format = "p";
    let currentAlignment = "justifyLeft";
    try {
      format = String(document.queryCommandValue("formatBlock") || "p").replace(/[<>]/g, "").toLowerCase() || "p";
      currentAlignment = commandState("justifyCenter") ? "justifyCenter" : commandState("justifyRight") ? "justifyRight" : commandState("justifyFull") ? "justifyFull" : "justifyLeft";
    } catch { /* unsupported browser command */ }
    setActiveFormats({
      bold: commandState("bold"),
      italic: commandState("italic"),
      underline: commandState("underline"),
      strikeThrough: commandState("strikeThrough"),
      insertUnorderedList: commandState("insertUnorderedList"),
      insertOrderedList: commandState("insertOrderedList"),
      blockquote: format === "blockquote",
      checklist: Boolean((selection.anchorNode.parentElement || selection.anchorNode.parentNode instanceof Element ? (selection.anchorNode.parentElement || selection.anchorNode.parentNode as Element).closest(".note-checklist") : null)),
      findOpen,
    });
    setBlockFormat(format);
    setAlignment(currentAlignment);
  }, [findOpen]);

  useEffect(() => {
    document.addEventListener("selectionchange", refreshToolbarState);
    return () => document.removeEventListener("selectionchange", refreshToolbarState);
  }, [refreshToolbarState]);

  useEffect(() => () => resizeCleanupRef.current?.(), []);

  const visibleNotes = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = notes.filter((note) => {
      if (collectionView === "favorites" && !note.favorite) return false;
      if (collectionView === "archived" && note.status !== "archived") return false;
      if (collectionView === "trash" && note.status !== "trash") return false;
      if (collectionView === "recent" && new Date(note.updatedAt).valueOf() < Date.now() - 30 * 24 * 60 * 60 * 1000) return false;
      if (collectionView === "active" && note.status !== "active") return false;
      if (selectedCollection !== "all" && collectionView !== "trash" && note.collectionId !== selectedCollection) return false;
      return !query || `${note.title} ${note.bodyText}`.toLowerCase().includes(query);
    });
    return filtered.sort((a, b) => sort === "title" ? a.title.localeCompare(b.title) : sort === "created" ? b.createdAt.localeCompare(a.createdAt) : b.updatedAt.localeCompare(a.updatedAt));
  }, [collectionView, notes, search, selectedCollection, sort]);

  useEffect(() => {
    if (!selectedId && visibleNotes[0]) setSelectedId(visibleNotes[0].id);
    if (selectedId && !notes.some((note) => note.id === selectedId) && visibleNotes[0]) setSelectedId(visibleNotes[0].id);
  }, [notes, selectedId, visibleNotes]);

  useEffect(() => {
    if (!selectedNote) {
      setSelectedImageId(null); setImageToolbarPosition(null); setDraftTitle(""); setDraftTitleMode("manual"); setDraftHtml(""); setDraftCollection(null); setRestoreNotice(""); dirtyRef.current = false; return;
    }
    setSelectedImageId(null); setImageToolbarPosition(null);
    const recoveryKey = `${NOTE_DRAFT_KEY}.${selectedNote.id}`;
    let recovered = false;
    try {
      const savedDraft = window.localStorage.getItem(recoveryKey);
      if (savedDraft) {
        const draft = JSON.parse(savedDraft) as { title?: string; titleMode?: "automatic" | "manual"; bodyHtml?: string; collectionId?: string | null };
        if (draft.bodyHtml !== undefined && draft.bodyHtml !== selectedNote.bodyHtml) {
          const recoveredHtml = sanitizeHtml(draft.bodyHtml);
          const recoveredMode = draft.titleMode === "automatic" ? "automatic" : selectedNote.titleMode;
          setDraftTitle(recoveredMode === "automatic" ? automaticTitleFromHtml(recoveredHtml) : (draft.title || selectedNote.title)); setDraftTitleMode(recoveredMode); setDraftHtml(recoveredHtml); setDraftCollection(draft.collectionId ?? selectedNote.collectionId); setSaveState("error"); setSaveError("A recoverable local draft is available. Review it, then save or discard it."); dirtyRef.current = true; recovered = true;
          if (editorRef.current) editorRef.current.innerHTML = sanitizeHtml(draft.bodyHtml);
        }
      }
    } catch { /* an invalid local draft is ignored */ }
    if (!recovered) {
      setDraftTitle(selectedNote.title || "New Note"); setDraftTitleMode(selectedNote.titleMode || "manual"); setDraftHtml(selectedNote.bodyHtml); setDraftCollection(selectedNote.collectionId); setSaveState("saved"); setSaveError(""); dirtyRef.current = false;
      if (editorRef.current) editorRef.current.innerHTML = selectedNote.bodyHtml;
    }
    attachmentIdsRef.current = selectedNote.attachments.map((attachment) => attachment.id);
    setDraftRecovery(recovered);
    const focusFrame = window.requestAnimationFrame(() => {
      const editor = editorRef.current;
      if (!editor) return;
      focusRichEditor(editor, noteText(editor.innerHTML) ? "end" : "start");
    });
    void notesRequest<{ revisions: NoteRevision[] }>(`/api/notes/${encodeURIComponent(selectedNote.id)}/revisions`).then((data) => setRevisions(data.revisions || [])).catch(() => setRevisions([]));
    return () => window.cancelAnimationFrame(focusFrame);
  }, [selectedNote?.id]);

  useEffect(() => {
    let cancelled = false;
    setLocalProjectFolder(null);
    setLocalFolderState("idle");
    setLocalFolderMessage("");
    if (projectFiles) void loadProjectFolder(projectFiles.id).then((record) => { if (!cancelled) setLocalProjectFolder(record); });
    return () => { cancelled = true; };
  }, [projectFiles?.id]);

  useEffect(() => {
    const titleInput = document.querySelector<HTMLInputElement>(".notes-title-input");
    if (!titleInput || !selectedNote) return;
    const markManualTitle = () => {
      setDraftTitleMode("manual");
      markDirty();
      window.setTimeout(() => {
        try { window.localStorage.setItem(`${NOTE_DRAFT_KEY}.${selectedNote.id}`, JSON.stringify({ title: titleInput.value, titleMode: "manual", bodyHtml: editorRef.current?.innerHTML || draftHtml, collectionId: draftCollection })); } catch { /* best effort */ }
      }, 0);
    };
    titleInput.addEventListener("input", markManualTitle);
    return () => titleInput.removeEventListener("input", markManualTitle);
  }, [draftCollection, draftHtml, selectedNote?.id]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !selectedNote) return;
    const syncAutomaticTitle = () => {
      if (draftTitleMode !== "automatic") return;
      const nextTitle = automaticTitleFromHtml(editor.innerHTML);
      setDraftTitle(nextTitle);
      try { window.localStorage.setItem(`${NOTE_DRAFT_KEY}.${selectedNote.id}`, JSON.stringify({ title: nextTitle, titleMode: "automatic", bodyHtml: editor.innerHTML, collectionId: draftCollection })); } catch { /* best effort */ }
    };
    editor.addEventListener("input", syncAutomaticTitle);
    return () => editor.removeEventListener("input", syncAutomaticTitle);
  }, [draftCollection, draftTitleMode, selectedNote?.id]);

  const persistDraft = useCallback(async () => {
    if (!selectedNote || selectedNote.status === "trash" || !dirtyRef.current) return;
    const sequence = ++saveSequenceRef.current;
    setSaveState("saving"); setSaveError("");
    try {
      const data = await notesRequest<{ note: NoteRecord }>(`/api/notes/${encodeURIComponent(selectedNote.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: draftTitle, titleMode: draftTitleMode, bodyHtml: draftHtml, collectionId: draftCollection, favorite: selectedNote.favorite, pinned: selectedNote.pinned, attachmentIds: attachmentIdsRef.current, expectedVersion: selectedNote.version }) });
      if (sequence !== saveSequenceRef.current) return;
      setNotes((items) => items.map((note) => note.id === data.note.id ? data.note : note));
      dirtyRef.current = false; setDraftRecovery(false); setSaveState("saved");
      try { window.localStorage.removeItem(`${NOTE_DRAFT_KEY}.${selectedNote.id}`); } catch { /* best effort */ }
    } catch (requestError) {
      if (sequence !== saveSequenceRef.current) return;
      setSaveState("error"); setSaveError(requestError instanceof Error ? requestError.message : "Unable to save. Retry required.");
    }
  }, [draftCollection, draftHtml, draftTitle, draftTitleMode, selectedNote, setNotes]);

  useEffect(() => {
    if (!dirtyRef.current) return;
    const timer = window.setTimeout(() => { void persistDraft(); }, 850);
    return () => window.clearTimeout(timer);
  }, [draftCollection, draftHtml, draftTitle, persistDraft]);

  useEffect(() => {
    const flush = () => { if (dirtyRef.current) void persistDraft(); };
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, [persistDraft]);

  function markDirty() { dirtyRef.current = true; setSaveState("idle"); }
  function updateEditorDraft(nextHtml: string) {
    setDraftHtml(nextHtml);
    if (draftTitleMode === "automatic") setDraftTitle(automaticTitleFromHtml(nextHtml));
    markDirty();
  }
  function positionImageToolbar(figure: HTMLElement) {
    const panel = editorPanelRef.current;
    if (!panel) return;
    const panelRect = panel.getBoundingClientRect();
    const figureRect = figure.getBoundingClientRect();
    const left = Math.min(Math.max(12, figureRect.left - panelRect.left), Math.max(12, panelRect.width - 148));
    const top = Math.max(12, figureRect.top - panelRect.top - 42);
    setImageToolbarPosition({ top, left });
  }
  function selectImageFigure(figure: HTMLElement) {
    const imageId = figure.dataset.noteAttachmentId;
    if (!imageId) return;
    setSelectedImageId(imageId);
    positionImageToolbar(figure);
  }
  function deleteSelectedImage() {
    const editor = editorRef.current;
    if (!editor || !selectedImageId) return;
    const figure = Array.from(editor.querySelectorAll<HTMLElement>("figure[data-note-attachment-id]")).find((item) => item.dataset.noteAttachmentId === selectedImageId);
    if (!figure) { setSelectedImageId(null); setImageToolbarPosition(null); return; }
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNode(figure);
    editor.focus({ preventScroll: true });
    selection?.removeAllRanges();
    selection?.addRange(range);
    const executed = document.execCommand("delete");
    if (!executed || editor.contains(figure)) figure.remove();
    updateEditorDraft(editor.innerHTML);
    setSelectedImageId(null);
    setImageToolbarPosition(null);
    window.requestAnimationFrame(() => focusRichEditor(editor, "end"));
  }
  function selectNote(note: NoteRecord) { setRestoreNotice(""); setSelectedId(note.id); }
  async function createNote() {
    try {
      const data = await notesRequest<{ note: NoteRecord }>("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "New Note", titleMode: "automatic", bodyHtml: "", collectionId: selectedCollection === "all" ? null : selectedCollection }) });
      setNotes((items) => [data.note, ...items]); setCollectionView("active"); setSelectedId(data.note.id);
    } catch (requestError) { setSaveState("error"); setSaveError(requestError instanceof Error ? requestError.message : "Unable to create note."); }
  }
  async function createCollection(type: "folder" | "podcast" | "episode" | "research", parentId: string | null = null) {
    const name = window.prompt(type === "podcast" ? "Podcast project name" : type === "episode" ? "Episode name" : parentId ? "Subfolder name" : "Folder name");
    if (!name?.trim()) return;
    try {
      const effectiveParentId = parentId || (type === "episode" && selectedCollection !== "all" ? selectedCollection : null);
      const data = await notesRequest<{ collection: NotesCollection }>("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "collection", name: name.trim(), collectionType: type, parentId: effectiveParentId }) });
      setCollections((items) => [...items, data.collection]);
      if (effectiveParentId) setExpandedCollections((items) => new Set(items).add(effectiveParentId));
      setSelectedCollection(data.collection.id); setCollectionView("active");
    } catch (requestError) { setSaveState("error"); setSaveError(requestError instanceof Error ? requestError.message : "Unable to create folder."); }
  }
  async function renameCollection(collection: NotesCollection) {
    const name = window.prompt("Rename folder", collection.name);
    if (!name?.trim() || name.trim() === collection.name) return;
    try {
      const data = await notesRequest<{ collection: NotesCollection }>(`/api/notes/${encodeURIComponent(collection.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "collection", name: name.trim(), parentId: collection.parentId }) });
      setCollections((items) => items.map((item) => item.id === collection.id ? data.collection : item));
      setOpenCollectionMenu(null);
    } catch (requestError) { setSaveError(requestError instanceof Error ? requestError.message : "Unable to rename folder."); }
  }
  async function deleteCollection(collection: NotesCollection) {
    const childCount = collections.filter((item) => item.parentId === collection.id).length;
    const noteCount = notes.filter((note) => note.collectionId === collection.id).length;
    if (!window.confirm(`Delete “${collection.name}”? ${noteCount ? `${noteCount} note${noteCount === 1 ? "" : "s"} will move to All notes. ` : ""}${childCount ? `${childCount} subfolder${childCount === 1 ? "" : "s"} will move to the top level. ` : ""}Nothing inside will be deleted.`)) return;
    try {
      await notesRequest(`/api/notes/collections/${encodeURIComponent(collection.id)}/delete`, { method: "POST" });
      await refresh();
      if (selectedCollection === collection.id) setSelectedCollection("all");
      setExpandedCollections((items) => { const next = new Set(items); next.delete(collection.id); return next; });
      setOpenCollectionMenu(null);
    } catch (requestError) { setSaveError(requestError instanceof Error ? requestError.message : "Unable to delete folder."); }
  }
  function projectDescendantIds(project: NotesCollection): Set<string> {
    const ids = new Set<string>([project.id]);
    let changed = true;
    while (changed) {
      changed = false;
      collections.forEach((collection) => {
        if (collection.parentId && ids.has(collection.parentId) && !ids.has(collection.id)) { ids.add(collection.id); changed = true; }
      });
    }
    return ids;
  }
  function openProjectFiles(project: NotesCollection) {
    const ids = projectDescendantIds(project);
    const projectNotes = notes.filter((note) => note.status !== "trash" && note.collectionId !== null && ids.has(note.collectionId));
    setProjectFiles(project);
    setProjectExportState("idle");
    setProjectExportMessage("Project Files are available as a ZIP archive fallback; local synchronization is explicit and permission-gated.");
    setProjectExportCounts({
      episodes: collections.filter((collection) => collection.collectionType === "episode" && ids.has(collection.id)).length,
      notes: projectNotes.length,
      attachments: projectNotes.reduce((count, note) => count + note.attachments.length, 0),
      omitted: 4,
    });
    setOpenCollectionMenu(null);
  }
  async function exportProject(project: NotesCollection) {
    setProjectExportState("preparing");
    setProjectExportMessage("Preparing a local ZIP copy…");
    try {
      const result = await downloadPodcastProject({
        project,
        collections,
        notes,
        fetchAttachment: async (attachment) => {
          const response = await fetch(attachment.url, { credentials: "same-origin" });
          if (!response.ok) throw new Error(`Attachment download failed (${response.status}).`);
          return response.blob();
        },
        onProgress: (message) => setProjectExportMessage(message),
      });
      const downloadUrl = URL.createObjectURL(result.blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = result.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 10_000);
      setProjectExportState("ready");
      setProjectExportMessage(`Downloaded ${result.included.length} verified project files. ${result.omitted.length} resource categories were documented as unavailable or unassociated.`);
    } catch (requestError) {
      setProjectExportState("error");
      setProjectExportMessage(requestError instanceof Error ? requestError.message : "Unable to prepare the project download.");
    }
  }
  async function connectProjectFolder(project: NotesCollection) {
    setLocalFolderState("selecting");
    setLocalFolderMessage("Choose a folder in the browser permission dialog. Creator Studio will not write until you explicitly synchronize.");
    try {
      const record = await chooseProjectFolder(project);
      setLocalProjectFolder(record);
      setLocalFolderState("ready");
      setLocalFolderMessage(`Connected to ${record.folderName}. No local files have been changed.`);
    } catch (requestError) {
      if (requestError instanceof DOMException && requestError.name === "AbortError") { setLocalFolderState("idle"); setLocalFolderMessage("Folder selection canceled. No local files were changed."); return; }
      setLocalFolderState("error");
      setLocalFolderMessage(requestError instanceof Error ? requestError.message : "Unable to connect the local project folder.");
    }
  }
  async function syncProjectFolder(project: NotesCollection) {
    if (!localProjectFolder) return;
    setLocalFolderState("syncing");
    setLocalFolderMessage("Preparing a verified project copy…");
    try {
      const synced = await syncProjectToLocalFolder({
        project,
        collections,
        notes,
        fetchAttachment: async (attachment) => {
          const response = await fetch(attachment.url, { credentials: "same-origin" });
          if (!response.ok) throw new Error(`Attachment download failed (${response.status}).`);
          return response.blob();
        },
        onProgress: (message) => setLocalFolderMessage(message),
      }, localProjectFolder);
      setLocalProjectFolder(synced.record);
      setLocalFolderState(synced.conflicts.length ? "error" : "ready");
      setLocalFolderMessage(synced.conflicts.length ? `Sync completed with ${synced.conflicts.length} preserved conflict copy${synced.conflicts.length === 1 ? "" : "ies"}. Original local files were not overwritten.` : `Synced ${synced.included} project files to ${synced.record.folderName}. ${synced.skipped} unchanged file${synced.skipped === 1 ? " was" : "s were"} left untouched.`);
    } catch (requestError) {
      setLocalFolderState("error");
      setLocalFolderMessage(requestError instanceof Error ? requestError.message : "Unable to synchronize the project to its local folder.");
    }
  }
  function exec(command: string, value?: string) {
    if (command === "automaticTitle") { setDraftTitleMode("automatic"); setDraftTitle(automaticTitleFromHtml(draftHtml)); markDirty(); return; }
    if (command === "removeResearchReference") {
      const selection = window.getSelection();
      const anchor = selection?.anchorNode instanceof Element ? selection.anchorNode : selection?.anchorNode?.parentElement;
      const reference = anchor?.closest("[data-research-reference]");
      if (reference) { reference.remove(); updateEditorDraft(editorRef.current?.innerHTML || ""); }
      else setSaveError("Place the cursor inside a research reference to remove it.");
      return;
    }
    editorRef.current?.focus(); if (command === "insertChecklist") document.execCommand("insertHTML", false, `<ul class="note-checklist"><li><label><input type="checkbox" /> <span>Checklist item</span></label></li></ul>`); else document.execCommand(command, false, value); updateEditorDraft(editorRef.current?.innerHTML || ""); window.requestAnimationFrame(refreshToolbarState);
  }
  function insertLink() { const url = window.prompt("Link URL"); if (url && /^https?:\/\//i.test(url)) exec("createLink", url); }
  function insertResearchReference() {
    const title = window.prompt("Source title (optional)")?.trim() || "Untitled source";
    const url = window.prompt("Source URL (optional)")?.trim() || "";
    const author = window.prompt("Author or organization (optional)")?.trim() || "";
    const publicationDate = window.prompt("Publication date (optional)")?.trim() || "";
    const accessedDate = window.prompt("Date accessed (optional)")?.trim() || new Date().toLocaleDateString();
    const description = window.prompt("Research description (optional)")?.trim() || "";
    const commentary = window.prompt("Creator commentary (optional)")?.trim() || "";
    const safeUrl = /^https?:\/\//i.test(url) ? url : "";
    const link = safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noreferrer">${escapeHtml(safeUrl)}</a>` : "Not provided";
    const html = `<section class="note-research-reference" data-research-reference="true"><h3>Research reference</h3><p><strong>Source:</strong> <span data-reference-field="title">${escapeHtml(title)}</span></p><p><strong>URL:</strong> <span data-reference-field="url">${link}</span></p><p><strong>Author / organization:</strong> <span data-reference-field="author">${escapeHtml(author || "Not provided")}</span></p><p><strong>Publication date:</strong> <span data-reference-field="publication-date">${escapeHtml(publicationDate || "Not provided")}</span></p><p><strong>Date accessed:</strong> <span data-reference-field="accessed-date">${escapeHtml(accessedDate)}</span></p><p><strong>Description:</strong> <span data-reference-field="description">${escapeHtml(description || "Add a description")}</span></p><p><strong>Creator commentary:</strong> <span data-reference-field="commentary">${escapeHtml(commentary || "Add commentary")}</span></p></section><p></p>`;
    editorRef.current?.focus(); document.execCommand("insertHTML", false, html); updateEditorDraft(editorRef.current?.innerHTML || "");
  }
  function insertTable() { exec("insertHTML", `<table><tbody><tr><td>Topic</td><td>Notes</td></tr><tr><td></td><td></td></tr></tbody></table>`); }
  function selectedTableCell(): HTMLTableCellElement | null {
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    const element = anchor instanceof Element ? anchor : anchor?.parentElement;
    return element?.closest("td,th") as HTMLTableCellElement | null;
  }
  function tableAction(action: TableAction) {
    if (action === "insert") { insertTable(); return; }
    const cell = selectedTableCell();
    const table = cell?.closest("table");
    if (!cell || !table) { setSaveError("Place the cursor inside a table to use that table action."); return; }
    const row = cell.parentElement as HTMLTableRowElement;
    if (action === "add-row") { const newRow = table.insertRow(row.rowIndex + 1); for (let index = 0; index < row.cells.length; index += 1) newRow.insertCell(); }
    if (action === "add-column") Array.from(table.rows).forEach((tableRow) => tableRow.insertCell(cell.cellIndex + 1));
    if (action === "delete-row" && table.rows.length > 1) table.deleteRow(row.rowIndex);
    if (action === "delete-column" && row.cells.length > 1) Array.from(table.rows).forEach((tableRow) => tableRow.deleteCell(cell.cellIndex));
    if (action === "delete-table") table.remove();
    updateEditorDraft(editorRef.current?.innerHTML || ""); refreshToolbarState();
  }
  function replaceAll() { if (!findText) return; const next = draftHtml.split(findText).join(replaceText); if (editorRef.current) editorRef.current.innerHTML = next; updateEditorDraft(next); }
  async function showHistory() { if (!selectedNote) return; const data = await notesRequest<{ revisions: NoteRevision[] }>(`/api/notes/${encodeURIComponent(selectedNote.id)}/revisions`); setRevisions(data.revisions || []); setHistoryOpen(true); }
  async function restoreRevision(revision: NoteRevision) { if (!selectedNote || !window.confirm(`Restore version ${revision.version}? The current note will remain recoverable.`)) return; try { const data = await notesRequest<{ note: NoteRecord }>(`/api/notes/${encodeURIComponent(selectedNote.id)}/revisions/${encodeURIComponent(revision.id)}/restore`, { method: "POST" }); setNotes((items) => items.map((note) => note.id === data.note.id ? data.note : note)); setHistoryOpen(false); } catch (requestError) { setSaveError(requestError instanceof Error ? requestError.message : "Unable to restore version."); } }
  async function runNoteAction(action: "archive" | "trash" | "restore" | "duplicate") { if (!selectedNote) return; try { const data = await notesRequest<{ note: NoteRecord; restoreNotice?: string; restoredToAllNotes?: boolean }>(`/api/notes/${encodeURIComponent(selectedNote.id)}/${action}`, { method: "POST" }); if (action === "duplicate") setNotes((items) => [data.note, ...items]); else setNotes((items) => items.map((note) => note.id === data.note.id ? data.note : note)); if (action === "trash") { showRestoreNotice(""); setSelectedId(null); } if (action === "restore") { setCollectionView("active"); setSelectedCollection(data.note.collectionId || "all"); const notice = data.restoreNotice || (data.restoredToAllNotes ? NOTE_RESTORE_FALLBACK_NOTICE : ""); if (notice) showRestoreNotice(notice); } } catch (requestError) { setSaveError(requestError instanceof Error ? requestError.message : "Unable to update note."); } }
  async function permanentlyDeleteNote() {
    if (!selectedNote || selectedNote.status !== "trash") return;
    if (!window.confirm(`Permanently delete “${selectedNote.title}”? This cannot be undone.`)) return;
    try {
      await notesRequest<{ ok: true }>(`/api/notes/${encodeURIComponent(selectedNote.id)}/permanent-delete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmation: "DELETE PERMANENTLY", expectedVersion: selectedNote.version }) });
      setNotes((items) => items.filter((note) => note.id !== selectedNote.id));
      setSelectedId(null);
      setSaveError("");
    } catch (requestError) { setSaveError(requestError instanceof Error ? requestError.message : "Unable to permanently delete note."); }
  }
  async function uploadFiles(files: FileList | File[]) { if (!selectedNote) return; for (const file of Array.from(files)) { try { const form = new FormData(); form.append("noteId", selectedNote.id); form.append("file", file); const data = await notesRequest<{ attachment: NoteAttachment }>("/api/notes/attachments", { method: "POST", body: form }); attachmentIdsRef.current = [...attachmentIdsRef.current, data.attachment.id]; setNotes((items) => items.map((note) => note.id === selectedNote.id ? { ...note, attachments: [...note.attachments, data.attachment] } : note)); if (file.type.startsWith("image/")) { editorRef.current?.focus(); document.execCommand("insertHTML", false, `<figure data-note-attachment-id="${escapeHtml(data.attachment.id)}"><img src="${data.attachment.url}" alt="${escapeHtml(file.name)}" /><figcaption contenteditable="true">${escapeHtml(file.name)}</figcaption></figure>`); updateEditorDraft(editorRef.current?.innerHTML || ""); } else { markDirty(); window.setTimeout(() => { void persistDraft(); }, 0); } } catch (requestError) { setSaveError(requestError instanceof Error ? requestError.message : `Unable to upload ${file.name}.`); } } }
  function handlePaste(event: ReactClipboardEvent<HTMLDivElement>) { const files = event.clipboardData.files; if (files.length) { event.preventDefault(); void uploadFiles(files); return; } const html = event.clipboardData.getData("text/html"); if (html) { event.preventDefault(); document.execCommand("insertHTML", false, sanitizeHtml(html)); updateEditorDraft(editorRef.current?.innerHTML || ""); } }
  function handleDrop(event: ReactDragEvent<HTMLDivElement>) { event.preventDefault(); setDragActive(false); if (event.dataTransfer.files.length) void uploadFiles(event.dataTransfer.files); }
  function handleEditorClick(event: ReactMouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const figure = target.closest("figure[data-note-attachment-id]") as HTMLElement | null;
    if (figure && editorRef.current?.contains(figure)) selectImageFigure(figure);
    else if (!target.closest(".notes-image-context-toolbar")) { setSelectedImageId(null); setImageToolbarPosition(null); }
    if (target.matches("input[type=checkbox]")) updateEditorDraft(editorRef.current?.innerHTML || "");
  }
  function handleEditorKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void persistDraft(); return; }
    if (!selectedImageId || (event.key !== "Delete" && event.key !== "Backspace")) return;
    const selection = window.getSelection();
    const anchor = selection?.anchorNode instanceof Element ? selection.anchorNode : selection?.anchorNode?.parentElement;
    if (anchor?.closest("figcaption")) return;
    event.preventDefault();
    deleteSelectedImage();
  }
  function startLibraryResize(event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = libraryWidth;
    const clampWidth = (value: number) => Math.min(520, Math.max(250, value));
    const handleMove = (moveEvent: PointerEvent) => setLibraryWidth(clampWidth(startWidth + moveEvent.clientX - startX));
    const handleUp = () => { setResizingLibrary(false); resizeCleanupRef.current?.(); resizeCleanupRef.current = null; };
    resizeCleanupRef.current?.();
    resizeCleanupRef.current = () => { window.removeEventListener("pointermove", handleMove); window.removeEventListener("pointerup", handleUp); };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp, { once: true });
    setResizingLibrary(true);
  }
  function nudgeLibraryWidth(delta: number) { setLibraryWidth((current) => Math.min(520, Math.max(250, current + delta))); }
  function toggleCollectionExpanded(id: string) {
    setExpandedCollections((items) => {
      const next = new Set(items);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function renderCollectionTree(parentId: string | null, depth = 0): ReactNode {
    return collections.filter((collection) => collection.parentId === parentId).map((collection) => {
      const hasChildren = collections.some((child) => child.parentId === collection.id);
      const expanded = expandedCollections.has(collection.id);
      return <div className="notes-folder-tree-node" key={collection.id} data-collection-id={collection.id} data-parent-id={collection.parentId || "root"}>
        <div className="notes-nav-row" style={{ paddingLeft: `${depth * 14}px` }}>
          <button className={selectedCollection === collection.id ? "notes-nav-item selected" : "notes-nav-item"} type="button" onClick={() => { setSelectedCollection(collection.id); setCollectionView("active"); }} onDoubleClick={() => void renameCollection(collection)}>
            {hasChildren ? <span className="notes-folder-expander" role="button" aria-label={`${expanded ? "Collapse" : "Expand"} folder ${collection.name}`} title={`${expanded ? "Collapse" : "Expand"} ${collection.name}`} onClick={(event) => { event.stopPropagation(); toggleCollectionExpanded(collection.id); }}>{expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</span> : <span className={`notes-folder-dot ${collection.collectionType === "episode" ? "episode" : ""}`} />}
            <span className="notes-folder-name">{collection.name}</span>
          </button>
          <button className="notes-nav-action" type="button" aria-label={`Folder actions ${collection.name}`} title={`Folder actions ${collection.name}`} onClick={() => setOpenCollectionMenu((current) => current === collection.id ? null : collection.id)}><MoreHorizontal size={15} /></button>
        </div>
        {openCollectionMenu === collection.id && <div className="notes-folder-context-menu" role="menu" aria-label={`${collection.name} folder actions`}>
          {collection.collectionType === "podcast" && <><button type="button" role="menuitem" onClick={() => openProjectFiles(collection)}><FolderOpen size={14} /> View Project Files</button><button type="button" role="menuitem" onClick={() => { openProjectFiles(collection); void exportProject(collection); }}><Download size={14} /> Download Project</button></>}
          <button type="button" role="menuitem" onClick={() => { setOpenCollectionMenu(null); void createCollection("folder", collection.id); }}>Create subfolder</button>
          <button type="button" role="menuitem" onClick={() => void renameCollection(collection)}>Rename folder</button>
          <button type="button" role="menuitem" onClick={() => void deleteCollection(collection)}>Delete folder</button>
        </div>}
        {expanded && hasChildren && <div className="notes-folder-children">{renderCollectionTree(collection.id, depth + 1)}</div>}
      </div>;
    });
  }
  return <div className={`notes-workspace-page ${focusMode ? "notes-focus-mode" : ""}`}>
    {restoreNotice && <div className="notes-trash-status" role="status">{restoreNotice}</div>}<header className="notes-workspace-header"><div><span className="notes-eyebrow">Research and production workspace</span><h1>Notes</h1><p>Prepare Crossroads of the Unknown and every future production in one private, searchable library.</p></div><div className="notes-header-actions"><span className={`notes-save-indicator ${saveState}`} role="status">{saveState === "saving" ? "Saving…" : saveState === "saved" ? "All changes saved" : saveState === "error" ? "Unable to save — retry required" : "Draft changes"}</span>{!focusMode && <button className="notes-focus-button" type="button" aria-label="Enter focus mode" onClick={() => setFocusMode(true)}><Maximize2 size={16} /> Focus mode</button>}{focusMode && <button className="notes-focus-button" type="button" aria-label="Exit focus mode" onClick={() => setFocusMode(false)}><Minimize2 size={16} /> Exit focus</button>}<button className="primary-action" type="button" onClick={() => void createNote()}>New note</button></div></header>
    {error && <div className="notes-error-banner" role="alert">{error}</div>}{saveError && <div className="notes-error-banner" role="alert">{saveError}<button type="button" onClick={() => void persistDraft()}>Retry</button></div>}
    <div className={`notes-workspace-grid ${organizationCollapsed ? "organization-collapsed" : ""} ${focusMode ? "focus-mode" : ""}`} style={{ "--notes-library-width": `${libraryWidth}px` } as CSSProperties}>
      <aside className="notes-organization-panel notes-tree-organization-panel"><div className="notes-panel-heading"><div className="notes-panel-heading-title"><h2>Organize</h2><button className="notes-layout-button notes-organization-collapse-button" type="button" aria-label="Collapse organization panel" title="Collapse organization panel" onClick={() => setOrganizationCollapsed(true)}><PanelLeftClose size={16} /></button></div></div><button className={collectionView === "active" && selectedCollection === "all" ? "notes-nav-item selected" : "notes-nav-item"} type="button" onClick={() => { setCollectionView("active"); setSelectedCollection("all"); }}><FileText size={16} /> All notes <span>{notes.filter((note) => note.status === "active").length}</span></button><button className={collectionView === "recent" ? "notes-nav-item selected" : "notes-nav-item"} type="button" onClick={() => setCollectionView("recent")}><Clock3 size={16} /> Recent notes</button><button className={collectionView === "favorites" ? "notes-nav-item selected" : "notes-nav-item"} type="button" onClick={() => setCollectionView("favorites")}><Star size={16} /> Favorites</button><div className="notes-section-label">Projects and folders</div><div className="notes-organization-create-actions"><button className="notes-add-project" type="button" onClick={() => void createCollection("podcast")}>+ New podcast project</button><button className="notes-add-project" type="button" onClick={() => void createCollection("episode")}>+ New episode</button><button className="notes-new-folder-button" type="button" aria-label="New Folder" title="New Folder" onClick={() => void createCollection("folder")}><FolderPlus size={16} /> New Folder</button></div><div className="notes-folder-tree">{renderCollectionTree(null)}</div><button className={collectionView === "archived" ? "notes-nav-item selected" : "notes-nav-item"} type="button" onClick={() => setCollectionView("archived")}><Archive size={16} /> Archived</button><button className={collectionView === "trash" ? "notes-nav-item selected" : "notes-nav-item"} type="button" onClick={() => setCollectionView("trash")}><Trash2 size={16} /> Trash</button></aside>
      {organizationCollapsed && !focusMode && <button className="notes-organization-reopen" type="button" aria-label="Show organization panel" title="Show organization panel" onClick={() => setOrganizationCollapsed(false)}><PanelLeftOpen size={16} /></button>}
      <section className="notes-library-panel"><div className="notes-panel-heading"><h2>Note library</h2><span>{visibleNotes.length}</span></div><label className="notes-search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search notes and research" aria-label="Search notes and research" /></label><div className="notes-sort-row"><span>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="updated">Recently modified</option><option value="created">Date created</option><option value="title">Title</option></select></div><div className="notes-library-list">{loading ? <p className="notes-muted">Loading your notes…</p> : visibleNotes.length === 0 ? <div className="notes-empty-state"><FileText size={28} /><strong>{collectionView === "trash" ? "Trash is empty" : "No notes here yet"}</strong><span>{collectionView === "trash" ? "Deleted notes will remain here until you restore or permanently delete them." : "Create a note to begin your research."}</span>{collectionView !== "trash" && <button type="button" onClick={() => void createNote()}>Create note</button>}</div> : visibleNotes.map((note) => <button className={`notes-library-card ${selectedNote?.id === note.id ? "selected" : ""}`} type="button" key={note.id} onClick={() => selectNote(note)}><div className="notes-library-card-title"><strong>{note.title}</strong>{note.favorite && <Star size={14} fill="currentColor" />}</div><span>{note.bodyText.slice(0, 130) || "Empty note"}</span><small>{note.status === "trash" ? `Moved to Trash ${formatDate(note.deletedAt || note.updatedAt)}` : formatDate(note.updatedAt)} {note.attachments.length > 0 ? `· ${note.attachments.length} attachment${note.attachments.length === 1 ? "" : "s"}` : ""}</small></button>)}</div></section>
      <button className={`notes-library-resizer ${resizingLibrary ? "dragging" : ""}`} type="button" role="separator" aria-orientation="vertical" aria-label="Resize note library" aria-valuemin={250} aria-valuemax={520} aria-valuenow={libraryWidth} title="Resize note library" onPointerDown={startLibraryResize} onKeyDown={(event) => { if (event.key === "ArrowLeft") { event.preventDefault(); nudgeLibraryWidth(-20); } if (event.key === "ArrowRight") { event.preventDefault(); nudgeLibraryWidth(20); } if (event.key === "Home") { event.preventDefault(); setLibraryWidth(250); } if (event.key === "End") { event.preventDefault(); setLibraryWidth(520); } }}><GripVertical size={15} aria-hidden="true" /></button>
      <main ref={editorPanelRef} className={`notes-editor-panel ${dragActive ? "drag-active" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragActive(true); }} onDragLeave={() => setDragActive(false)} onDrop={handleDrop}><div className="notes-editor-heading"><div><input className="notes-title-input" value={draftTitle} onChange={(event) => { setDraftTitleMode("manual"); setDraftTitle(event.target.value); markDirty(); }} placeholder="Note title" disabled={!selectedNote || selectedNoteIsTrashed} /><div className="notes-editor-meta">{selectedNote ? (selectedNoteIsTrashed ? `Moved to Trash ${formatDate(selectedNote.deletedAt || selectedNote.updatedAt)} · Version ${selectedNote.version}` : `Created ${formatDate(selectedNote.createdAt)} · Version ${selectedNote.version}`) : "Select a note to start writing"}</div></div><div className="notes-editor-actions">{selectedNote && <><button type="button" title="Version history" aria-label="Version history" onClick={() => void showHistory()}><RotateCcw size={17} /></button>{selectedNoteIsTrashed ? <><button type="button" className="notes-restore-action" title="Restore note" onClick={() => void runNoteAction("restore")}>Restore</button><button type="button" className="notes-danger-action" title="Delete note permanently" aria-label="Delete note permanently" onClick={() => void permanentlyDeleteNote()}><Trash2 size={17} /> Delete permanently</button></> : <><button type="button" title="Favorite" aria-label="Favorite" className={selectedNote.favorite ? "active" : ""} onClick={() => { setNotes((items) => items.map((note) => note.id === selectedNote.id ? { ...note, favorite: !note.favorite } : note)); markDirty(); }}><Star size={17} fill={selectedNote.favorite ? "currentColor" : "none"} /></button><button type="button" title="Duplicate" onClick={() => void runNoteAction("duplicate")}>Duplicate</button><button type="button" title="Move to trash" aria-label="Move to trash" onClick={() => void runNoteAction("trash")}><Trash2 size={17} /></button></>}</>}{!focusMode && <button className="notes-focus-icon" type="button" title="Enter focus mode" aria-label="Enter focus mode" onClick={() => setFocusMode(true)}><Maximize2 size={17} /></button>}{focusMode && <button className="notes-focus-icon" type="button" title="Exit focus mode" aria-label="Exit focus mode" onClick={() => setFocusMode(false)}><Minimize2 size={17} /></button>}</div></div>{selectedNote && <div className="notes-editor-collection"><label>Organize in <select disabled={selectedNoteIsTrashed} value={draftCollection || ""} onChange={(event) => { setDraftCollection(event.target.value || null); markDirty(); }}><option value="">All notes</option>{collections.map((collection) => <option value={collection.id} key={collection.id}>{collection.name}</option>)}</select></label></div>}{!selectedNoteIsTrashed && <NotesToolbar onCommand={exec} onLink={insertLink} onResearchReference={insertResearchReference} onTableAction={tableAction} onFind={() => setFindOpen((open) => !open)} onUploadImages={(files) => void uploadFiles(files)} onUploadAttachments={(files) => void uploadFiles(files)} activeFormats={activeFormats} blockFormat={blockFormat} alignment={alignment} />}{findOpen && <div className="notes-find-bar"><input value={findText} onChange={(event) => setFindText(event.target.value)} placeholder="Find" /><input value={replaceText} onChange={(event) => setReplaceText(event.target.value)} placeholder="Replace with" /><button type="button" onClick={replaceAll}>Replace all</button><button type="button" onClick={() => setFindOpen(false)}><X size={15} /></button></div>}<div ref={editorRef} className="notes-rich-editor" contentEditable={Boolean(selectedNote && !selectedNoteIsTrashed)} spellCheck={true} suppressContentEditableWarning onClick={(event) => { handleEditorClick(event); refreshToolbarState(); }} onKeyUp={refreshToolbarState} onInput={(event) => { setDraftHtml(event.currentTarget.innerHTML); markDirty(); refreshToolbarState(); try { window.localStorage.setItem(`${NOTE_DRAFT_KEY}.${selectedNote?.id || "unknown"}`, JSON.stringify({ title: draftTitle, titleMode: draftTitleMode, bodyHtml: event.currentTarget.innerHTML, collectionId: draftCollection })); } catch { /* best effort */ } }} onPaste={handlePaste} onKeyDown={handleEditorKeyDown} data-placeholder="Start writing your research notes…" />{selectedImageId && imageToolbarPosition && <div className="notes-image-context-toolbar" role="toolbar" aria-label="Image tools" style={{ top: imageToolbarPosition.top, left: imageToolbarPosition.left }}><button type="button" aria-label="Delete Image" title="Delete Image" onMouseDown={(event) => event.preventDefault()} onClick={deleteSelectedImage}><Trash2 size={15} /></button></div>}{selectedNote && <div className="notes-editor-footer">{!noteText(draftHtml) && <span className="notes-attachment-hint">Drag or paste a photograph into the editor</span>}{selectedNote.attachments.length > 0 && <div className="notes-attachment-summary" aria-label="Note attachments"><span className="notes-attachment-summary-label"><Paperclip size={14} /> {selectedNote.attachments.length} attachment{selectedNote.attachments.length === 1 ? "" : "s"}</span><div className="notes-attachment-list">{selectedNote.attachments.map((attachment) => <a className="notes-attachment-item" key={attachment.id} href={attachment.url} target="_blank" rel="noreferrer" download={attachment.fileName}><span>{attachment.fileName}</span><small>{formatBytes(attachment.size)}</small></a>)}</div></div>}{draftRecovery && <button type="button" onClick={() => { try { window.localStorage.removeItem(`${NOTE_DRAFT_KEY}.${selectedNote.id}`); } catch { /* best effort */ } setDraftTitle(selectedNote.title); setDraftHtml(selectedNote.bodyHtml); if (editorRef.current) editorRef.current.innerHTML = selectedNote.bodyHtml; setDraftRecovery(false); dirtyRef.current = false; setSaveState("saved"); setSaveError(""); }}>Discard draft</button>}<button type="button" onClick={() => void persistDraft()}><Save size={15} /> Save now</button></div>}</main>
    </div>
    {projectFiles && <div className="notes-project-files-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && projectExportState !== "preparing" && localFolderState !== "syncing") setProjectFiles(null); }}><section className="notes-project-files-dialog" role="dialog" aria-modal="true" aria-labelledby="notes-project-files-title"><div className="notes-panel-heading"><div><span className="notes-eyebrow">Project files</span><h2 id="notes-project-files-title">{projectFiles.name}</h2></div><button type="button" aria-label="Close Project Files" onClick={() => { if (projectExportState !== "preparing" && localFolderState !== "syncing") setProjectFiles(null); }}><X size={18} /></button></div><p className="notes-muted">Download a copy of your podcast project to access its files on your computer. Local folders are synchronized only when you explicitly choose Sync Project to Local Folder.</p>{projectExportCounts && <div className="notes-project-files-summary"><span><strong>{projectExportCounts.episodes}</strong> episodes</span><span><strong>{projectExportCounts.notes}</strong> notes</span><span><strong>{projectExportCounts.attachments}</strong> attachments</span></div>}<div className="notes-project-files-structure"><FileArchive size={18} /><div><strong>Included when associated</strong><p>Project information, episode metadata, readable offline notes, and private note attachments.</p><small>Teleprompter scripts, recordings, artwork, scenes, and guest information are not included unless a verified project association exists.</small></div></div><div className="notes-local-folder-card"><div className="notes-local-folder-heading"><div><span className="notes-eyebrow">Local Project Folder</span><strong>{localProjectFolder ? localProjectFolder.folderName : "Not connected"}</strong></div><FolderOpen size={18} /></div>{supportsLocalProjectFolders() ? localProjectFolder ? <><p className="notes-muted">Connected as a permission-based local copy. Last sync: {localProjectFolder.lastSyncedAt ? formatDate(localProjectFolder.lastSyncedAt) : "Not yet synchronized"}.</p>{localProjectFolder.lastError && <p className="notes-project-files-status error" role="alert">{localProjectFolder.lastError}</p>}<div className="notes-project-files-actions"><button type="button" className="secondary-action" disabled={localFolderState === "syncing"} onClick={() => void connectProjectFolder(projectFiles)}>Change Project Folder</button><button type="button" className="secondary-action" disabled={localFolderState === "syncing"} onClick={() => setLocalFolderMessage(`Your browser cannot launch Finder or File Explorer directly. Open ${localProjectFolder.folderName} in your operating system's file manager.`)}>Open Project Folder</button><button type="button" className="primary-action" disabled={localFolderState === "syncing"} onClick={() => void syncProjectFolder(projectFiles)}>{localFolderState === "syncing" ? "Syncing…" : "Sync Project to Local Folder"}</button></div></> : <><p className="notes-muted">Choose an existing folder or create one in the browser’s native folder picker. StudioFlow will not write until you explicitly synchronize.</p><button type="button" className="primary-action" disabled={localFolderState === "selecting"} onClick={() => void connectProjectFolder(projectFiles)}>{localFolderState === "selecting" ? "Waiting for folder…" : "Set Local Project Folder"}</button></> : <><p className="notes-muted">This browser does not provide the permission-based folder writing API. Use Download Project for a standard ZIP copy that opens in Finder, File Explorer, or a Linux file manager.</p><button type="button" className="secondary-action" disabled>Local sync unavailable in this browser</button></>}{localFolderMessage && <p className={`notes-project-files-status ${localFolderState === "error" ? "error" : "ready"}`} role={localFolderState === "error" ? "alert" : "status"}>{localFolderMessage}</p>}</div>{projectExportMessage && <p className={`notes-project-files-status ${projectExportState}`} role={projectExportState === "error" ? "alert" : "status"}>{projectExportMessage}</p>}<div className="notes-project-files-actions"><button type="button" className="secondary-action" disabled={projectExportState === "preparing" || localFolderState === "syncing"} onClick={() => setProjectFiles(null)}>Close</button><button type="button" className="primary-action" disabled={projectExportState === "preparing" || localFolderState === "syncing"} onClick={() => void exportProject(projectFiles)}><Download size={16} /> {projectExportState === "preparing" ? "Preparing…" : "Download Project"}</button></div></section></div>}
    {historyOpen && <div className="notes-history-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setHistoryOpen(false); }}><section className="notes-history-dialog" role="dialog" aria-modal="true"><div className="notes-panel-heading"><div><span className="notes-eyebrow">Recoverable history</span><h2>Version history</h2></div><button type="button" onClick={() => setHistoryOpen(false)}><X size={18} /></button></div><p className="notes-muted">Restoring creates a new revision; your current work remains recoverable.</p>{revisions.map((revision) => <article className="notes-revision-card" key={revision.id}><div><strong>Version {revision.version}</strong><span>{formatDate(revision.createdAt)} · {revision.title}</span><p>{revision.bodyText.slice(0, 180) || "Empty note"}</p></div><button type="button" onClick={() => void restoreRevision(revision)}>Restore</button></article>)}</section></div>}
  </div>;
}
