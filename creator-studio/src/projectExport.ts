export type ProjectExportCollection = {
  id: string;
  parentId: string | null;
  name: string;
  collectionType: string;
  createdAt: string;
  updatedAt: string;
};

export type ProjectExportAttachment = {
  id: string;
  noteId: string;
  fileName: string;
  contentType: string;
  size: number;
  uploadedAt: string;
  url: string;
};

export type ProjectExportNote = {
  id: string;
  collectionId: string | null;
  title: string;
  bodyHtml: string;
  bodyText: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  attachments: ProjectExportAttachment[];
};

type ZipEntry = { name: string; bytes: Uint8Array; crc: number };

export type ProjectExportOmission = { resourceType: string; reason: string };

export type ProjectExportResult = {
  blob: Blob;
  fileName: string;
  files: Array<{ path: string; bytes: Uint8Array; contentType: string }>;
  included: Array<{ path: string; resourceType: string; size: number; sha256: string }>;
  omitted: ProjectExportOmission[];
};

const MAX_EXPORT_BYTES = 512 * 1024 * 1024;
const MAX_RESOURCE_BYTES = 50 * 1024 * 1024;

function sanitizeExportName(value: string, fallback: string): string {
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().replace(/^\.+$/, "");
  return (cleaned || fallback).slice(0, 150);
}

function uniquePath(path: string, used: Set<string>): string {
  if (!used.has(path)) { used.add(path); return path; }
  const dot = path.lastIndexOf(".");
  const stem = dot > path.lastIndexOf("/") ? path.slice(0, dot) : path;
  const extension = dot > path.lastIndexOf("/") ? path.slice(dot) : "";
  let index = 2;
  let candidate = `${stem} (${index})${extension}`;
  while (used.has(candidate)) candidate = `${stem} (${++index})${extension}`;
  used.add(candidate);
  return candidate;
}

function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function writeU16(view: DataView, offset: number, value: number): void { view.setUint16(offset, value, true); }
function writeU32(view: DataView, offset: number, value: number): void { view.setUint32(offset, value >>> 0, true); }
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer { const copy = new Uint8Array(bytes.byteLength); copy.set(bytes); return copy.buffer; }

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(entries: ZipEntry[]): Blob {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = utf8(entry.name);
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    writeU32(localView, 0, 0x04034b50);
    writeU16(localView, 4, 20);
    writeU16(localView, 6, 0x0800);
    writeU16(localView, 8, 0);
    writeU16(localView, 10, 0);
    writeU16(localView, 12, 0);
    writeU32(localView, 14, entry.crc);
    writeU32(localView, 18, entry.bytes.byteLength);
    writeU32(localView, 22, entry.bytes.byteLength);
    writeU16(localView, 26, name.length);
    writeU16(localView, 28, 0);
    local.set(name, 30);
    localParts.push(local, entry.bytes);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    writeU32(centralView, 0, 0x02014b50);
    writeU16(centralView, 4, 20);
    writeU16(centralView, 6, 20);
    writeU16(centralView, 8, 0x0800);
    writeU16(centralView, 10, 0);
    writeU16(centralView, 12, 0);
    writeU16(centralView, 14, 0);
    writeU32(centralView, 16, entry.crc);
    writeU32(centralView, 20, entry.bytes.byteLength);
    writeU32(centralView, 24, entry.bytes.byteLength);
    writeU16(centralView, 28, name.length);
    writeU16(centralView, 30, 0);
    writeU16(centralView, 32, 0);
    writeU16(centralView, 34, 0);
    writeU16(centralView, 36, 0);
    writeU32(centralView, 38, 0);
    writeU32(centralView, 42, offset);
    central.set(name, 46);
    centralParts.push(central);
    offset += local.byteLength + entry.bytes.byteLength;
  }
  const centralSize = centralParts.reduce((total, part) => total + part.byteLength, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  writeU32(endView, 0, 0x06054b50);
  writeU16(endView, 8, entries.length);
  writeU16(endView, 10, entries.length);
  writeU32(endView, 12, centralSize);
  writeU32(endView, 16, offset);
  writeU16(endView, 20, 0);
  return new Blob([...localParts, ...centralParts, end].map(toArrayBuffer), { type: "application/zip" });
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function relativePath(fromFile: string, targetFile: string): string {
  const fromParts = fromFile.split("/");
  fromParts.pop();
  const targetParts = targetFile.split("/");
  while (fromParts.length && targetParts.length && fromParts[0] === targetParts[0]) { fromParts.shift(); targetParts.shift(); }
  return `${"../".repeat(fromParts.length)}${targetParts.join("/")}` || "./";
}

function renderOfflineHtml(note: ProjectExportNote, bodyHtml: string, htmlPath: string, attachmentPaths: Map<string, string>): string {
  if (typeof window !== "undefined" && bodyHtml) {
    const parsed = new DOMParser().parseFromString(bodyHtml, "text/html");
    parsed.querySelectorAll<HTMLElement>("img[src],a[href]").forEach((element) => {
      const attribute = element.tagName.toLowerCase() === "img" ? "src" : "href";
      const value = element.getAttribute(attribute) || "";
      const attachment = note.attachments.find((item) => value === item.url || value.endsWith(`/api/notes/attachments/${item.id}`) || value.includes(item.id));
      const target = attachment ? attachmentPaths.get(attachment.id) : undefined;
      if (target) element.setAttribute(attribute, relativePath(htmlPath, target));
      else if (attribute === "href" && !/^(?:https?:|mailto:|#)/i.test(value)) element.setAttribute(attribute, "#");
    });
    bodyHtml = parsed.body.innerHTML;
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(note.title)}</title><style>body{max-width:860px;margin:40px auto;padding:0 24px;color:#20252d;font:16px/1.65 system-ui,sans-serif}h1{line-height:1.2}figure{margin:24px 0}img{max-width:100%;height:auto}figcaption{color:#68717d;font-size:.9em}table{border-collapse:collapse}td,th{border:1px solid #cbd1d8;padding:6px 9px}blockquote{border-left:4px solid #b9c6d8;padding-left:16px;color:#4a5563}</style></head><body><h1>${escapeHtml(note.title)}</h1><p><small>Exported from Creator Studio · Updated ${escapeHtml(note.updatedAt)}</small></p><main>${bodyHtml || "<p><em>Empty note</em></p>"}</main></body></html>`;
}

function escapeHtml(value: string): string { return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] || character); }

export async function downloadPodcastProject({
  project,
  collections,
  notes,
  fetchAttachment,
  onProgress,
}: {
  project: ProjectExportCollection;
  collections: ProjectExportCollection[];
  notes: ProjectExportNote[];
  fetchAttachment: (attachment: ProjectExportAttachment) => Promise<Blob>;
  onProgress?: (message: string) => void;
}): Promise<ProjectExportResult> {
  const descendants = new Set<string>([project.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const collection of collections) if (collection.parentId && descendants.has(collection.parentId) && !descendants.has(collection.id)) { descendants.add(collection.id); changed = true; }
  }
  const projectCollections = collections.filter((collection) => descendants.has(collection.id));
  const byId = new Map(projectCollections.map((collection) => [collection.id, collection]));
  const root = sanitizeExportName(project.name, "Podcast Project");
  const usedPaths = new Set<string>();
  const entries: ZipEntry[] = [];
  const files: ProjectExportResult["files"] = [];
  const included: ProjectExportResult["included"] = [];
  const omitted: ProjectExportOmission[] = [
    { resourceType: "teleprompter scripts", reason: "Scripts are stored by Studio ID in browser localStorage and have no verified podcast-project or episode association." },
    { resourceType: "recordings and uploaded media", reason: "Recordings and media are stored in StudioFlow browser-local IndexedDB/library records and have no verified podcast-project association." },
    { resourceType: "guest information and production scenes", reason: "Guest information and production scenes are Studio/room-scoped and are not associated with this Notes project." },
    { resourceType: "project artwork", reason: "Artwork is stored as Studio/broadcast media and has no verified podcast-project association." },
  ];
  let totalBytes = 0;
  const addEntry = async (path: string, bytes: Uint8Array, resourceType: string) => {
    totalBytes += bytes.byteLength;
    if (bytes.byteLength > MAX_RESOURCE_BYTES || totalBytes > MAX_EXPORT_BYTES) throw new Error("This project is too large for a safe browser download. Export smaller batches or remove large attachments and retry.");
    const unique = uniquePath(path, usedPaths);
    entries.push({ name: unique, bytes, crc: crc32(bytes) });
    files.push({ path: unique, bytes, contentType: resourceType === "project manifest" ? "application/json" : resourceType === "note" ? "text/html" : "application/octet-stream" });
    included.push({ path: unique, resourceType, size: bytes.byteLength, sha256: await sha256Hex(bytes) });
    return unique;
  };
  const collectionPath = (collection: ProjectExportCollection): string[] => {
    const names: string[] = [];
    let current: ProjectExportCollection | undefined = collection;
    while (current && current.id !== project.id) { names.unshift(sanitizeExportName(current.name, "Folder")); current = current.parentId ? byId.get(current.parentId) : undefined; }
    return names;
  };
  const noteFolder = (note: ProjectExportNote): string => {
    const collection = note.collectionId ? byId.get(note.collectionId) : undefined;
    const chain: ProjectExportCollection[] = [];
    let current = collection;
    while (current && current.id !== project.id) { chain.unshift(current); current = current.parentId ? byId.get(current.parentId) : undefined; }
    const episodeIndex = chain.findIndex((item) => item.collectionType === "episode");
    if (episodeIndex >= 0) return `${root}/Episodes/${chain.slice(episodeIndex).map((item) => sanitizeExportName(item.name, "Episode")).join("/")}/Notes`;
    return `${root}/Unassigned Project Files/Notes`;
  };
  const projectNotes = notes.filter((note) => note.status !== "trash" && (!note.collectionId || descendants.has(note.collectionId)) && (note.collectionId ? descendants.has(note.collectionId) : false));
  onProgress?.("Preparing project manifest…");
  for (const collection of projectCollections.filter((item) => item.id !== project.id && item.collectionType === "episode")) {
    const infoPath = `${root}/Episodes/${collectionPath(collection).join("/")}/Episode Information/collection.json`;
    await addEntry(infoPath, utf8(JSON.stringify({ id: collection.id, name: collection.name, parentId: collection.parentId, createdAt: collection.createdAt, updatedAt: collection.updatedAt }, null, 2)), "episode metadata");
  }
  for (const note of projectNotes) {
    onProgress?.(`Preparing ${note.title || "note"}…`);
    const folder = noteFolder(note);
    const fetchedAttachments: Array<{ attachment: ProjectExportAttachment; bytes: Uint8Array; path: string }> = [];
    for (const attachment of note.attachments) {
      if (attachment.size > MAX_RESOURCE_BYTES) { omitted.push({ resourceType: `attachment ${attachment.fileName}`, reason: "The attachment exceeds the verified safe browser-export limit of 50 MB." }); continue; }
      try {
        const blob = await fetchAttachment(attachment);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        fetchedAttachments.push({ attachment, bytes, path: `${folder}/Attachments/${sanitizeExportName(attachment.fileName, "attachment")}` });
      } catch (error) {
        omitted.push({ resourceType: `attachment ${attachment.fileName}`, reason: error instanceof Error ? error.message : "Attachment download failed." });
      }
    }
    const htmlPathName = `${folder}/${sanitizeExportName(note.title, "New Note")}.html`;
    const attachmentPaths = new Map(fetchedAttachments.map(({ attachment, path }) => [attachment.id, path]));
    await addEntry(htmlPathName, utf8(renderOfflineHtml(note, note.bodyHtml, htmlPathName, attachmentPaths)), "note");
    for (const { attachment, bytes, path } of fetchedAttachments) await addEntry(path, bytes, attachment.contentType.startsWith("image/") ? "embedded image" : "note attachment");
  }
  const manifest = {
    formatVersion: 1,
    project: { id: project.id, title: project.name },
    exportedAt: new Date().toISOString(),
    included,
    omitted,
    notes: projectNotes.map((note) => ({ id: note.id, title: note.title, collectionId: note.collectionId, createdAt: note.createdAt, updatedAt: note.updatedAt })),
    limitations: ["This is a local ZIP copy, not continuous synchronization.", "Only resources with a verified project association are included.", "The current export implementation is bounded to 50 MB per resource and 512 MB total."]
  };
  await addEntry(`${root}/Project Information/project-manifest.json`, utf8(JSON.stringify(manifest, null, 2)), "project manifest");
  return { blob: zipStored(entries), fileName: `${root.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "podcast-project"}.zip`, files, included, omitted };
}
