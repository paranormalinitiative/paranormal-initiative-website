import type { ProjectExportCollection, ProjectExportNote, ProjectExportResult, ProjectExportAttachment } from "./projectExport";
import { downloadPodcastProject } from "./projectExport";

export type LocalProjectFolderRecord = {
  projectId: string;
  projectName: string;
  folderName: string;
  handle: FileSystemDirectoryHandle;
  connectedAt: string;
  lastSyncedAt: string | null;
  lastFiles: Record<string, string>;
  lastStatus: "connected" | "synced" | "error";
  lastError?: string;
};

type LocalProjectFolderInput = {
  project: ProjectExportCollection;
  collections: ProjectExportCollection[];
  notes: ProjectExportNote[];
  fetchAttachment: (attachment: ProjectExportAttachment) => Promise<Blob>;
  onProgress?: (message: string) => void;
};

type FolderPickerWindow = Window & {
  showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
};

type PermissionedDirectoryHandle = FileSystemDirectoryHandle & {
  queryPermission: (descriptor?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  requestPermission: (descriptor?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
};

const DB_NAME = "studioflow-project-folders";
const STORE_NAME = "connections";
const supportsIndexedDb = typeof window !== "undefined" && typeof window.indexedDB !== "undefined";

export function supportsLocalProjectFolders(): boolean {
  return typeof window !== "undefined" && typeof (window as FolderPickerWindow).showDirectoryPicker === "function" && supportsIndexedDb;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!supportsIndexedDb) { reject(new Error("This browser cannot persist local project-folder connections.")); return; }
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: "projectId" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Unable to open local project-folder storage."));
  });
}

async function readRecord(projectId: string): Promise<LocalProjectFolderRecord | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(projectId);
    request.onsuccess = () => resolve((request.result as LocalProjectFolderRecord | undefined) || null);
    request.onerror = () => reject(request.error || new Error("Unable to load the local project-folder connection."));
    request.transaction?.addEventListener("complete", () => db.close(), { once: true });
  });
}

async function writeRecord(record: LocalProjectFolderRecord): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Unable to save the local project-folder connection."));
  }).finally(() => db.close());
}

export async function loadProjectFolder(projectId: string): Promise<LocalProjectFolderRecord | null> {
  if (!supportsIndexedDb) return null;
  try { return await readRecord(projectId); } catch { return null; }
}

export async function chooseProjectFolder(project: ProjectExportCollection): Promise<LocalProjectFolderRecord> {
  if (!supportsLocalProjectFolders()) throw new Error("Direct local folder access is unavailable in this browser. Use Download Project to create a ZIP copy instead.");
  const picker = (window as FolderPickerWindow).showDirectoryPicker;
  if (!picker) throw new Error("Direct local folder access is unavailable in this browser. Use Download Project to create a ZIP copy instead.");
  const handle = await picker({ mode: "readwrite" });
  const record: LocalProjectFolderRecord = {
    projectId: project.id,
    projectName: project.name,
    folderName: handle.name,
    handle,
    connectedAt: new Date().toISOString(),
    lastSyncedAt: null,
    lastFiles: {},
    lastStatus: "connected",
  };
  await writeRecord(record);
  return record;
}

async function ensurePermission(handle: FileSystemDirectoryHandle): Promise<void> {
  const permissioned = handle as PermissionedDirectoryHandle;
  const query = await permissioned.queryPermission({ mode: "readwrite" });
  if (query === "granted") return;
  const request = await permissioned.requestPermission({ mode: "readwrite" });
  if (request !== "granted") throw new Error("Folder write permission was not granted. Your StudioFlow project was not synchronized.");
}

async function hashBytes(bytes: Uint8Array): Promise<string> {
  const buffer = new Uint8Array(bytes.byteLength);
  buffer.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", buffer.buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safePathParts(path: string): string[] {
  const parts = path.split("/").filter(Boolean);
  if (!parts.length || parts.some((part) => part === "." || part === ".." || part.includes("\\") || /[\u0000-\u001f]/.test(part))) throw new Error("The export contained an unsafe local path.");
  return parts;
}

async function getDirectory(root: FileSystemDirectoryHandle, parts: string[]): Promise<FileSystemDirectoryHandle> {
  let current = root;
  for (const part of parts) current = await current.getDirectoryHandle(part, { create: true });
  return current;
}

async function readExistingFile(directory: FileSystemDirectoryHandle, name: string): Promise<Uint8Array | null> {
  try {
    const file = await (await directory.getFileHandle(name)).getFile();
    return new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    if (error instanceof DOMException && (error.name === "NotFoundError" || error.name === "NotAllowedError")) return null;
    return null;
  }
}

async function writeFile(directory: FileSystemDirectoryHandle, name: string, bytes: Uint8Array): Promise<void> {
  const fileHandle = await directory.getFileHandle(name, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await writable.write(copy);
    await writable.close();
  } catch (error) {
    try { await writable.abort(); } catch { /* best effort */ }
    throw error;
  }
}

function conflictPath(path: string, existing: Set<string>): string {
  const parts = safePathParts(path);
  const original = parts.pop() || "file";
  const dot = original.lastIndexOf(".");
  const stem = dot > 0 ? original.slice(0, dot) : original;
  const extension = dot > 0 ? original.slice(dot) : "";
  let index = 1;
  let candidate = [...parts, `${stem} (StudioFlow copy)${extension}`].join("/");
  while (existing.has(candidate)) candidate = [...parts, `${stem} (StudioFlow copy ${++index})${extension}`].join("/");
  existing.add(candidate);
  return candidate;
}

export type LocalProjectSyncResult = {
  included: number;
  skipped: number;
  conflicts: string[];
  result: ProjectExportResult;
  record: LocalProjectFolderRecord;
};

export async function syncProjectToLocalFolder(input: LocalProjectFolderInput, existingRecord: LocalProjectFolderRecord): Promise<LocalProjectSyncResult> {
  await ensurePermission(existingRecord.handle);
  const result = await downloadPodcastProject(input);
  const existingPaths = new Set<string>();
  const conflicts: string[] = [];
  const nextFiles = { ...existingRecord.lastFiles };
  let included = 0;
  let skipped = 0;
  for (const file of result.files) {
    input.onProgress?.(`Writing ${file.path}…`);
    const parts = safePathParts(file.path);
    const name = parts.pop() || "file";
    const directory = await getDirectory(existingRecord.handle, parts);
    const existing = await readExistingFile(directory, name);
    const desiredHash = await hashBytes(file.bytes);
    if (existing) {
      const currentHash = await hashBytes(existing);
      if (currentHash === desiredHash) { nextFiles[file.path] = desiredHash; skipped += 1; existingPaths.add(file.path); continue; }
      if (existingRecord.lastFiles[file.path] && existingRecord.lastFiles[file.path] === currentHash) {
        await writeFile(directory, name, file.bytes);
        nextFiles[file.path] = desiredHash;
        included += 1;
        existingPaths.add(file.path);
        continue;
      }
      const safeConflict = conflictPath(file.path, existingPaths);
      const conflictParts = safePathParts(safeConflict);
      const conflictName = conflictParts.pop() || "file";
      await writeFile(await getDirectory(existingRecord.handle, conflictParts), conflictName, file.bytes);
      conflicts.push(safeConflict);
      continue;
    }
    await writeFile(directory, name, file.bytes);
    nextFiles[file.path] = desiredHash;
    included += 1;
    existingPaths.add(file.path);
  }
  const record: LocalProjectFolderRecord = { ...existingRecord, projectName: input.project.name, lastSyncedAt: new Date().toISOString(), lastFiles: nextFiles, lastStatus: conflicts.length ? "error" : "synced", lastError: conflicts.length ? `${conflicts.length} local file conflict${conflicts.length === 1 ? "" : "s"} preserved as StudioFlow copies.` : undefined };
  await writeRecord(record);
  return { included, skipped, conflicts, result, record };
}
