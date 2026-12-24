export type StorageProviderKind =
  | "browser"
  | "folder"
  | "google-drive"
  | "dropbox"
  | "icloud-folder";

export type LibraryStorageLocation = "browser" | "folder";
export type RecordingDestination = "browser" | "folder";

export type DevicePlatform = "iphone" | "ipad" | "android" | "desktop" | "unknown";

export type DeviceStorageCapabilities = {
  platform: DevicePlatform;
  deviceLabel: string;
  canChooseFolder: boolean;
  canSaveFile: boolean;
  canShareFiles: boolean;
};

export type RecordingStorageSettings = {
  libraryLocation: LibraryStorageLocation;
  recordingDestination: RecordingDestination;
  folderName: string | null;
  saveAutomatically: boolean;
  keepLocalBackup: boolean;
  removeTemporaryCopy: boolean;
};

export const defaultRecordingStorageSettings: RecordingStorageSettings = {
  libraryLocation: "browser",
  recordingDestination: "browser",
  folderName: null,
  saveAutomatically: true,
  keepLocalBackup: true,
  removeTemporaryCopy: false
};

export interface StudioWritableFileStream {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
  abort?: (reason?: unknown) => Promise<void>;
}

export interface StudioFileHandle {
  readonly kind: "file";
  readonly name: string;
  createWritable(options?: { keepExistingData?: boolean }): Promise<StudioWritableFileStream>;
  getFile(): Promise<File>;
  remove?: () => Promise<void>;
}

export interface StudioDirectoryHandle {
  readonly kind: "directory";
  readonly name: string;
  queryPermission?: (descriptor?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<StudioFileHandle>;
}

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: "read" | "readwrite";
    startIn?: string;
  }) => Promise<StudioDirectoryHandle>;
};

export const storageProviderCatalog: Array<{
  kind: StorageProviderKind;
  label: string;
  status: "supported" | "fallback" | "requires-setup";
  detail: string;
}> = [
  {
    kind: "browser",
    label: "Local Browser Storage",
    status: "supported",
    detail: "IndexedDB recordings, checkpoints, and uploaded media."
  },
  {
    kind: "folder",
    label: "Computer Folder / External Drive",
    status: "fallback",
    detail: "Available through the File System Access API in supported secure-context browsers."
  },
  {
    kind: "google-drive",
    label: "Google Drive",
    status: "requires-setup",
    detail: "Requires verified OAuth client, provider integration, and resumable upload handling."
  },
  {
    kind: "dropbox",
    label: "Dropbox",
    status: "requires-setup",
    detail: "Requires verified OAuth app, provider integration, and resumable upload handling."
  },
  {
    kind: "icloud-folder",
    label: "iCloud Drive Folder",
    status: "fallback",
    detail: "Use a user-selected local iCloud Drive folder where the browser exposes it."
  }
];

export function supportsDirectoryStorage(): boolean {
  return typeof window !== "undefined" && typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function";
}

type ShareCapableNavigator = Navigator & {
  canShare?: (data?: ShareData) => boolean;
  share?: (data?: ShareData) => Promise<void>;
};

export function detectDeviceStorageCapabilities(): DeviceStorageCapabilities {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      platform: "unknown",
      deviceLabel: "My Device",
      canChooseFolder: false,
      canSaveFile: false,
      canShareFiles: false
    };
  }
  const userAgent = navigator.userAgent.toLowerCase();
  const isIPad = /ipad/.test(userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isIPhone = /iphone/.test(userAgent);
  const isAndroid = /android/.test(userAgent);
  const platform: DevicePlatform = isIPad ? "ipad" : isIPhone ? "iphone" : isAndroid ? "android" : "desktop";
  const deviceLabel = platform === "iphone"
    ? "My iPhone"
    : platform === "ipad"
      ? "My iPad"
      : platform === "android"
        ? "My Android Device"
        : "My Device";
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  const filePicker = (window as typeof window & { showSaveFilePicker?: unknown }).showSaveFilePicker;
  const shareNavigator = navigator as ShareCapableNavigator;
  const shareProbe = typeof File !== "undefined" ? new File(["studioflow"], "studioflow-share-test.txt", { type: "text/plain" }) : null;
  const canShareFiles = typeof shareNavigator.share === "function" &&
    (!shareNavigator.canShare || (shareProbe ? shareNavigator.canShare({ files: [shareProbe] }) : false));
  return {
    platform,
    deviceLabel,
    canChooseFolder: typeof picker === "function",
    canSaveFile: typeof filePicker === "function",
    canShareFiles
  };
}

export async function chooseDirectoryStorage(): Promise<StudioDirectoryHandle> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) throw new Error("Folder storage is not supported by this browser. Use Local Browser Storage or Download.");
  return picker({ id: "studioflow-recordings", mode: "readwrite" });
}

export async function ensureDirectoryPermission(
  handle: StudioDirectoryHandle,
  request = false
): Promise<boolean> {
  const descriptor = { mode: "readwrite" as const };
  if (handle.queryPermission && (await handle.queryPermission(descriptor)) === "granted") return true;
  if (!request || !handle.requestPermission) return false;
  return (await handle.requestPermission(descriptor)) === "granted";
}

export function createRecordingFileName(title: string, source: "Program" | "Backstage"): string {
  const safeTitle = title.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "studioflow-recording";
  const sourceName = source.toLowerCase();
  const unique = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().slice(0, 8)
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${safeTitle}-${sourceName}-${Date.now()}-${unique}.webm`;
}
