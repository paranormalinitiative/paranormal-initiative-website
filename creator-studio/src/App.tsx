import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Calendar,
  AlignLeft,
  BookOpenText,
  ChevronDown,
  CircleDot,
  ClipboardList,
  Copy,
  Download,
  FileVideo,
  FileText,
  Gauge,
  Home,
  Image,
  Info,
  Italic,
  LayoutGrid,
  Library,
  LogOut,
  Mic,
  Mic2,
  MicOff,
  Music2,
  MessageSquare,
  MonitorUp,
  MoreVertical,
  Palette,
  PanelTop,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  ScreenShare,
  Settings,
  Shapes,
  Square,
  Sparkles,
  Type,
  Upload,
  Trash2,
  UserRound,
  Volume2,
  Users,
  Video,
  VideoOff,
  HardDrive
} from "lucide-react";
import {
  siFacebook,
  siInstagram,
  siKick,
  siLinkedin,
  siOdysee,
  siRumble,
  siTwitch,
  siVimeo,
  siX,
  siYoutube
} from "simple-icons";
import type { CSSProperties, DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import { Fragment, forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as SelfieSegmentationModule from "@mediapipe/selfie_segmentation";
import type { SelfieSegmentation as SelfieSegmentationType } from "@mediapipe/selfie_segmentation";
import { StudioMedia, useMediaDevices } from "./useMediaDevices";
import type { AudioProcessingSettings, CameraResolution } from "./useMediaDevices";
import { VoiceFxPanel, VoiceFxSettingsPanel } from "./VoiceFxPanel";
import { createDefaultCustomLayout, LayoutEditor, type StudioCustomLayout, type StudioLayoutSlot, type LayoutSlotKind } from "./LayoutEditor";
import { NovaEditView } from "./NovaEditView";
import { drawNovaPresentationSlide, parseStudioNovaPresentation, type StudioNovaPresentation } from "./novaPresentationRenderer";
import { NotesView } from "./NotesView";
import type { VoiceFxController } from "./voiceFx";
import { useVoiceFx } from "./voiceFx";
import blackWavesBackground from "./assets/BlackWaves.png";
import blackMountainsBackground from "./assets/BlackMountains.png";
import bluePinkGradientBackground from "./assets/BluePinkGradient.png";
import cyanSkyBackground from "./assets/CyanSky.png";
import cyanWavesBackground from "./assets/CyanWaves.png";
import halloween1Background from "./assets/Halloween1.png";
import halloween2Background from "./assets/Halloween2.png";
import nebulaBackground from "./assets/Nebula.png";
import planetsBackground from "./assets/Planets.png";
import sfIconLogo from "./assets/SFIcon.png";
import { loadPdfDocument, renderPdfPage, type StudioPdfDocument } from "./pdfRenderer";
import {
  drawVideoTimerTheme,
  isVideoTimerTheme,
  VIDEO_TIMER_DURATIONS,
  VIDEO_TIMER_THEMES,
  type VideoTimerTheme
} from "./videoTimerThemes";
import {
  chooseDirectoryStorage,
  createRecordingFileName,
  defaultRecordingStorageSettings,
  detectDeviceStorageCapabilities,
  ensureDirectoryPermission,
  supportsDirectoryStorage,
  storageProviderCatalog,
  type RecordingStorageSettings,
  type StudioDirectoryHandle,
  type StudioFileHandle,
  type StudioWritableFileStream
} from "./storageLocations";

type Route = "home" | "destinations" | "setup" | "studio" | "library" | "guest" | "teleprompter" | "notes" | "dashboard" | "nova-edit";
type BroadcastKind = "live" | "recording" | "webinar";
type Destination =
  | "YouTube"
  | "Facebook"
  | "Rumble"
  | "Twitch"
  | "LinkedIn"
  | "Instagram"
  | "X"
  | "Kick"
  | "Vimeo"
  | "Odysee"
  | "Custom RTMP";
type SoundEffectId = "applause" | "bounce" | "heartbeat" | "gong" | "drum-roll";
type StreamingState = "idle" | "starting" | "streaming" | "reconnecting" | "stopping" | "error";
type BroadcastSource = "studio" | "prerecorded";

type TpiSyncAction = "sync" | "publish" | "unpublish" | "cancel" | "refresh";

type TpiSyncState = {
  broadcastId: string;
  listingId?: string;
  channelId?: string;
  revision?: number;
  listingStatus?: string;
  serverStatus?: string;
  availability?: string;
  visibility?: string;
  syncState: "local-only" | "syncing" | "synced-draft" | "published" | "sync-failed" | "conflict" | "cancelled" | "replay-available";
  lastSyncedAt?: string;
  lastSyncError?: string;
  pendingOperation?: { action: TpiSyncAction; queuedAt: string; attemptCount: number };
  conflictSnapshot?: { revision?: number; title?: string; scheduledAt?: string | null; listingStatus?: string };
};

type TpiBroadcastPayload = {
  id: string;
  listingId?: string;
  channelId?: string | null;
  title?: string;
  scheduledAt?: string | null;
  listingStatus?: string;
  status?: string;
  availability?: string;
  visibility?: string;
  revision?: number;
  syncVersion?: number;
  lastSyncAt?: string | null;
  replayPublished?: boolean;
};

type PreRecordedVideoSelection = {
  file: Blob;
  previewUrl: string;
  fileName: string;
  mimeType: string;
  size: number;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean | null;
};

type Broadcast = {
  id: string;
  kind: BroadcastKind;
  title: string;
  createdAt: string;
  scheduledAt?: string;
  durationMinutes?: number;
  source?: BroadcastSource;
  sourceMediaKey?: string;
  sourceMediaFileName?: string;
  sourceMediaDuration?: number;
  sourceMediaMimeType?: string;
  sourceMediaHasAudio?: boolean | null;
  sourceMediaBlob?: Blob;
  destination?: Destination;
  description?: string;
  destinations?: DestinationConfig[];
  thumbnailKey?: string;
  startedAt?: string;
  endedAt?: string;
  actualDurationMs?: number;
  failureReason?: string;
  status?: "draft" | "scheduled" | "ready" | "live" | "completed" | "failed";
  tpiSync?: TpiSyncState;
  /** Owning Studio host record ID (TPI-STUDIOFLOW-087 production ownership). */
  studioId?: string;
  /** True for livestream/recording/webinar productions; Studio host records omit it. */
  isProduction?: boolean;
};

type StudioActivationResult = {
  ok: boolean;
  broadcastId?: string;
  reason?: string;
};

type StudioActivationRequest = {
  workspaceId?: string;
  broadcastId: string;
  title?: string;
  configuration?: {
    videoTimerTheme?: unknown;
    videoTimerDuration?: unknown;
  };
  // TPI-STUDIOFLOW-088: background activations (boot-time Studio replay and
  // active-identity convergence) restore state but must never navigate the
  // application after the owner has taken control of the interface.
  background?: boolean;
};

type StudioActivationBridge = (
  request: StudioActivationRequest
) => Promise<StudioActivationResult>;

declare global {
  interface Window {
    __tpiStudioFlowActivateBroadcast?: StudioActivationBridge;
    __tpiStudioFlowVideoTimerConfiguration?: () => { theme: VideoTimerTheme; duration: number };
  }
}

type BroadcastEditChanges = Partial<Pick<Broadcast, "title" | "description" | "scheduledAt" | "destinations" | "thumbnailKey">> & {
  thumbnail?: Blob | null;
};

type DestinationConfig = {
  id: string;
  destinationName: string;
  platform: Destination;
  rtmpUrl: string;
  streamKey: string;
  interactionUrl?: string;
  streamLabel?: string;
  connectionId?: string;
  providerManaged?: boolean;
};

type SocialProvider = "facebook" | "youtube";
type SocialProviderInfo = {
  provider: SocialProvider;
  label: string;
  configured: boolean;
  capabilities: { connect: boolean; startLivestream: boolean };
};
type SocialDestinationConnection = {
  id: string;
  provider: SocialProvider;
  providerAccountId: string;
  displayName: string;
  status: string;
};

type CreateLiveStreamPayload = {
  title: string;
  description: string;
  source: BroadcastSource;
  destinations: DestinationConfig[];
  scheduledAt: string | null;
  orientation: "landscape" | "portrait";
  thumbnail: Blob | null;
  preRecorded: PreRecordedVideoSelection | null;
  /** Owning Studio key (TPI-STUDIOFLOW-087); null = explicitly unassigned. */
  studioId: string | null;
};

/** One Studio identity as resolved by the maintained workspace bridge. */
type StudioEntry = {
  key: string;
  workspaceId: string | null;
  title: string;
  studioNumber: number | null;
  source: "server" | "browser";
  archived: boolean;
  version: number | null;
};

function readStudioEntries(fallbackBroadcasts: Broadcast[] = []): StudioEntry[] {
  const bridge = (window as unknown as {
    __tpiStudioWorkspace?: { listStudios?: () => StudioEntry[] }
  }).__tpiStudioWorkspace;
  if (bridge && typeof bridge.listStudios === "function") {
    try {
      // The maintained workspace bridge is authoritative whenever it is
      // mounted: it knows server-saved Studios, archived Studios, and which
      // browser records are already bound to server workspaces.
      return bridge.listStudios() || [];
    } catch {
      // Fall through to the local derivation below.
    }
  }
  return deriveStudioEntries(fallbackBroadcasts);
}

// Without the maintained bridge (plain local development), browser-only
// Studio hosts are the broadcast records that are not productions.
function deriveStudioEntries(broadcasts: Broadcast[]): StudioEntry[] {
  return broadcasts
    .filter((broadcast) => !broadcast.studioId && broadcast.isProduction !== true)
    .map((broadcast) => ({
      key: broadcast.id,
      workspaceId: null,
      title: broadcast.title,
      studioNumber: null,
      source: "browser" as const,
      archived: false,
      version: null
    }));
}

type LibraryItem = {
  id: string;
  broadcastId?: string;
  /** Owning Studio host record ID (TPI-STUDIOFLOW-087 production ownership). */
  studioId?: string;
  title: string;
  duration: string;
  completedAt?: string;
  previewUrl?: string;
  thumbnailUrl?: string;
  recordingBlobKey?: string;
  fileHandleKey?: string;
  fileName?: string;
  fileSize?: number;
  storageLocation?: "browser" | "folder";
  source: "Program" | "Backstage";
};

type RecordingSource = "Program" | "Backstage";

type RecordingCheckpoint = {
  sessionId: string;
  broadcastId?: string;
  title: string;
  source: RecordingSource;
  startedAt: number;
  updatedAt: number;
  mimeType: string;
  chunkCount: number;
};

type ActiveFolderRecording = {
  fileHandle: StudioFileHandle;
  writer: StudioWritableFileStream;
  fileName: string;
  bytesWritten: number;
  writeFailed: boolean;
};

type StoredRecordingChunk = {
  index: number;
  blob: Blob;
};

type StudioBanner = {
  id: string;
  text: string;
};

type PrivateChatMessage = {
  id: string;
  author: string;
  text: string;
  time: string;
};

type StudioComment = {
  id: string;
  author: string;
  text: string;
  broadcastId?: string;
  parentId?: string | null;
  memberId?: string;
  avatarUrl?: string;
  status?: string;
  starred?: boolean;
  displayed?: boolean;
  createdAt?: string;
  source?: string;
};

type LiveInteractionState = "disconnected" | "connecting" | "connected" | "error";

type VideoClipAsset = {
  blobKey: string;
  fileName: string;
  kind: "intro" | "outro";
  previewUrl?: string;
  serverAssetId?: string;
  serverUrl?: string;
  size: number;
  title: string;
  uploadedAt: string;
};

type MusicTrackAsset = {
  blobKey: string;
  fileName: string;
  previewUrl?: string;
  serverAssetId?: string;
  serverUrl?: string;
  size: number;
  title: string;
  uploadedAt: string;
};

type BackgroundAsset = {
  id: string;
  name: string;
  image?: string;
};

type CustomBackgroundAsset = {
  blobKey: string;
  fileName: string;
  mediaType?: "image" | "video";
  previewUrl?: string;
  size: number;
  title: string;
  uploadedAt: string;
};

type CustomLogoAsset = {
  blobKey: string;
  fileName: string;
  previewUrl?: string;
  size: number;
  title: string;
  uploadedAt: string;
};

type OverlayAsset = {
  blobKey: string;
  fileName: string;
  id: string;
  previewUrl?: string;
  size: number;
  title: string;
  uploadedAt: string;
};

type LogoPlacement = "top-left" | "top-right";
type NameplateStyle = "rounded" | "bar" | "minimal";
type BroadcastTheme = "bubble" | "classic" | "minimal" | "block";
type BroadcastTextSize = "small" | "default" | "large";
type BroadcastFont = "theme" | "system" | "serif" | "mono";
type CameraFallbackStyle = "standard" | "alternate" | "avatar";
type BrandPresetId = "studioflow" | "classic" | "minimal" | "broadcast" | "custom";

type StudioStyleSettings = {
  accentColor: string;
  brandPreset: BrandPresetId;
  cameraFallbackStyle: CameraFallbackStyle;
  fontFamily: BroadcastFont;
  nameplateStyle: NameplateStyle;
  roundedCorners: boolean;
  showDisplayNames: boolean;
  showHeadlines: boolean;
  textSize: BroadcastTextSize;
  theme: BroadcastTheme;
};

type WidgetPlacement = "top-left" | "top-right" | "bottom-left" | "bottom-right";

type StudioWidgetSettings = {
  countdownMinutes: number;
  countdownStartedAt: number | null;
  placement: WidgetPlacement;
  showClock: boolean;
  showCountdown: boolean;
  showElapsed: boolean;
};

type SoundEffectAsset = {
  id: SoundEffectId;
  name: string;
  detail: string;
};

type CustomSoundAsset = {
  blobKey: string;
  fileName: string;
  size: number;
  title: string;
  uploadedAt: string;
};

type StudioProfile = {
  displayName: string;
  headline: string;
};

type TeleprompterScript = {
  id: string;
  studioId?: string;
  title: string;
  body: string;
  updatedAt: string;
};

type TeleprompterSettings = {
  countdown: number;
  fontSize: number;
  lineHeight: number;
  mirror: boolean;
  speed: number;
};

type RecordingPreferences = {
  recordBackstageAutomatically: boolean;
  resumeBackstageAfterShow: boolean;
  saveBackstageSeparately: boolean;
};

// TPI-STUDIOFLOW-035: truthful recording save status. "saved" is only ever set
// after the actual save/upload operation completed; "awaiting-action" means a
// destination problem is waiting on the creator's decision.
type RecordingSavePhase = "recording" | "preparing" | "saving" | "saved" | "failed" | "awaiting-action";

type RecordingSaveStatus = {
  phase: RecordingSavePhase;
  source: "Program" | "Backstage";
  title: string;
  plannedDestination: string;
  destination: string;
  fileName?: string;
  fileSize?: number;
  durationLabel?: string;
  reason?: string;
  recordedAt: number;
  savedAt?: number;
};

type StudioGeneralSettings = {
  showInformativeMessages: boolean;
  shiftVideosForOverlays: boolean;
  showAudioAvatars: boolean;
  autoAddPresentedMedia: boolean;
};

type RtmpDestinationConfig = {
  destinationName: string;
  rtmpUrl: string;
  streamKey: string;
};

type ProgramOrientation = "landscape" | "portrait" | "square";

type ProgramOutputSettings = {
  resolution: "720p" | "1080p" | "2160p";
  orientation: ProgramOrientation;
};

type VisualEffectsSettings = {
  backgroundId: string;
  filter: "none" | "pop" | "bw" | "vintage" | "cinematic" | "studioflow" | "warm" | "cool" | "soft" | "bright";
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  exposure: number;
  highlights: number;
  shadows: number;
  vibrance: number;
  sharpness: number;
  enhanceSkin: boolean;
};

type GuestPermissionSettings = {
  canStreamToOwnDestination: boolean;
  canSeeViewerComments: boolean;
  playEntrySound: boolean;
  mustAuthenticate: boolean;
  canControlSlides: boolean;
};

type RtmpSessionStatus = {
  bytesReceived: number;
  destinationName: string;
  error: string;
  id: string;
  startedAt: string | null;
  status: "ready" | "streaming" | "stopping" | "stopped" | "error";
  title: string;
};

type RoomBridgeStatus = {
  clientCount: number;
  guestCount: number;
  guests: GuestPresence[];
  recentSignals: Array<{ guestId: string; type: string }>;
  roomId: string;
  signalCount: number;
};

type GuestConnectionState = RTCPeerConnectionState | "waiting";

// Per-show guest invite code: unique per live stream / recording / webinar,
// valid until the host ends the show. The relay (functions/api room-codes)
// stores the lifecycle so links from earlier shows expire.
type RoomCodeState = {
  code: string;
  roomId: string;
  status: "active" | "ended";
  reason?: string;
  createdAt?: number;
};

type RoomCodeValidation = {
  valid: boolean;
  reason?: string;
  code?: string;
  roomId?: string;
};

type SettingsTab = "general" | "camera" | "audio" | "visual" | "recording" | "storage" | "hotkeys" | "guests" | "voice-fx" | "layouts";
type SceneKind = "intro" | "demo" | "outro";
type StageLayoutKey = "speaker" | "split" | "grid" | "spotlight" | "screen" | "pip" | "news" | "cinema";

type StudioScene = {
  id: string;
  kind: SceneKind;
  title: string;
  layout?: string;
  customLayout?: StudioCustomLayout;
};

type ScenePanelItemKind = "intro" | "timer" | "scene" | "music" | "video-clip" | "outro" | "teleprompter-script" | "nova-presentation";

type ScenePanelItem = {
  id: string;
  kind: ScenePanelItemKind;
  title: string;
  sceneId?: string;
  teleprompterScriptId?: string;
  novaPresentationId?: string;
  novaPresentation?: StudioNovaPresentation;
  slot?: number;
  skipped?: boolean;
  opening?: boolean;
  closing?: boolean;
};

// TPI-STUDIOFLOW-037 Addendum C: Background Music rows are first-class panel
// items. Their stable identity derives from the music binding they serve
// ("after-intro" for Sol's handoff, otherwise the scene id), never from their
// visual position, so reordering a music row can never change its assignment,
// its scene association, or its playback lifecycle.
function sceneMusicBindingFor(item: ScenePanelItem): string {
  return item.kind === "intro" ? "after-intro" : item.sceneId || "";
}

function sceneMusicPanelId(binding: string): string {
  return `music:${binding}`;
}

function defaultScenePanelItems(scenes: StudioScene[]): ScenePanelItem[] {
  const items: ScenePanelItem[] = [
    { id: "intro", kind: "intro", title: "Intro Video", sceneId: "intro", opening: true }
  ];
  for (const scene of scenes.filter((scene) => scene.kind === "demo")) {
    items.push({ id: `scene:${scene.id}`, kind: "scene", title: scene.title, sceneId: scene.id });
  }
  items.push({ id: "outro", kind: "outro", title: "Outro Video", sceneId: "outro", closing: true });
  return items;
}

function normalizeScenePanelItems(value: unknown, scenes: StudioScene[]): ScenePanelItem[] {
  // A missing key means this is a new Studio and should receive the simple
  // Intro -> Scene 1 -> Scene 2 -> Outro arrangement. An empty array is a
  // deliberate creator choice after removing every shortcut and must remain
  // empty across hydration and workspace restoration.
  if (!Array.isArray(value)) return defaultScenePanelItems(scenes);
  const validKinds = new Set<ScenePanelItemKind>(["intro", "timer", "scene", "music", "video-clip", "outro", "teleprompter-script", "nova-presentation"]);
  const seen = new Set<string>();
  const items = value.flatMap((raw): ScenePanelItem[] => {
    if (!raw || typeof raw !== "object") return [];
    const candidate = raw as Record<string, unknown>;
    const kind = candidate.kind as ScenePanelItemKind;
    if (!validKinds.has(kind)) return [];
    const rawSceneId = typeof candidate.sceneId === "string" ? candidate.sceneId : "";
    const sceneExists = rawSceneId === "after-intro" || scenes.some((scene) => scene.id === rawSceneId);
    const sceneId = rawSceneId && sceneExists ? rawSceneId : undefined;
    if (kind === "music" && !sceneId) return [];
    // TPI-STUDIOFLOW-125: a Teleprompter script shortcut carries the script it
    // opens. Without that reference the row has no meaning, so it is dropped.
    const teleprompterScriptId = typeof candidate.teleprompterScriptId === "string" && candidate.teleprompterScriptId.trim()
      ? candidate.teleprompterScriptId.trim().slice(0, 160)
      : undefined;
    if (kind === "teleprompter-script" && !teleprompterScriptId) return [];
    const novaPresentationId = typeof candidate.novaPresentationId === "string" && candidate.novaPresentationId.trim()
      ? candidate.novaPresentationId.trim().slice(0, 160)
      : undefined;
    if (kind === "nova-presentation" && !novaPresentationId) return [];
    const novaPresentation = kind === "nova-presentation" ? parseStudioNovaPresentation(candidate.novaPresentation) ?? undefined : undefined;
    const id = kind === "music"
      ? sceneMusicPanelId(sceneId as string)
      : kind === "nova-presentation"
        ? `nova-presentation:${novaPresentationId}`
      : typeof candidate.id === "string" && candidate.id.trim()
        ? candidate.id.trim().slice(0, 120)
        : "";
    if (!id || seen.has(id)) return [];
    const title = kind === "music"
      ? "Background Music"
      : typeof candidate.title === "string" && candidate.title.trim()
        ? candidate.title.trim().slice(0, 120)
        : kind === "timer" ? "Countdown Timer" : kind === "video-clip" ? "Video Clip" : kind === "teleprompter-script" ? "Teleprompter Script" : kind === "nova-presentation" ? "Nova Presentation" : kind[0].toUpperCase() + kind.slice(1);
    const slot = Number.isInteger(candidate.slot) && Number(candidate.slot) >= 4 && Number(candidate.slot) < 50
      ? Number(candidate.slot)
      : undefined;
    if (kind === "scene" && !sceneId) return [];
    if (kind === "video-clip" && slot === undefined) return [];
    seen.add(id);
    return [{ id, kind, title, sceneId, teleprompterScriptId, novaPresentationId, novaPresentation, slot, skipped: candidate.skipped === true, opening: candidate.opening === true, closing: candidate.closing === true }];
  });
  const composed = items;
  // Music rows are explicit panel shortcuts. Do not recreate one after a
  // creator removes it; the assignment remains in the existing music system
  // and can be exposed again through Add production item.
  const result: ScenePanelItem[] = [];
  for (const item of composed) {
    if (item.kind === "music") {
      const binding = item.sceneId || "";
      const owned = composed.some((candidate) => candidate.id !== item.id
        && ((candidate.kind === "intro" && binding === "after-intro") || (candidate.kind === "scene" && candidate.sceneId === binding)));
      if (!owned) continue;
    }
    result.push(item);
  }
  return result;
}

function upsertNovaPresentationScenePanelItem(
  items: ScenePanelItem[],
  id: string,
  title: string,
  rawPresentation: unknown,
): ScenePanelItem[] {
  const presentation = parseStudioNovaPresentation(rawPresentation) ?? undefined;
  const existing = items.find((item) => item.kind === "nova-presentation" && item.novaPresentationId === id);
  return existing
    ? items.map((item) => item.id === existing.id ? { ...item, title, novaPresentation: presentation ?? item.novaPresentation } : item)
    : [...items, { id: `nova-presentation:${id}`, kind: "nova-presentation", title, novaPresentationId: id, novaPresentation: presentation }];
}

type SoundboardAudioCommand = {
  action: "play" | "stop" | "settings";
  category: "sound" | "music";
  blobKey?: string;
  id?: string;
  slot?: number;
  title?: string;
  fileName?: string;
  mediaType?: string;
  serverAssetId?: string;
  serverUrl?: string;
  size?: number;
  color?: string;
  loop?: boolean;
  volume?: number;
};

type PresentedMedia = {
  kind: "image" | "video" | "pdf";
  title: string;
  url: string;
  // PDF presentation state (image/video ignore these).
  page?: number;
  pageCount?: number;
};

type StudioCompositeState = {
  activeScene?: StudioScene;
  customLayout?: StudioCustomLayout;
  activeVideoClipUrl?: string;
  presentedMediaKind?: PresentedMedia["kind"];
  presentedMediaUrl?: string;
  presentedPdfCanvas?: HTMLCanvasElement | null;
  novaPresentation?: StudioNovaPresentation | null;
  novaSlideIndex: number;
  preRecordedVideoUrl?: string;
  activeBanner?: StudioBanner;
  scrollAcrossTicker: boolean;
  activeComment?: StudioComment;
  activeOverlayUrl?: string;
  layoutLabelUntil: number;
  ringTimerDuration: number;
  ringTimerTheme: VideoTimerTheme;
  ringTimerEndsAt: number | null;
  showInformativeMessages: boolean;
  shiftVideosForOverlays: boolean;
  showAudioAvatars: boolean;
  cameraEnabled: boolean;
  programMicLevel: number;
  cameraMirrored: boolean;
  visualEffects: VisualEffectsSettings;
  customBackgroundUrl?: string;
  customBackgroundIsVideo: boolean;
  customLogoUrl?: string;
  logoPlacement: LogoPlacement;
  selectedBackground: string;
  showLogo: boolean;
  styleSettings: StudioStyleSettings;
  widgetNow: number;
  widgetSettings: StudioWidgetSettings;
  showStartedAt: number;
  hostOnStage: boolean;
  profile: StudioProfile;
  avatarUrl?: string | null;
  screenStream: MediaStream | null;
  extraCameraStream: MediaStream | null;
  extraCameraOnStage: boolean;
  stagedGuests: Array<GuestPresence & { stream: MediaStream | null }>;
  userStream: MediaStream | null;
};

type GuestPresence = {
  id: string;
  displayName: string;
  headline: string;
  cameraEnabled: boolean;
  micEnabled: boolean;
  screenSharing: boolean;
  joinedAt: number;
  lastSeen: number;
  waiting: boolean;
};

type RoomSignalPayload =
  | { type: "guests-updated" }
  | { type: "guest-offer"; roomId: string; guestId: string; description: RTCSessionDescriptionInit }
  | { type: "host-answer"; roomId: string; guestId: string; description: RTCSessionDescriptionInit }
  | { type: "guest-ice-candidate"; roomId: string; guestId: string; candidate: RTCIceCandidateInit }
  | { type: "host-ice-candidate"; roomId: string; guestId: string; candidate: RTCIceCandidateInit }
  | { type: "guest-left"; roomId: string; guestId: string }
  | { type: "guest-removed"; roomId: string; guestId: string }
  | { type: "guest-stage-state"; roomId: string; guestId: string; admitted: boolean }
  // Host closed the show: broadcast on the old room so straggler guests get
  // bounced instead of lingering in an ended show's backstage.
  | { type: "show-ended"; roomId: string }
  | { type: "show-mode"; roomId: string; mode: "backstage" | "live" | "record" | "idle" }
  | { type: "backstage-consent"; roomId: string; guestId: string; allowed: boolean };
type RoomSignal = RoomSignalPayload & { signalId?: string };

type DestinationPlatformDefinition = {
  platform: Destination;
  label: string;
  logo?: { kind: "path"; path: string; hex: string } | { kind: "asset"; src: string } | { kind: "broadcast" };
  manualRtmpSupported: boolean;
  automaticConnectionSupported: boolean;
  status: string;
  detail: string;
};

const destinationPlatformCatalog: DestinationPlatformDefinition[] = [
  { platform: "YouTube", label: "YouTube", logo: { kind: "path", path: siYoutube.path, hex: `#${siYoutube.hex}` }, manualRtmpSupported: true, automaticConnectionSupported: true, status: "Connect account or use manual RTMP", detail: "Connect YouTube once so StudioFlow can create each live broadcast automatically, or enter YouTube's RTMP details manually." },
  { platform: "Facebook", label: "Facebook", logo: { kind: "path", path: siFacebook.path, hex: `#${siFacebook.hex}` }, manualRtmpSupported: true, automaticConnectionSupported: true, status: "Connect Page or use manual RTMP", detail: "Connect a Facebook Page once so StudioFlow can create each Facebook Live broadcast automatically, or enter Facebook's RTMPS details manually." },
  { platform: "Rumble", label: "Rumble", logo: { kind: "path", path: siRumble.path, hex: `#${siRumble.hex}` }, manualRtmpSupported: true, automaticConnectionSupported: false, status: "Manual RTMP available", detail: "Use the RTMP details supplied by Rumble." },
  { platform: "LinkedIn", label: "LinkedIn", logo: { kind: "path", path: siLinkedin.path, hex: `#${siLinkedin.hex}` }, manualRtmpSupported: false, automaticConnectionSupported: false, status: "Automatic connection not implemented", detail: "LinkedIn Live Events access and permissions are not configured in StudioFlow." },
  { platform: "X", label: "X", logo: { kind: "path", path: siX.path, hex: `#${siX.hex}` }, manualRtmpSupported: false, automaticConnectionSupported: false, status: "Automatic connection not implemented", detail: "No X broadcast adapter is installed in StudioFlow." },
  { platform: "Twitch", label: "Twitch", logo: { kind: "path", path: siTwitch.path, hex: `#${siTwitch.hex}` }, manualRtmpSupported: false, automaticConnectionSupported: false, status: "Automatic connection not implemented", detail: "No Twitch OAuth adapter is installed. Use Other Platforms only when you have valid ingest details." },
  { platform: "Instagram", label: "Instagram Live", logo: { kind: "path", path: siInstagram.path, hex: `#${siInstagram.hex}` }, manualRtmpSupported: false, automaticConnectionSupported: false, status: "Provider setup required", detail: "Instagram live eligibility and API support have not been verified for this application." },
  { platform: "Kick", label: "Kick", logo: { kind: "path", path: siKick.path, hex: `#${siKick.hex}` }, manualRtmpSupported: false, automaticConnectionSupported: false, status: "Automatic connection not implemented", detail: "No Kick broadcast adapter is installed in StudioFlow." },
  { platform: "Odysee", label: "Odysee", logo: { kind: "path", path: siOdysee.path, hex: `#${siOdysee.hex}` }, manualRtmpSupported: true, automaticConnectionSupported: false, status: "Manual RTMP available", detail: "Create or schedule the livestream in Odysee, then enter the RTMP server URL and stream key supplied by Odysee." },
  { platform: "Vimeo", label: "Vimeo", logo: { kind: "path", path: siVimeo.path, hex: `#${siVimeo.hex}` }, manualRtmpSupported: false, automaticConnectionSupported: false, status: "Provider setup required", detail: "Vimeo Live API access is limited to eligible Enterprise accounts and is not configured here." },
  { platform: "Custom RTMP", label: "Other Platforms", logo: { kind: "broadcast" }, manualRtmpSupported: true, automaticConnectionSupported: false, status: "Manual RTMP available", detail: "Enter a valid RTMP or RTMPS server URL and stream key." }
];

function getDestinationPlatformDefinition(platform: Destination) {
  return destinationPlatformCatalog.find((entry) => entry.platform === platform) ?? destinationPlatformCatalog[destinationPlatformCatalog.length - 1];
}

function DestinationLogo({ entry }: { entry: DestinationPlatformDefinition }) {
  if (entry.logo?.kind === "asset") {
    return <img className="destination-platform-logo asset" src={entry.logo.src} alt="" aria-hidden="true" />;
  }
  if (entry.logo?.kind === "broadcast") {
    return <Radio className="destination-platform-logo broadcast" size={34} strokeWidth={1.8} aria-hidden="true" />;
  }
  return (
    <svg
      className="destination-platform-logo"
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ color: entry.logo?.kind === "path" ? entry.logo.hex : "currentColor" }}
    >
      <path d={entry.logo?.kind === "path" ? entry.logo.path : ""} fill="currentColor" />
    </svg>
  );
}

function DestinationSetupInstructions() {
  return (
    <div className="destination-setup-instructions">
      <strong>Manual Odysee setup</strong>
      <ol>
        <li>Sign in to Odysee and create or schedule a livestream.</li>
        <li>Open its RTMP Setup section and copy the server URL and stream key.</li>
        <li>Return here, enter those values, and save the destination.</li>
      </ol>
      <a href="https://help.odysee.tv/category-livestreaming/streamingdestination/" target="_blank" rel="noreferrer">
        Open Odysee livestream setup instructions
      </a>
    </div>
  );
}

const backgroundAssets: BackgroundAsset[] = [
  { id: "default", name: "Default black" },
  { id: "blue-waves", name: "Blue Waves" },
  { id: "black-mountains", name: "Black Mountains", image: blackMountainsBackground },
  { id: "black-waves", name: "Black Waves", image: blackWavesBackground },
  { id: "cyan-sky", name: "Cyan Sky", image: cyanSkyBackground },
  { id: "cyan-waves", name: "Cyan Waves", image: cyanWavesBackground },
  { id: "blue-pink-gradient", name: "Blue Pink Gradient", image: bluePinkGradientBackground },
  { id: "cyan-gradient", name: "Cyan Gradient" },
  { id: "nebula", name: "Nebula", image: nebulaBackground },
  { id: "halloween-1", name: "Halloween 1", image: halloween1Background },
  { id: "halloween-2", name: "Halloween 2", image: halloween2Background },
  { id: "planets", name: "Planets", image: planetsBackground }
];

// Backgrounds with a bundled image are painted cover-fit; the cache keeps the
// compositor from re-decoding the PNG on every program frame.
const backgroundAssetImageCache = new Map<string, HTMLImageElement>();

function getBackgroundAssetImage(url: string | undefined): HTMLImageElement | null {
  if (!url) return null;
  let image = backgroundAssetImageCache.get(url);
  if (!image) {
    image = new window.Image();
    image.src = url;
    backgroundAssetImageCache.set(url, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}

const soundEffectAssets: SoundEffectAsset[] = [
  { id: "heartbeat", name: "Heartbeat Fast", detail: "Pulse hit" },
];

const storageKeys = {
  activeBroadcastId: "studioflow.activeBroadcastId",
  activeSceneId: "studioflow.activeSceneId",
  broadcasts: "studioflow.broadcasts",
  destinations: "studioflow.destinations",
  libraryItems: "studioflow.libraryItems",
  profile: "studioflow.profile",
  recordingPreferences: "studioflow.recordingPreferences.v2",
  generalSettings: "studioflow.generalSettings.v1",
  visualEffects: "studioflow.visualEffects.v1",
  audioProcessing: "studioflow.audioProcessingSettings",
  cameraResolution: "studioflow.programCameraResolution",
  programOrientation: "studioflow.programOrientation",
  guestPermissionSettings: "studioflow.guestPermissionSettings",
  rtmpDestination: "studioflow.rtmpDestination",
  route: "studioflow.route",
  notesWorkspaceIntent: "studioflow.notesWorkspaceIntent.v1",
  selectedBackground: "studioflow.selectedBackground",
  backgroundMusic: "studioflow.backgroundMusic",
  backgroundMusicVolume: "studioflow.backgroundMusicVolume",
  backgroundMusicLoop: "studioflow.backgroundMusicLoop",
  customBackground: "studioflow.customBackground",
  customLogo: "studioflow.customLogo",
  logoPlacement: "studioflow.logoPlacement",
  showLogo: "studioflow.showLogo",
  overlayAssets: "studioflow.overlayAssets",
  activeOverlayId: "studioflow.activeOverlayId",
  styleSettings: "studioflow.styleSettings",
  widgetSettings: "studioflow.widgetSettings",
  customSound: "studioflow.customSound",
  customSounds: "studioflow.customSounds",
  soundVolume: "studioflow.soundVolume",
  roomGuestsPrefix: "studioflow.roomGuests",
  privateChatMessages: "studioflow.privateChatMessages",
  studioComments: "studioflow.studioComments",
  studioNotes: "studioflow.studioNotes",
  studioScenes: "studioflow.studioScenes",
  bannerScrollTicker: "studioflow.bannerScrollTicker",
  teleprompterScripts: "studioflow.teleprompterScripts",
  videoClips: "studioflow.videoClips",
  scenePanelItems: "studioflow.scenePanelItems",
  customLayouts: "studioflow.customLayouts",
  layoutPreferences: "studioflow.layoutPreferences",
  videoTimerTheme: "studioflow.videoTimerTheme",
  videoTimerDuration: "studioflow.videoTimerDuration",
  recordingStorage: "studioflow.recordingStorage.v1"
};

const defaultStudioScenes: StudioScene[] = [
  { id: "intro", kind: "intro", title: "Intro Video" },
  { id: "scene-1", kind: "demo", title: "Scene 1", layout: "Speaker view" },
  { id: "scene-2", kind: "demo", title: "Scene 2", layout: "Group discussion" },
  { id: "outro", kind: "outro", title: "Outro Video" }
];

const layoutOptions = [
  "Speaker view",
  "Two-person split",
  "Group grid",
  "Spotlight",
  "Screen share",
  "Picture-in-picture",
  "News layout",
  "Cinema layout"
];

type LayoutPreferences = {
  order: string[];
  hidden: string[];
};

const defaultLayoutPreferences: LayoutPreferences = { order: [...layoutOptions], hidden: [] };

function normalizeLayoutPreferences(value: unknown, available: string[] = layoutOptions): LayoutPreferences {
  if (!value || typeof value !== "object") return { order: [...available], hidden: [] };
  const candidate = value as Partial<LayoutPreferences>;
  const storedOrder = Array.isArray(candidate.order) ? candidate.order.filter((item): item is string => typeof item === "string") : [];
  const storedHidden = Array.isArray(candidate.hidden) ? candidate.hidden.filter((item): item is string => typeof item === "string") : [];
  const order = [...storedOrder.filter((item) => available.includes(item)), ...available.filter((item) => !storedOrder.includes(item))];
  return { order, hidden: storedHidden.filter((item) => available.includes(item)) };
}

function orderVisibleLayouts(available: string[], preferences: LayoutPreferences) {
  const normalized = normalizeLayoutPreferences(preferences, available);
  return normalized.order.filter((item) => !normalized.hidden.includes(item));
}

function customLayoutLabel(layout: StudioCustomLayout) {
  return `Custom: ${layout.name}`;
}

function normalizeCustomLayouts(value: unknown): StudioCustomLayout[] {
  if (!Array.isArray(value)) return [];
  return value.filter((layout): layout is StudioCustomLayout => Boolean(
    layout &&
    typeof layout === "object" &&
    typeof (layout as StudioCustomLayout).id === "string" &&
    typeof (layout as StudioCustomLayout).name === "string" &&
    Array.isArray((layout as StudioCustomLayout).slots)
  )).map((layout) => ({
    ...layout,
    id: layout.id.slice(0, 120),
    name: layout.name.trim().slice(0, 80) || "Custom layout",
    slots: layout.slots.filter((slot) => slot && typeof slot === "object" && typeof slot.id === "string")
  }));
}

function customLayoutsFromStorage(fallbackScenes: StudioScene[] = []): StudioCustomLayout[] {
  const stored = normalizeCustomLayouts(readStoredValue(storageKeys.customLayouts, []));
  const fromScenes = fallbackScenes
    .map((scene) => scene.customLayout)
    .filter((layout): layout is StudioCustomLayout => Boolean(layout));
  const merged = new Map<string, StudioCustomLayout>();
  [...stored, ...fromScenes].forEach((layout) => merged.set(layout.id, layout));
  return [...merged.values()];
}

function getLayoutKey(layout?: string): StageLayoutKey {
  switch (layout) {
    case "Two-person split":
      return "split";
    case "Group discussion":
    case "Group grid":
      return "grid";
    case "Spotlight":
      return "spotlight";
    case "Media presentation":
    case "Screen share":
      return "screen";
    case "Picture-in-picture":
      return "pip";
    case "News layout":
      return "news";
    case "Cinema layout":
      return "cinema";
    case "Speaker view":
    default:
      return "speaker";
  }
}

function customLayoutSlot(layout: StudioCustomLayout | undefined, kind: LayoutSlotKind) {
  return layout?.slots.find((slot) => slot.kind === kind);
}

function customLayoutSlotStyle(layout: StudioCustomLayout | undefined, kind: LayoutSlotKind, index = 0, total = 1): CSSProperties | undefined {
  const slot = customLayoutSlot(layout, kind);
  if (!slot) return undefined;
  if (kind === "guest-grid" && total > 1) {
    const columns = total <= 2 ? total : Math.ceil(Math.sqrt(total));
    const rows = Math.ceil(total / columns);
    const gap = 1.5;
    const width = (slot.width - gap * (columns - 1)) / columns;
    const height = (slot.height - gap * (rows - 1)) / rows;
    return {
      position: "absolute",
      left: `${slot.x + (index % columns) * (width + gap)}%`,
      top: `${slot.y + Math.floor(index / columns) * (height + gap)}%`,
      width: `${width}%`,
      height: `${height}%`,
      zIndex: slot.zIndex
    };
  }
  return {
    position: "absolute",
    left: `${slot.x}%`,
    top: `${slot.y}%`,
    width: `${slot.width}%`,
    height: `${slot.height}%`,
    zIndex: slot.zIndex
  };
}

const defaultProfile: StudioProfile = {
  displayName: "Todd Wayne",
  headline: ""
};

const defaultStyleSettings: StudioStyleSettings = {
  accentColor: "#1266e3",
  brandPreset: "studioflow",
  cameraFallbackStyle: "standard",
  fontFamily: "theme",
  nameplateStyle: "rounded",
  roundedCorners: true,
  showDisplayNames: true,
  showHeadlines: true,
  textSize: "default",
  theme: "bubble"
};

const styleAccentOptions = [
  { label: "Blue", value: "#1266e3" },
  { label: "Cyan", value: "#0891b2" },
  { label: "Green", value: "#15803d" },
  { label: "Rose", value: "#be123c" },
  { label: "Slate", value: "#475569" },
  { label: "Gold", value: "#b7791f" }
];

const brandPresets: Array<{
  accentColor: string;
  cameraFallbackStyle: CameraFallbackStyle;
  description: string;
  fontFamily: BroadcastFont;
  id: Exclude<BrandPresetId, "custom">;
  label: string;
  nameplateStyle: NameplateStyle;
  roundedCorners: boolean;
  textSize: BroadcastTextSize;
  theme: BroadcastTheme;
}> = [
  {
    id: "studioflow",
    label: "StudioFlow",
    description: "Bright rounded broadcast graphics",
    accentColor: "#1266e3",
    cameraFallbackStyle: "standard",
    fontFamily: "theme",
    nameplateStyle: "rounded",
    roundedCorners: true,
    textSize: "default",
    theme: "bubble"
  },
  {
    id: "classic",
    label: "Classic",
    description: "Dark broadcast cards with accent trim",
    accentColor: "#b7791f",
    cameraFallbackStyle: "alternate",
    fontFamily: "serif",
    nameplateStyle: "bar",
    roundedCorners: true,
    textSize: "default",
    theme: "classic"
  },
  {
    id: "minimal",
    label: "Minimal",
    description: "Quiet translucent labels",
    accentColor: "#475569",
    cameraFallbackStyle: "avatar",
    fontFamily: "system",
    nameplateStyle: "minimal",
    roundedCorners: true,
    textSize: "small",
    theme: "minimal"
  },
  {
    id: "broadcast",
    label: "Block",
    description: "Strong rectangular station graphics",
    accentColor: "#be123c",
    cameraFallbackStyle: "standard",
    fontFamily: "mono",
    nameplateStyle: "bar",
    roundedCorners: false,
    textSize: "large",
    theme: "block"
  }
];

const defaultWidgetSettings: StudioWidgetSettings = {
  countdownMinutes: 5,
  countdownStartedAt: null,
  placement: "bottom-right",
  showClock: false,
  showCountdown: false,
  showElapsed: false
};

const defaultRecordingPreferences: RecordingPreferences = {
  // Admission must not implicitly start any recording. Users can opt into
  // backstage capture explicitly from the recording settings.
  recordBackstageAutomatically: false,
  resumeBackstageAfterShow: true,
  saveBackstageSeparately: true
};

const defaultGeneralSettings: StudioGeneralSettings = {
  showInformativeMessages: true,
  shiftVideosForOverlays: true,
  showAudioAvatars: true,
  autoAddPresentedMedia: false
};

const defaultRtmpDestination: RtmpDestinationConfig = {
  destinationName: "Custom RTMP",
  rtmpUrl: "",
  streamKey: ""
};

const defaultProgramOutputSettings: ProgramOutputSettings = {
  resolution: "1080p",
  orientation: "landscape"
};

const defaultVisualEffectsSettings: VisualEffectsSettings = {
  backgroundId: "none",
  filter: "none",
  brightness: 100,
  contrast: 100,
  saturation: 100,
  temperature: 0,
  tint: 0,
  exposure: 0,
  highlights: 0,
  shadows: 0,
  vibrance: 0,
  sharpness: 0,
  enhanceSkin: false
};

function normalizeVisualEffectsSettings(value: unknown): VisualEffectsSettings {
  const stored = value && typeof value === "object" ? value as Partial<VisualEffectsSettings> : {};
  const filter = ["none", "pop", "bw", "vintage", "cinematic", "studioflow", "warm", "cool", "soft", "bright"].includes(String(stored.filter))
    ? stored.filter as VisualEffectsSettings["filter"]
    : "none";
  const numberValue = (candidate: unknown, fallback: number, min: number, max: number) => {
    const number = Number(candidate);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
  };
  return {
    ...defaultVisualEffectsSettings,
    ...stored,
    backgroundId: typeof stored.backgroundId === "string" ? stored.backgroundId : "none",
    filter,
    brightness: numberValue(stored.brightness, 100, 0, 200),
    contrast: numberValue(stored.contrast, 100, 0, 200),
    saturation: numberValue(stored.saturation, 100, 0, 200),
    temperature: numberValue(stored.temperature, 0, -100, 100),
    tint: numberValue(stored.tint, 0, -100, 100),
    exposure: numberValue(stored.exposure, 0, -100, 100),
    highlights: numberValue(stored.highlights, 0, -100, 100),
    shadows: numberValue(stored.shadows, 0, -100, 100),
    vibrance: numberValue(stored.vibrance, 0, -100, 100),
    sharpness: numberValue(stored.sharpness, 0, 0, 100),
    enhanceSkin: Boolean(stored.enhanceSkin)
  };
}

function visualEffectsFilter(settings: VisualEffectsSettings) {
  const preset = {
    none: "",
    pop: "saturate(1.35) contrast(1.12)",
    bw: "grayscale(1) contrast(1.05)",
    vintage: "sepia(.35) saturate(.85) contrast(.95)",
    cinematic: "contrast(1.18) saturate(.88) brightness(.95)",
    studioflow: "saturate(1.25) contrast(1.08) hue-rotate(-8deg)",
    warm: "sepia(.18) saturate(1.2) hue-rotate(-8deg)",
    cool: "saturate(.9) hue-rotate(10deg) brightness(1.02)",
    soft: "brightness(1.05) saturate(.9) contrast(.92)",
    bright: "brightness(1.15) saturate(1.08)"
  }[settings.filter];
  const temperature = settings.temperature * 0.08;
  const tint = settings.tint * 0.04;
  const exposure = 1 + settings.exposure / 100;
  const vibrance = 1 + settings.vibrance / 100;
  const enhancement = settings.enhanceSkin ? " saturate(1.08) brightness(1.02)" : "";
  const tone = 1 + (settings.highlights + settings.shadows) / 500;
  const sharpness = 1 + settings.sharpness / 500;
  return `${preset} brightness(${Math.max(0, exposure * tone * settings.brightness / 100)}) contrast(${Math.max(0, settings.contrast / 100 * sharpness)}) saturate(${Math.max(0, vibrance * settings.saturation / 100)}) hue-rotate(${temperature + tint}deg)${enhancement}`.trim();
}

// TPI-STUDIOFLOW: workspace hydration persists `programOrientation` as a bare
// orientation scalar (the documented workspace-configuration contract) while
// this app's setting is a full ProgramOutputSettings record. Both shapes can be
// present in browser storage at different points in a Studio's lifecycle, so
// normalize on read: a bare scalar must never reach `programOutput.resolution`
// as undefined and crash program capture on the next recording.
function readProgramOutputSettings(): ProgramOutputSettings {
  const stored = readStoredValue<unknown>(storageKeys.programOrientation, defaultProgramOutputSettings);
  const record = stored && typeof stored === "object" ? (stored as Partial<ProgramOutputSettings>) : null;
  const rawOrientation = record ? record.orientation : typeof stored === "string" ? stored : undefined;
  const rawResolution = record ? record.resolution : undefined;
  return {
    resolution:
      rawResolution === "720p" || rawResolution === "1080p" || rawResolution === "2160p"
        ? rawResolution
        : defaultProgramOutputSettings.resolution,
    orientation:
      rawOrientation === "landscape" || rawOrientation === "portrait" || rawOrientation === "square"
        ? rawOrientation
        : defaultProgramOutputSettings.orientation
  };
}

const defaultGuestPermissionSettings: GuestPermissionSettings = {
  canStreamToOwnDestination: false,
  canSeeViewerComments: true,
  playEntrySound: false,
  mustAuthenticate: false,
  canControlSlides: false
};

// TPI-STUDIOFLOW studio isolation helpers: workspace hydration must replace
// per-Studio state exactly as a fresh load of that Studio would render it,
// while keeping preview object URLs that are still live in this session.
function sameStoredValue(left: unknown, right: unknown) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

type PreviewBackedAsset = { id?: string; blobKey?: string; previewUrl?: string };

function preserveStoredPreview<T extends PreviewBackedAsset>(current: T | null | undefined, stored: T | null): T | null {
  if (!stored) return null;
  if (current && stored.blobKey && current.blobKey === stored.blobKey && current.previewUrl) {
    return { ...stored, previewUrl: current.previewUrl };
  }
  const currentUrls = new Set(
    [current].filter(Boolean).map((asset) => (asset as PreviewBackedAsset).previewUrl).filter(Boolean)
  );
  if (stored.previewUrl && stored.previewUrl.startsWith("blob:") && !currentUrls.has(stored.previewUrl)) {
    return { ...stored, previewUrl: undefined } as T;
  }
  return stored;
}

function preserveStoredPreviews<T extends PreviewBackedAsset>(current: T[], stored: T[]): T[] {
  return stored.map((item) => {
    const match = current.find((asset) =>
      (item.blobKey && asset.blobKey === item.blobKey) || (item.id && asset.id === item.id)
    );
    return preserveStoredPreview(match, item) as T;
  });
}

const programOutputDimensions: Record<ProgramOutputSettings["resolution"], { width: number; height: number }> = {
  "720p": { width: 1280, height: 720 },
  "1080p": { width: 1920, height: 1080 },
  "2160p": { width: 3840, height: 2160 }
};

function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = -1;
  do {
    value /= 1024;
    unitIndex += 1;
  } while (value >= 1024 && unitIndex < units.length - 1);
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unitIndex]}`;
}

function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

function formatScheduledAt(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short"
  }).format(date);
}

function localDateInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localTimeInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function formatIcsDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function downloadCalendarEvent(broadcast: Broadcast): boolean {
  if (!broadcast.scheduledAt) return false;
  const start = new Date(broadcast.scheduledAt);
  if (Number.isNaN(start.getTime())) return false;
  // Calendar formats require an end time. This is only a calendar-compatible
  // estimate; it is not a livestream limit and never controls broadcasting.
  const calendarEstimateMinutes = broadcast.durationMinutes ?? 90;
  const end = new Date(start.getTime() + calendarEstimateMinutes * 60_000);
  const timeZone = localTimeZone();
  const destinationText = broadcast.destinations?.map((destination) => destination.destinationName).join(", ") || "StudioFlow";
  const description = [
    broadcast.description || "Scheduled livestream produced using StudioFlow.",
    `Destinations: ${destinationText}`,
    "Scheduled streams do not start automatically. Enter StudioFlow and press Go Live when ready."
  ].join("\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//StudioFlow//Livestream Schedule//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-TIMEZONE:${timeZone}`,
    "BEGIN:VEVENT",
    `UID:${broadcast.id}@studioflow.local`,
    `DTSTAMP:${formatIcsDate(new Date())}`,
    `DTSTART;TZID=${timeZone}:${formatIcsDate(start)}`,
    `DTEND;TZID=${timeZone}:${formatIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(broadcast.title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "LOCATION:Online",
    `URL:${window.location.origin}/?broadcast=${encodeURIComponent(broadcast.id)}`,
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  const blob = new Blob([`${lines.join("\r\n")}\r\n`], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const safeTitle = broadcast.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "studioflow-livestream";
  anchor.href = url;
  anchor.download = `${safeTitle}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

function readStoredValue<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;

  try {
    const rawValue = window.localStorage.getItem(key);
    return rawValue ? (JSON.parse(rawValue) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredValue<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent("studioflow:configuration-changed", { detail: { source: key } }));
  } catch {
    // The state effect will retry the write when storage becomes available.
  }
}

function mediaAssetUrl(asset: { previewUrl?: string; serverUrl?: string } | null | undefined): string | undefined {
  return asset?.previewUrl || asset?.serverUrl;
}

function readStoredRoute(): Route {
  if (
    typeof window !== "undefined" &&
    (window.location.pathname.startsWith("/guest/") || window.location.pathname.startsWith("/studio/guest/"))
  ) return "guest";
  // TPI's Creator Studio navigation is an explicit application entrypoint.
  // Do not reopen the last child workspace (for example Destinations) when a
  // member enters StudioFlow from the main site.
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    if (params.get("entry") === "creator-studio") return "home";
    if (params.get("view") === "nova-edit") return "nova-edit";
    if (params.get("view") === "studio") return "studio";
    if (params.get("view") === "notes") return "notes";
    // The canonical StudioFlow root is an application entrypoint, not a
    // bookmark for whichever child panel was last open. In particular, do
    // not reopen Nova Edit after returning from a linked presentation; the
    // root should resolve back to the Studio workspace and its My Scenes.
    if (window.location.pathname === "/studio/" && !params.has("view") && !params.has("presentation")) return "home";
  }
  // A Notes visit is an explicit Home workspace choice. The maintained TPI
  // workspace bridge replays the last active Studio on load and rewrites the
  // stored route, so the session intent is honoured before the replayed
  // Studio identity rather than being silently replaced by it.
  if (window.sessionStorage.getItem(storageKeys.notesWorkspaceIntent) === "1") return "notes";
  const route = readStoredValue<Route>(storageKeys.route, "home");
  return route === "studio" || route === "library" || route === "destinations" || route === "teleprompter" || route === "notes" || route === "nova-edit" ? route : "home";
}

function getGuestRoomId() {
  if (typeof window === "undefined") return "studio";
  const pathParts = window.location.pathname.split("/").filter(Boolean);
  const guestIndex = pathParts.indexOf("guest");
  const roomId = guestIndex >= 0 ? pathParts[guestIndex + 1] : "";
  return roomId ? decodeURIComponent(roomId) : "studio";
}

function roomGuestsKey(roomId: string) {
  return `${storageKeys.roomGuestsPrefix}.${roomId}`;
}

function getRoomServerBaseUrl() {
  if (typeof window === "undefined") return "";
  const hostname = window.location.hostname || "127.0.0.1";
  // The maintained Worker owns the room API in both local acceptance and
  // production. Keep room requests same-origin so the official local Worker
  // at 127.0.0.1:8787 is used instead of the retired companion port 8788.
  if (hostname === "localhost" || hostname === "127.0.0.1") return window.location.origin;
  return "";
}

function getRtmpBridgeBaseUrl(): string | null {
  const configured = String(import.meta.env.VITE_STUDIOFLOW_RTMP_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (typeof window === "undefined") return "http://127.0.0.1:8789";
  const hostname = window.location.hostname || "127.0.0.1";
  // The RTMP bridge is a local companion process, not part of the official
  // Cloudflare Worker. Keep it off 8787 so the owner-facing local Worker can
  // remain authoritative and healthy while StudioFlow streams.
  if (hostname === "localhost" || hostname === "127.0.0.1") return "http://127.0.0.1:8789";
  return null;
}

type RtmpDeliveryReadiness = {
  state: "ready" | "not-configured" | "unavailable";
  bridgeBaseUrl: string | null;
  ffmpegAvailable: boolean | null;
  message: string;
};

async function readRtmpDeliveryReadiness(): Promise<RtmpDeliveryReadiness> {
  const bridgeBaseUrl = getRtmpBridgeBaseUrl();
  if (!bridgeBaseUrl) {
    return {
      state: "not-configured",
      bridgeBaseUrl: null,
      ffmpegAvailable: null,
      message: "Hosted live delivery is not configured for this StudioFlow environment. Set the approved RTMP relay before going live."
    };
  }

  try {
    const response = await fetch(`${bridgeBaseUrl}/api/rtmp/health`, { cache: "no-store" });
    const payload = await response.json().catch(() => ({})) as { ok?: boolean; ffmpegAvailable?: boolean };
    if (response.ok && payload.ok === true && payload.ffmpegAvailable === true) {
      return {
        state: "ready",
        bridgeBaseUrl,
        ffmpegAvailable: true,
        message: "The RTMP relay is responding and its media encoder is available."
      };
    }
    return {
      state: "unavailable",
      bridgeBaseUrl,
      ffmpegAvailable: payload.ffmpegAvailable === true,
      message: payload.ffmpegAvailable === false
        ? "The RTMP relay responded, but its media encoder is unavailable."
        : "The RTMP relay could not confirm that it is ready."
    };
  } catch {
    return {
      state: "unavailable",
      bridgeBaseUrl,
      ffmpegAvailable: false,
      message: "The RTMP relay could not be reached."
    };
  }
}

async function requireRtmpDeliveryReady(): Promise<string> {
  const readiness = await readRtmpDeliveryReadiness();
  if (readiness.state === "ready" && readiness.bridgeBaseUrl) return readiness.bridgeBaseUrl;
  throw new Error(readiness.message + " Recording and destination setup remain available.");
}

const studioRtcConfiguration: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
};

async function readRemoteRoomGuests(roomId: string): Promise<GuestPresence[]> {
  const response = await fetch(`${getRoomServerBaseUrl()}/api/rooms/${encodeURIComponent(roomId)}/guests`);
  const payload = (await response.json()) as { guests?: GuestPresence[] };
  if (!response.ok) throw new Error("Room server could not load guests.");
  return payload.guests ?? [];
}

// The host keeps a local (same-browser) guest list for dev and fetches the
// server list every few seconds. Applying the local list alone made remote
// guests flap in and out of the rail every poll (local list is empty on the
// host's device). Merge instead: newest presence per guest id wins.
function mergeGuestLists(local: GuestPresence[], remote: GuestPresence[]): GuestPresence[] {
  const byId = new Map<string, GuestPresence>();
  for (const guest of [...local, ...remote]) {
    const existing = byId.get(guest.id);
    if (!existing || guest.lastSeen >= existing.lastSeen) byId.set(guest.id, guest);
  }
  return Array.from(byId.values()).sort((a, b) => b.joinedAt - a.joinedAt);
}

async function readRoomBridgeStatus(roomId: string): Promise<RoomBridgeStatus> {
  const response = await fetch(`${getRoomServerBaseUrl()}/api/rooms/${encodeURIComponent(roomId)}/status`);
  const payload = (await response.json()) as RoomBridgeStatus;
  if (!response.ok) throw new Error("Room server could not load status.");
  return payload;
}

function createRoomEventSource(roomId: string) {
  return new EventSource(`${getRoomServerBaseUrl()}/api/rooms/${encodeURIComponent(roomId)}/events`);
}

// Room signal bus: the dev room server streams SSE; production polls the
// same-origin D1 relay (broadcast log with a per-client cursor). Receivers
// filter signals client-side exactly like the SSE broadcast model.
function subscribeRoomSignalBus(roomId: string, onSignal: (signal: RoomSignal) => void): () => void {
  const base = getRoomServerBaseUrl();
  const sameOriginWorker = typeof window !== "undefined" && (!base || base === window.location.origin);
  if (base && !sameOriginWorker) {
    const events = new EventSource(`${base}/api/rooms/${encodeURIComponent(roomId)}/events`);
    const listener = (event: MessageEvent) => {
      try {
        onSignal(JSON.parse(event.data) as RoomSignal);
      } catch {
        // Ignore malformed payloads.
      }
    };
    events.addEventListener("signal", listener as EventListener);
    return () => events.close();
  }
  let cursor = 0;
  let stopped = false;
  let timer: number | null = null;
  const poll = async () => {
    try {
      const response = await fetch(`${getRoomServerBaseUrl()}/api/rooms/${encodeURIComponent(roomId)}/signals?since=${cursor}`);
      if (!response.ok) return;
      const payload = await response.json() as { signals?: RoomSignal[]; cursor?: number };
      for (const signal of payload.signals ?? []) {
        try {
          onSignal(signal);
        } catch {
          // Handler errors must not kill the pump.
        }
      }
      if (typeof payload.cursor === "number") cursor = payload.cursor;
    } catch {
      // Transient network errors: keep polling.
    }
  };
  const schedule = (delay = document.visibilityState === "hidden" ? 30_000 : 2_000) => {
    if (stopped) return;
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(async () => {
      await poll();
      schedule();
    }, delay);
  };
  const handleVisibility = () => schedule(document.visibilityState === "hidden" ? 30_000 : 0);
  document.addEventListener("visibilitychange", handleVisibility);
  schedule(0);
  return () => {
    stopped = true;
    if (timer !== null) window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", handleVisibility);
  };
}

function readRoomGuests(roomId: string): GuestPresence[] {
  const now = Date.now();
  return readStoredValue<GuestPresence[]>(roomGuestsKey(roomId), []).filter(
    (guest) => guest.waiting && now - guest.lastSeen < 12000
  );
}

function writeRoomGuests(roomId: string, guests: GuestPresence[]) {
  window.localStorage.setItem(roomGuestsKey(roomId), JSON.stringify(guests));
  postRoomSignal(roomId, { type: "guests-updated" });
}

function postRoomSignal(roomId: string, message: RoomSignal) {
  const signal: RoomSignal = {
    ...message,
    signalId:
      message.signalId ??
      (typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `signal-${Date.now()}-${Math.random().toString(16).slice(2)}`)
  };
  const channel = new BroadcastChannel(`studioflow-room-${roomId}`);
  channel.postMessage(signal);
  channel.close();
  fetch(`${getRoomServerBaseUrl()}/api/rooms/${encodeURIComponent(roomId)}/signals`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(signal)
  }).catch(() => undefined);
}

function createRoomSignalDeduper() {
  const seen = new Set<string>();
  return (signal: RoomSignal) => {
    if (!signal.signalId) return true;
    if (seen.has(signal.signalId)) return false;
    seen.add(signal.signalId);
    if (seen.size > 256) {
      const first = seen.values().next().value;
      if (first) seen.delete(first);
    }
    return true;
  };
}

// Per-show invite codes: the guest link is `/studio/guest/<showCode>?code=<showCode>`
// and the room id is derived `show-<code>` (see functions/api room-codes).
// Every broadcast gets a fresh code at invite time; the relay expires it when
// the host closes the show, so links from an earlier show stop working.
async function readRoomCode(code: string): Promise<RoomCodeValidation> {
  const response = await fetch(`${getRoomServerBaseUrl()}/api/room-codes/${encodeURIComponent(code)}`);
  const payload = (await response.json()) as RoomCodeValidation;
  return payload;
}

async function readCurrentRoomCode(): Promise<RoomCodeState> {
  const response = await fetch(`${getRoomServerBaseUrl()}/api/room-codes/current`);
  if (!response.ok) throw new Error("Room relay could not load the invite code.");
  const payload = (await response.json()) as RoomCodeState;
  return payload;
}

async function closeCurrentRoomCode(): Promise<void> {
  try {
    await fetch(`${getRoomServerBaseUrl()}/api/room-codes/current/close`, { method: "POST" });
  } catch {
    // Best effort: the guest links still expire on the next show's ensure,
    // because a new code is generated when the previous one is inactive.
  }
}

function upsertRoomGuest(roomId: string, guest: GuestPresence) {
  const guests = readRoomGuests(roomId);
  writeRoomGuests(roomId, [guest, ...guests.filter((item) => item.id !== guest.id)]);
  fetch(`${getRoomServerBaseUrl()}/api/rooms/${encodeURIComponent(roomId)}/guests`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(guest)
  }).catch(() => undefined);
}

function removeRoomGuest(roomId: string, guestId: string) {
  writeRoomGuests(roomId, readRoomGuests(roomId).filter((guest) => guest.id !== guestId));
  fetch(`${getRoomServerBaseUrl()}/api/rooms/${encodeURIComponent(roomId)}/guests/${encodeURIComponent(guestId)}`, {
    method: "DELETE"
  }).catch(() => undefined);
}

const recordingDbName = "studioflow-recordings";
const recordingStoreName = "recordingBlobs";
const recordingChunkStoreName = "recordingChunks";
const recordingSessionStoreName = "recordingSessions";
const storageHandleStoreName = "storageHandles";
const libraryFileHandleStoreName = "libraryFileHandles";
const storageEstimateChangedEvent = "studioflow:storage-changed";
const recordingRecoveryTimeoutMs = 30_000;

function notifyStorageEstimateChanged() {
  window.dispatchEvent(new Event(storageEstimateChangedEvent));
}

function openRecordingDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(recordingDbName, 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(recordingStoreName)) {
        db.createObjectStore(recordingStoreName);
      }
      if (!db.objectStoreNames.contains(recordingChunkStoreName)) {
        db.createObjectStore(recordingChunkStoreName);
      }
      if (!db.objectStoreNames.contains(recordingSessionStoreName)) {
        db.createObjectStore(recordingSessionStoreName);
      }
      if (!db.objectStoreNames.contains(storageHandleStoreName)) {
        db.createObjectStore(storageHandleStoreName);
      }
      if (!db.objectStoreNames.contains(libraryFileHandleStoreName)) {
        db.createObjectStore(libraryFileHandleStoreName);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onblocked = () => reject(new Error("Local recording storage is busy in another browser tab. Close the other StudioFlow tab and retry recovery."));
    request.onerror = () => reject(request.error ?? new Error("Could not open local recording storage."));
  });
}

function withRecordingRecoveryTimeout<T>(operation: Promise<T>, label: string): Promise<T> {
  let timer: number | undefined;
  const timeout = new Promise<T>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(`${label} timed out after ${recordingRecoveryTimeoutMs / 1000} seconds. The recovery checkpoint was kept so you can retry.`)), recordingRecoveryTimeoutMs);
  });
  return Promise.race([operation, timeout]).finally(() => {
    if (timer !== undefined) window.clearTimeout(timer);
  });
}

const avatarDbName = "studioflow-avatars";
const avatarStoreName = "avatarImages";

function openAvatarDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(avatarDbName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(avatarStoreName)) {
        db.createObjectStore(avatarStoreName);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local avatar storage."));
  });
}

async function saveAvatarImage(blob: Blob): Promise<string> {
  const db = await openAvatarDb();
  const url = URL.createObjectURL(blob);
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(avatarStoreName, "readwrite");
    transaction.objectStore(avatarStoreName).put(blob, "user-avatar");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save avatar."));
  });
  db.close();
  notifyStorageEstimateChanged();
  return url;
}

async function loadAvatarImage(): Promise<string | null> {
  try {
    const db = await openAvatarDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const transaction = db.transaction(avatarStoreName, "readonly");
      const request = transaction.objectStore(avatarStoreName).get("user-avatar");
      request.onsuccess = () => {
        const value = request.result;
        resolve(value && typeof value.arrayBuffer === "function" && typeof value.size === "number" ? value as Blob : null);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not load avatar."));
    });
    db.close();
    if (blob) return URL.createObjectURL(blob);
    return null;
  } catch {
    return null;
  }
}

async function deleteAvatarImage(): Promise<void> {
  try {
    const db = await openAvatarDb();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(avatarStoreName, "readwrite");
      transaction.objectStore(avatarStoreName).delete("user-avatar");
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not delete avatar."));
    });
    db.close();
    notifyStorageEstimateChanged();
  } catch {
    // Ignore errors
  }
}

async function saveRecordingBlob(key: string, blob: Blob) {
  const db = await openRecordingDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(recordingStoreName, "readwrite");
    transaction.objectStore(recordingStoreName).put(blob, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save local recording."));
  });
  db.close();
  notifyStorageEstimateChanged();
}

async function loadRecordingBlob(key: string): Promise<Blob | null> {
  const db = await openRecordingDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const transaction = db.transaction(recordingStoreName, "readonly");
    const request = transaction.objectStore(recordingStoreName).get(key);
    request.onsuccess = () => {
      const value = request.result;
      // IndexedDB can return a Blob created in another browser realm. Use
      // the Blob shape instead of instanceof so uploaded creator media still
      // hydrates after reload in embedded/browser test environments.
      resolve(
        value && typeof value.arrayBuffer === "function" && typeof value.size === "number"
          ? value as Blob
          : null
      );
    };
    request.onerror = () => reject(request.error ?? new Error("Could not load local recording."));
  });
  db.close();
  return blob;
}

async function ensurePlayableRecordingBlob(blob: Blob): Promise<Blob | null> {
  if (!blob || blob.size <= 0) return null;
  const candidateTypes = Array.from(new Set([blob.type, "video/webm", "video/mp4"].filter(Boolean)));
  for (const candidateType of candidateTypes) {
    const candidate = candidateType === blob.type ? blob : new Blob([blob], { type: candidateType });
    const url = URL.createObjectURL(candidate);
    const playable = await new Promise<boolean>((resolve) => {
      const video = document.createElement("video");
      let settled = false;
      const finish = (result: boolean) => {
        if (settled) return;
        settled = true;
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
        resolve(result);
      };
      video.preload = "metadata";
      video.muted = true;
      video.onloadedmetadata = () => finish(video.readyState >= HTMLMediaElement.HAVE_METADATA);
      video.onerror = () => finish(false);
      window.setTimeout(() => finish(false), 5000);
      video.src = url;
      video.load();
    });
    if (playable) return candidate;
  }
  return null;
}

async function deleteRecordingBlob(key: string): Promise<void> {
  const db = await openRecordingDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(recordingStoreName, "readwrite");
    transaction.objectStore(recordingStoreName).delete(key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not delete local media."));
  });
  db.close();
  notifyStorageEstimateChanged();
}

async function saveRecordingCheckpoint(checkpoint: RecordingCheckpoint): Promise<void> {
  const db = await openRecordingDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(recordingSessionStoreName, "readwrite");
    transaction.objectStore(recordingSessionStoreName).put(checkpoint, checkpoint.sessionId);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not checkpoint local recording."));
  });
  db.close();
  notifyStorageEstimateChanged();
}

async function appendRecordingChunk(
  checkpoint: RecordingCheckpoint,
  index: number,
  blob: Blob
): Promise<void> {
  const db = await openRecordingDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([recordingChunkStoreName, recordingSessionStoreName], "readwrite");
    transaction.objectStore(recordingChunkStoreName).put({ index, blob } satisfies StoredRecordingChunk, `${checkpoint.sessionId}:${index}`);
    transaction.objectStore(recordingSessionStoreName).put(
      { ...checkpoint, chunkCount: index + 1, updatedAt: Date.now() },
      checkpoint.sessionId
    );
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not checkpoint recording chunk."));
  });
  db.close();
  notifyStorageEstimateChanged();
}

function isStoredRecordingBlob(value: unknown): value is Blob {
  // IndexedDB may return a Blob from a different page realm after reload.
  // `instanceof Blob` alone rejects that valid persisted data.
  return value instanceof Blob || Object.prototype.toString.call(value) === "[object Blob]";
}

async function loadRecordingChunks(sessionId: string): Promise<Blob[]> {
  const db = await openRecordingDb();
  const chunks = await new Promise<StoredRecordingChunk[]>((resolve, reject) => {
    const transaction = db.transaction(recordingChunkStoreName, "readonly");
    const request = transaction.objectStore(recordingChunkStoreName).openCursor();
    const matchingChunks: StoredRecordingChunk[] = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(matchingChunks.sort((a, b) => a.index - b.index));
        return;
      }
      if (typeof cursor.key === "string" && cursor.key.startsWith(`${sessionId}:`)) {
        const chunk = cursor.value as Partial<StoredRecordingChunk>;
        if (Number.isInteger(chunk.index) && isStoredRecordingBlob(chunk.blob)) {
          matchingChunks.push(chunk as StoredRecordingChunk);
        }
      }
      cursor.continue();
    };
    request.onerror = () => reject(transaction.error ?? new Error("Could not load recording chunks."));
  });
  db.close();
  return chunks.map((chunk) => chunk.blob);
}

async function listRecordingCheckpoints(): Promise<RecordingCheckpoint[]> {
  const db = await openRecordingDb();
  const checkpoints = await new Promise<RecordingCheckpoint[]>((resolve, reject) => {
    const transaction = db.transaction(recordingSessionStoreName, "readonly");
    const request = transaction.objectStore(recordingSessionStoreName).getAll();
    request.onsuccess = () => resolve(request.result as RecordingCheckpoint[]);
    request.onerror = () => reject(transaction.error ?? new Error("Could not load recoverable recordings."));
  });
  db.close();
  return checkpoints.sort((a, b) => b.updatedAt - a.updatedAt);
}

async function deleteRecordingCheckpoint(sessionId: string): Promise<void> {
  const db = await openRecordingDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([recordingChunkStoreName, recordingSessionStoreName], "readwrite");
    const chunkStore = transaction.objectStore(recordingChunkStoreName);
    const cursorRequest = chunkStore.openCursor(IDBKeyRange.bound(`${sessionId}:`, `${sessionId}:\uffff`));
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    transaction.objectStore(recordingSessionStoreName).delete(sessionId);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear recording checkpoint."));
  });
  db.close();
  notifyStorageEstimateChanged();
}

async function saveStorageDirectoryHandle(handle: StudioDirectoryHandle): Promise<void> {
  const db = await openRecordingDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storageHandleStoreName, "readwrite");
    transaction.objectStore(storageHandleStoreName).put(handle, "recording-directory");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the selected storage location."));
  });
  db.close();
}

async function deleteStorageDirectoryHandle(): Promise<void> {
  const db = await openRecordingDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storageHandleStoreName, "readwrite");
    transaction.objectStore(storageHandleStoreName).delete("recording-directory");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear the selected storage location."));
  });
  db.close();
}

async function loadStorageDirectoryHandle(): Promise<StudioDirectoryHandle | null> {
  try {
    const db = await openRecordingDb();
    const handle = await new Promise<StudioDirectoryHandle | null>((resolve, reject) => {
      const transaction = db.transaction(storageHandleStoreName, "readonly");
      const request = transaction.objectStore(storageHandleStoreName).get("recording-directory");
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error ?? new Error("Could not load the selected storage location."));
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

async function saveLibraryFileHandle(key: string, handle: StudioFileHandle): Promise<void> {
  const db = await openRecordingDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(libraryFileHandleStoreName, "readwrite");
    transaction.objectStore(libraryFileHandleStoreName).put(handle, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not index the folder recording."));
  });
  db.close();
}

async function loadLibraryFileHandle(key: string): Promise<StudioFileHandle | null> {
  try {
    const db = await openRecordingDb();
    const handle = await new Promise<StudioFileHandle | null>((resolve, reject) => {
      const transaction = db.transaction(libraryFileHandleStoreName, "readonly");
      const request = transaction.objectStore(libraryFileHandleStoreName).get(key);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error ?? new Error("Could not load the folder recording."));
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

async function deleteLibraryFileHandle(key: string): Promise<void> {
  const db = await openRecordingDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(libraryFileHandleStoreName, "readwrite");
    transaction.objectStore(libraryFileHandleStoreName).delete(key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not remove the folder recording index."));
  });
  db.close();
}

// Save a recording through the browser's file picker so Todd can choose any
// folder — Google Drive, iCloud, Dropbox, a USB drive — via the folders his
// OS already mounts. No cloud-specific integration needed.
async function saveBlobWithPicker(blob: Blob, fileName: string): Promise<void> {
  const picker = (window as typeof window & {
    showSaveFilePicker?: (options?: { suggestedName?: string }) => Promise<FileSystemFileHandle>;
  }).showSaveFilePicker;
  if (picker) {
    const handle = await picker({ suggestedName: fileName });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return;
  }
  const shareNavigator = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data?: ShareData) => Promise<void>;
  };
  const shareFile = new File([blob], fileName, { type: blob.type || "video/webm" });
  if (
    shareNavigator.share &&
    (!shareNavigator.canShare || shareNavigator.canShare({ files: [shareFile] }))
  ) {
    try {
      await shareNavigator.share({ files: [shareFile], title: "StudioFlow recording" });
      return;
    } catch (error) {
      // A browser may expose file sharing but reject it when transient user
      // activation has expired or the native target declines the file. Keep
      // the export path alive with the ordinary download fallback; an explicit
      // user cancellation remains a cancellation rather than a second prompt.
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  // Fallback (Firefox): download to the browser's download folder.
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

type TpiMode = "live" | "podcast" | null;
function getTpiMode(): TpiMode {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("mode");
  if (mode === "live" || mode === "podcast") return mode;
  return null;
}

function tpiWebsiteUrl(path: string): string {
  if (typeof window === "undefined") return path;
  const hostname = window.location.hostname.toLowerCase();
  if (hostname === "127.0.0.1" || hostname === "localhost") {
    return new URL(path, window.location.origin).href;
  }
  if (window.location.protocol === "https:" && [
    "paranormalinitiative.com",
    "www.paranormalinitiative.com",
    "studio.paranormalinitiative.com",
    "nova.paranormalinitiative.com"
  ].includes(hostname)) {
    return `https://paranormalinitiative.com${path}`;
  }
  return path;
}

function getTpiBackUrl(mode: TpiMode): string {
  if (mode === "live") return tpiWebsiteUrl("/live-video.html?member=1");
  if (mode === "podcast") return tpiWebsiteUrl("/podcast.html?member=1");
  return tpiWebsiteUrl("/");
}

function getTpiDestinationsReturnPath(mode: TpiMode): string {
  const modeQuery = mode ? `?mode=${encodeURIComponent(mode)}` : "";
  if (typeof window !== "undefined" && window.location.hostname.toLowerCase() === "studio.paranormalinitiative.com"
    && !window.location.pathname.startsWith("/studio")) {
    return `/${modeQuery}#destinations`;
  }
  return `/studio/${modeQuery}#destinations`;
}

function tpiSyncStateFromPayload(payload: TpiBroadcastPayload): TpiSyncState["syncState"] {
  if (payload.status === "cancelled") return "cancelled";
  if (payload.listingStatus === "published") return "published";
  if (payload.replayPublished) return "replay-available";
  return "synced-draft";
}

export function App() {
  const media = useMediaDevices();
  const tpiMode = useMemo(() => getTpiMode(), []);
  const [tpiAuthChecked, setTpiAuthChecked] = useState(false);
  const [tpiAuthError, setTpiAuthError] = useState<string | null>(null);
  const [tpiUserRole, setTpiUserRole] = useState<string | null>(null);
  const [tpiStudioAccess, setTpiStudioAccess] = useState(false);
  const [route, setRoute] = useState<Route>(() => {
    if (tpiMode) return "home";
    return readStoredRoute();
  });
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>(() => readStoredValue(storageKeys.broadcasts, []));
  // TPI-STUDIOFLOW-087: My Studios homepage cards + per-Studio dashboards.
  const [studioCatalog, setStudioCatalog] = useState<StudioEntry[]>(() => readStudioEntries());
  const [studioDeleteTarget, setStudioDeleteTarget] = useState<StudioEntry | null>(null);
  const [dashboardStudioKey, setDashboardStudioKey] = useState<string | null>(null);
  const [createOwnerKey, setCreateOwnerKey] = useState<string | null>(null);
  const [studioCreateOpen, setStudioCreateOpen] = useState(false);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(() => readStoredValue(storageKeys.libraryItems, []));
  const [teleprompterScripts, setTeleprompterScripts] = useState<TeleprompterScript[]>(() =>
    readStoredValue(storageKeys.teleprompterScripts, [])
  );
  const [activeBroadcastId, setActiveBroadcastId] = useState<string | null>(() =>
    readStoredValue<string | null>(storageKeys.activeBroadcastId, null)
  );
  const hostVoiceFx = useVoiceFx(
    route === "studio" ? media.userStream : null,
    `studioflow.voiceFx.host.${activeBroadcastId ?? "default"}.v1`,
    media.speakerDeviceId
  );
  const [destinationModal, setDestinationModal] = useState(false);
  const [editingDestination, setEditingDestination] = useState<DestinationConfig | null>(null);
  const [createModal, setCreateModal] = useState<BroadcastKind | null>(null);
  const [editBroadcast, setEditBroadcast] = useState<Broadcast | null>(null);
  const [deleteBroadcast, setDeleteBroadcast] = useState<Broadcast | null>(null);
  const [deleteLibraryItem, setDeleteLibraryItem] = useState<LibraryItem | null>(null);
  const [selectedBroadcastIds, setSelectedBroadcastIds] = useState<Set<string>>(new Set());
  const [pendingMultiDelete, setPendingMultiDelete] = useState<Broadcast[] | null>(null);
  const [profile, setProfile] = useState<StudioProfile>(() => readStoredValue(storageKeys.profile, defaultProfile));
  const [recordingPreferences, setRecordingPreferences] = useState<RecordingPreferences>(() =>
    readStoredValue(storageKeys.recordingPreferences, defaultRecordingPreferences)
  );
  const [generalSettings, setGeneralSettings] = useState<StudioGeneralSettings>(() =>
    readStoredValue(storageKeys.generalSettings, defaultGeneralSettings)
  );
  const [rtmpDestination, setRtmpDestination] = useState<RtmpDestinationConfig>(() =>
    readStoredValue(storageKeys.rtmpDestination, defaultRtmpDestination)
  );
  const [destinations, setDestinations] = useState<DestinationConfig[]>(() =>
    readStoredValue(storageKeys.destinations, [])
  );
  const [socialProviders, setSocialProviders] = useState<SocialProviderInfo[]>([]);
  const [socialConnections, setSocialConnections] = useState<SocialDestinationConnection[]>([]);
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  // TPI-STUDIOFLOW-035: Settings recording/storage links open the authoritative
  // right-side Recording & Storage section in the studio.
  const [requestedRightPanel, setRequestedRightPanel] = useState<string | null>(null);
  const [cameraMirrored, setCameraMirrored] = useState(true);
  const [programOutput, setProgramOutput] = useState<ProgramOutputSettings>(() => readProgramOutputSettings());
  const [visualEffects, setVisualEffects] = useState<VisualEffectsSettings>(() =>
    normalizeVisualEffectsSettings(readStoredValue(storageKeys.visualEffects, defaultVisualEffectsSettings))
  );
  const [videoTimerTheme, setVideoTimerTheme] = useState<VideoTimerTheme>(() => {
    const stored = readStoredValue<unknown>(storageKeys.videoTimerTheme, "classic");
    return isVideoTimerTheme(stored) ? stored : "classic";
  });
  const [videoTimerDuration, setVideoTimerDuration] = useState<number>(() => {
    const stored = Number(readStoredValue<unknown>(storageKeys.videoTimerDuration, 20));
    return VIDEO_TIMER_DURATIONS.includes(stored as (typeof VIDEO_TIMER_DURATIONS)[number]) ? stored : 20;
  });
  const [guestPermissions, setGuestPermissions] = useState<GuestPermissionSettings>(() =>
    readStoredValue(storageKeys.guestPermissionSettings, defaultGuestPermissionSettings)
  );
  const [recordingStorage, setRecordingStorage] = useState<RecordingStorageSettings>(() => ({
    ...defaultRecordingStorageSettings,
    ...readStoredValue(storageKeys.recordingStorage, defaultRecordingStorageSettings)
  }));
  const [storageDirectoryHandle, setStorageDirectoryHandle] = useState<StudioDirectoryHandle | null>(null);
  const [storageUsage, setStorageUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [storageEstimateStatus, setStorageEstimateStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [recoverableRecordings, setRecoverableRecordings] = useState<RecordingCheckpoint[]>([]);
  const [recoveryError, setRecoveryError] = useState("");
  const [recoveryStatus, setRecoveryStatus] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false);
  const tpiSyncInFlightRef = useRef(new Set<string>());
  const tpiAutoRetryRef = useRef(new Set<string>());
  // The shared Worker exposes the authoritative Creator Studio capability in
  // /api/auth/me. Founding and Creator members often retain the base `member`
  // role, so role-only checks would let them enter StudioFlow but silently
  // remove the TPI publishing controls.
  const tpiCanPublish = Boolean(tpiMode && (tpiStudioAccess || ["owner", "admin", "contributor"].includes(tpiUserRole ?? "")));

  useEffect(() => {
    loadAvatarImage().then((url) => {
      if (!url) return;
      setAvatarUrl(url);
      // An uploaded avatar is the camera-off fallback the owner selected.
      // Keep it ready after a reload instead of requiring a second, unrelated
      // settings toggle before it can appear on stage.
      setGeneralSettings((current) => current.showAudioAvatars ? current : { ...current, showAudioAvatars: true });
    });
  }, []);

  // Keep the camera-off fallback warm before it is needed. This avoids the
  // first camera toggle waiting on IndexedDB/blob decoding while the stage is
  // already live.
  useEffect(() => {
    if (!avatarUrl) return;
    const preload = new window.Image();
    preload.decoding = "async";
    preload.src = avatarUrl;
    return () => {
      preload.onload = null;
      preload.onerror = null;
    };
  }, [avatarUrl]);

  useEffect(() => () => {
    if (avatarUrl) URL.revokeObjectURL(avatarUrl);
  }, [avatarUrl]);

  useEffect(() => {
    loadStorageDirectoryHandle().then((handle) => {
      if (handle) setStorageDirectoryHandle(handle);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    listRecordingCheckpoints()
      .then((checkpoints) => {
        if (!cancelled) setRecoverableRecordings(checkpoints);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (tpiMode) {
      setProfile((current) => {
        if (!current.headline || current.headline.toLowerCase().includes("paranormally")) {
          return { ...current, headline: "The Paranormal Initiative" };
        }
        return current;
      });
    }
  }, [tpiMode]);

  useEffect(() => {
    if (!tpiMode) {
      setTpiAuthChecked(true);
      return;
    }
    let cancelled = false;
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) return res.json();
        console.error("[TPI Studio] Auth check failed with status", res.status);
        throw new Error(`Auth check failed (${res.status})`);
      })
      .then((data) => {
        if (cancelled) return;
        if (data && data.user) {
          setTpiUserRole(data.user.role || null);
          setTpiStudioAccess(data.user.creatorStudioAccess === true);
          setTpiAuthChecked(true);
        } else {
          console.error("[TPI Studio] Auth check returned no user");
          setTpiAuthError("Your TPI member session could not be verified.\nReturning to Member Login...");
          setTimeout(() => {
            if (!cancelled) window.location.href = tpiWebsiteUrl("/member-login.html");
          }, 2000);
        }
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("[TPI Studio] Auth check failed", error);
        setTpiAuthError("Your TPI member session could not be verified.\nReturning to Member Login...");
        setTimeout(() => {
          if (!cancelled) window.location.href = tpiWebsiteUrl("/member-login.html");
        }, 2000);
      });
    return () => {
      cancelled = true;
    };
  }, [tpiMode]);

  useEffect(() => {
    if (!tpiMode || !tpiAuthChecked) return;
    let cancelled = false;
    fetch("/api/social/destinations", { credentials: "same-origin" })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`Social destination request failed (${response.status})`)))
      .then((payload) => {
        if (cancelled) return;
        setSocialProviders(Array.isArray(payload.providers) ? payload.providers : []);
        setSocialConnections(Array.isArray(payload.connections) ? payload.connections : []);
      })
      .catch(() => {
        if (!cancelled) {
          setSocialProviders([]);
          setSocialConnections([]);
        }
      });
    return () => { cancelled = true; };
  }, [tpiMode, tpiAuthChecked]);

  useEffect(() => {
    if (!tpiMode) return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has("social") && !params.has("social_error")) return;
    setRoute("destinations");
    window.history.replaceState({}, "", getTpiDestinationsReturnPath(tpiMode));
  }, [tpiMode]);

  useEffect(() => {
    if (!tpiMode || !tpiAuthChecked || !tpiCanPublish) return;
    broadcasts.forEach((broadcast) => {
      const pending = broadcast.tpiSync?.pendingOperation;
      if (!pending || tpiAutoRetryRef.current.has(broadcast.id)) return;
      tpiAutoRetryRef.current.add(broadcast.id);
      void syncTpiBroadcast(broadcast.id, pending.action);
    });
  }, [broadcasts, tpiAuthChecked, tpiCanPublish, tpiMode]);

  const activeBroadcast = useMemo(
    () => broadcasts.find((broadcast) => broadcast.id === activeBroadcastId) ?? broadcasts[0],
    [activeBroadcastId, broadcasts]
  );

  const pendingStudioActivationRef = useRef<{
    request: StudioActivationRequest;
    resolve: (result: StudioActivationResult) => void;
  } | null>(null);
  // Set once the owner interacts with the page. From that moment a background
  // activation may still restore Studio state, but it may not move the owner
  // out of the view they chose (the boot replay otherwise completed seconds
  // later on production and yanked the interface into the studio mid-flow).
  const ownerTookControlRef = useRef(false);

  useEffect(() => {
    const markOwnerControl = () => {
      ownerTookControlRef.current = true;
      window.removeEventListener("pointerdown", markOwnerControl);
      window.removeEventListener("mousedown", markOwnerControl);
      window.removeEventListener("keydown", markOwnerControl);
      window.removeEventListener("touchstart", markOwnerControl);
      window.removeEventListener("click", markOwnerControl);
    };
    // `click` is included so programmatic .click() interactions (automation
    // harnesses) arm the guard exactly like real pointer and keyboard input.
    window.addEventListener("pointerdown", markOwnerControl);
    window.addEventListener("mousedown", markOwnerControl);
    window.addEventListener("keydown", markOwnerControl);
    window.addEventListener("touchstart", markOwnerControl);
    window.addEventListener("click", markOwnerControl);
    return () => {
      window.removeEventListener("pointerdown", markOwnerControl);
      window.removeEventListener("mousedown", markOwnerControl);
      window.removeEventListener("keydown", markOwnerControl);
      window.removeEventListener("touchstart", markOwnerControl);
      window.removeEventListener("click", markOwnerControl);
    };
  }, []);

  useEffect(() => {
    const activationBridge: StudioActivationBridge = (request) => new Promise((resolve) => {
      const broadcastId = String(request?.broadcastId || "").trim();
      if (!broadcastId) {
        resolve({ ok: false, reason: "The selected Studio has no broadcast identity." });
        return;
      }

      if (pendingStudioActivationRef.current) {
        pendingStudioActivationRef.current.resolve({ ok: false, reason: "Studio activation was superseded." });
      }

      const persistedBroadcasts = readStoredValue<Broadcast[]>(storageKeys.broadcasts, []);
      const persistedBroadcast = persistedBroadcasts.find((broadcast) => broadcast.id === broadcastId);
      if (!persistedBroadcast) {
        resolve({ ok: false, reason: "The selected Studio is not available in the application state." });
        return;
      }

      pendingStudioActivationRef.current = {
        request: { ...request, broadcastId },
        resolve
      };
      // Workspace hydration writes the per-Studio configuration to
      // localStorage immediately before activation. Re-read the existing
      // program output setting here so the React compositor does not overwrite
      // the restored studio orientation with the state from the previously
      // active Studio on its next save. Only the per-Studio orientation is
      // restored — resolution is a global preference carried by the current
      // state — and an unchanged orientation keeps the same state reference so
      // the persist effect does not rewrite the freshly hydrated storage value.
      const restoredOrientation = readProgramOutputSettings().orientation;
      setProgramOutput((current) =>
        current.orientation === restoredOrientation ? current : { ...current, orientation: restoredOrientation }
      );
      // The general and guest-permission settings are per-Studio as well.
      setGeneralSettings({ ...defaultGeneralSettings, ...readStoredValue(storageKeys.generalSettings, defaultGeneralSettings) });
      setGuestPermissions(readStoredValue(storageKeys.guestPermissionSettings, defaultGuestPermissionSettings));
      const restoredTimerTheme = request.configuration?.videoTimerTheme;
      const restoredTimerDuration = request.configuration?.videoTimerDuration;
      setVideoTimerTheme(isVideoTimerTheme(restoredTimerTheme) ? restoredTimerTheme : "classic");
      setVideoTimerDuration(VIDEO_TIMER_DURATIONS.includes(Number(restoredTimerDuration) as (typeof VIDEO_TIMER_DURATIONS)[number]) ? Number(restoredTimerDuration) : 20);
      // TPI-STUDIOFLOW-035: recording preferences and recording storage
      // settings ride the same workspace hydration path. Re-read them here so
      // the Recording & Storage panel and the next save never carry the
      // previously active Studio's values into the restored one.
      setRecordingPreferences(readStoredValue(storageKeys.recordingPreferences, defaultRecordingPreferences));
      setRecordingStorage(readStoredValue(storageKeys.recordingStorage, defaultRecordingStorageSettings));
      setBroadcasts(persistedBroadcasts);
      setActiveBroadcastId(broadcastId);
      // Foreground activations (create, switch, restore) always open the
      // Studio environment. A background activation opens it only while the
      // owner has not touched the interface yet.
      // A persisted Home workspace (currently Notes) must survive a page
      // refresh even when the local bridge replays the last active Studio.
      // The bridge may hydrate Studio state without stealing the user back
      // into the recording surface.
      const notesIntent = window.sessionStorage.getItem(storageKeys.notesWorkspaceIntent) === "1";
      if (!notesIntent && readStoredRoute() !== "notes" && (!request.background || !ownerTookControlRef.current)) setRoute("studio");
    });

    window.__tpiStudioFlowActivateBroadcast = activationBridge;
    // The workspace bridge can finish its authenticated refresh before this
    // React effect installs the activation callback. Notify it to replay the
    // already-hydrated Studio configuration once React is ready to receive it.
    window.dispatchEvent(new Event("tpi:studio-activation-ready"));
    return () => {
      if (pendingStudioActivationRef.current) {
        pendingStudioActivationRef.current.resolve({ ok: false, reason: "Studio activation was cancelled." });
        pendingStudioActivationRef.current = null;
      }
      delete window.__tpiStudioFlowActivateBroadcast;
    };
  }, []);

  useEffect(() => {
    window.__tpiStudioFlowVideoTimerConfiguration = () => ({ theme: videoTimerTheme, duration: videoTimerDuration });
    window.localStorage.setItem(storageKeys.videoTimerTheme, JSON.stringify(videoTimerTheme));
    window.localStorage.setItem(storageKeys.videoTimerDuration, JSON.stringify(videoTimerDuration));
    return () => {
      delete window.__tpiStudioFlowVideoTimerConfiguration;
    };
  }, [videoTimerDuration, videoTimerTheme]);

  useEffect(() => {
    const pending = pendingStudioActivationRef.current;
    // The activation resolves once its Studio identity is the application's
    // active identity and its host record is loaded — not when a particular
    // view happens to be open. A background activation can be applied while
    // the owner is on Home; leaving it pending there would jam the workspace
    // bridge's switch bookkeeping and block the next activation.
    if (!pending || activeBroadcastId !== pending.request.broadcastId) return;
    const active = broadcasts.find((broadcast) => broadcast.id === activeBroadcastId);
    if (!active) return;
    pendingStudioActivationRef.current = null;
    pending.resolve({ ok: true, broadcastId: activeBroadcastId });
  }, [activeBroadcastId, broadcasts]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.broadcasts, JSON.stringify(broadcasts));
  }, [broadcasts]);

  useEffect(() => {
    const persistedItems = libraryItems.map(({ previewUrl, ...item }) => item);
    window.localStorage.setItem(storageKeys.libraryItems, JSON.stringify(persistedItems));
  }, [libraryItems]);

  useEffect(() => {
    let cancelled = false;
    const missingPreviews = libraryItems.filter(
      (item) => (item.recordingBlobKey || item.fileHandleKey) && !item.previewUrl
    );
    if (missingPreviews.length === 0) return;

    missingPreviews.forEach((item) => {
      const loadPreview = item.recordingBlobKey
        ? loadRecordingBlob(item.recordingBlobKey)
        : loadLibraryFileHandle(item.fileHandleKey!).then((handle) => handle?.getFile() ?? null);
      loadPreview
        .then((blob) => ensurePlayableRecordingBlob(blob ?? new Blob()))
        .then((playableBlob) => {
          if (!playableBlob || cancelled) return;
          const previewUrl = window.URL.createObjectURL(playableBlob);
          setLibraryItems((items) =>
            items.map((currentItem) => (currentItem.id === item.id ? { ...currentItem, previewUrl } : currentItem))
          );
        })
        .catch(() => undefined);
    });

    return () => {
      cancelled = true;
    };
  }, [libraryItems]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.profile, JSON.stringify(profile));
  }, [profile]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.recordingPreferences, JSON.stringify(recordingPreferences));
  }, [recordingPreferences]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.generalSettings, JSON.stringify(generalSettings));
  }, [generalSettings]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.programOrientation, JSON.stringify(programOutput));
  }, [programOutput]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.visualEffects, JSON.stringify(visualEffects));
  }, [visualEffects]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.guestPermissionSettings, JSON.stringify(guestPermissions));
  }, [guestPermissions]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.recordingStorage, JSON.stringify(recordingStorage));
  }, [recordingStorage]);

  useEffect(() => {
    let cancelled = false;
    async function measureStorage() {
      if (typeof navigator.storage?.estimate !== "function") {
        if (!cancelled) {
          setStorageUsage(null);
          setStorageEstimateStatus("unavailable");
        }
        return;
      }

      try {
        const estimate = await navigator.storage.estimate();
        const usage = estimate.usage;
        const quota = estimate.quota;
        if (!cancelled && usage != null && quota != null && Number.isFinite(usage) && Number.isFinite(quota)) {
          setStorageUsage({ usage: Math.max(0, usage), quota: Math.max(0, quota) });
          setStorageEstimateStatus("ready");
        } else if (!cancelled) {
          setStorageUsage(null);
          setStorageEstimateStatus("unavailable");
        }
      } catch {
        if (!cancelled) {
          setStorageUsage(null);
          setStorageEstimateStatus("unavailable");
        }
      }
    }

    const refreshStorage = () => {
      void measureStorage();
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshStorage();
    };

    refreshStorage();
    window.addEventListener(storageEstimateChangedEvent, refreshStorage);
    window.addEventListener("focus", refreshStorage);
    window.addEventListener("pageshow", refreshStorage);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.removeEventListener(storageEstimateChangedEvent, refreshStorage);
      window.removeEventListener("focus", refreshStorage);
      window.removeEventListener("pageshow", refreshStorage);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.rtmpDestination, JSON.stringify(rtmpDestination));
  }, [rtmpDestination]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.destinations, JSON.stringify(destinations));
  }, [destinations]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.teleprompterScripts, JSON.stringify(teleprompterScripts));
  }, [teleprompterScripts]);

  useEffect(() => {
    if (route === "home" || route === "library" || route === "destinations" || route === "teleprompter" || route === "notes" || route === "nova-edit") {
      window.localStorage.setItem(storageKeys.route, JSON.stringify(route));
    }
  }, [route]);

  useEffect(() => {
    // The Notes intent only applies while the Notes workspace is the displayed
    // page. Any other route clears it so a later refresh follows that route.
    if (route === "notes") window.sessionStorage.setItem(storageKeys.notesWorkspaceIntent, "1");
    else window.sessionStorage.removeItem(storageKeys.notesWorkspaceIntent);
  }, [route]);

  useEffect(() => {
    const refreshCatalog = () => setStudioCatalog(readStudioEntries(broadcasts));
    refreshCatalog();
    window.addEventListener("tpi:studios-updated", refreshCatalog);
    window.addEventListener("storage", refreshCatalog);
    return () => {
      window.removeEventListener("tpi:studios-updated", refreshCatalog);
      window.removeEventListener("storage", refreshCatalog);
    };
  }, [broadcasts]);

  useEffect(() => {
    if (activeBroadcastId) {
      window.localStorage.setItem(storageKeys.activeBroadcastId, JSON.stringify(activeBroadcastId));
    } else {
      window.localStorage.removeItem(storageKeys.activeBroadcastId);
    }
    // Notify the maintained workspace bridge so a broadcast change made from
    // the Home or Library screens preserves the outgoing Studio's
    // configuration and loads the incoming Studio's own configuration instead
    // of leaving the previously active Studio's state on screen.
    window.dispatchEvent(new CustomEvent("studioflow:active-broadcast-changed", { detail: { broadcastId: activeBroadcastId } }));
  }, [activeBroadcastId]);

  if (tpiMode && !tpiAuthChecked) {
    return (
      <div className="tpi-auth-screen">
        <div className="tpi-auth-card">
          <div className="tpi-auth-title">The Paranormal Initiative</div>
          <div className="tpi-auth-subtitle">Studio</div>
          {tpiAuthError ? (
            <div className="tpi-auth-error">{tpiAuthError}</div>
          ) : (
            <div className="tpi-auth-status">Checking your member session...</div>
          )}
        </div>
      </div>
    );
  }

  // TPI-STUDIOFLOW studio isolation: a newly created broadcast must start
  // from a clean Studio configuration. Previously the per-Studio state kept
  // the previously active Studio's scenes and media assignments, so a new
  // Studio displayed and then persisted another Studio's configuration.
  function resetStudioConfigurationForNewBroadcast(broadcastId: string, title: string) {
    // Preserve the previously active Studio's configuration before this new
    // Studio's clean state replaces it in browser storage.
    preserveStudioConfiguration();
    const cleanScenes = defaultStudioScenes;
    const cleanKeys: Record<string, string> = {
      selectedBackground: storageKeys.selectedBackground,
      activeSceneId: storageKeys.activeSceneId,
      showLogo: storageKeys.showLogo,
      logoPlacement: storageKeys.logoPlacement,
      styleSettings: storageKeys.styleSettings,
      widgetSettings: storageKeys.widgetSettings,
      generalSettings: storageKeys.generalSettings,
      guestPermissionSettings: storageKeys.guestPermissionSettings,
      customBackground: storageKeys.customBackground,
      customLogo: storageKeys.customLogo,
      overlayAssets: storageKeys.overlayAssets,
      activeOverlayId: storageKeys.activeOverlayId,
      videoClips: storageKeys.videoClips,
      videoTimerTheme: storageKeys.videoTimerTheme,
      videoTimerDuration: storageKeys.videoTimerDuration,
      backgroundMusic: storageKeys.backgroundMusic,
      backgroundMusicVolume: storageKeys.backgroundMusicVolume,
      backgroundMusicLoop: storageKeys.backgroundMusicLoop,
      customSounds: storageKeys.customSounds,
      customSound: storageKeys.customSound,
      soundVolume: storageKeys.soundVolume,
      studioScenes: storageKeys.studioScenes,
      scenePanelItems: storageKeys.scenePanelItems,
      customLayouts: storageKeys.customLayouts,
      bannerScrollTicker: storageKeys.bannerScrollTicker
    };
    const cleanValues: Record<string, unknown> = {
      selectedBackground: "default",
      activeSceneId: "scene-1",
      showLogo: true,
      logoPlacement: "top-right",
      styleSettings: defaultStyleSettings,
      widgetSettings: defaultWidgetSettings,
      generalSettings: defaultGeneralSettings,
      guestPermissionSettings: defaultGuestPermissionSettings,
      customBackground: null,
      customLogo: null,
      overlayAssets: [],
      activeOverlayId: null,
      videoClips: { intro: null, outro: null },
      videoTimerTheme: "classic",
      videoTimerDuration: 20,
      backgroundMusic: null,
      backgroundMusicVolume: 0.42,
      backgroundMusicLoop: true,
      customSounds: [],
      customSound: null,
      soundVolume: 0.72,
      studioScenes: cleanScenes,
      scenePanelItems: normalizeScenePanelItems(null, cleanScenes),
      customLayouts: [],
      bannerScrollTicker: false
    };
    Object.keys(cleanKeys).forEach((name) => {
      window.localStorage.setItem(cleanKeys[name], JSON.stringify(cleanValues[name]));
    });
    try {
      window.localStorage.removeItem("studioflow.tpiActiveStudioId.v1");
    } catch {
      // Browser storage may be unavailable; the in-memory reset still applies.
    }
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new CustomEvent("studioflow:configuration-changed", { detail: { source: "studio-initialization" } }));
    const workspaceBridge = (window as unknown as {
      __tpiStudioWorkspace?: { initializeLocalStudio?: (id: string, name: string) => unknown }
    }).__tpiStudioWorkspace;
    if (workspaceBridge && typeof workspaceBridge.initializeLocalStudio === "function") {
      try {
        workspaceBridge.initializeLocalStudio(broadcastId, title);
      } catch {
        // Snapshot registration is best effort; the clean state is already applied.
      }
    }
  }

  // Asks the maintained workspace bridge to persist the current Studio's
  // configuration before the application switches to another broadcast.
  function preserveStudioConfiguration() {
    const bridge = (window as unknown as {
      __tpiStudioWorkspace?: { preserveCurrentStudio?: () => unknown }
    }).__tpiStudioWorkspace;
    if (bridge && typeof bridge.preserveCurrentStudio === "function") {
      try {
        bridge.preserveCurrentStudio();
      } catch {
        // Preservation is best effort; the switch itself must still proceed.
      }
    }
  }

  function createLiveBroadcast(payload: CreateLiveStreamPayload, kind: BroadcastKind = "live") {
    const now = new Date();
    const id = `broadcast-${now.getTime()}`;
    const sourceMediaKey = payload.preRecorded ? `prerecorded-${id}` : undefined;
    const broadcast: Broadcast = {
      id,
      kind,
      title: payload.title.trim() || "Untitled live stream",
      createdAt: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      scheduledAt: payload.scheduledAt ?? undefined,
      source: payload.source,
      sourceMediaKey,
      sourceMediaFileName: payload.preRecorded?.fileName,
      sourceMediaDuration: payload.preRecorded?.duration,
      sourceMediaMimeType: payload.preRecorded?.mimeType,
      sourceMediaHasAudio: payload.preRecorded?.hasAudio,
      sourceMediaBlob: payload.preRecorded?.file,
      status: payload.scheduledAt ? "scheduled" : "ready",
      description: payload.description.trim() || undefined,
      destinations: payload.destinations.length > 0 ? payload.destinations : undefined,
      thumbnailKey: payload.thumbnail ? `broadcast-thumb-${id}` : undefined,
      // TPI-STUDIOFLOW-087: every production records its owning Studio and is
      // a production record — creating one never creates a new Studio.
      studioId: payload.studioId ?? undefined,
      isProduction: true
    };
    resetStudioConfigurationForNewBroadcast(broadcast.id, broadcast.title);
    setBroadcasts((items) => [broadcast, ...items]);
    setActiveBroadcastId(broadcast.id);
    setProgramOutput((current) => ({ ...current, orientation: payload.orientation }));
    if (payload.thumbnail) {
      void saveRecordingBlob(`broadcast-thumb-${id}`, payload.thumbnail).catch(() => undefined);
    }
    if (payload.preRecorded && sourceMediaKey) {
      void saveRecordingBlob(sourceMediaKey, payload.preRecorded.file).catch(() => undefined);
    }
    setCreateModal(null);
    setRoute("setup");
  }

  // TPI-STUDIOFLOW-087: Studio management actions delegate to the maintained
  // workspace bridge so rename/archive/restore keep its integrity gates and
  // server reconciliation. The bridge surfaces its own status messages.
  function studioBridge() {
    return (window as unknown as {
      __tpiStudioWorkspace?: {
        createStudio?: (title: string) => Promise<unknown>;
        renameStudioByKey?: (key: string, title: string) => Promise<unknown>;
        archiveStudioByKey?: (key: string) => Promise<unknown>;
        restoreStudioByKey?: (key: string) => Promise<unknown>;
        deleteStudioByKey?: (key: string, options?: { mode?: StudioDeleteMode; expectedVersion?: number | null }) => Promise<StudioDeletionResult>;
        studioDeletionInventory?: (key: string) => Promise<StudioDeletionInventory>;
      }
    }).__tpiStudioWorkspace;
  }

  async function renameStudio(entry: StudioEntry, title: string) {
    const bridge = studioBridge();
    if (!bridge?.renameStudioByKey) return;
    try {
      await bridge.renameStudioByKey(entry.key, title);
    } catch {
      // Bridge reports its own status; the catalog refresh below re-syncs.
    }
    setStudioCatalog(readStudioEntries(broadcasts));
  }

  async function archiveStudio(entry: StudioEntry) {
    const bridge = studioBridge();
    if (!bridge?.archiveStudioByKey) return;
    try {
      await bridge.archiveStudioByKey(entry.key);
    } catch {
      // Bridge reports its own status.
    }
    setStudioCatalog(readStudioEntries(broadcasts));
  }

  async function restoreStudio(entry: StudioEntry) {
    const bridge = studioBridge();
    if (!bridge?.restoreStudioByKey) return;
    try {
      await bridge.restoreStudioByKey(entry.key);
    } catch {
      // Bridge reports its own status.
    }
    setStudioCatalog(readStudioEntries(broadcasts));
  }

  // TPI-STUDIOFLOW-088/089: permanent deletion. "Delete Studio only" removes
  // only the Studio's identity, saved scenes, and configuration; productions,
  // recordings and media are preserved and detached from the deleted Studio.
  // "Delete Studio and its contents" additionally removes the Studio's
  // EXCLUSIVELY owned productions and recordings — never media another Studio's
  // configuration still references (TPI-STUDIOFLOW-089 §3: ownership that
  // cannot be proven is preserved). A failed deletion keeps the dialog open with
  // the failure reason: the dialog must never close as if the Studio was deleted
  // when nothing was deleted.
  async function deleteStudio(entry: StudioEntry, options: StudioDeleteOptions) {
    const bridge = studioBridge();
    if (!bridge?.deleteStudioByKey) return;
    const mode: StudioDeleteMode = options.mode === "with-contents" ? "with-contents" : "studio-only";
    // The entry key is the workspace id for server-saved Studios and the host
    // record id for browser-local Studios; the active identity can be either.
    // Compare every identity so deleting the active Studio always lands on the
    // safe destination instead of leaving a dead active-Studio pointer.
    const activeKey = activeBroadcast ? activeBroadcast.studioId ?? activeBroadcast.id : activeBroadcastId;
    const deletesActiveStudio =
      activeKey === entry.key ||
      activeKey === entry.workspaceId ||
      activeBroadcastId === entry.key ||
      activeBroadcastId === entry.workspaceId;
    let result: StudioDeletionResult = {};
    try {
      result = (await bridge.deleteStudioByKey(entry.key, {
        mode,
        expectedVersion: options.expectedVersion
      })) ?? {};
    } catch (error) {
      // Nothing was deleted. Re-sync the catalog and surface the failure to
      // the confirmation dialog instead of silently closing it.
      setStudioCatalog(readStudioEntries(broadcasts));
      throw error instanceof Error ? error : new Error(String(error));
    }
    setStudioDeleteTarget(null);
    // Productions the server retained (shared with a public listing or member
    // engagement) are preserved and detached, never removed locally either.
    const retainedProductionIds = new Set((result.retained?.productionIds ?? []).map((id) => String(id)));
    const sharedBlobKeys = new Set(options.sharedBlobKeys);
    if (mode === "with-contents") {
      // Local media owned by this Studio's productions, recordings and saved
      // configuration is removed only when no other Studio references it.
      for (const blobKey of options.localBlobKeys) {
        if (!sharedBlobKeys.has(blobKey)) void deleteRecordingBlob(blobKey).catch(() => undefined);
      }
      for (const item of libraryItems) {
        const retainedRecording = Boolean(item.recordingBlobKey && sharedBlobKeys.has(item.recordingBlobKey));
        if (item.studioId === entry.key && !retainedRecording && item.fileHandleKey) {
          // Removes the handle index entry only; never the user's original file.
          void deleteLibraryFileHandle(item.fileHandleKey).catch(() => undefined);
        }
      }
      setBroadcasts((items) => items
        .filter((item) => !(item.id === entry.key && item.isProduction !== true && !item.studioId))
        .filter((item) => !(item.isProduction === true && item.studioId === entry.key && !retainedProductionIds.has(String(item.id))))
        .map((item) => (item.isProduction === true && item.studioId === entry.key ? { ...item, studioId: undefined } : item)));
      setLibraryItems((items) => items
        .filter((item) => !(item.studioId === entry.key && !(item.recordingBlobKey && sharedBlobKeys.has(item.recordingBlobKey))))
        .map((item) => (item.studioId === entry.key ? { ...item, studioId: undefined } : item)));
    } else {
      // The deleted Studio's browser host record must not survive in app state,
      // or the persistence effect would write it back. Everything else is
      // preserved and detached (explicitly unassigned), per TPI-STUDIOFLOW-089 §3.
      setBroadcasts((items) => items
        .filter((item) => !(item.id === entry.key && item.isProduction !== true && !item.studioId))
        .map((item) => (item.isProduction === true && item.studioId === entry.key ? { ...item, studioId: undefined } : item)));
      setLibraryItems((items) => items.map((item) => (item.studioId === entry.key ? { ...item, studioId: undefined } : item)));
    }
    if (deletesActiveStudio) {
      // Deleting the active Studio selects a safe destination: Home, with no
      // dead active-Studio pointer left behind. No replacement Studio is ever
      // created automatically (TPI-STUDIOFLOW-089 §5).
      setActiveBroadcastId(null);
      setDashboardStudioKey(null);
      setRoute("home");
    }
    // The workspace bridge is authoritative after deletion. Reading through
    // the stale `broadcasts` closure here can briefly resurrect the deleted
    // host record while React commits the functional state updates above;
    // that is especially visible when the deleted Studio was the last one.
    // Reconcile from the bridge with no fallback so the zero-Studio state is
    // rendered immediately and remains stable across refresh.
    setStudioCatalog(readStudioEntries());
  }

  async function createStudio(title: string) {
    const bridge = studioBridge();
    if (bridge?.createStudio) {
      try {
        await bridge.createStudio(title);
        setRoute("studio");
      } catch {
        // Bridge reports its own status.
      }
      return;
    }
    // Plain local development without the maintained bridge: a clean
    // browser-local Studio host record with the established four defaults.
    const now = new Date();
    const id = `studio-${now.getTime()}`;
    const name = title.trim() || "Untitled Studio";
    resetStudioConfigurationForNewBroadcast(id, name);
    setBroadcasts((items) => [{
      id,
      kind: "recording",
      title: name,
      createdAt: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      status: "ready"
    }, ...items]);
    setActiveBroadcastId(id);
    setRoute("studio");
  }

  function tpiBroadcastMetadata(broadcast: Broadcast) {
    return {
      broadcastId: broadcast.id,
      title: broadcast.title,
      description: broadcast.description || "",
      category: "Live Streams",
      scheduledAt: broadcast.scheduledAt || null,
      scheduledTimezone: localTimeZone(),
      visibility: broadcast.tpiSync?.visibility || "private"
    };
  }

  function updateTpiSyncState(id: string, update: (current: TpiSyncState | undefined) => TpiSyncState | undefined) {
    setBroadcasts((items) => items.map((item) => item.id === id ? { ...item, tpiSync: update(item.tpiSync) } : item));
  }

  async function requestTpi<T = { broadcast?: TpiBroadcastPayload }>(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set("X-Requested-With", "StudioFlow");
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(body.error || `TPI request failed (${response.status})`) as Error & { status?: number; payload?: TpiBroadcastPayload };
      error.status = response.status;
      error.payload = body.broadcast;
      throw error;
    }
    return body as T;
  }

  function applyTpiResponse(id: string, payload: TpiBroadcastPayload) {
    updateTpiSyncState(id, (current) => ({
      ...(current || { broadcastId: payload.id }),
      broadcastId: payload.id,
      listingId: payload.listingId,
      channelId: payload.channelId || undefined,
      revision: payload.revision ?? payload.syncVersion,
      listingStatus: payload.listingStatus,
      serverStatus: payload.status,
      availability: payload.availability,
      visibility: payload.visibility,
      syncState: tpiSyncStateFromPayload(payload),
      lastSyncedAt: payload.lastSyncAt || new Date().toISOString(),
      lastSyncError: undefined,
      pendingOperation: undefined,
      conflictSnapshot: undefined
    }));
  }

  async function syncTpiBroadcast(id: string, action: TpiSyncAction = "sync") {
    if (!tpiCanPublish || tpiSyncInFlightRef.current.has(id)) return;
    const broadcast = broadcasts.find((item) => item.id === id);
    if (!broadcast) return;
    const existing = broadcast.tpiSync;
    if (action !== "sync" && action !== "refresh" && !existing?.broadcastId) {
      updateTpiSyncState(id, () => ({
        broadcastId: id,
        syncState: "sync-failed",
        lastSyncError: "Sync this local schedule to TPI before using a publication control.",
        pendingOperation: { action: "sync", queuedAt: new Date().toISOString(), attemptCount: 1 }
      }));
      return;
    }
    tpiSyncInFlightRef.current.add(id);
    const queuedAt = new Date().toISOString();
    updateTpiSyncState(id, (current) => ({
      ...(current || { broadcastId: id }),
      broadcastId: current?.broadcastId || id,
      syncState: "syncing",
      pendingOperation: { action, queuedAt, attemptCount: (current?.pendingOperation?.attemptCount || 0) + 1 },
      lastSyncError: undefined
    }));
    try {
      let result: { broadcast?: TpiBroadcastPayload };
      if (action === "refresh") {
        result = await requestTpi(`/api/tpi-broadcasts/${encodeURIComponent(existing?.broadcastId || id)}`);
      } else if (action === "sync") {
        const metadata = tpiBroadcastMetadata(broadcast);
        const expectedRevision = existing?.conflictSnapshot?.revision ?? existing?.revision;
        if (existing?.broadcastId) {
          result = await requestTpi(`/api/tpi-broadcasts/${encodeURIComponent(existing.broadcastId)}`, {
            method: "PUT",
            body: JSON.stringify({ ...metadata, expectedRevision })
          });
        } else {
          result = await requestTpi("/api/tpi-broadcasts", { method: "POST", body: JSON.stringify(metadata) });
        }
      } else {
        const body: Record<string, unknown> = { expectedRevision: existing?.revision };
        if (action === "publish") body.visibility = "public";
        result = await requestTpi(`/api/tpi-broadcasts/${encodeURIComponent(existing!.broadcastId)}/${action}`, {
          method: "POST",
          body: JSON.stringify(body)
        });
      }
      if (!result.broadcast) throw new Error("TPI returned no broadcast state.");
      applyTpiResponse(id, result.broadcast);
    } catch (error) {
      const requestError = error as Error & { status?: number; payload?: TpiBroadcastPayload };
      if (requestError.status === 409 && requestError.payload) {
        updateTpiSyncState(id, (current) => ({
          ...(current || { broadcastId: id }),
          broadcastId: requestError.payload!.id,
          revision: current?.revision,
          syncState: "conflict",
          lastSyncError: requestError.message,
          pendingOperation: { action, queuedAt, attemptCount: current?.pendingOperation?.attemptCount || 1 },
          conflictSnapshot: {
            revision: requestError.payload!.revision ?? requestError.payload!.syncVersion,
            title: requestError.payload!.title,
            scheduledAt: requestError.payload!.scheduledAt,
            listingStatus: requestError.payload!.listingStatus
          }
        }));
      } else {
        updateTpiSyncState(id, (current) => ({
          ...(current || { broadcastId: id }),
          syncState: "sync-failed",
          lastSyncError: requestError.message,
          pendingOperation: { action, queuedAt, attemptCount: current?.pendingOperation?.attemptCount || 1 }
        }));
      }
    } finally {
      tpiSyncInFlightRef.current.delete(id);
    }
  }

  function finishStudio() {
    // Leaving the recording surface is an explicit navigation choice. Keep
    // the selected Studio and its saved configuration available for the next
    // visit, but persist Home as the displayed application page so a refresh
    // does not reopen the recording room.
    window.localStorage.setItem(storageKeys.route, JSON.stringify("home"));
    window.sessionStorage.removeItem(storageKeys.notesWorkspaceIntent);
    setRoute("home");
  }

  async function selectRecordingFolder() {
    if (!supportsDirectoryStorage()) {
      throw new Error("Folder storage is not supported by this browser. Use Local Browser Storage or Download.");
    }
    const handle = await chooseDirectoryStorage();
    if (!(await ensureDirectoryPermission(handle, true))) {
      throw new Error("StudioFlow could not get read/write permission for that folder.");
    }
    await saveStorageDirectoryHandle(handle);
    setStorageDirectoryHandle(handle);
    setRecordingStorage((current) => ({
      ...current,
      libraryLocation: "folder",
      recordingDestination: "folder",
      folderName: handle.name
    }));
  }

  async function restoreDefaultLibraryLocation() {
    await deleteStorageDirectoryHandle();
    setStorageDirectoryHandle(null);
    setRecordingStorage((current) => ({
      ...current,
      libraryLocation: "browser",
      recordingDestination: "browser",
      folderName: null
    }));
  }

  function deleteUpcomingBroadcast() {
    if (!deleteBroadcast) return;
    setBroadcasts((items) => items.filter((item) => item.id !== deleteBroadcast.id));
    if (activeBroadcastId === deleteBroadcast.id) {
      setActiveBroadcastId(null);
    }
    setDeleteBroadcast(null);
  }

  function endBroadcast(broadcastId: string | undefined, endedAt = new Date()) {
    if (!broadcastId) return;
    // A show leaves the Home page the moment its recording or stream ends, so
    // it cannot be reused; its recordings live in the library.
    setBroadcasts((items) =>
      items.map((item) =>
        item.id === broadcastId && !item.endedAt
          ? {
              ...item,
              endedAt: endedAt.toISOString(),
              actualDurationMs: item.startedAt ? Math.max(0, endedAt.getTime() - new Date(item.startedAt).getTime()) : undefined,
              status: "completed" as const
            }
          : item
      )
    );
  }

  function markBroadcastLive(broadcastId: string | undefined) {
    if (!broadcastId) return;
    const startedAt = new Date().toISOString();
    setBroadcasts((items) => items.map((item) => item.id === broadcastId ? { ...item, status: "live" as const, startedAt } : item));
  }

  function markBroadcastFailed(broadcastId: string | undefined, reason: string) {
    if (!broadcastId) return;
    const endedAt = new Date();
    setBroadcasts((items) => items.map((item) => item.id === broadcastId
      ? { ...item, endedAt: endedAt.toISOString(), actualDurationMs: item.startedAt ? Math.max(0, endedAt.getTime() - new Date(item.startedAt).getTime()) : undefined, status: "failed" as const, failureReason: reason }
      : item));
  }

  function confirmDeleteLibraryItem() {
    const item = deleteLibraryItem;
    if (!item) return;
    if (item.recordingBlobKey) {
      void deleteRecordingBlob(item.recordingBlobKey).catch(() => undefined);
    }
    if (item.fileHandleKey) {
      // Removing a Library entry must not delete the user's original external
      // file. The handle index is removed; the file remains in its folder.
      void deleteLibraryFileHandle(item.fileHandleKey).catch(() => undefined);
    }
    setLibraryItems((items) => items.filter((entry) => entry.id !== item.id));
    setDeleteLibraryItem(null);
  }

  async function recoverRecording(checkpoint: RecordingCheckpoint) {
    setRecoveryError("");
    try {
      setRecoveryStatus("Reading saved recording chunks…");
      const chunks = await withRecordingRecoveryTimeout(
        loadRecordingChunks(checkpoint.sessionId),
        "Reading the saved recording chunks"
      );
      if (chunks.length === 0) throw new Error("No saved recording chunks were found for this session.");
      setRecoveryStatus(`Saving ${chunks.length} recovered chunk${chunks.length === 1 ? "" : "s"} to Library…`);
      const blob = await ensurePlayableRecordingBlob(new Blob(chunks, { type: checkpoint.mimeType || "video/webm" }));
      if (!blob) throw new Error("The recovered recording is not playable in this browser and was kept for another recovery attempt.");
      const libraryId = `library-${Date.now()}`;
      await withRecordingRecoveryTimeout(
        saveRecordingBlob(libraryId, blob),
        "Saving the recovered recording"
      );
      setLibraryItems((items) => [
        {
          id: libraryId,
          broadcastId: checkpoint.broadcastId,
          studioId: (() => {
            const owner = broadcasts.find((candidate) => candidate.id === checkpoint.broadcastId);
            return owner ? owner.studioId ?? owner.id : checkpoint.broadcastId;
          })(),
          title: `${checkpoint.title} (Recovered)`,
          duration: formatDuration(checkpoint.updatedAt - checkpoint.startedAt),
          completedAt: new Date(checkpoint.updatedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
          previewUrl: window.URL.createObjectURL(blob),
          recordingBlobKey: libraryId,
          source: checkpoint.source
        },
        ...items
      ]);
      setRecoveryStatus("Clearing the recovered checkpoint…");
      await withRecordingRecoveryTimeout(
        deleteRecordingCheckpoint(checkpoint.sessionId),
        "Clearing the recovered checkpoint"
      );
      setRecoverableRecordings((items) => items.filter((item) => item.sessionId !== checkpoint.sessionId));
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : "The recording could not be recovered.");
    } finally {
      setRecoveryStatus("");
    }
  }

  async function discardRecording(checkpoint: RecordingCheckpoint) {
    setRecoveryError("");
    try {
      await deleteRecordingCheckpoint(checkpoint.sessionId);
      setRecoverableRecordings((items) => items.filter((item) => item.sessionId !== checkpoint.sessionId));
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : "The recoverable recording could not be discarded.");
    }
  }

  function deleteSelectedBroadcasts() {
    if (!pendingMultiDelete || pendingMultiDelete.length === 0) return;
    const idsToDelete = new Set(pendingMultiDelete.map((b) => b.id));
    setBroadcasts((items) => items.filter((item) => !idsToDelete.has(item.id)));
    if (activeBroadcastId && idsToDelete.has(activeBroadcastId)) {
      setActiveBroadcastId(null);
    }
    setSelectedBroadcastIds(new Set());
    setPendingMultiDelete(null);
  }

  return (
    <main className="app-shell">
      {route === "studio" ? (
        <StudioView
          key={activeBroadcastId ?? "studio"}
          broadcast={activeBroadcast}
          media={media}
          profile={profile}
          setProfile={setProfile}
          voiceFx={hostVoiceFx}
          avatarUrl={avatarUrl}
          recordingPreferences={recordingPreferences}
          rtmpDestination={rtmpDestination}
          setRtmpDestination={setRtmpDestination}
          teleprompterScripts={teleprompterScripts}
          teleprompterStudioId={activeBroadcastId ? (activeBroadcast?.studioId ?? activeBroadcastId) : null}
          cameraMirrored={cameraMirrored}
          onOpenSettings={(tab = "general") => setSettingsTab(tab)}
          onOpenAvatarEditor={() => setAvatarEditorOpen(true)}
          onAddDestination={() => setDestinationModal(true)}
          onRecordingComplete={(item) => setLibraryItems((items) => [{
            ...item,
            // TPI-STUDIOFLOW-087: recordings belong to the Studio that produced
            // them — the active Studio host, or the production's owning Studio.
            studioId: activeBroadcast ? activeBroadcast.studioId ?? activeBroadcast.id : activeBroadcastId ?? undefined
          }, ...items])}
          onFinish={finishStudio}
          onShowStarted={() => markBroadcastLive(activeBroadcast?.id)}
          onShowEnded={() => endBroadcast(activeBroadcast?.id)}
          onShowFailed={(reason) => markBroadcastFailed(activeBroadcast?.id, reason)}
          onSourceVideoReplaced={async (selection) => {
            if (!activeBroadcast) throw new Error("No active broadcast is selected.");
            const sourceMediaKey = activeBroadcast.sourceMediaKey ?? `prerecorded-${activeBroadcast.id}`;
            await saveRecordingBlob(sourceMediaKey, selection.file);
            setBroadcasts((items) => items.map((item) => item.id === activeBroadcast.id
              ? {
                  ...item,
                  source: "prerecorded",
                  sourceMediaKey,
                  sourceMediaFileName: selection.fileName,
                  sourceMediaDuration: selection.duration,
                  sourceMediaMimeType: selection.mimeType,
                  sourceMediaHasAudio: selection.hasAudio,
                  sourceMediaBlob: selection.file,
                  status: item.scheduledAt ? "scheduled" : "ready",
                  endedAt: undefined,
                  failureReason: undefined
                }
              : item));
          }}
          tpiMode={tpiMode}
          programOutput={programOutput}
          visualEffects={visualEffects}
          setVisualEffects={setVisualEffects}
          videoTimerTheme={videoTimerTheme}
          setVideoTimerTheme={setVideoTimerTheme}
          videoTimerDuration={videoTimerDuration}
          setVideoTimerDuration={setVideoTimerDuration}
          generalSettings={generalSettings}
          recordingStorage={recordingStorage}
          storageDirectoryHandle={storageDirectoryHandle}
          setRecordingPreferences={setRecordingPreferences}
          setRecordingStorage={setRecordingStorage}
          onSelectRecordingFolder={selectRecordingFolder}
          onRestoreDefaultLibraryLocation={restoreDefaultLibraryLocation}
          onOpenLibrary={() => setRoute("library")}
          requestedRightPanel={requestedRightPanel}
          onRightPanelHandled={() => setRequestedRightPanel(null)}
          onOpenNovaEdit={() => { window.history.replaceState(null, "", "/studio/?view=nova-edit"); setRoute("nova-edit"); }}
          onOpenNovaPresentation={(id) => { window.history.replaceState(null, "", `/studio/?view=nova-edit&presentation=${encodeURIComponent(id)}`); setRoute("nova-edit"); }}
        />
      ) : route === "setup" ? (
        <SetupView
          broadcast={activeBroadcast}
          media={media}
          profile={profile}
          setProfile={setProfile}
          cameraMirrored={cameraMirrored}
          onOpenSettings={(tab = "general") => setSettingsTab(tab)}
          onBack={() => {
            media.stopMedia();
            if (tpiMode) {
              window.location.href = getTpiBackUrl(tpiMode);
            } else {
              setRoute("home");
            }
          }}
          onEnter={() => setRoute("studio")}
          tpiMode={tpiMode}
          avatarUrl={avatarUrl}
          onOpenAvatarEditor={() => setAvatarEditorOpen(true)}
        />
      ) : route === "guest" ? (
        <GuestJoinView
          media={media}
          onBack={() => {
            window.history.pushState(null, "", "/");
            setRoute("home");
          }}
        />
      ) : (
        <DashboardShell
          route={route}
          setRoute={setRoute}
          onOpenSettings={(tab = "general") => setSettingsTab(tab)}
          storageUsage={storageUsage}
          storageEstimateStatus={storageEstimateStatus}
        >
          {route === "home" && (
            <HomeView
              studios={studioCatalog}
              activeStudioKey={activeBroadcast ? activeBroadcast.studioId ?? activeBroadcast.id : activeBroadcastId}
              onEnterStudio={(key) => {
                if (key !== activeBroadcastId) preserveStudioConfiguration();
                setActiveBroadcastId(key);
                setRoute("studio");
              }}
              onOpenDashboard={(key) => { setDashboardStudioKey(key); setRoute("dashboard"); }}
              onOpenSettings={(tab = "general") => setSettingsTab(tab)}
              onCreateStudio={() => setStudioCreateOpen(true)}
              onRenameStudio={(entry) => { setDashboardStudioKey(entry.key); setRoute("dashboard"); }}
              onArchiveStudio={(entry) => { void archiveStudio(entry); }}
              onRestoreStudio={(entry) => { void restoreStudio(entry); }}
              onDeleteStudio={(entry) => { setStudioDeleteTarget(entry); }}
              broadcasts={broadcasts}
              items={libraryItems}
              selectedIds={selectedBroadcastIds}
              onSelectionChange={setSelectedBroadcastIds}
              onDeleteSelected={() => setPendingMultiDelete(broadcasts.filter((b) => selectedBroadcastIds.has(b.id)))}
              onCreate={(kind) => {
                if (kind === "recording") {
                  setCreateModal("recording");
                  return;
                }
                setCreateModal(kind);
              }}
              onEnter={(id) => {
                if (id !== activeBroadcastId) preserveStudioConfiguration();
                setActiveBroadcastId(id);
                setRoute("studio");
              }}
              onEdit={setEditBroadcast}
              onDelete={setDeleteBroadcast}
              onTeleprompter={() => setRoute("teleprompter")}
              onNotes={() => {
                window.localStorage.setItem(storageKeys.route, JSON.stringify("notes"));
                window.sessionStorage.setItem(storageKeys.notesWorkspaceIntent, "1");
                setRoute("notes");
              }}
              onOpenLibrary={() => setRoute("library")}
              tpiMode={tpiMode}
              tpiCanPublish={tpiCanPublish}
              onTpiAction={(id, action) => { void syncTpiBroadcast(id, action); }}
            />
          )}
          {route === "destinations" && (
            <DestinationsView
              destinations={destinations}
              onAdd={() => {
                setEditingDestination(null);
                setDestinationModal(true);
              }}
              onDelete={(id) => setDestinations((items) => items.filter((item) => item.id !== id))}
              onEdit={(config) => {
                setEditingDestination(config);
                setDestinationModal(true);
              }}
            />
          )}
          {route === "library" && (
            <LibraryView
              items={libraryItems}
              onDelete={(item) => setDeleteLibraryItem(item)}
              broadcasts={broadcasts}
              onEditBroadcast={setEditBroadcast}
              onEnterBroadcast={(id) => {
                if (id !== activeBroadcastId) preserveStudioConfiguration();
                setActiveBroadcastId(id);
                setRoute("studio");
              }}
              onDeleteBroadcast={setDeleteBroadcast}
            />
          )}
          {route === "dashboard" && (
            <StudioDashboardView
              studio={studioCatalog.find((entry) => entry.key === dashboardStudioKey) ?? null}
              productions={broadcasts.filter((item) => item.isProduction === true && (item.studioId ?? null) === dashboardStudioKey)}
              recordings={libraryItems.filter((item) => (item.studioId ?? null) === dashboardStudioKey)}
              onBack={() => { setDashboardStudioKey(null); setRoute("home"); }}
              onEnterStudio={(key) => {
                if (key !== activeBroadcastId) preserveStudioConfiguration();
                setActiveBroadcastId(key);
                setRoute("studio");
              }}
              onCreateProduction={(kind) => {
                setCreateOwnerKey(dashboardStudioKey);
                setCreateModal(kind);
              }}
              onEnterProduction={(id) => {
                if (id !== activeBroadcastId) preserveStudioConfiguration();
                setActiveBroadcastId(id);
                setRoute("studio");
              }}
              onEditProduction={setEditBroadcast}
              onDeleteProduction={setDeleteBroadcast}
              onRenameStudio={(entry, title) => { void renameStudio(entry, title); }}
              onArchiveStudio={(entry) => { void archiveStudio(entry); }}
              onRestoreStudio={(entry) => { void restoreStudio(entry); }}
              onDeleteStudio={(entry) => { setStudioDeleteTarget(entry); }}
              onOpenSettings={(tab = "general") => setSettingsTab(tab)}
            />
          )}
          {route === "teleprompter" && (
            <TeleprompterView scripts={teleprompterScripts} setScripts={setTeleprompterScripts} studioId={activeBroadcastId ? (activeBroadcast?.studioId ?? activeBroadcastId) : null} studioName={activeBroadcastId ? activeBroadcast?.title : undefined} />
          )}
          {route === "notes" && <NotesView />}
          {route === "nova-edit" && <NovaEditView
            onBack={() => { window.history.replaceState(null, "", "/studio/"); setRoute("home"); }}
            onPresentationAdded={async ({ id, title, presentation }) => {
              const scenes = readStoredValue<StudioScene[]>(storageKeys.studioScenes, defaultStudioScenes);
              const current = normalizeScenePanelItems(readStoredValue(storageKeys.scenePanelItems, null), scenes);
              const next = upsertNovaPresentationScenePanelItem(current, id, title, presentation);
              // Nova Edit is a sibling route, so StudioView is unmounted here.
              // Persist before the owner can navigate back into the Studio.
              writeStoredValue(storageKeys.scenePanelItems, next);
              const workspaceBridge = (window as unknown as {
                __tpiStudioWorkspace?: { saveCurrent?: (options?: { force?: boolean }) => Promise<boolean> }
              }).__tpiStudioWorkspace;
              // The normal bridge autosave is intentionally debounced. Nova can
              // be followed immediately by a route change, so wait for an
              // explicit save before showing the handoff as complete.
              if (workspaceBridge && typeof workspaceBridge.saveCurrent === "function") {
                await workspaceBridge.saveCurrent({ force: true });
              }
              window.dispatchEvent(new CustomEvent("studioflow:nova-presentation-added", { detail: { id, title, presentation } }));
            }}
          />}
        </DashboardShell>
      )}

      {createModal && createModal !== "recording" && (
        <CreateLiveStreamModal
          kind={createModal}
          savedDestinations={destinations}
          onAddDestination={(config) => setDestinations((items) => [config, ...items])}
          onClose={() => { setCreateModal(null); setCreateOwnerKey(null); }}
          onCreate={(payload) => { createLiveBroadcast(payload, createModal); setCreateOwnerKey(null); }}
          studios={studioCatalog}
          defaultStudioKey={createOwnerKey ?? (activeBroadcast ? activeBroadcast.studioId ?? activeBroadcast.id : activeBroadcastId)}
        />
      )}
      {studioCreateOpen && (
        <StudioCreateModal
          onClose={() => setStudioCreateOpen(false)}
          onCreate={(title) => {
            setStudioCreateOpen(false);
            void createStudio(title);
          }}
        />
      )}
      {studioDeleteTarget && (
        <StudioDeleteModal
          studio={studioDeleteTarget}
          productions={broadcasts.filter((item) => item.isProduction === true && (item.studioId ?? null) === studioDeleteTarget.key).length}
          recordings={libraryItems.filter((item) => (item.studioId ?? null) === studioDeleteTarget.key).length}
          onClose={() => setStudioDeleteTarget(null)}
          onConfirm={(options) => deleteStudio(studioDeleteTarget, options)}
        />
      )}
      {destinationModal && (
        <DestinationModal
          initialConfig={editingDestination}
          socialProviders={socialProviders}
          socialConnections={socialConnections}
          onConnectSocial={(provider) => {
            const returnTo = encodeURIComponent(getTpiDestinationsReturnPath(tpiMode));
            window.location.assign(`/api/social/oauth/${provider}/start?returnTo=${returnTo}`);
          }}
          onClose={() => {
            setEditingDestination(null);
            setDestinationModal(false);
          }}
          onSave={(config) => {
            setDestinations((items) => editingDestination
              ? items.map((item) => (item.id === editingDestination.id ? config : item))
              : [config, ...items]);
            setEditingDestination(null);
            setDestinationModal(false);
          }}
        />
      )}
      {createModal === "recording" && !destinationModal && (
        <RecordingModal
          onClose={() => { setCreateModal(null); setCreateOwnerKey(null); }}
          studios={studioCatalog}
          defaultStudioKey={createOwnerKey ?? (activeBroadcast ? activeBroadcast.studioId ?? activeBroadcast.id : activeBroadcastId)}
          onCreate={(title, studioId) => {
            const now = new Date();
            const broadcast: Broadcast = {
              id: `broadcast-${now.getTime()}`,
              kind: "recording",
              title: title.trim() || "Untitled recording",
              createdAt: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              studioId: studioId ?? undefined,
              isProduction: true
            };
            resetStudioConfigurationForNewBroadcast(broadcast.id, broadcast.title);
            setBroadcasts((items) => [broadcast, ...items]);
            setActiveBroadcastId(broadcast.id);
            setCreateModal(null);
            setCreateOwnerKey(null);
            setRoute("setup");
          }}
        />
      )}
      {editBroadcast && (
        <EditBroadcastModal
          broadcast={editBroadcast}
          onAddDestination={() => setDestinationModal(true)}
          onClose={() => setEditBroadcast(null)}
          onReplaceVideo={async (selection) => {
            const sourceMediaKey = editBroadcast.sourceMediaKey ?? `prerecorded-${editBroadcast.id}`;
            await saveRecordingBlob(sourceMediaKey, selection.file);
            setBroadcasts((items) => items.map((item) => item.id === editBroadcast.id
              ? {
                  ...item,
                  source: "prerecorded",
                  sourceMediaKey,
                  sourceMediaFileName: selection.fileName,
                  sourceMediaDuration: selection.duration,
                  sourceMediaMimeType: selection.mimeType,
                  sourceMediaHasAudio: selection.hasAudio,
                  sourceMediaBlob: selection.file,
                  status: item.scheduledAt ? "scheduled" : "ready"
                }
              : item));
          }}
          savedDestinations={destinations}
          tpiMode={tpiMode}
          tpiCanPublish={tpiCanPublish}
          onTpiAction={(action) => { void syncTpiBroadcast(editBroadcast.id, action); }}
          onSave={async (changes) => {
            const { thumbnail, ...broadcastChanges } = changes;
            let nextChanges: BroadcastEditChanges = broadcastChanges;
            if (thumbnail) {
              const thumbnailKey = editBroadcast.thumbnailKey ?? `broadcast-thumb-${editBroadcast.id}`;
              await saveRecordingBlob(thumbnailKey, thumbnail);
              nextChanges = { ...nextChanges, thumbnailKey };
            }
            setBroadcasts((items) => items.map((item) => (item.id === editBroadcast.id
              ? { ...item, ...nextChanges, status: item.endedAt ? item.status : nextChanges.scheduledAt ? "scheduled" : item.status === "scheduled" ? "ready" : item.status }
              : item)));
            setEditBroadcast(null);
          }}
        />
      )}
      {deleteBroadcast && (
        <ConfirmDeleteModal
          onCancel={() => setDeleteBroadcast(null)}
          onDelete={deleteUpcomingBroadcast}
        />
      )}
      {deleteLibraryItem && (
        <ConfirmDeleteModal
          title="Delete recording?"
          onCancel={() => setDeleteLibraryItem(null)}
          onDelete={confirmDeleteLibraryItem}
        />
      )}
      {pendingMultiDelete && pendingMultiDelete.length > 0 && (
        <ConfirmMultiDeleteModal
          count={pendingMultiDelete.length}
          onCancel={() => setPendingMultiDelete(null)}
          onDelete={deleteSelectedBroadcasts}
        />
      )}
      {recoverableRecordings.length > 0 && (
        <RecoverableRecordingModal
          recordings={recoverableRecordings}
          error={recoveryError}
          status={recoveryStatus}
          onRecover={recoverRecording}
          onDiscard={discardRecording}
          onClose={() => setRecoverableRecordings([])}
        />
      )}
      {avatarEditorOpen && (
        <AvatarEditorModal
          currentUrl={avatarUrl}
          onSave={async (blob) => {
            const url = await saveAvatarImage(blob);
            setAvatarUrl(url);
            setGeneralSettings((current) => ({ ...current, showAudioAvatars: true }));
          }}
          onRemove={async () => {
            await deleteAvatarImage();
            setAvatarUrl(null);
          }}
          onClose={() => setAvatarEditorOpen(false)}
        />
      )}
      {settingsTab && (
        <SettingsModal
          cameraMirrored={cameraMirrored}
          initialTab={settingsTab}
          media={media}
          voiceFx={hostVoiceFx}
          setCameraMirrored={setCameraMirrored}
          programOutput={programOutput}
          setProgramOutput={setProgramOutput}
          visualEffects={visualEffects}
          setVisualEffects={setVisualEffects}
          generalSettings={generalSettings}
          setGeneralSettings={setGeneralSettings}
          guestPermissions={guestPermissions}
          setGuestPermissions={setGuestPermissions}
          onOpenRecordingStorage={() => {
            setSettingsTab(null);
            setRequestedRightPanel("Recording & Storage");
          }}
          studioRouteActive={route === "studio"}
          onClose={() => setSettingsTab(null)}
        />
      )}
    </main>
  );
}

function DashboardShell({
  children,
  route,
  setRoute,
  onOpenSettings,
  storageUsage,
  storageEstimateStatus
}: {
  children: React.ReactNode;
  route: Route;
  setRoute: (route: Route) => void;
  onOpenSettings: (tab?: SettingsTab) => void;
  storageUsage: { usage: number; quota: number } | null;
  storageEstimateStatus: "loading" | "ready" | "unavailable";
}) {
  return (
    <div className="dashboard">
      <aside className="side-nav">
        <LogoLockup />
        <button className={`nav-item ${route === "home" ? "selected" : ""}`} onClick={() => setRoute("home")}>
          <Home size={18} /> Home
        </button>
        <button className={`nav-item ${route === "library" ? "selected" : ""}`} onClick={() => setRoute("library")}>
          <Library size={18} /> Library
        </button>
        <button
          className={`nav-item ${route === "destinations" ? "selected" : ""}`}
          onClick={() => setRoute("destinations")}
        >
          <LayoutGrid size={18} /> Destinations
        </button>
        <button
          className={`nav-item ${route === "notes" ? "selected" : ""}`}
          onClick={() => {
            window.localStorage.setItem(storageKeys.route, JSON.stringify("notes"));
            window.sessionStorage.setItem(storageKeys.notesWorkspaceIntent, "1");
            setRoute("notes");
          }}
        >
          <FileText size={18} /> Notes
        </button>
        <button
          className={`nav-item ${route === "teleprompter" ? "selected" : ""}`}
          onClick={() => setRoute("teleprompter")}
        >
          <BookOpenText size={18} /> Teleprompter
        </button>
        <button className={`nav-item ${route === "nova-edit" ? "selected" : ""}`} onClick={() => { window.history.replaceState(null, "", "/studio/?view=nova-edit"); setRoute("nova-edit"); }}>
          <Sparkles size={18} /> Nova Edit
        </button>
        <button className="nav-item" onClick={() => onOpenSettings("general")}>
          <Settings size={18} /> Settings
        </button>
        <a className="nav-item nav-return" href={tpiWebsiteUrl("/member-home?member=1")}>
          <ArrowLeft size={18} /> Return to Paranormal Initiative
        </a>
        <div className="side-bottom">
          <div
            className="status-card"
            title="StudioFlow stores recordings and other local data in your browser. This storage allowance is managed by your browser and is different from your Mac's available disk space."
          >
            <span>LOCAL BROWSER STORAGE</span>
            {storageUsage ? (
              <>
                <strong>Used: {formatStorageBytes(storageUsage.usage)}</strong>
                <small>
                  Estimated available: {formatStorageBytes(Math.max(0, storageUsage.quota - storageUsage.usage))}
                </small>
              </>
            ) : (
              <strong>{storageEstimateStatus === "unavailable" ? "Unavailable" : "Measuring…"}</strong>
            )}
          </div>
          <span>System status</span>
        </div>
      </aside>
      <section className="dashboard-content">
        <TopUtilityBar />
        {children}
      </section>
    </div>
  );
}

function TpiBroadcastControls({
  broadcast,
  canPublish,
  onAction
}: {
  broadcast: Broadcast;
  canPublish: boolean;
  onAction: (action: TpiSyncAction) => void;
}) {
  const sync = broadcast.tpiSync;
  const state = sync?.syncState || "local-only";
  const labels: Record<TpiSyncState["syncState"], string> = {
    "local-only": "Local only",
    syncing: "Syncing…",
    "synced-draft": "TPI draft synced",
    published: "Published to TPI Videos",
    "sync-failed": "Sync pending",
    conflict: "Conflict needs review",
    cancelled: "TPI broadcast cancelled",
    "replay-available": "Replay available"
  };
  if (!canPublish) return <small className="settings-note">TPI publishing is not available for this account.</small>;
  return (
    <div className="tpi-sync-controls" aria-label="TPI Videos synchronization controls">
      <span className="broadcast-meta">TPI Videos: {labels[state]}</span>
      {state === "conflict" ? (
        <>
          <button className="outline-button compact-action" onClick={() => onAction("refresh")}>Refresh server</button>
          <button className="outline-button compact-action" onClick={() => onAction("sync")}>Use local &amp; sync</button>
        </>
      ) : state === "syncing" ? null : !sync?.broadcastId || state === "local-only" || state === "sync-failed" ? (
        <button className="outline-button compact-action" onClick={() => onAction("sync")}>
          {state === "sync-failed" ? "Retry sync" : "Sync to TPI"}
        </button>
      ) : (
        <>
          <button className="outline-button compact-action" onClick={() => onAction("sync")}>Sync changes</button>
          {state !== "published" && state !== "cancelled" && (
            <button className="outline-button compact-action" onClick={() => onAction("publish")}>Publish to TPI Videos</button>
          )}
          {state === "published" && <button className="outline-button compact-action" onClick={() => onAction("unpublish")}>Unpublish</button>}
          {broadcast.scheduledAt && state !== "cancelled" && <button className="outline-button compact-action" onClick={() => onAction("cancel")}>Cancel TPI broadcast</button>}
          <button className="ghost-button compact-action" onClick={() => onAction("refresh")}>Refresh</button>
        </>
      )}
      {sync?.lastSyncError && <small className="stage-error inline-error">{sync.lastSyncError}</small>}
    </div>
  );
}

function StudioDashboardView({
  studio,
  productions,
  recordings,
  onBack,
  onEnterStudio,
  onCreateProduction,
  onEnterProduction,
  onEditProduction,
  onDeleteProduction,
  onRenameStudio,
  onArchiveStudio,
  onRestoreStudio,
  onDeleteStudio,
  onOpenSettings
}: {
  studio: StudioEntry | null;
  productions: Broadcast[];
  recordings: LibraryItem[];
  onBack: () => void;
  onEnterStudio: (key: string) => void;
  onCreateProduction: (kind: BroadcastKind) => void;
  onEnterProduction: (id: string) => void;
  onEditProduction: (broadcast: Broadcast) => void;
  onDeleteProduction: (broadcast: Broadcast) => void;
  onRenameStudio: (entry: StudioEntry, title: string) => void;
  onArchiveStudio: (entry: StudioEntry) => void;
  onRestoreStudio: (entry: StudioEntry) => void;
  onDeleteStudio: (entry: StudioEntry) => void;
  onOpenSettings: (tab?: SettingsTab) => void;
}) {
  const [renameDraft, setRenameDraft] = useState(studio?.title ?? "");
  useEffect(() => {
    setRenameDraft(studio?.title ?? "");
  }, [studio?.key, studio?.title]);

  if (!studio) {
    return (
      <div className="home-page">
        <h1>Studio dashboard</h1>
        <div className="broadcast-empty">
          <strong>That Studio is no longer available</strong>
          <span>Return to Home to open another Studio.</span>
        </div>
        <button className="outline-button" onClick={onBack}>Back to Home</button>
      </div>
    );
  }

  return (
    <div className="home-page studio-dashboard">
      <div className="broadcast-table-header">
        <h1>{studio.title}</h1>
        <button className="outline-button" onClick={onBack}>Back to Home</button>
      </div>
      {studio.archived && (
        <div className="stage-error inline-error">This Studio is archived. Restore it to continue producing in it.</div>
      )}
      <div className="studio-dashboard-actions">
        <button className="wide-action" onClick={() => onEnterStudio(studio.key)}>Enter Studio</button>
        <button className="outline-button" onClick={() => onCreateProduction("live")}>Create Livestream</button>
        <button className="outline-button" onClick={() => onCreateProduction("recording")}>Start Recording</button>
        <button className="outline-button" onClick={() => onCreateProduction("webinar")}>Create Webinar</button>
      </div>

      <div className="broadcast-table-header">
        <h2>My Productions</h2>
      </div>
      <div className="broadcast-table">
        <div className="broadcast-row broadcast-head">
          <span>Title</span>
          <span>Kind</span>
          <span>Created</span>
          <span />
        </div>
        {productions.length === 0 ? (
          <div className="broadcast-empty">
            <strong>No productions in this Studio yet</strong>
            <span>Productions created here belong to {studio.title} only.</span>
          </div>
        ) : (
          productions.map((broadcast) => (
            <div className="broadcast-row" key={broadcast.id}>
              <div className="broadcast-title">
                <span className="broadcast-ring" />
                <div className="broadcast-copy">
                  <strong>{broadcast.title}</strong>
                  <div className="broadcast-meta">
                    <span>{broadcast.kind === "recording" ? "Record only" : broadcast.kind === "webinar" ? "Webinar" : "Live stream"}</span>
                  </div>
                </div>
              </div>
              <span>{broadcast.kind === "recording" ? "Record only" : broadcast.kind === "webinar" ? "Webinar" : "Live stream"}</span>
              <span>{broadcast.createdAt}</span>
              <div className="row-actions">
                <button className="outline-button" onClick={() => onEnterProduction(broadcast.id)}>Enter studio</button>
                <button className="outline-button compact-action" onClick={() => onEditProduction(broadcast)}>Edit</button>
                <button className="ghost-button compact-action" onClick={() => onDeleteProduction(broadcast)}>Delete</button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="broadcast-table-header">
        <h2>Recordings</h2>
      </div>
      <div className="broadcast-table">
        <div className="broadcast-row broadcast-head">
          <span>Title</span>
          <span>Duration</span>
          <span>Completed</span>
          <span />
        </div>
        {recordings.length === 0 ? (
          <div className="broadcast-empty">
            <strong>No recordings in this Studio yet</strong>
            <span>Recordings made in this Studio or its productions appear here.</span>
          </div>
        ) : (
          recordings.map((item) => (
            <div className="broadcast-row" key={item.id}>
              <div className="broadcast-title">
                <span className="broadcast-ring" />
                <div className="broadcast-copy">
                  <strong>{item.title}</strong>
                  <div className="broadcast-meta"><span>{item.source} recording</span></div>
                </div>
              </div>
              <span>{item.duration}</span>
              <span>{item.completedAt ?? "—"}</span>
              <span />
            </div>
          ))
        )}
      </div>

      <div className="broadcast-table-header">
        <h2>Studio Settings</h2>
      </div>
      <div className="studio-settings-block">
        <button className="wide-action" onClick={() => onOpenSettings("general")}>Open full StudioFlow settings</button>
        <label>Studio name
          <input value={renameDraft} onChange={(event) => setRenameDraft(event.target.value)} aria-label="Studio name" />
        </label>
        <button className="outline-button" onClick={() => onRenameStudio(studio, renameDraft)}>Rename Studio</button>
        {studio.archived
          ? <button className="outline-button" onClick={() => onRestoreStudio(studio)}>Restore Archived Studio</button>
          : <button className="ghost-button" onClick={() => onArchiveStudio(studio)}>Archive Studio</button>}
        <button className="ghost-button" onClick={() => onDeleteStudio(studio)}>Delete Studio</button>
        <p className="settings-note">Renaming keeps this Studio's identity: its productions, recordings, and scenes stay attached to the same Studio ID.</p>
      </div>
    </div>
  );
}

function StudioCreateModal({ onClose, onCreate }: { onClose: () => void; onCreate: (title: string) => void }) {
  const [title, setTitle] = useState("");
  return (
    <Modal>
      <div className="modal-head">
        <h1>Create New Studio</h1>
        <button className="icon-button" onClick={onClose}>x</button>
      </div>
      <label>Studio Name<input value={title} onChange={(event) => setTitle(event.target.value)} autoFocus /></label>
      <button className="wide-action" onClick={() => onCreate(title)}>Create Studio</button>
    </Modal>
  );
}

// TPI-STUDIOFLOW-088/089: permanent deletion only happens from this dialog,
// after the exact Studio name is typed. Opening a menu never deletes anything.
// TPI-STUDIOFLOW-089 §2: before anything can be deleted the dialog presents the
// pre-deletion inventory — the Studio's immutable identity, storage location,
// associated livestreams, recordings, webinars, scheduled productions, Studio
// media, recovery snapshots, and any data shared with other Studios — and
// separates what will be deleted from what is retained. §3: two distinct
// options. "Delete Studio only" (the established default) preserves recordings
// and production outputs in the Library and productions list.
// "Delete Studio and its contents" removes exclusively owned content only after
// an additional confirmation, and never data whose shared ownership is proven.
// §4: the wording always describes the actual behavior — nothing here is
// reversible, and nothing reversible is labelled permanent.
type StudioDeleteMode = "studio-only" | "with-contents";

type StudioDeletionInventory = {
  key: string;
  workspaceId: string | null;
  title: string;
  storage: "server" | "browser-local" | "both";
  version: number | null;
  productions: { total: number; livestreams: number; recordingSessions: number; webinars: number; scheduled: number };
  recordings: number;
  localRecoverySnapshot: boolean;
  localBlobKeys: string[];
  sharedBlobKeys: string[];
  server?: {
    guardStudioOnly?: string | null;
    guardWithContents?: string | null;
    productionsUnavailable?: boolean;
    mediaUnavailable?: boolean;
    snapshotsUnavailable?: boolean;
    productions?: Array<{ id: number; title: string; status: string; scheduledAt: string | null; exclusive: boolean; sharedWith: string[] }>;
    media?: Array<{ id: string; name: string; kind: string; sizeBytes: number; createdAt: string; exclusive: boolean; referencedBy: Array<{ workspaceId: number; title: string }> }>;
    recoverySnapshots?: number;
  } | null;
  serverUnavailable?: string;
};

type StudioDeletionResult = {
  ok?: boolean;
  purged?: boolean;
  alreadyDeleted?: boolean;
  mode?: StudioDeleteMode;
  deleted?: { productions?: number; media?: number; snapshots?: number };
  retained?: { productions?: number; media?: number; reasons?: string[]; productionIds?: number[] };
};

type StudioDeleteOptions = {
  mode: StudioDeleteMode;
  expectedVersion: number | null;
  localBlobKeys: string[];
  sharedBlobKeys: string[];
};

// TPI-STUDIOFLOW-089 §7: a deletion conflict means the Studio changed after the
// inventory was shown. The digest covers everything the dialog discloses and
// everything that changes the deletion's blast radius — identity, productions,
// recordings, media, shared references and production guards (deliberately not
// the recovery-snapshot count, which every autosave moves and which never
// changes what is deleted). An identical digest means the owner's own autosave
// moved the version: the approval still matches the data and the deletion may
// retry with the fresh version. A different digest means the owner must review
// the refreshed inventory and confirm again.
function disclosureDigest(inventory: StudioDeletionInventory | null): string {
  if (!inventory) return "";
  return JSON.stringify({
    title: inventory.title,
    storage: inventory.storage,
    productions: inventory.productions,
    recordings: inventory.recordings,
    localBlobKeys: [...inventory.localBlobKeys].sort(),
    sharedBlobKeys: [...inventory.sharedBlobKeys].sort(),
    server: inventory.server ? {
      guardStudioOnly: inventory.server.guardStudioOnly || null,
      guardWithContents: inventory.server.guardWithContents || null,
      productions: (inventory.server.productions ?? []).map((item) => ({ id: item.id, title: item.title, exclusive: item.exclusive, sharedWith: item.sharedWith })),
      media: (inventory.server.media ?? []).map((item) => ({ id: item.id, exclusive: item.exclusive, referencedBy: item.referencedBy.map((ref) => ref.workspaceId) }))
    } : null
  });
}

function StudioDeleteModal({
  studio,
  productions,
  recordings,
  onClose,
  onConfirm
}: {
  studio: StudioEntry;
  productions: number;
  recordings: number;
  onClose: () => void;
  onConfirm: (options: StudioDeleteOptions) => void | Promise<void>;
}) {
  const [typed, setTyped] = useState("");
  const [mode, setMode] = useState<StudioDeleteMode>("studio-only");
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inventory, setInventory] = useState<StudioDeletionInventory | null>(null);
  const [inventoryError, setInventoryError] = useState("");
  useEffect(() => {
    let cancelled = false;
    const bridge = (window as unknown as {
      __tpiStudioWorkspace?: { studioDeletionInventory?: (key: string) => Promise<StudioDeletionInventory> }
    }).__tpiStudioWorkspace;
    if (!bridge?.studioDeletionInventory) return undefined;
    bridge.studioDeletionInventory(studio.key).then((result) => {
      if (!cancelled) setInventory(result ?? null);
    }).catch((reason: unknown) => {
      if (!cancelled) setInventoryError(reason instanceof Error ? reason.message : String(reason));
    });
    return () => { cancelled = true; };
  }, [studio.key]);
  const ready = typed.trim() === studio.title.trim();
  // The additional contents confirmation (TPI-STUDIOFLOW-089 §3) requires the
  // inventory to be on screen first, so the owner confirms against real data.
  const contentsReady = mode === "studio-only" || (acknowledged && Boolean(inventory));
  const serverGuard = mode === "with-contents" ? inventory?.server?.guardWithContents : inventory?.server?.guardStudioOnly;
  const serverInventoryIncomplete = Boolean(
    inventory && inventory.storage !== "browser-local" && (
      inventory.serverUnavailable ||
      !inventory.server ||
      inventory.server.productionsUnavailable ||
      inventory.server.mediaUnavailable ||
      inventory.server.snapshotsUnavailable
    )
  );
  const inventoryUnavailableReason = inventoryError || inventory?.serverUnavailable || (
    serverInventoryIncomplete
      ? "The server did not complete every deletion-inventory check."
      : ""
  );
  const inventoryReady = Boolean(inventory && !inventoryUnavailableReason && !serverInventoryIncomplete);
  const canConfirm = ready && inventoryReady && contentsReady && !busy && !serverGuard;
  const serverMedia = inventory?.server?.media ?? [];
  const retainedProductions = (inventory?.server?.productions ?? []).filter((item) => !item.exclusive);
  const retainedMedia = serverMedia.filter((item) => !item.exclusive);
  const sharedBlobCount = inventory?.sharedBlobKeys.length ?? 0;
  async function confirm() {
    if (!canConfirm) return;
    setBusy(true);
    setError("");
    const attempt = (version: number | null) => onConfirm({
      mode,
      expectedVersion: version,
      localBlobKeys: inventory?.localBlobKeys ?? [],
      sharedBlobKeys: inventory?.sharedBlobKeys ?? []
    });
    try {
      await attempt(inventory && Number.isSafeInteger(inventory.version) ? inventory.version : studio.version);
    } catch (reason) {
      // TPI-STUDIOFLOW-089 §7 concurrency handling: refresh the inventory and
      // decide from the disclosed data whether the approval still holds. A
      // same-tab save chain (the exit save, a queued autosave, the asset
      // sync) can land several version bumps in a row right after creating or
      // leaving a Studio, so keep retrying against a refreshed version while
      // the disclosed inventory is unchanged. Any real inventory change — a
      // rename or new data from another tab — still requires a fresh review.
      let failure: unknown = reason;
      for (let retry = 0; retry < 3; retry += 1) {
        const conflict = failure as { code?: string; body?: { code?: string } };
        const isConflict = conflict?.code === "workspace_conflict" || conflict?.body?.code === "workspace_conflict";
        if (!isConflict || !inventory) break;
        try {
          const bridge = (window as unknown as {
            __tpiStudioWorkspace?: { studioDeletionInventory?: (key: string) => Promise<StudioDeletionInventory> }
          }).__tpiStudioWorkspace?.studioDeletionInventory;
          const fresh = bridge ? await bridge(studio.key) : null;
          if (fresh && disclosureDigest(fresh) === disclosureDigest(inventory)) {
            // The owner's own autosave moved the version; nothing the dialog
            // disclosed changed. Retry against the refreshed version.
            setInventory(fresh);
            await attempt(fresh.version ?? null);
            return;
          }
          if (fresh) setInventory(fresh);
          setError("This Studio changed while the deletion dialog was open. Review the updated inventory and confirm deletion again.");
          setBusy(false);
          return;
        } catch (retryReason) {
          // Another change landed before the retry completed. Re-evaluate
          // against a refreshed inventory while the digest still matches.
          failure = retryReason;
        }
      }
      setError(failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
    }
  }
  return (
    <Modal className="studio-delete-modal">
      <div className="modal-head">
        <h1>Delete Studio Permanently</h1>
        <button className="icon-button" onClick={onClose}>x</button>
      </div>
      <p className="studio-delete-summary">
        You are about to permanently delete <strong>{studio.title}</strong>.
      </p>
      <div className="studio-delete-inventory" aria-label="Deletion inventory" data-testid="studio-delete-inventory">
        <h2>Deletion inventory</h2>
        {!inventory && !inventoryError && <p className="studio-delete-inventory-status">Preparing the deletion inventory…</p>}
        {inventoryUnavailableReason && (
          <p className="studio-delete-inventory-status">
            Deletion is unavailable until the complete safety inventory is verified: {inventoryUnavailableReason}
          </p>
        )}
        {inventory && (
          <ul className="studio-delete-inventory-list">
            <li>Studio ID: {inventory.workspaceId ?? studio.key} ({inventory.storage === "browser-local" ? "browser-local Studio" : inventory.storage === "both" ? "server-saved with a browser-local recovery snapshot" : "server-saved Studio"})</li>
            <li>Livestreams: {inventory.productions.livestreams}</li>
            <li>Recording sessions: {inventory.productions.recordingSessions}</li>
            <li>Webinars: {inventory.productions.webinars}</li>
            <li>Scheduled productions: {inventory.productions.scheduled}</li>
            <li>Saved recordings: {inventory.recordings}</li>
            <li>Studio media: {serverMedia.length} stored file{serverMedia.length === 1 ? "" : "s"}</li>
            <li>Recovery snapshots: {(inventory.server?.recoverySnapshots ?? 0) + (inventory.localRecoverySnapshot ? 1 : 0)}</li>
          </ul>
        )}
        {inventory && (retainedProductions.length > 0 || retainedMedia.length > 0 || sharedBlobCount > 0) && (
          <p className="studio-delete-shared">
            Data shared with other records — never deleted by this dialog:{retainedProductions.length > 0 ? ` ${retainedProductions.length} production(s) with public listings or member engagement` : ""}{retainedMedia.length > 0 ? `; ${retainedMedia.length} media file(s) referenced by ${Array.from(new Set(retainedMedia.flatMap((item) => item.referencedBy.map((ref) => ref.title)))).join(", ")}` : ""}{sharedBlobCount > 0 ? `; ${sharedBlobCount} local media file(s) used by another Studio` : ""}.
          </p>
        )}
      </div>
      <div className="studio-delete-modes" role="radiogroup" aria-label="Deletion scope">
        <button type="button" role="radio" aria-checked={mode === "studio-only"} className={"studio-delete-mode" + (mode === "studio-only" ? " selected" : "")} onClick={() => { setMode("studio-only"); setAcknowledged(false); }}>Delete Studio only</button>
        <button type="button" role="radio" aria-checked={mode === "with-contents"} className={"studio-delete-mode" + (mode === "with-contents" ? " selected" : "")} onClick={() => setMode("with-contents")}>Delete Studio and its contents</button>
      </div>
      {mode === "studio-only" ? (
        <ul className="studio-delete-facts">
          <li>Associated productions: {productions}</li>
          <li>Associated recordings: {recordings}</li>
          <li>Stored media and recordings are NOT deleted. Productions and recordings are kept but no longer belong to any Studio.</li>
        </ul>
      ) : (
        <ul className="studio-delete-facts">
          <li>Associated productions: {productions} — those exclusive to this Studio are permanently deleted.</li>
          <li>Associated recordings: {recordings} — those exclusive to this Studio are permanently deleted.</li>
          <li>Stored media exclusive to this Studio is deleted. Media shared with other Studios is retained.</li>
        </ul>
      )}
      <p className="studio-delete-warning">
        This deletion is permanent. The Studio, its scenes, and its saved configuration cannot be restored from Recently Deleted.{mode === "with-contents" && " Its exclusively owned productions, recordings and media are permanently deleted with it and cannot be restored."}
      </p>
      {mode === "with-contents" && (
        <div className="studio-delete-acknowledgement">
          <p id="studio-delete-ack-help" className="studio-delete-ack-help">
            Required: select this acknowledgement before permanent deletion can continue.
          </p>
          <button
            type="button"
            role="checkbox"
            aria-checked={acknowledged}
            aria-describedby="studio-delete-ack-help"
            data-testid="studio-delete-acknowledgement"
            className={"studio-delete-ack" + (acknowledged ? " checked" : "")}
            onClick={() => setAcknowledged((value) => !value)}
          >
            I understand that this Studio's exclusively owned productions, recordings and media will be permanently deleted
          </button>
        </div>
      )}
      {serverGuard && <p className="studio-delete-inventory-status">{serverGuard}</p>}
      <label>Type the Studio name to confirm
        <input data-testid="studio-delete-confirmation" value={typed} onChange={(event) => setTyped(event.currentTarget.value)} aria-label="Type the Studio name to confirm" autoFocus />
      </label>
      <p
        className={"studio-delete-requirement" + (canConfirm ? " ready" : "")}
        data-testid="studio-delete-requirement"
        role="status"
      >
        {!inventoryReady
          ? "Waiting for the complete deletion inventory."
          : serverGuard
            ? "Permanent deletion is blocked by the safety status shown above."
            : mode === "with-contents" && !acknowledged
              ? "Select the required acknowledgement above to enable permanent deletion."
              : !ready
                ? `Type “${studio.title}” exactly to enable permanent deletion.`
                : "All confirmations are complete. Permanent deletion is ready."}
      </p>
      <div className="studio-delete-actions">
        <button className="outline-button" onClick={onClose}>Cancel</button>
        <button data-testid="studio-delete-submit" className="ghost-button" disabled={!canConfirm} onClick={() => { void confirm(); }}>{mode === "with-contents" ? "Delete Studio and Its Contents Permanently" : "Delete Studio Permanently"}</button>
      </div>
      {error && <p className="studio-delete-error" role="alert">Deletion failed: {error}</p>}
    </Modal>
  );
}

// TPI-STUDIOFLOW-133 — floating Studio actions menu. The menu is anchored to
// the More Actions button that opened it: its placement is derived from the
// button's live viewport rect, so it opens directly beneath that button
// (right edges aligned), flips above it when there is not enough room below,
// and is clamped into the visible viewport at any window size. No fixed page
// coordinates are used, the Studio card is never moved or resized, and the
// placement is recomputed on scroll and resize so the menu stays attached to
// its own card.
const STUDIO_MENU_GAP = 6;
const STUDIO_MENU_VIEWPORT_MARGIN = 12;
// Opening one card's menu announces itself so every other card closes. Relying
// only on the outside-click handler would leave two overlapping menus open
// whenever the second menu is opened without a pointer event.
const STUDIO_MENU_OPEN_EVENT = "tpi:studio-menu-open";

type StudioMenuPlacement = { top: number; left: number; maxWidth: number };

function StudioMoreActions({
  studio,
  onRenameStudio,
  onArchiveStudio,
  onDeleteStudio
}: {
  studio: StudioEntry;
  onRenameStudio: (entry: StudioEntry) => void;
  onArchiveStudio: (entry: StudioEntry) => void;
  onDeleteStudio: (entry: StudioEntry) => void;
}) {
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const summaryRef = useRef<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<StudioMenuPlacement | null>(null);

  function closeMenu() {
    const details = detailsRef.current;
    if (details) details.open = false;
    setOpen(false);
  }

  // Measured every time the menu opens and whenever the viewport changes. The
  // rects are viewport-relative, so they are converted into the button's offset
  // parent instead of being cached as page coordinates: scrolling or resizing
  // can never leave the menu detached from its card.
  function positionMenu() {
    const details = detailsRef.current;
    const summary = summaryRef.current;
    const menu = menuRef.current;
    if (!details || !summary || !menu) return;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const host = details.getBoundingClientRect();
    const anchor = summary.getBoundingClientRect();
    menu.style.maxWidth = `${Math.max(0, viewportWidth - STUDIO_MENU_VIEWPORT_MARGIN * 2)}px`;
    const menuWidth = menu.offsetWidth;
    const menuHeight = menu.offsetHeight;
    const minLeft = STUDIO_MENU_VIEWPORT_MARGIN;
    const maxLeft = Math.max(minLeft, viewportWidth - STUDIO_MENU_VIEWPORT_MARGIN - menuWidth);
    // Preferred alignment: the menu's right edge matches the button's right
    // edge. Only a viewport edge can pull it further inwards.
    const leftViewport = Math.min(Math.max(anchor.right - menuWidth, minLeft), maxLeft);
    const roomBelow = viewportHeight - anchor.bottom - STUDIO_MENU_GAP - STUDIO_MENU_VIEWPORT_MARGIN;
    const roomAbove = anchor.top - STUDIO_MENU_GAP - STUDIO_MENU_VIEWPORT_MARGIN;
    const openBelow = menuHeight <= roomBelow || roomAbove < roomBelow;
    const preferredTop = openBelow
      ? anchor.bottom + STUDIO_MENU_GAP
      : anchor.top - STUDIO_MENU_GAP - menuHeight;
    const minTop = STUDIO_MENU_VIEWPORT_MARGIN;
    const maxTop = Math.max(minTop, viewportHeight - STUDIO_MENU_VIEWPORT_MARGIN - menuHeight);
    const topViewport = Math.min(Math.max(preferredTop, minTop), maxTop);
    setPlacement({
      top: Math.round(topViewport - host.top),
      left: Math.round(leftViewport - host.left),
      maxWidth: Math.round(viewportWidth - STUDIO_MENU_VIEWPORT_MARGIN * 2)
    });
  }

  const positionMenuRef = useRef(positionMenu);
  positionMenuRef.current = positionMenu;

  // At most one Studio actions menu is ever open.
  useEffect(() => {
    if (!open) return;
    const details = detailsRef.current;
    if (!details) return;
    const handleAnotherMenuOpened = (event: Event) => {
      const other = (event as CustomEvent<HTMLDetailsElement | null>).detail;
      if (!other || other === details) return;
      details.open = false;
      setOpen(false);
    };
    window.addEventListener(STUDIO_MENU_OPEN_EVENT, handleAnotherMenuOpened);
    window.dispatchEvent(new CustomEvent(STUDIO_MENU_OPEN_EVENT, { detail: details }));
    return () => window.removeEventListener(STUDIO_MENU_OPEN_EVENT, handleAnotherMenuOpened);
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null);
      return;
    }
    positionMenuRef.current();
    const handleViewportChange = () => positionMenuRef.current();
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [open]);

  // Closing behaviors: a click anywhere outside the menu, the Escape key, or
  // selecting an action. Opening one card's menu never leaves another open
  // because an outside click closes the previous menu before the new button
  // is toggled.
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const details = detailsRef.current;
      if (details && event.target instanceof Node && details.contains(event.target)) return;
      closeMenu();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      closeMenu();
      summaryRef.current?.focus();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function menuItems() {
    return Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
  }

  // Keyboard access: the summary opens the menu with the arrow keys and moves
  // focus straight into it; the menu then supports arrow, Home and End
  // navigation. Escape and Tab close it without trapping focus.
  function handleSummaryKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const details = detailsRef.current;
    if (!details) return;
    if (!details.open) details.open = true;
    setOpen(true);
    const items = menuItems();
    if (!items.length) return;
    (event.key === "ArrowUp" ? items[items.length - 1] : items[0]).focus();
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const items = menuItems();
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[index < 0 ? 0 : (index + 1) % items.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length].focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0].focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1].focus();
    } else if (event.key === "Tab") {
      closeMenu();
    }
  }

  function selectAction(action: () => void) {
    closeMenu();
    action();
  }

  return (
    <details
      className="studio-card-more"
      ref={detailsRef}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary
        ref={summaryRef}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${studio.title}`}
        onKeyDown={handleSummaryKeyDown}
      >
        More Actions
      </summary>
      <div
        className="context-menu"
        ref={menuRef}
        role="menu"
        aria-label={`${studio.title} actions`}
        style={open && placement ? { top: placement.top, left: placement.left, right: "auto", maxWidth: placement.maxWidth } : undefined}
        onKeyDown={handleMenuKeyDown}
      >
        <button type="button" role="menuitem" onClick={() => selectAction(() => onRenameStudio(studio))}>Rename Studio</button>
        <button type="button" role="menuitem" onClick={() => selectAction(() => onArchiveStudio(studio))}>Archive Studio</button>
        <button type="button" role="menuitem" onClick={() => selectAction(() => onDeleteStudio(studio))}>Delete Studio</button>
      </div>
    </details>
  );
}

function HomeView({
  broadcasts,
  items,
  selectedIds,
  onSelectionChange,
  onDeleteSelected,
  onCreate,
  onEnter,
  onEdit,
  onDelete,
  onTeleprompter,
  onNotes,
  onOpenLibrary,
  tpiMode,
  tpiCanPublish,
  onTpiAction,
  studios,
  activeStudioKey,
  onEnterStudio,
  onOpenDashboard,
  onOpenSettings,
  onCreateStudio,
  onRenameStudio,
  onArchiveStudio,
  onRestoreStudio,
  onDeleteStudio
}: {
  broadcasts: Broadcast[];
  items: LibraryItem[];
  selectedIds: Set<string>;
  onSelectionChange: (ids: Set<string>) => void;
  onDeleteSelected: () => void;
  onCreate: (kind: BroadcastKind) => void;
  onEnter: (id: string) => void;
  onEdit: (broadcast: Broadcast) => void;
  onDelete: (broadcast: Broadcast) => void;
  onTeleprompter: () => void;
  onNotes: () => void;
  onOpenLibrary: () => void;
  tpiMode: TpiMode;
  tpiCanPublish: boolean;
  onTpiAction: (id: string, action: TpiSyncAction) => void;
  studios: StudioEntry[];
  activeStudioKey: string | null;
  onEnterStudio: (key: string) => void;
  onOpenDashboard: (key: string) => void;
  onOpenSettings: (tab?: SettingsTab) => void;
  onCreateStudio: () => void;
  onRenameStudio: (entry: StudioEntry) => void;
  onArchiveStudio: (entry: StudioEntry) => void;
  onRestoreStudio: (entry: StudioEntry) => void;
  onDeleteStudio: (entry: StudioEntry) => void;
}) {
  // Upcoming = scheduled or in-progress broadcasts; Past = finished streams
  // and recordings, i.e. the library items. Clicking Past opens the library.
  const [broadcastTab, setBroadcastTab] = useState<"upcoming" | "past">("upcoming");
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const pastItems = items;
  const compilationOrder = buildCompilationOrder(items);
  // Ended shows leave the Home page so they cannot be reused — their
  // recordings live in the library (Past tab).
  // Productions are the records explicitly stamped with an owning Studio
  // (TPI-STUDIOFLOW-087). Permanent Studio identities live in the My Studios
  // section above, so production titles never masquerade as Studio names and
  // Studio names never appear among production rows.
  const upcomingBroadcasts = broadcasts.filter((broadcast) => !broadcast.endedAt && broadcast.isProduction === true);
  // TPI-STUDIOFLOW-088: archived Studios are excluded from the normal active
  // listing and remain available in the Archived Studios view below.
  const activeStudios = studios.filter((studio) => !studio.archived);
  const archivedStudios = studios.filter((studio) => studio.archived);
  const allSelected = upcomingBroadcasts.length > 0 && upcomingBroadcasts.every((b) => selectedIds.has(b.id));

  function toggleSelectAll() {
    if (allSelected) {
      onSelectionChange(new Set());
    } else {
      onSelectionChange(new Set(upcomingBroadcasts.map((b) => b.id)));
    }
  }

  function toggleSelect(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    onSelectionChange(next);
  }

  // Broadcast thumbnails are stored as blobs in IndexedDB; restore preview
  // URLs for the rows on this page.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const entries = await Promise.all(
        broadcasts
          .filter((broadcast) => broadcast.thumbnailKey)
          .map(async (broadcast) => {
            const blob = await loadRecordingBlob(broadcast.thumbnailKey!);
            return blob ? ([broadcast.id, URL.createObjectURL(blob)] as const) : null;
          })
      );
      if (!cancelled) {
        setThumbnails(
          Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null))
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [broadcasts]);

  return (
    <div className="home-page">
      <h1>Create</h1>
      <div className="create-grid">
        <CreateCard icon={<Video size={22} />} title="Live stream" sub="Go live on your destinations" onClick={() => onCreate("live")} />
        <CreateCard icon={<Radio size={22} />} title="Recording" sub="Record without going live" onClick={() => onCreate("recording")} />
        <CreateCard icon={<Users size={22} />} title="On-Air webinar" sub="Host a private webinar" onClick={() => onCreate("webinar")} />
        <CreateCard icon={<FileText size={22} />} title="Notes" sub="Write, research, and organize notes" onClick={onNotes} />
        <CreateCard icon={<BookOpenText size={22} />} title="Teleprompter" sub="Write and read scripts" onClick={onTeleprompter} />
      </div>

      <div className="broadcast-table-header">
        <h2>My Studios</h2>
        <button className="outline-button" onClick={onCreateStudio}>
          <Plus size={16} /> Create new Studio
        </button>
      </div>
      {studios.length === 0 ? (
        <div className="broadcast-empty">
          <strong>No Studios yet</strong>
          <span>Create a Studio to keep its productions, scenes, media, and settings together.</span>
        </div>
      ) : (
        <>
          {activeStudios.length === 0 ? (
            <div className="broadcast-empty">
              <strong>No active Studios</strong>
              <span>Restore an archived Studio below or create a new Studio.</span>
            </div>
          ) : (
            <div className="studio-card-grid">
              {activeStudios.map((studio) => (
                <article className={`studio-card${studio.key === activeStudioKey ? " active" : ""}`} key={studio.key}>
                  <div className="studio-card-title">
                    <strong>{studio.title}</strong>
                    {studio.studioNumber ? <small>Studio {studio.studioNumber}</small> : null}
                    <small>{studio.source === "server" ? "Saved to your account" : "This Studio is saved in this browser only"}</small>
                  </div>
                  <div className="studio-card-actions">
                    <button className="wide-action" onClick={() => onEnterStudio(studio.key)}>Enter Studio</button>
                    <button className="outline-button" onClick={() => onOpenDashboard(studio.key)}>Open Dashboard</button>
                    <button className="outline-button" onClick={() => onOpenDashboard(studio.key)}>Manage Productions</button>
                    <button className="outline-button" onClick={() => onOpenDashboard(studio.key)}>Studio Settings</button>
                    <StudioMoreActions
                      studio={studio}
                      onRenameStudio={onRenameStudio}
                      onArchiveStudio={onArchiveStudio}
                      onDeleteStudio={onDeleteStudio}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
          {archivedStudios.length > 0 && (
            <section className="studio-archive-section">
              <div className="broadcast-table-header">
                <h2>Archived Studios</h2>
              </div>
              <div className="studio-card-grid">
                {archivedStudios.map((studio) => (
                  <article className="studio-card" key={studio.key}>
                    <div className="studio-card-title">
                      <strong>{studio.title}</strong>
                      {studio.studioNumber ? <small>Studio {studio.studioNumber}</small> : null}
                      <small>Archived</small>
                      <small>{studio.source === "server" ? "Saved to your account" : "This Studio is saved in this browser only"}</small>
                    </div>
                    <div className="studio-card-actions">
                      <button className="outline-button" onClick={() => onOpenDashboard(studio.key)}>Open Dashboard</button>
                      <button className="outline-button" onClick={() => onRestoreStudio(studio)}>Restore Archived Studio</button>
                      <button className="ghost-button" onClick={() => onDeleteStudio(studio)}>Delete Studio</button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <div className="broadcast-table-header">
        <h2>Streams and recordings</h2>
        {broadcastTab === "past" && (
          <button className="outline-button" onClick={onOpenLibrary}>
            <Library size={16} /> Open library
          </button>
        )}
        {selectedIds.size > 0 && (
          <button className="delete-selected-button" onClick={onDeleteSelected}>
            Delete Selected ({selectedIds.size})
          </button>
        )}
      </div>
      <div className="tabs">
        <button className={broadcastTab === "upcoming" ? "active" : ""} onClick={() => setBroadcastTab("upcoming")}>
          Upcoming
        </button>
        <button className={broadcastTab === "past" ? "active" : ""} onClick={() => setBroadcastTab("past")}>
          Past
        </button>
      </div>
      {broadcastTab === "past" ? (
        <div className="broadcast-table">
          <div className="broadcast-row broadcast-head">
            <span className="broadcast-checkbox-cell" />
            <span>Title</span>
            <span>Source</span>
            <span>Duration</span>
            <span>Completed</span>
          </div>
          {pastItems.length === 0 ? (
            <div className="broadcast-empty">
              <strong>No past streams or recordings yet</strong>
              <span>Finished streams and recordings are kept in the library.</span>
            </div>
          ) : (
            pastItems.map((item) => (
              <div className="broadcast-row" key={item.id}>
                <span className="broadcast-checkbox-cell" />
                <div className="broadcast-title">
                  <span className="broadcast-ring" />
                  <div className="broadcast-copy">
                    <strong>{item.title}</strong>
                    <div className="broadcast-meta">
                      <span>
                        {item.source} recording
                        {(() => {
                          const compilation = compilationOrder.get(item.id);
                          return compilation && compilation.total > 1
                            ? ` · Video ${compilation.index} of ${compilation.total}`
                            : "";
                        })()}
                      </span>
                    </div>
                  </div>
                </div>
                <span>—</span>
                <span>{item.duration}</span>
                <span>{item.completedAt ?? "—"}</span>
              </div>
            ))
          )}
        </div>
      ) : (
      <div className="broadcast-table">
        <div className="broadcast-row broadcast-head">
          <span className="broadcast-checkbox-cell">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleSelectAll}
              aria-label="Select all"
            />
          </span>
          <span>Title</span>
          <span>Created</span>
          <span>Scheduled</span>
          <span />
        </div>
        {upcomingBroadcasts.length === 0 ? (
          <div className="broadcast-empty">
            <strong>No upcoming streams or recordings</strong>
            <span>Ended shows move to Past and your library. Create a live stream, recording, or webinar to see it here.</span>
          </div>
        ) : (
          upcomingBroadcasts.map((broadcast) => (
            <div className={`broadcast-row${selectedIds.has(broadcast.id) ? " selected" : ""}`} key={broadcast.id}>
              <span className="broadcast-checkbox-cell">
                <input
                  type="checkbox"
                  checked={selectedIds.has(broadcast.id)}
                  onChange={() => toggleSelect(broadcast.id)}
                  aria-label={`Select ${broadcast.title}`}
                />
              </span>
              <div className="broadcast-title">
                <span className="broadcast-ring" />
                {thumbnails[broadcast.id] && <img className="broadcast-thumb" src={thumbnails[broadcast.id]} alt="" />}
                <div className="broadcast-copy">
                  <strong>{broadcast.title}</strong>
                  <div className="broadcast-meta">
                    <span>
                      {broadcast.kind === "recording"
                        ? "Record only"
                        : broadcast.destinations?.length
                          ? broadcast.destinations.map((destination) => destination.destinationName).join(", ")
                          : broadcast.destination ?? "No destination"}
                    </span>
                    <button onClick={() => onEdit(broadcast)}>Edit</button>
                  </div>
                  {tpiMode && broadcast.kind !== "recording" && (
                    <TpiBroadcastControls broadcast={broadcast} canPublish={tpiCanPublish} onAction={(action) => onTpiAction(broadcast.id, action)} />
                  )}
                </div>
              </div>
              <span>{broadcast.createdAt}</span>
              <span>{formatScheduledAt(broadcast.scheduledAt)}</span>
              <div className="row-actions">
                {broadcast.scheduledAt && (
                  <button className="outline-button compact-action" onClick={() => downloadCalendarEvent(broadcast)}>
                    Calendar (.ics)
                  </button>
                )}
                <button className="outline-button" onClick={() => onEnter(broadcast.id)}>Enter studio</button>
                <details>
                  <summary><MoreVertical size={18} /></summary>
                  <div className="context-menu">
                    <button><Users size={15} /> Invite guests</button>
                    <button onClick={() => onEdit(broadcast)}>Edit</button>
                    <button className="danger" onClick={() => onDelete(broadcast)}>Delete broadcast</button>
                  </div>
                </details>
              </div>
            </div>
          ))
        )}
      </div>
      )}
    </div>
  );
}

function DestinationsView({
  destinations,
  onAdd,
  onDelete,
  onEdit
}: {
  destinations: DestinationConfig[];
  onAdd: () => void;
  onDelete: (id: string) => void;
  onEdit: (config: DestinationConfig) => void;
}) {
  const [deleteCandidate, setDeleteCandidate] = useState<DestinationConfig | null>(null);
  const [deliveryState, setDeliveryState] = useState<"checking" | "ready" | "unavailable" | "not-configured">("checking");
  const [ffmpegAvailable, setFfmpegAvailable] = useState<boolean | null>(null);

  const checkDeliveryReadiness = useCallback(async () => {
    setDeliveryState("checking");
    const readiness = await readRtmpDeliveryReadiness();
    setFfmpegAvailable(readiness.ffmpegAvailable);
    setDeliveryState(readiness.state);
  }, []);

  useEffect(() => { void checkDeliveryReadiness(); }, [checkDeliveryReadiness]);

  const deliveryMessage = deliveryState === "ready"
    ? "The RTMP relay is responding and FFmpeg is available. Manual and connected destinations can be used from this browser."
    : deliveryState === "not-configured"
      ? "Hosted live delivery needs the approved RTMP relay configured. Recording and destination setup remain available."
      : deliveryState === "unavailable"
        ? ffmpegAvailable === false
          ? "The RTMP relay responded, but its media encoder is unavailable. Fix the relay before using Go Live."
          : "The RTMP relay could not be reached. Recording remains available, but Go Live is not ready."
        : "Checking the RTMP relay and media encoder…";

  return (
    <div className="content-page">
      <div className="page-heading-row">
        <div>
          <h1>Destinations</h1>
          <p className="settings-note">Saved RTMP and RTMPS endpoints are stored on this device and can be selected when creating a live stream.</p>
        </div>
        <button className="primary-action" onClick={onAdd}>
          <Plus size={18} /> Add destination
        </button>
      </div>
      <div className={`destination-delivery-check ${deliveryState}`} role="status" aria-live="polite">
        <div>
          <strong>{deliveryState === "ready" ? "Delivery ready" : deliveryState === "not-configured" ? "Hosted delivery needs setup" : deliveryState === "unavailable" ? "Delivery not ready" : "Checking delivery"}</strong>
          <span>{deliveryMessage}</span>
        </div>
        <button className="ghost-button compact-action" type="button" onClick={() => void checkDeliveryReadiness()} disabled={deliveryState === "checking"}>
          {deliveryState === "checking" ? "Checking…" : "Refresh status"}
        </button>
      </div>
      {destinations.length === 0 ? (
        <p className="empty-copy">No destinations saved yet. Connect YouTube or Facebook, or add an RTMP destination to use with Go Live.</p>
      ) : (
        <div className="saved-destination-list">
          {destinations.map((destination) => (
            <article className="saved-destination-card" key={destination.id}>
              <div className="saved-destination-summary">
                <DestinationLogo entry={getDestinationPlatformDefinition(destination.platform)} />
                <div>
                  <strong>{destination.destinationName}</strong>
                  <span>{getDestinationPlatformDefinition(destination.platform).label} · {destination.providerManaged ? "Connected account" : getDestinationPlatformDefinition(destination.platform).manualRtmpSupported ? "Manual RTMP" : "Provider setup required"}</span>
                  <small>{destination.providerManaged ? "Provider credentials stay on the TPI server" : "Stream key saved on this device"}</small>
                  <small>{destination.interactionUrl ? "Live chat link saved" : "No live chat link configured"}</small>
                </div>
              </div>
              <div className="row-actions">
                <button className="outline-button compact-action" onClick={() => onEdit(destination)}>
                  <Pencil size={15} /> Edit
                </button>
                {deleteCandidate?.id === destination.id ? (
                  <>
                    <button className="outline-button compact-action danger-text" onClick={() => { onDelete(destination.id); setDeleteCandidate(null); }}>
                      Confirm remove
                    </button>
                    <button className="ghost-button compact-action" onClick={() => setDeleteCandidate(null)}>Cancel</button>
                  </>
                ) : (
                  <button className="icon-button danger-mini" title={`Remove ${destination.destinationName}`} onClick={() => setDeleteCandidate(destination)}>
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function recordingTimestamp(item: LibraryItem) {
  const parsed = Number.parseInt(item.id.slice("library-".length), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

// Recordings made under the same show form a compilation: ordered by record
// time, each one is "Video N of M" so the paired files are identifiable.
function buildCompilationOrder(items: LibraryItem[]): Map<string, { index: number; total: number }> {
  const groups = new Map<string, LibraryItem[]>();
  items.forEach((item) => {
    if (!item.broadcastId) return;
    const group = groups.get(item.broadcastId) ?? [];
    group.push(item);
    groups.set(item.broadcastId, group);
  });
  const order = new Map<string, { index: number; total: number }>();
  groups.forEach((group) => {
    const ordered = [...group].sort((first, second) => recordingTimestamp(first) - recordingTimestamp(second));
    ordered.forEach((item, index) => {
      order.set(item.id, { index: index + 1, total: ordered.length });
    });
  });
  return order;
}

function LibraryView({
  items,
  onDelete,
  broadcasts,
  onEditBroadcast,
  onEnterBroadcast,
  onDeleteBroadcast
}: {
  items: LibraryItem[];
  onDelete: (item: LibraryItem) => void;
  broadcasts: Broadcast[];
  onEditBroadcast: (broadcast: Broadcast) => void;
  onEnterBroadcast: (id: string) => void;
  onDeleteBroadcast: (broadcast: Broadcast) => void;
}) {
  const compilationOrder = buildCompilationOrder(items);
  const broadcastHistory = broadcasts.filter((broadcast) => broadcast.kind !== "recording");
  const [broadcastThumbnails, setBroadcastThumbnails] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    void Promise.all(
      broadcastHistory.filter((broadcast) => broadcast.thumbnailKey).map(async (broadcast) => {
        const blob = await loadRecordingBlob(broadcast.thumbnailKey!);
        return blob ? ([broadcast.id, URL.createObjectURL(blob)] as const) : null;
      })
    ).then((entries) => {
      if (cancelled) return;
      setBroadcastThumbnails(Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null)));
    });
    return () => {
      cancelled = true;
    };
  }, [broadcasts]);

  function downloadItem(item: LibraryItem) {
    if (!item.previewUrl) return;
    const safeTitle = item.title.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "studioflow-recording";
    const compilation = item.broadcastId ? compilationOrder.get(item.id) : undefined;
    const compilationSuffix =
      compilation && compilation.total > 1 ? `-video-${compilation.index}-of-${compilation.total}` : "";
    void (async () => {
      try {
        const response = await fetch(item.previewUrl!);
        const blob = await response.blob();
        // Opens the OS save dialog so any mounted folder works — Google
        // Drive, iCloud, Dropbox, a USB drive — no per-service integration.
        await saveBlobWithPicker(blob, `${safeTitle}-${item.source.toLowerCase()}${compilationSuffix}.webm`);
      } catch {
        // Save cancelled or failed; keep the recording in the library.
      }
    })();
  }

  return (
    <div className="content-page">
      <h1>Library</h1>
      {broadcastHistory.length > 0 && (
        <section className="library-scheduled-section">
          <div className="page-heading-row">
            <div>
              <h2>Broadcasts</h2>
              <p className="settings-note">Local broadcast records remain on this device. StudioFlow does not start broadcasts unattended.</p>
            </div>
          </div>
          <div className="library-grid">
            {broadcastHistory.map((broadcast) => (
              <article className="library-card scheduled-broadcast-card" key={broadcast.id}>
                <div className="library-thumb scheduled-broadcast-thumb">
                  {broadcastThumbnails[broadcast.id] ? <img src={broadcastThumbnails[broadcast.id]} alt="" /> : <Radio size={24} />}
                </div>
                <strong>{broadcast.title}</strong>
                <span>{broadcast.source === "prerecorded" ? "Pre-recorded video broadcast" : "Studio broadcast"}</span>
                <small>{broadcast.status === "completed" ? "Completed" : broadcast.status === "failed" ? "Failed" : broadcast.status === "live" ? "Live" : broadcast.status === "scheduled" ? "Scheduled" : "Ready"} · {formatScheduledAt(broadcast.scheduledAt)}</small>
                <small className="library-storage-label">
                  {broadcast.source === "prerecorded"
                    ? `${broadcast.sourceMediaFileName ?? "Local video"} · ${broadcast.sourceMediaMimeType ?? "format unknown"}`
                    : "Camera and microphone source"}
                </small>
                <small>{broadcast.destinations?.length ? broadcast.destinations.map((destination) => destination.destinationName).join(", ") : "No destination selected"}</small>
                {broadcast.actualDurationMs !== undefined && <small>Actual duration: {formatDuration(broadcast.actualDurationMs)}</small>}
                {broadcast.failureReason && <small className="inline-error">{broadcast.failureReason}</small>}
                <div className="library-actions">
                  {broadcast.status !== "completed" && broadcast.status !== "failed" && <button className="outline-button compact-action" onClick={() => onEditBroadcast(broadcast)}><Pencil size={15} /> Edit</button>}
                  {broadcast.status !== "completed" && broadcast.status !== "failed" && <button className="library-download" onClick={() => onEnterBroadcast(broadcast.id)}>{broadcast.status === "scheduled" ? "Open / Go Live" : "Enter studio"}</button>}
                  {broadcast.status !== "completed" && broadcast.status !== "live" && <button className="ghost-button compact-action danger-text" onClick={() => onDeleteBroadcast(broadcast)}>Delete</button>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      {items.length === 0 ? (
        <p className="empty-copy">You currently have no recordings</p>
      ) : (
        <div className="library-grid">
          {items.map((item) => {
            return (
              <article className="library-card" key={item.id}>
                <div className="library-thumb">
                  {item.previewUrl ? (
                    <video
                      src={item.previewUrl}
                      poster={item.thumbnailUrl}
                      controls
                      onLoadedMetadata={(event) => {
                        // MediaRecorder webm files carry no duration header, so
                        // the native scrubber cannot track playback (duration
                        // reports Infinity). Force the browser to parse to the
                        // end once, then return to the start.
                        const video = event.currentTarget;
                        if (video.duration === Infinity) {
                          video.currentTime = 1e101;
                          video.ontimeupdate = () => {
                            video.ontimeupdate = null;
                            video.currentTime = 0;
                          };
                        }
                      }}
                    />
                  ) : item.thumbnailUrl ? (
                    <img src={item.thumbnailUrl} alt="" />
                  ) : (
                    <FileVideo size={24} />
                  )}
                </div>
                <strong>{item.title}</strong>
                <span>{item.source} recording - {item.duration}</span>
                <small className="library-storage-label">
                  {item.storageLocation === "folder"
                    ? "Computer / External Drive"
                    : item.recordingBlobKey
                      ? "Browser Storage"
                      : "Storage location unavailable"}
                </small>
                {(() => {
                  const compilation = item.broadcastId ? compilationOrder.get(item.id) : undefined;
                  return compilation && compilation.total > 1 ? (
                    <small className="library-group-label">Video {compilation.index} of {compilation.total}</small>
                  ) : null;
                })()}
                {item.completedAt && <small>{item.completedAt}</small>}
                <details className="library-card-menu">
                  <summary aria-label="Recording options"><MoreVertical size={16} /></summary>
                  <div className="library-menu">
                    <button
                      className="danger"
                      onClick={() => {
                        onDelete(item);
                      }}
                    >
                      <Trash2 size={15} /> Delete recording
                    </button>
                  </div>
                </details>
                <div className="library-actions">
                  <button className="library-download" disabled={!item.previewUrl} onClick={() => downloadItem(item)}>
                    <Download size={15} /> Download
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TeleprompterView({
  scripts,
  setScripts,
  studioId,
  studioName
}: {
  scripts: TeleprompterScript[];
  setScripts: React.Dispatch<React.SetStateAction<TeleprompterScript[]>>;
  studioId: string | null;
  studioName?: string;
}) {
  // Historical scripts have no reliable owner; keep them explicitly unassigned.
  const availableScripts = scripts.filter((script) => !script.studioId || script.studioId === studioId);
  const firstScriptId = availableScripts[0]?.id ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(firstScriptId);
  const [draftTitle, setDraftTitle] = useState(availableScripts[0]?.title ?? "");
  const [draftBody, setDraftBody] = useState(availableScripts[0]?.body ?? "");
  const [settings, setSettings] = useState<TeleprompterSettings>({
    countdown: 3,
    fontSize: 42,
    lineHeight: 1.45,
    mirror: false,
    speed: 36
  });
  const [isRunning, setIsRunning] = useState(false);
  const [countdownLeft, setCountdownLeft] = useState<number | null>(null);
  const displayRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const animationRef = useRef<number | null>(null);

  const activeScript = availableScripts.find((script) => script.id === selectedId) ?? null;

  useEffect(() => {
    if (selectedId || availableScripts.length === 0) return;
    setSelectedId(availableScripts[0].id);
  }, [scripts, selectedId, studioId]);

  useEffect(() => {
    if (!activeScript) return;
    setDraftTitle(activeScript.title);
    setDraftBody(activeScript.body);
    setIsRunning(false);
    setCountdownLeft(null);
    if (displayRef.current) displayRef.current.scrollTop = 0;
  }, [activeScript?.id]);

  useEffect(() => {
    if (!isRunning || countdownLeft === null || countdownLeft <= 0) return;
    const timer = window.setTimeout(() => {
      setCountdownLeft((current) => (current === null ? null : Math.max(0, current - 1)));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdownLeft, isRunning]);

  useEffect(() => {
    if (!isRunning || countdownLeft !== 0) return;

    let previousTime = performance.now();
    function tick(time: number) {
      const display = displayRef.current;
      if (!display) return;
      const elapsed = time - previousTime;
      previousTime = time;
      display.scrollTop += (settings.speed * elapsed) / 1000;

      if (display.scrollTop + display.clientHeight >= display.scrollHeight - 2) {
        setIsRunning(false);
        return;
      }

      animationRef.current = window.requestAnimationFrame(tick);
    }

    animationRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (animationRef.current) window.cancelAnimationFrame(animationRef.current);
    };
  }, [countdownLeft, isRunning, settings.speed]);

  function saveScript() {
    const now = new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    if (selectedId) {
      setScripts((items) =>
        items.map((script) =>
          script.id === selectedId
            ? { ...script, title: draftTitle.trim() || "Untitled script", body: draftBody, updatedAt: now }
            : script
        )
      );
      return;
    }

    const newScript = {
      id: `script-${Date.now()}`,
      studioId: studioId ?? undefined,
      title: draftTitle.trim() || "Untitled script",
      body: draftBody,
      updatedAt: now
    };
    setScripts((items) => [newScript, ...items]);
    setSelectedId(newScript.id);
  }

  function createScript() {
    const now = new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    const script = {
      id: `script-${Date.now()}`,
      studioId: studioId ?? undefined,
      title: "Untitled script",
      body: "",
      updatedAt: now
    };
    setScripts((items) => [script, ...items]);
    setSelectedId(script.id);
  }

  function duplicateScript(script: TeleprompterScript) {
    const now = new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    const copy = {
      ...script,
      id: `script-${Date.now()}`,
      studioId: studioId ?? undefined,
      title: `${script.title} copy`,
      updatedAt: now
    };
    setScripts((items) => [copy, ...items]);
    setSelectedId(copy.id);
  }

  function deleteScript(scriptId: string) {
    setScripts((items) => items.filter((script) => script.id !== scriptId));
    if (selectedId === scriptId) {
      const remaining = availableScripts.filter((script) => script.id !== scriptId);
      setSelectedId(remaining[0]?.id ?? null);
      setDraftTitle(remaining[0]?.title ?? "");
      setDraftBody(remaining[0]?.body ?? "");
    }
  }

  function insertText(prefix: string, suffix = "") {
    const editor = editorRef.current;
    if (!editor) {
      setDraftBody((current) => `${current}${prefix}${suffix}`);
      return;
    }
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const selected = draftBody.slice(start, end);
    const nextValue = `${draftBody.slice(0, start)}${prefix}${selected}${suffix}${draftBody.slice(end)}`;
    setDraftBody(nextValue);
    window.requestAnimationFrame(() => {
      editor.focus();
      editor.selectionStart = start + prefix.length;
      editor.selectionEnd = start + prefix.length + selected.length;
    });
  }

  async function importScript(file: File | undefined) {
    if (!file) return;
    const body = await file.text();
    setDraftTitle(file.name.replace(/\.(txt|md)$/i, ""));
    setDraftBody(body);
    setSelectedId(null);
  }

  function exportScript() {
    const blob = new Blob([draftBody], { type: "text/plain" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(draftTitle || "StudioFlow script").replace(/[^\w -]/g, "").trim() || "StudioFlow script"}.txt`;
    link.click();
    window.URL.revokeObjectURL(url);
  }

  function startPrompt() {
    if (displayRef.current && displayRef.current.scrollTop >= displayRef.current.scrollHeight - displayRef.current.clientHeight - 2) {
      displayRef.current.scrollTop = 0;
    }
    setCountdownLeft(settings.countdown);
    setIsRunning(true);
  }

  function resetPrompt() {
    setIsRunning(false);
    setCountdownLeft(null);
    if (displayRef.current) displayRef.current.scrollTop = 0;
  }

  return (
    <div className="teleprompter-page">
      <div className="teleprompter-header">
        <div>
          <h1>Teleprompter</h1>
          <p>Write, format, rehearse, and read scripts from inside StudioFlow.</p>
        </div>
        <div className="teleprompter-header-actions">
          <label className="outline-button upload-button">
            <input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={(event) => importScript(event.target.files?.[0])} />
            <Upload size={16} /> Import
          </label>
          <button className="outline-button" onClick={exportScript} disabled={!draftBody.trim()}>
            <Download size={16} /> Export
          </button>
          <button className="primary-action" onClick={saveScript}>
            <Save size={16} /> Save script
          </button>
        </div>
      </div>

      <section className="teleprompter-workspace">
        <aside className="script-library-panel">
          <div className="panel-title-row">
            <h2>Scripts</h2>
            <button className="icon-button" onClick={createScript} aria-label="New script"><Plus size={18} /></button>
          </div>
          <small>{studioId ? `New scripts belong to the last active Studio: ${studioName || studioId}.` : "No active Studio: new scripts will be unassigned and shared."} Older unassigned scripts remain shared.</small>
          {availableScripts.length === 0 ? (
            <div className="script-empty">
              <FileText size={28} />
              <strong>No scripts yet</strong>
              <span>Create a script or import a text file.</span>
              <button className="outline-button" onClick={createScript}>New script</button>
            </div>
          ) : (
            <div className="script-list">
              {availableScripts.map((script) => (
                <button
                  className={`script-card ${script.id === selectedId ? "selected" : ""}`}
                  onClick={() => setSelectedId(script.id)}
                  key={script.id}
                >
                  <strong>{script.title}</strong>
                  <span>{script.updatedAt}{script.studioId ? "" : " · Unassigned (shared)"}</span>
                  <small>{script.body.trim() ? `${script.body.trim().split(/\s+/).length} words` : "Empty script"}</small>
                </button>
              ))}
            </div>
          )}
          {activeScript && (
            <div className="script-actions">
              <button onClick={() => duplicateScript(activeScript)}><Copy size={15} /> Duplicate</button>
              <button className="danger" onClick={() => deleteScript(activeScript.id)}><Trash2 size={15} /> Delete</button>
            </div>
          )}
        </aside>

        <section className="script-editor-panel">
          <div className="panel-title-row">
            <h2>Editor</h2>
            <span>{draftBody.trim() ? `${draftBody.trim().split(/\s+/).length} words` : "No words yet"}</span>
          </div>
          <label>
            Script title
            <input value={draftTitle} onChange={(event) => setDraftTitle(event.target.value)} placeholder="Untitled script" />
          </label>
          <div className="editor-toolbar">
            <button onClick={() => insertText("## ")}><Type size={15} /> Heading</button>
            <button onClick={() => insertText("**", "**")}><Type size={15} /> Bold</button>
            <button onClick={() => insertText("_", "_")}><Italic size={15} /> Italic</button>
            <button onClick={() => insertText("\n[CUE] ")}><AlignLeft size={15} /> Cue</button>
            <button onClick={() => insertText("\n[PAUSE 3s]\n")}><Gauge size={15} /> Pause</button>
          </div>
          <textarea
            ref={editorRef}
            value={draftBody}
            onChange={(event) => setDraftBody(event.target.value)}
            placeholder="Write or import a script here..."
          />
        </section>

        <section className="prompter-panel">
          <div className="panel-title-row">
            <h2>Prompt</h2>
            <span>{isRunning ? "Running" : "Ready"}</span>
          </div>
          <div className="prompter-display" ref={displayRef}>
            {countdownLeft !== null && countdownLeft > 0 && <div className="countdown-overlay">{countdownLeft}</div>}
            <article
              className={`prompter-text ${settings.mirror ? "mirrored-text" : ""}`}
              style={{ fontSize: settings.fontSize, lineHeight: settings.lineHeight }}
            >
              {draftBody.trim() || "Your script will appear here when you start writing."}
            </article>
          </div>
          <div className="prompter-buttons">
            <button className="primary-action" onClick={isRunning ? () => setIsRunning(false) : startPrompt}>
              {isRunning ? <Pause size={16} /> : <Play size={16} />}
              {isRunning ? "Pause" : "Start"}
            </button>
            <button className="outline-button" onClick={resetPrompt}><RotateCcw size={16} /> Reset</button>
          </div>
          <div className="prompter-controls">
            <label>
              Speed
              <input
                type="range"
                min="12"
                max="120"
                value={settings.speed}
                onChange={(event) => setSettings((current) => ({ ...current, speed: Number(event.target.value) }))}
              />
              <span>{settings.speed}px/s</span>
            </label>
            <label>
              Text size
              <input
                type="range"
                min="26"
                max="84"
                value={settings.fontSize}
                onChange={(event) => setSettings((current) => ({ ...current, fontSize: Number(event.target.value) }))}
              />
              <span>{settings.fontSize}px</span>
            </label>
            <label>
              Line height
              <input
                type="range"
                min="1.1"
                max="2"
                step="0.05"
                value={settings.lineHeight}
                onChange={(event) => setSettings((current) => ({ ...current, lineHeight: Number(event.target.value) }))}
              />
              <span>{settings.lineHeight.toFixed(2)}</span>
            </label>
            <label>
              Countdown
              <select
                value={settings.countdown}
                onChange={(event) => setSettings((current) => ({ ...current, countdown: Number(event.target.value) }))}
              >
                <option value={0}>None</option>
                <option value={3}>3 seconds</option>
                <option value={5}>5 seconds</option>
                <option value={10}>10 seconds</option>
              </select>
            </label>
            <label className="checkbox-line">
              <input
                type="checkbox"
                checked={settings.mirror}
                onChange={(event) => setSettings((current) => ({ ...current, mirror: event.target.checked }))}
              />
              Mirror text for glass
            </label>
          </div>
        </section>
      </section>
    </div>
  );
}

function StreamVideo({
  className,
  muted = true,
  stream,
  style
}: {
  className?: string;
  muted?: boolean;
  stream: MediaStream | null;
  style?: CSSProperties;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.srcObject = stream;
    if (stream) {
      videoRef.current.play().catch(() => undefined);
    }
  }, [stream]);

  if (!stream) return null;

  return <video ref={videoRef} className={className} autoPlay playsInline muted={muted} style={style} />;
}

type VirtualBackgroundCanvasProps = {
  stream: MediaStream | null;
  backgroundId: string;
  className?: string;
  mirrored?: boolean;
};

type ProgramVideoSource = HTMLVideoElement | HTMLCanvasElement;

// MediaPipe supplies the foreground mask. The original camera frame is kept
// sharp under the mask while the pixels outside the presenter are either
// blurred or replaced with the selected StudioFlow stage asset.
const VirtualBackgroundCanvas = forwardRef<HTMLCanvasElement, VirtualBackgroundCanvasProps>(function VirtualBackgroundCanvas({
  stream,
  backgroundId,
  className,
  mirrored = false
}, forwardedRef) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useImperativeHandle(forwardedRef, () => canvasRef.current as HTMLCanvasElement, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    canvas.dataset.virtualBackgroundReady = "false";
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return undefined;
    let cancelled = false;
    let frameHandle: number | null = null;
    let processing = false;
    let segmentation: SelfieSegmentationType | null = null;
    const video = document.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    const maskCanvas = document.createElement("canvas");
    const foregroundCanvas = document.createElement("canvas");
    const foregroundContext = foregroundCanvas.getContext("2d");
    const backgroundImage = backgroundAssets.find((asset) => asset.id === backgroundId)?.image;

    const drawCover = (
      target: CanvasRenderingContext2D,
      source: CanvasImageSource,
      width: number,
      height: number,
      filter = "none"
    ) => {
      const sourceWidth = source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLCanvasElement ? source.width : width;
      const sourceHeight = source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLCanvasElement ? source.height : height;
      const scale = Math.max(width / (sourceWidth || width), height / (sourceHeight || height));
      const drawWidth = (sourceWidth || width) * scale;
      const drawHeight = (sourceHeight || height) * scale;
      target.save();
      target.filter = filter;
      target.drawImage(source, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
      target.restore();
    };

    const drawBackdrop = (width: number, height: number) => {
      context.fillStyle = "#0b0c10";
      context.fillRect(0, 0, width, height);
      if (backgroundId === "blur") {
        drawCover(context, video, width, height, "blur(18px)");
        return;
      }
      const image = getBackgroundAssetImage(backgroundImage);
      if (image) {
        drawCover(context, image, width, height);
        return;
      }
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, "#1c56ff");
      gradient.addColorStop(0.52, "#79d7ff");
      gradient.addColorStop(1, "#07122f");
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
    };

    const renderResult = (results: { image: CanvasImageSource; segmentationMask: CanvasImageSource }) => {
      if (cancelled || !foregroundContext) return;
      const width = video.videoWidth || 640;
      const height = video.videoHeight || 360;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        maskCanvas.width = width;
        maskCanvas.height = height;
        foregroundCanvas.width = width;
        foregroundCanvas.height = height;
      }
      context.clearRect(0, 0, width, height);
      drawBackdrop(width, height);
      foregroundContext.clearRect(0, 0, width, height);
      drawCover(foregroundContext, results.image, width, height);
      foregroundContext.save();
      foregroundContext.globalCompositeOperation = "destination-in";
      drawCover(foregroundContext, results.segmentationMask, width, height);
      foregroundContext.restore();
      context.drawImage(foregroundCanvas, 0, 0, width, height);
      canvas.dataset.virtualBackgroundReady = "true";
    };

    const processFrame = async () => {
      if (cancelled || !segmentation || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      if (processing) return;
      processing = true;
      try {
        await segmentation.send({ image: video });
      } catch {
        // The camera can stop between frames while a device is being changed.
      } finally {
        processing = false;
      }
    };

    const animate = () => {
      if (cancelled) return;
      void processFrame();
      frameHandle = window.requestAnimationFrame(animate);
    };

    const initialize = async () => {
      if (!stream || backgroundId === "none") return;
      await video.play().catch(() => undefined);
      if (cancelled) return;
      const SelfieSegmentationConstructor = (globalThis as typeof globalThis & {
        SelfieSegmentation?: new (config?: { locateFile?: (path: string, prefix?: string) => string }) => SelfieSegmentationType;
      }).SelfieSegmentation ?? (SelfieSegmentationModule as unknown as {
        SelfieSegmentation?: new (config?: { locateFile?: (path: string, prefix?: string) => string }) => SelfieSegmentationType;
      }).SelfieSegmentation;
      if (!SelfieSegmentationConstructor) throw new Error("MediaPipe SelfieSegmentation failed to load");
      segmentation = new SelfieSegmentationConstructor({
        locateFile: (file) => `/studio/mediapipe/${file}`
      });
      // Firefox can initialize the WebGL graph without ever returning a mask
      // for a MediaStream-backed video. CPU inference is slower but reliable
      // for the presenter mask and keeps the effect correct in the owner-facing
      // browser instead of silently leaving the processed canvas blank.
      segmentation.setOptions({ modelSelection: 1, useCpuInference: true } as Parameters<SelfieSegmentationType["setOptions"]>[0]);
      segmentation.onResults(renderResult);
      await segmentation.initialize();
      if (!cancelled) animate();
    };

    void initialize().catch((error) => {
      if (!cancelled) {
        context.fillStyle = "#0b0c10";
        context.fillRect(0, 0, canvas.width || 640, canvas.height || 360);
      }
    });

    return () => {
      cancelled = true;
      if (frameHandle !== null) window.cancelAnimationFrame(frameHandle);
      video.pause();
      video.srcObject = null;
      canvas.dataset.virtualBackgroundReady = "false";
      void segmentation?.close().catch(() => undefined);
    };
  }, [backgroundId, stream]);

  return <canvas ref={canvasRef} className={`${className ?? ""}${mirrored ? " mirrored" : ""}`} width={640} height={360} aria-label="Processed camera with virtual background" />;
});

function StreamAudio({
  outputDeviceId,
  stream
}: {
  outputDeviceId?: string;
  stream: MediaStream;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.srcObject = stream;
    const sinkElement = audio as HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> };
    if (outputDeviceId && sinkElement.setSinkId) {
      void sinkElement.setSinkId(outputDeviceId).catch(() => undefined);
    }
    void audio.play().catch(() => undefined);
    return () => {
      if (audio.srcObject === stream) {
        audio.pause();
        audio.srcObject = null;
      }
    };
  }, [outputDeviceId, stream]);

  return <audio ref={audioRef} autoPlay playsInline aria-hidden="true" style={{ display: "none" }} />;
}

function DeviceSelect({
  icon,
  label,
  options,
  value,
  onChange
}: {
  icon: React.ReactNode;
  label: string;
  options: { deviceId: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="device-select">
      {icon}
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.length === 0 ? (
          <option value="">{label}</option>
        ) : (
          options.map((option) => (
            <option value={option.deviceId} key={option.deviceId}>
              {option.label}
            </option>
          ))
        )}
      </select>
      <ChevronDown className="device-select-chevron" aria-hidden="true" size={17} />
    </label>
  );
}

function MicMeter({ level }: { level: number }) {
  return <span className="meter" style={{ "--level": `${Math.round(level * 100)}%` } as React.CSSProperties} />;
}

function microphoneNoSignalMessage(label: string): string {
  const name = label || "the selected microphone";
  if (/r[oø]de\s+(connect|unify)/i.test(name)) {
    return `No audio is being routed through ${name}. Open RØDE Connect or RØDE Unify and enable its microphone routing, or choose External Microphone.`;
  }
  return `No input level detected from ${name}. Check that this is the intended input device and that its gain is up, then speak again.`;
}

function CreatorStudioConnectionGuidance() {
  return (
    <aside className="preflight-guidance" aria-labelledby="preflight-guidance-title">
      <div className="preflight-guidance-heading">
        <h2 id="preflight-guidance-title">Pre-broadcast checklist</h2>
        <span>Before you go live</span>
      </div>
      <ul className="preflight-checklist">
        <li>Confirm your camera and microphone are working above.</li>
        <li>Use headphones when possible to help prevent audio echo.</li>
        <li>Keep this browser tab open while you broadcast.</li>
      </ul>
      <div className="connection-guidance" role="note">
        <h3>Recommended Internet Connection</h3>
        <p>
          For the best livestreaming experience, we recommend connecting your computer directly to your router using an Ethernet cable whenever possible.
        </p>
        <p>
          TPI Creator Studio also works over Wi-Fi. However, wireless connections may experience interference or fluctuations that affect video quality, audio quality, and livestream stability.
        </p>
        <p>
          If using Wi-Fi, stay close to your router, use a strong connection, and avoid large downloads or uploads during your broadcast.
        </p>
        <p>For the most reliable broadcasting experience, a wired Ethernet connection is recommended.</p>
      </div>
    </aside>
  );
}

function GuestConnectionGuidance() {
  return (
    <div className="guest-network-guidance" role="note">
      <strong>Guest preparation</strong>
      <p>
        For the best audio and video quality, connect your computer directly to your router using Ethernet when possible. Wi-Fi is supported, but a stable connection is important. We also recommend using headphones to help prevent audio echo.
      </p>
    </div>
  );
}

function SetupView({
  broadcast,
  media,
  profile,
  setProfile,
  cameraMirrored,
  onOpenSettings,
  onBack,
  onEnter,
  tpiMode,
  avatarUrl,
  onOpenAvatarEditor
}: {
  broadcast?: Broadcast;
  media: StudioMedia;
  profile: StudioProfile;
  setProfile: React.Dispatch<React.SetStateAction<StudioProfile>>;
  cameraMirrored: boolean;
  onOpenSettings: (tab?: SettingsTab) => void;
  onBack: () => void;
  onEnter: () => void;
  tpiMode?: TpiMode;
  avatarUrl: string | null;
  onOpenAvatarEditor: () => void;
}) {
  const hasMedia = media.state === "ready" && media.userStream;
  const hasMicrophone = Boolean(media.userStream?.getAudioTracks().some((track) => track.readyState === "live"));
  const capturedMicrophoneLabel = media.userStream?.getAudioTracks()[0]?.label?.trim() || "the selected microphone";
  const meterSuspended = hasMicrophone && media.audioMeterState === "suspended";
  const isSpeaking = media.programMicLevel > 0.08;
  const programMicMuted = media.micEnabled && media.micVolume === 0;
  const initials = getInitials(profile.displayName || "Todd Wayne");

  // Auto-connect the camera and microphone when the setup screen opens, like
  // StreamYard — no manual "Connect devices" click should be required.
  useEffect(() => {
    if (media.state === "idle" || media.state === "error") {
      media.requestMedia().catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="setup-page">
      <LogoLockup />
      <div className="setup-top-bar">
        <button className="ghost-button back-button" onClick={onBack}>
          {tpiMode ? "Back to TPI" : "Back"}
        </button>
        {tpiMode && <span className="tpi-mode-badge">{tpiMode === "live" ? "Live Video" : "Podcast"}</span>}
      </div>
      <div className="tip-bar">Tip: Backstage recording can capture the good conversations before and after the show.</div>
      <section className="setup-grid">
        <div className={`camera-preview${hasMedia ? "" : " no-media"}`}>
          <StreamVideo stream={media.userStream} className={`preview-video ${cameraMirrored ? "mirrored" : ""}`} />
          <span className="quality-badge">{media.cameraResolution === "1080p" ? "1080p" : "720p"}</span>
          {hasMedia && (
            <div className={`mic-check-panel${!media.micEnabled || programMicMuted ? " off" : media.programMicLevel > 0.08 ? " live" : ""}`}>
              {media.micEnabled ? <Mic size={20} /> : <MicOff size={20} />}
              <span className="mic-check-bar">
                <i style={{ height: `${Math.round(media.programMicLevel * 100)}%` }} />
              </span>
              <small>{!media.micEnabled ? "Mic is off" : programMicMuted ? "Program mic muted" : media.programMicLevel > 0.08 ? "Mic is working" : "Say something"}</small>
            </div>
          )}
          {!hasMedia && <div className="permission-panel">
            <Video size={34} />
            <strong>{media.state === "requesting" ? "Requesting camera and microphone" : "Camera and microphone are not connected"}</strong>
            <button className="outline-button" onClick={media.requestMedia}>Connect devices</button>
            {media.error && <small>{media.error}</small>}
          </div>}
          {!media.cameraEnabled && hasMedia && (
            <div
              className={`camera-off-preview ${isSpeaking ? "speaking" : ""}`}
              style={{ "--voice": `${Math.max(0.25, media.programMicLevel)}` } as React.CSSProperties}
            >
              <button className="edit-avatar-button" onClick={onOpenAvatarEditor}>Edit Avatar</button>
              <div className="setup-avatar-ring">
                <div className="setup-avatar">
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="Avatar" />
                  ) : (
                    <>
                      <Users size={54} />
                      <span>{initials}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
          <div className="preview-controls">
            <button className={!media.micEnabled ? "danger-active" : ""} onClick={media.toggleMic}>
              {media.micEnabled ? <Mic size={22} /> : <MicOff size={22} />}
            </button>
            <button className={!media.cameraEnabled ? "danger-active" : ""} onClick={media.toggleCamera}>
              {media.cameraEnabled ? <Video size={22} /> : <VideoOff size={22} />}
            </button>
            <button onClick={() => onOpenSettings("general")}><Settings size={22} /></button>
            <button onClick={() => onOpenSettings("visual")}><Sparkles size={20} /></button>
          </div>
          <div className={`avatar-preview ${!media.micEnabled ? "muted" : ""}`}>
            {!media.micEnabled && <MicOff size={15} />}
            <strong>{profile.displayName || "Todd Wayne"}</strong>
            {profile.headline && <span>{profile.headline}</span>}
          </div>
          <div className="device-strip">
            <DeviceSelect
              icon={<Video size={16} />}
              label="Camera"
              options={media.cameraDevices}
              value={media.cameraDeviceId}
              onChange={media.setCameraDeviceId}
            />
            <DeviceSelect
              icon={<Mic size={16} />}
              label="Microphone"
              options={media.microphoneDevices}
              value={media.microphoneDeviceId}
              onChange={media.setMicrophoneDeviceId}
            />
            <DeviceSelect
              icon={<Volume2 size={16} />}
              label="Speaker"
              options={media.speakerDevices}
              value={media.speakerDeviceId}
              onChange={media.setSpeakerDeviceId}
            />
          </div>
        </div>
        <div className="setup-form">
          <h1>Let's set up your studio</h1>
          <p>Entering the studio will not automatically start the broadcast.</p>
          <CreatorStudioConnectionGuidance />
          <div className="meter-row" data-audio-meter-state={media.audioMeterState}>
            {media.micEnabled ? <Mic size={18} /> : <MicOff size={18} />}
            <MicMeter level={media.programMicLevel} />
            <span className={`pill ${hasMicrophone && media.micEnabled ? "green" : ""}`}>
              {!hasMicrophone ? "Microphone not connected" : !media.micEnabled ? "Microphone off" : programMicMuted ? `Connected: ${capturedMicrophoneLabel} — program muted` : `Connected: ${capturedMicrophoneLabel}`}
            </span>
          </div>
          {meterSuspended && (
            <div className="meter-resume-notice" role="status">
              <span>The microphone is connected. Activate the level meter to monitor it.</span>
              <button type="button" className="outline-button" onClick={media.resumeAudioMeter}>Activate microphone meter</button>
            </div>
          )}
          {hasMicrophone && media.microphoneSignalMissing && (
            <div className="meter-resume-notice" role="status">
              {microphoneNoSignalMessage(capturedMicrophoneLabel)}
            </div>
          )}
          {!hasMicrophone && <small>Microphone access is unavailable. Check device permissions or reconnect devices.</small>}
          <label className="setup-mic-level">
            Mic volume
            <input type="range" min="0" max="200" value={Math.round(media.micVolume * 100)} onChange={(event) => media.setMicVolume(Number(event.target.value) / 100)} />
          </label>
          <label>
            Display name
            <input
              value={profile.displayName}
              onChange={(event) => setProfile((current) => ({ ...current, displayName: event.target.value }))}
            />
          </label>
          <label>
            Headline (Optional)
            <input
              value={profile.headline}
              placeholder="Example: Host, investigator, guest, or episode topic"
              onChange={(event) => setProfile((current) => ({ ...current, headline: event.target.value }))}
            />
          </label>
          <button className="wide-action" onClick={onEnter}>Enter studio</button>
          {!hasMedia && <small>Devices can be connected from the studio when available.</small>}
          <small>{broadcast?.title ?? "Untitled recording"}</small>
        </div>
      </section>
    </div>
  );
}

function StudioAvatar({ src, name, className = "program-live-avatar" }: { src: string | null; name: string; className?: string }) {
  return src ? (
    <img className={`${className} image`.trim()} src={src} alt={`${name} avatar`} />
  ) : (
    <div className={className}>{getInitials(name || "Guest")}</div>
  );
}

function ReactiveStudioAvatar({
  src,
  name,
  level,
  className = "program-live-avatar"
}: {
  src: string | null;
  name: string;
  level: number;
  className?: string;
}) {
  const clampedLevel = Math.max(0, Math.min(1, level));
  const speaking = clampedLevel > 0.08;
  const ringStyle = {
    "--voice-ring-scale": `${(1 + clampedLevel * 0.12).toFixed(3)}`,
    "--voice-ring-opacity": `${(0.62 + clampedLevel * 0.33).toFixed(3)}`,
    "--voice-ring-outer-scale": `${(1 + clampedLevel * 0.18).toFixed(3)}`,
    "--voice-ring-outer-opacity": `${(0.18 + clampedLevel * 0.32).toFixed(3)}`
  } as CSSProperties;
  return (
    <span className={`program-live-avatar-wrap${speaking ? " voice-active" : ""}`} style={ringStyle}>
      <StudioAvatar src={src} name={name} className={className} />
    </span>
  );
}

function StudioView({
  broadcast,
  media,
  profile,
  setProfile,
  voiceFx,
  avatarUrl,
  recordingPreferences,
  rtmpDestination,
  setRtmpDestination,
  teleprompterScripts,
  teleprompterStudioId,
  cameraMirrored,
  onOpenSettings,
  onOpenAvatarEditor,
  onAddDestination,
  onRecordingComplete,
  onFinish,
  onShowStarted,
  onShowEnded,
  onShowFailed,
  onSourceVideoReplaced,
  tpiMode,
  programOutput,
  visualEffects,
  setVisualEffects,
  videoTimerTheme,
  setVideoTimerTheme,
  videoTimerDuration,
  setVideoTimerDuration,
  generalSettings,
  recordingStorage,
  storageDirectoryHandle,
  setRecordingPreferences,
  setRecordingStorage,
  onSelectRecordingFolder,
  onRestoreDefaultLibraryLocation,
  onOpenLibrary,
  onOpenNovaEdit,
  onOpenNovaPresentation,
  requestedRightPanel,
  onRightPanelHandled
}: {
  broadcast?: Broadcast;
  media: StudioMedia;
  profile: StudioProfile;
  setProfile: React.Dispatch<React.SetStateAction<StudioProfile>>;
  voiceFx: VoiceFxController;
  avatarUrl: string | null;
  recordingPreferences: RecordingPreferences;
  rtmpDestination: RtmpDestinationConfig;
  setRtmpDestination: React.Dispatch<React.SetStateAction<RtmpDestinationConfig>>;
  teleprompterScripts: TeleprompterScript[];
  teleprompterStudioId: string | null;
  cameraMirrored: boolean;
  onOpenSettings: (tab?: SettingsTab) => void;
  onOpenAvatarEditor: () => void;
  onAddDestination: () => void;
  onRecordingComplete: (item: LibraryItem) => void;
  onFinish: () => void;
  onShowStarted: () => void;
  onShowEnded: () => void;
  onShowFailed: (reason: string) => void;
  onSourceVideoReplaced: (selection: PreRecordedVideoSelection) => Promise<void>;
  tpiMode?: TpiMode;
  programOutput: ProgramOutputSettings;
  visualEffects: VisualEffectsSettings;
  setVisualEffects: React.Dispatch<React.SetStateAction<VisualEffectsSettings>>;
  videoTimerTheme: VideoTimerTheme;
  setVideoTimerTheme: React.Dispatch<React.SetStateAction<VideoTimerTheme>>;
  videoTimerDuration: number;
  setVideoTimerDuration: React.Dispatch<React.SetStateAction<number>>;
  generalSettings: StudioGeneralSettings;
  recordingStorage: RecordingStorageSettings;
  storageDirectoryHandle: StudioDirectoryHandle | null;
  setRecordingPreferences: React.Dispatch<React.SetStateAction<RecordingPreferences>>;
  setRecordingStorage: React.Dispatch<React.SetStateAction<RecordingStorageSettings>>;
  onSelectRecordingFolder: () => Promise<void>;
  onRestoreDefaultLibraryLocation: () => void;
  onOpenLibrary: () => void;
  onOpenNovaEdit: () => void;
  onOpenNovaPresentation: (id: string) => void;
  requestedRightPanel?: string | null;
  onRightPanelHandled?: () => void;
}) {
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [rightTab, setRightTab] = useState("Media assets");
  // TPI-STUDIOFLOW-035: the Settings redirect links open the authoritative
  // Recording & Storage rail section, so Settings never keeps duplicate controls.
  useEffect(() => {
    if (!requestedRightPanel) return;
    setRightTab(requestedRightPanel);
    onRightPanelHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedRightPanel]);
  const [recordingSaveStatus, setRecordingSaveStatus] = useState<RecordingSaveStatus | null>(null);
  const [presentOpen, setPresentOpen] = useState(false);
  const [extraCameraOpen, setExtraCameraOpen] = useState(false);
  const [extraCameraOnStage, setExtraCameraOnStage] = useState(false);
  const [extraCameraPickerId, setExtraCameraPickerId] = useState("");
  const [presentedMedia, setPresentedMedia] = useState<PresentedMedia | null>(null);
  const [activeNovaPresentation, setActiveNovaPresentation] = useState<StudioNovaPresentation | null>(null);
  const [activeNovaSlideIndex, setActiveNovaSlideIndex] = useState(0);
  const [presentationPickerKind, setPresentationPickerKind] = useState<"image" | "video" | "pdf">("image");
  // "Slides and PDFs" render state: the rasterized canvas of the current page
  // plus the loaded pdf.js document. The canvas is drawn to the stage and the
  // program compositor through the same presented-media pipeline as images.
  const [presentedPdfCanvas, setPresentedPdfCanvas] = useState<HTMLCanvasElement | null>(null);
  // Monotonic token that invalidates any in-flight page render (stale render
  // guard): a page render that finishes after removal/replacement must not
  // resurrect old content.
  const pdfRenderTokenRef = useRef(0);
  const [pdfRenderError, setPdfRenderError] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const presentedPdfRef = useRef<StudioPdfDocument | null>(null);
  const presentedPdfUrlRef = useRef<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [teleprompterOpen, setTeleprompterOpen] = useState(false);
  const [prompterOverlayOpen, setPrompterOverlayOpen] = useState(false);
  const [prompterScriptId, setPrompterScriptId] = useState("");
  // TPI-STUDIOFLOW-134 addendum: a Scene script item cues the live presenter
  // teleprompter. The token lets the same script be cued again from the
  // beginning instead of resuming wherever it was left, and it never starts
  // playback on its own.
  const [prompterCueToken, setPrompterCueToken] = useState(0);
  const programStageRef = useRef<HTMLDivElement | null>(null);
  const studioScripts = teleprompterScripts.filter((script) => !script.studioId || script.studioId === teleprompterStudioId);
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const hostMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const hostMenuRef = useRef<HTMLDivElement | null>(null);
  const [hostMenuPlacement, setHostMenuPlacement] = useState<{ top: number; left: number; maxWidth: number } | null>(null);
  // StreamYard parity: the host joins backstage (small tile under the stage)
  // and only appears in the program after clicking "Add to stage". That keeps
  // the stage clean for backgrounds, lower thirds, and branding until then.
  const [hostOnStage, setHostOnStage] = useState(false);
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);
  const [layoutEditorDraft, setLayoutEditorDraft] = useState<StudioCustomLayout | null>(null);
  const [layoutEditorSaving, setLayoutEditorSaving] = useState(false);
  const layoutEditorSavingRef = useRef(false);
  const layoutEditorGuardRef = useRef(false);
  const layoutEditorMountedRef = useRef(true);
  const [layoutEditorSaveError, setLayoutEditorSaveError] = useState("");
  const positionHostMenu = useCallback(() => {
    const trigger = hostMenuTriggerRef.current;
    const menu = hostMenuRef.current;
    if (!trigger || !menu) return;
    const anchor = trigger.getBoundingClientRect();
    const viewportMargin = 12;
    const gap = 6;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const maxWidth = Math.max(0, viewportWidth - viewportMargin * 2);
    menu.style.maxWidth = `${maxWidth}px`;
    const menuWidth = menu.offsetWidth;
    const menuHeight = menu.offsetHeight;
    const left = Math.min(
      Math.max(anchor.right - menuWidth, viewportMargin),
      Math.max(viewportMargin, viewportWidth - viewportMargin - menuWidth)
    );
    const roomBelow = viewportHeight - anchor.bottom - gap - viewportMargin;
    const roomAbove = anchor.top - gap - viewportMargin;
    const preferredTop = menuHeight <= roomBelow || roomAbove < roomBelow
      ? anchor.bottom + gap
      : anchor.top - gap - menuHeight;
    const top = Math.min(
      Math.max(preferredTop, viewportMargin),
      Math.max(viewportMargin, viewportHeight - viewportMargin - menuHeight)
    );
    setHostMenuPlacement({ top: Math.round(top), left: Math.round(left), maxWidth: Math.round(maxWidth) });
  }, []);
  useLayoutEffect(() => {
    if (!hostMenuOpen) {
      setHostMenuPlacement(null);
      return;
    }
    positionHostMenu();
    const handleViewportChange = () => positionHostMenu();
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [hostMenuOpen, positionHostMenu]);
  useEffect(() => {
    if (!hostMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (hostMenuTriggerRef.current?.contains(target) || hostMenuRef.current?.contains(target))) return;
      setHostMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setHostMenuOpen(false);
      hostMenuTriggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [hostMenuOpen]);
  useEffect(() => {
    layoutEditorMountedRef.current = true;
    return () => {
      layoutEditorMountedRef.current = false;
      if (!layoutEditorGuardRef.current || layoutEditorSavingRef.current) return;
      const bridge = (window as unknown as { __tpiStudioWorkspace?: { cancelLayoutSave?: () => boolean } }).__tpiStudioWorkspace;
      bridge?.cancelLayoutSave?.();
      layoutEditorGuardRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (!layoutEditorOpen && !layoutEditorSaving) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [layoutEditorOpen, layoutEditorSaving]);
  // Layout name badge flashes briefly when the layout changes, then fades out.
  const [layoutLabelVisibleUntil, setLayoutLabelVisibleUntil] = useState(0);
  // Golden seven-segment countdown ring (StreamYard-style rundown timer):
  // idle shows the full duration, running counts down, "done" fades out.
  const [ringTimer, setRingTimer] = useState<{ duration: number; theme: VideoTimerTheme; endsAt: number | null }>({ duration: videoTimerDuration, theme: videoTimerTheme, endsAt: null });
  useEffect(() => {
    setRingTimer((current) => current.duration === videoTimerDuration && current.theme === videoTimerTheme
      ? current
      : { duration: videoTimerDuration, theme: videoTimerTheme, endsAt: null });
  }, [videoTimerDuration, videoTimerTheme]);
  const ringTimerEndsAtRef = useRef<number | null>(null);
  const ringTimerDomCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const countdownTileCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timerThemeCanvasRefs = useRef<Partial<Record<VideoTimerTheme, HTMLCanvasElement | null>>>({});

  // Auto-connect media when the studio opens without passing through setup
  // (e.g. a persisted route reloading directly into the studio).
  useEffect(() => {
    if (media.state === "idle" || media.state === "error") {
      media.requestMedia().catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | undefined;
    setPreRecordedVideoUrl(undefined);
    setPreRecordedVideoError("");
    if (broadcast?.source !== "prerecorded") return undefined;

    const loadSource = async () => {
      const blob = broadcast.sourceMediaBlob instanceof Blob
        ? broadcast.sourceMediaBlob
        : (broadcast.sourceMediaKey ? await loadRecordingBlob(broadcast.sourceMediaKey) : null);
      if (cancelled) return;
      if (!blob) {
        setPreRecordedVideoError("The selected local video is unavailable. Reopen the broadcast and select the file again.");
        return;
      }
      objectUrl = URL.createObjectURL(blob);
      setPreRecordedVideoUrl(objectUrl);
    };
    void loadSource().catch(() => {
      if (!cancelled) setPreRecordedVideoError("StudioFlow could not load the local pre-recorded video.");
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [broadcast?.id, broadcast?.source, broadcast?.sourceMediaBlob, broadcast?.sourceMediaKey]);

  const [guestPresences, setGuestPresences] = useState<GuestPresence[]>([]);
  const guestPresencesRef = useRef<GuestPresence[]>([]);
  guestPresencesRef.current = guestPresences;
  const [remoteGuestStreams, setRemoteGuestStreams] = useState<Record<string, MediaStream>>({});
  const remoteGuestMediaStreamsRef = useRef<Record<string, MediaStream>>({});
  const [remoteGuestConnectionStates, setRemoteGuestConnectionStates] = useState<Record<string, GuestConnectionState>>({});
  const [stagedGuestIds, setStagedGuestIds] = useState<string[]>([]);
  const stagedGuestIdsRef = useRef<string[]>([]);
  stagedGuestIdsRef.current = stagedGuestIds;
  const pendingHostIceCandidatesRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const [recordingState, setRecordingState] = useState<"idle" | "recording" | "stopping" | "error">("idle");
  const [backstageRecordingState, setBackstageRecordingState] = useState<"idle" | "recording" | "stopping" | "error">("idle");
  const [streamingState, setStreamingState] = useState<StreamingState>("idle");
  const [streamingError, setStreamingError] = useState("");
  const [preRecordedVideoUrl, setPreRecordedVideoUrl] = useState<string | undefined>();
  const [preRecordedVideoError, setPreRecordedVideoError] = useState("");
  const [preRecordedReplacementBusy, setPreRecordedReplacementBusy] = useState(false);
  const preRecordedReplacementInputRef = useRef<HTMLInputElement | null>(null);
  const [streamingHealth, setStreamingHealth] = useState<RtmpSessionStatus | null>(null);
  const [streamingSessionId, setStreamingSessionId] = useState<string | null>(null);
  const [streamingNow, setStreamingNow] = useState(() => Date.now());
  const [roomBridgeStatus, setRoomBridgeStatus] = useState<RoomBridgeStatus | null>(null);
  const [roomBridgeConnected, setRoomBridgeConnected] = useState(false);
  const [exitPending, setExitPending] = useState(false);
  // Per-show invite code: unique guest code per live stream / recording,
  // valid until the show ends (host Exit). The relay stores the lifecycle so
  // links from an earlier show stop working.
  const [showCode, setShowCode] = useState<RoomCodeState | null>(null);
  // True once the host ends the show (Exit) or a guest opens a link whose
  // show has already ended: guests see the "show ended" screen instead.
  const [showCodeEnded, setShowCodeEnded] = useState(false);
  const [rtmpModalOpen, setRtmpModalOpen] = useState(false);
  const [stopConfirmKind, setStopConfirmKind] = useState<"program" | "backstage" | "live" | null>(null);
  const [backstageNoticeVisible, setBackstageNoticeVisible] = useState(false);
  const [backstageRecordingEnabled, setBackstageRecordingEnabled] = useState(true);
  const [guestBackstageConsent, setGuestBackstageConsent] = useState<Record<string, boolean>>({});
  const [modeToast, setModeToast] = useState<{ text: string; tone: "backstage" | "live" | "record" | "info"; key: number } | null>(null);
  const modeToastTimerRef = useRef<number | null>(null);
  const backstageAllowed =
    backstageRecordingEnabled && Object.values(guestBackstageConsent).every((allowed) => allowed);

  function showModeToast(text: string, tone: "backstage" | "live" | "record" | "info") {
    if (!generalSettings.showInformativeMessages) return;
    if (modeToastTimerRef.current !== null) window.clearTimeout(modeToastTimerRef.current);
    setModeToast({ text, tone, key: Date.now() });
    modeToastTimerRef.current = window.setTimeout(() => setModeToast(null), 4600);
  }


  const [recordingError, setRecordingError] = useState("");
  const [scenes, setScenes] = useState<StudioScene[]>(() =>
    readStoredValue(storageKeys.studioScenes, defaultStudioScenes)
  );
  const [customLayouts, setCustomLayouts] = useState<StudioCustomLayout[]>(() =>
    customLayoutsFromStorage(readStoredValue(storageKeys.studioScenes, defaultStudioScenes))
  );
  const [layoutPreferences, setLayoutPreferences] = useState<LayoutPreferences>(() =>
    normalizeLayoutPreferences(readStoredValue(storageKeys.layoutPreferences, defaultLayoutPreferences))
  );
  const [scenePanelItems, setScenePanelItems] = useState<ScenePanelItem[]>(() =>
    normalizeScenePanelItems(readStoredValue(storageKeys.scenePanelItems, null), readStoredValue(storageKeys.studioScenes, defaultStudioScenes))
  );
  const scenePanelItemsHydratedRef = useRef(false);
  const layoutStripRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const handleNovaPresentationAdded = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: unknown; title?: unknown; presentation?: unknown }>).detail || {};
      if (typeof detail.id !== "string" || !detail.id.trim() || typeof detail.title !== "string" || !detail.title.trim()) return;
      const id = detail.id.trim().slice(0, 160);
      const title = detail.title.trim().slice(0, 120);
      const presentation = parseStudioNovaPresentation(detail.presentation);
      setScenePanelItems((items) => {
        const next = upsertNovaPresentationScenePanelItem(items, id, title, presentation);
        // Persist bridge writes before navigation can unmount the workspace.
        // The effect below remains the normal retry path for later edits.
        writeStoredValue(storageKeys.scenePanelItems, next);
        return next;
      });
      if (presentation && activeNovaPresentation?.id === id) setActiveNovaPresentation(presentation);
    };
    window.addEventListener("studioflow:nova-presentation-added", handleNovaPresentationAdded);
    return () => window.removeEventListener("studioflow:nova-presentation-added", handleNovaPresentationAdded);
  }, [activeNovaPresentation]);
  const [scenePanelMenuId, setScenePanelMenuId] = useState<string | null>(null);
  const [scenePanelAddOpen, setScenePanelAddOpen] = useState(false);
  const [scenePanelScriptPickerOpen, setScenePanelScriptPickerOpen] = useState(false);
  const [scenePanelExternalDropIndex, setScenePanelExternalDropIndex] = useState<number | null>(null);
  const [scenePanelDraggingId, setScenePanelDraggingId] = useState<string | null>(null);
  const [scenePanelDropIndex, setScenePanelDropIndex] = useState<number | null>(null);
  const [sceneRehearsal, setSceneRehearsal] = useState<{ active: boolean; index: number; items: ScenePanelItem[] }>({ active: false, index: -1, items: [] });
  const scenePanelListRef = useRef<HTMLDivElement | null>(null);
  const scenePanelSuppressClickRef = useRef(false);
  const scenePanelFlipRectsRef = useRef<Map<string, { top: number; left: number }> | null>(null);
  const sceneRehearsalAdvanceTimerRef = useRef<number | null>(null);
  const sceneRehearsalTokenRef = useRef(0);
  const scenePreviewIdRef = useRef<string | null>(null);
  const scenePreviewingIdRef = useRef<string | null>(null);
  const automaticRecordingCueRef = useRef<"intro" | "outro" | null>(null);
  const endingRecordingWithOutroRef = useRef(false);
  const recordingStopTimerRef = useRef<number | null>(null);
  const recordingStartInFlightRef = useRef(false);
  const recordingIntroPendingRef = useRef(false);
  const recordingIntroQueuedRef = useRef(false);
  const recordingIntroRetryTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!scenePanelMenuId) return;
    const closeMenu = () => setScenePanelMenuId(null);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    document.addEventListener("click", closeMenu);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", closeMenu);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [scenePanelMenuId]);
  useEffect(() => {
    const hydrateScenes = () => {
      const restoredScenes = readStoredValue<StudioScene[]>(storageKeys.studioScenes, defaultStudioScenes);
      setScenes(restoredScenes);
      setCustomLayouts(customLayoutsFromStorage(restoredScenes));
      setScenePanelItems(normalizeScenePanelItems(readStoredValue(storageKeys.scenePanelItems, null), restoredScenes));
    };
    window.addEventListener("storage", hydrateScenes);
    window.addEventListener("studioflow:storage-changed", hydrateScenes);
    return () => {
      window.removeEventListener("storage", hydrateScenes);
      window.removeEventListener("studioflow:storage-changed", hydrateScenes);
    };
  }, []);

  // TPI-STUDIOFLOW studio isolation: a Studio hydration writes the complete
  // per-Studio workspace configuration to browser storage before activation.
  // Re-apply every per-Studio slice from those keys so the rendered workspace
  // always matches the selected Studio. Only the scene slices were re-hydrated
  // before, so backgrounds, logos, overlays, styling, sound, music, and timer
  // settings kept rendering the previously active Studio's values after a
  // Studio switch.
  useEffect(() => {
    const hydrateWorkspaceConfiguration = () => {
      // Each updater re-reads browser storage at commit time. Sound and media
      // keys are co-owned by the maintained media bridges, which write them
      // directly; a dispatch-time snapshot could otherwise be written back over
      // a newer bridge write and silently discard assigned sounds.
      const restoredScenes = readStoredValue<StudioScene[]>(storageKeys.studioScenes, defaultStudioScenes);
      setScenes((current) => sameStoredValue(current, restoredScenes) ? current : restoredScenes);
      setCustomLayouts((current) => {
        const next = customLayoutsFromStorage(restoredScenes);
        return sameStoredValue(current, next) ? current : next;
      });
      setActiveSceneId((current) => {
        // Intro and Outro are transient manual previews. Their scene ID is
        // intentionally written while the preview is active so the rest of
        // StudioFlow can observe the selected production moment, but a late
        // workspace-hydration event must not reinterpret that live preview as
        // stale persisted state and switch back to the demo scene underneath
        // the playing video.
        if (scenePreviewingIdRef.current !== null && (current === "intro" || current === "outro")) {
          return current;
        }
        const stored = readStoredValue<string>(storageKeys.activeSceneId, "scene-1");
        const next = stored === "intro" || stored === "outro" ? "scene-1" : stored;
        return current === next ? current : next;
      });
      setScrollAcrossTicker((current) => {
        const raw = readStoredValue<unknown>(storageKeys.bannerScrollTicker, false);
        const next = raw && typeof raw === "object" ? Boolean((raw as { enabled?: boolean }).enabled) : Boolean(raw);
        return current === next ? current : next;
      });
      setVideoTimerTheme((current) => {
        const stored = readStoredValue<unknown>(storageKeys.videoTimerTheme, "classic");
        const next = isVideoTimerTheme(stored) ? stored : "classic";
        return current === next ? current : next;
      });
      setVideoTimerDuration((current) => {
        const stored = Number(readStoredValue<unknown>(storageKeys.videoTimerDuration, 20));
        const next = VIDEO_TIMER_DURATIONS.includes(stored as (typeof VIDEO_TIMER_DURATIONS)[number]) ? stored : 20;
        return current === next ? current : next;
      });
      setSelectedBackground((current) => {
        const stored = readStoredValue<string>(storageKeys.selectedBackground, "default");
        const next = stored === "purple-waves" ? "black-waves" : stored;
        return current === next ? current : next;
      });
      setShowLogo((current) => {
        const next = readStoredValue(storageKeys.showLogo, true);
        return current === next ? current : next;
      });
      setLogoPlacement((current) => {
        const next = readStoredValue<LogoPlacement>(storageKeys.logoPlacement, "top-right");
        return current === next ? current : next;
      });
      setStyleSettings((current) => {
        const stored = readStoredValue<StudioStyleSettings>(storageKeys.styleSettings, defaultStyleSettings);
        const next = { ...defaultStyleSettings, ...stored };
        return sameStoredValue(current, next) ? current : next;
      });
      setWidgetSettings((current) => {
        const stored = readStoredValue<StudioWidgetSettings>(storageKeys.widgetSettings, defaultWidgetSettings);
        const next = { ...defaultWidgetSettings, ...stored };
        return sameStoredValue(current, next) ? current : next;
      });
      setSoundVolume((current) => {
        const next = readStoredValue(storageKeys.soundVolume, 0.72);
        return sameStoredValue(current, next) ? current : next;
      });
      setCustomSounds((current) => {
        const storedSounds = readStoredValue<CustomSoundAsset[]>(storageKeys.customSounds, []);
        const legacySound = readStoredValue<CustomSoundAsset | null>(storageKeys.customSound, null);
        const stored = Array.isArray(storedSounds) && storedSounds.length > 0
          ? storedSounds
          : legacySound ? [legacySound] : [];
        const next = preserveStoredPreviews(current, stored);
        return sameStoredValue(current, next) ? current : next;
      });
      setBackgroundMusic((current) => {
        const stored = readStoredValue<MusicTrackAsset | null>(storageKeys.backgroundMusic, null);
        const next = preserveStoredPreview(current, stored) as MusicTrackAsset | null;
        return sameStoredValue(current, next) ? current : next;
      });
      setBackgroundMusicLoading((current) => {
        const stored = readStoredValue<MusicTrackAsset | null>(storageKeys.backgroundMusic, null);
        const next = Boolean(stored && !stored.previewUrl && !stored.serverUrl);
        return current === next ? current : next;
      });
      setBackgroundMusicVolume((current) => {
        const next = readStoredValue(storageKeys.backgroundMusicVolume, 0.42);
        return sameStoredValue(current, next) ? current : next;
      });
      setBackgroundMusicLoop((current) => {
        const next = readStoredValue(storageKeys.backgroundMusicLoop, true);
        return current === next ? current : next;
      });
      setVideoClips((current) => {
        const stored = readStoredValue<Record<"intro" | "outro", VideoClipAsset | null>>(storageKeys.videoClips, { intro: null, outro: null });
        const next = {
          intro: preserveStoredPreview(current.intro, stored?.intro ?? null),
          outro: preserveStoredPreview(current.outro, stored?.outro ?? null)
        } as Record<"intro" | "outro", VideoClipAsset | null>;
        return sameStoredValue(current, next) ? current : next;
      });
      setCustomBackground((current) => {
        const stored = readStoredValue<CustomBackgroundAsset | null>(storageKeys.customBackground, null);
        const next = preserveStoredPreview(current, stored);
        return sameStoredValue(current, next) ? current : next;
      });
      setCustomLogo((current) => {
        const stored = readStoredValue<CustomLogoAsset | null>(storageKeys.customLogo, null);
        const next = preserveStoredPreview(current, stored);
        return sameStoredValue(current, next) ? current : next;
      });
      setOverlayAssets((current) => {
        const stored = readStoredValue<OverlayAsset[]>(storageKeys.overlayAssets, []);
        const next = preserveStoredPreviews(current, Array.isArray(stored) ? stored : []);
        return sameStoredValue(current, next) ? current : next;
      });
      setActiveOverlayId((current) => {
        const next = readStoredValue<string | null>(storageKeys.activeOverlayId, null);
        return current === next ? current : next;
      });
    };
    window.addEventListener("storage", hydrateWorkspaceConfiguration);
    return () => {
      window.removeEventListener("storage", hydrateWorkspaceConfiguration);
    };
  }, []);
  const [activeSceneId, setActiveSceneId] = useState(() =>
    (() => {
      const stored = readStoredValue<string>(storageKeys.activeSceneId, "scene-1");
      return stored === "intro" || stored === "outro" ? "scene-1" : stored;
    })()
  );
  const lastLiveSceneIdRef = useRef(
    (() => {
      const stored = readStoredValue<string>(storageKeys.activeSceneId, "scene-1");
      return stored === "intro" || stored === "outro" ? "scene-1" : stored;
    })()
  );
  const [banners, setBanners] = useState<StudioBanner[]>([
    { id: "banner-1", text: "Welcome to StudioFlow" }
  ]);
  const [activeBannerId, setActiveBannerId] = useState<string | null>(null);
  const [scrollAcrossTicker, setScrollAcrossTicker] = useState(() =>
    readStoredValue(storageKeys.bannerScrollTicker, false)
  );
  const [bannerDraft, setBannerDraft] = useState("");
  const [studioNotes, setStudioNotes] = useState(() => readStoredValue(storageKeys.studioNotes, ""));
  const [privateChatMessages, setPrivateChatMessages] = useState<PrivateChatMessage[]>(() =>
    readStoredValue(storageKeys.privateChatMessages, [])
  );
  const [privateChatDraft, setPrivateChatDraft] = useState("");
  const [studioComments, setStudioComments] = useState<StudioComment[]>(() =>
    readStoredValue(storageKeys.studioComments, tpiMode ? [] : [
      { id: "comment-1", author: "StudioFlow", text: "Local comments appear here until platform comments are connected." }
    ])
  );
  const [liveComments, setLiveComments] = useState<StudioComment[]>([]);
  const [activeLiveCommentId, setActiveLiveCommentId] = useState<string | null>(null);
  const [automaticLiveCommentsEnabled, setAutomaticLiveCommentsEnabled] = useState(false);
  const [automaticLiveCommentDuration, setAutomaticLiveCommentDuration] = useState(8);
  const [automaticLiveCommentQueue, setAutomaticLiveCommentQueue] = useState<string[]>([]);
  const [automaticLiveCommentId, setAutomaticLiveCommentId] = useState<string | null>(null);
  const [starredLiveCommentsOnly, setStarredLiveCommentsOnly] = useState(false);
  const [liveReplyTargetId, setLiveReplyTargetId] = useState<string | null>(null);
  const [liveReplyDraft, setLiveReplyDraft] = useState("");
  const [liveCommentDraft, setLiveCommentDraft] = useState("");
  const [liveInteractionState, setLiveInteractionState] = useState<LiveInteractionState>(tpiMode ? "connecting" : "disconnected");
  const [liveInteractionError, setLiveInteractionError] = useState("");
  const [liveReactionCounts, setLiveReactionCounts] = useState<Record<string, number>>({});
  const liveCursorRef = useRef({ after: "", afterId: "" });
  const livePollTimerRef = useRef<number | null>(null);
  const liveBroadcastRegistrationRef = useRef<string | null>(null);
  const automaticLiveCommentTimerRef = useRef<number | null>(null);
  const automaticLiveCommentSeenRef = useRef<Set<string>>(new Set());
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [commentAuthorDraft, setCommentAuthorDraft] = useState("Viewer");
  const [commentTextDraft, setCommentTextDraft] = useState("");
  const [renameScene, setRenameScene] = useState<StudioScene | null>(null);
  const [newSceneMenuOpen, setNewSceneMenuOpen] = useState(false);
  const [sceneMenuId, setSceneMenuId] = useState<string | null>(null);
  const [addBelowSceneId, setAddBelowSceneId] = useState<string | null>(null);
  const [videoClipModal, setVideoClipModal] = useState<"intro" | "outro" | null>(null);
  const [videoClips, setVideoClips] = useState<Record<"intro" | "outro", VideoClipAsset | null>>(() =>
    readStoredValue(storageKeys.videoClips, { intro: null, outro: null })
  );
  const [selectedBackground, setSelectedBackground] = useState(() => {
    const storedBackground = readStoredValue<string>(storageKeys.selectedBackground, "default");
    // Purple Waves was replaced by Black Waves; migrate any stored selection.
    return storedBackground === "purple-waves" ? "black-waves" : storedBackground;
  });
  const [customBackground, setCustomBackground] = useState<CustomBackgroundAsset | null>(() =>
    readStoredValue(storageKeys.customBackground, null)
  );
  const [customLogo, setCustomLogo] = useState<CustomLogoAsset | null>(() =>
    readStoredValue(storageKeys.customLogo, null)
  );
  const [showLogo, setShowLogo] = useState(() => readStoredValue(storageKeys.showLogo, true));
  const [logoPlacement, setLogoPlacement] = useState<LogoPlacement>(() =>
    readStoredValue(storageKeys.logoPlacement, "top-right")
  );
  const [overlayAssets, setOverlayAssets] = useState<OverlayAsset[]>(() =>
    readStoredValue(storageKeys.overlayAssets, [])
  );
  const [activeOverlayId, setActiveOverlayId] = useState<string | null>(() =>
    readStoredValue(storageKeys.activeOverlayId, null)
  );
  const [styleSettings, setStyleSettings] = useState<StudioStyleSettings>(() => ({
    ...defaultStyleSettings,
    ...readStoredValue(storageKeys.styleSettings, defaultStyleSettings)
  }));
  const [styleHexDraft, setStyleHexDraft] = useState(() => styleSettings.accentColor);
  const [styleColorError, setStyleColorError] = useState("");
  const [widgetSettings, setWidgetSettings] = useState<StudioWidgetSettings>(() => ({
    ...defaultWidgetSettings,
    ...readStoredValue(storageKeys.widgetSettings, defaultWidgetSettings)
  }));
  const [widgetNow, setWidgetNow] = useState(() => Date.now());
  const [soundVolume, setSoundVolume] = useState(() =>
    readStoredValue(storageKeys.soundVolume, 0.72)
  );
  const [soundError, setSoundError] = useState("");
  const [customSounds, setCustomSounds] = useState<CustomSoundAsset[]>(() => {
    const storedSounds = readStoredValue<CustomSoundAsset[]>(storageKeys.customSounds, []);
    if (Array.isArray(storedSounds) && storedSounds.length > 0) return storedSounds;
    const legacySound = readStoredValue<CustomSoundAsset | null>(storageKeys.customSound, null);
    return legacySound ? [legacySound] : [];
  });
  const [renamingSoundId, setRenamingSoundId] = useState<string | null>(null);
  const [renamingSoundTitle, setRenamingSoundTitle] = useState("");
  const [backgroundMusic, setBackgroundMusic] = useState<MusicTrackAsset | null>(() =>
    readStoredValue(storageKeys.backgroundMusic, null)
  );
  const [backgroundMusicLoading, setBackgroundMusicLoading] = useState(() => {
    const storedMusic = readStoredValue<MusicTrackAsset | null>(storageKeys.backgroundMusic, null);
    return Boolean(storedMusic && !storedMusic.previewUrl && !storedMusic.serverUrl);
  });
  const [backgroundMusicError, setBackgroundMusicError] = useState("");
  const [backgroundMusicVolume, setBackgroundMusicVolume] = useState(() =>
    readStoredValue(storageKeys.backgroundMusicVolume, 0.42)
  );
  const [backgroundMusicLoop, setBackgroundMusicLoop] = useState(() =>
    readStoredValue(storageKeys.backgroundMusicLoop, true)
  );
  const [backgroundMusicPlaying, setBackgroundMusicPlaying] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamingRecorderRef = useRef<MediaRecorder | null>(null);
  const streamingSessionIdRef = useRef<string | null>(null);
  const streamingChunkQueueRef = useRef<Promise<void>>(Promise.resolve());
  const streamingReconnectAttemptsRef = useRef(0);
  const streamingReconnectInFlightRef = useRef(false);
  const streamingStopRequestedRef = useRef(false);
  const streamingStartedAtRef = useRef<number | null>(null);
  const streamingInitialChunkRef = useRef<Blob | null>(null);
  const streamingPendingChunksRef = useRef<Blob[]>([]);
  const streamingReplayInFlightRef = useRef(false);
  const streamingDestinationRuntimeRef = useRef(new Map<string, { destinationName: string; rtmpUrl: string; streamKey: string }>());
  useEffect(() => {
    streamingDestinationRuntimeRef.current.clear();
  }, [broadcast?.id]);
  const backstageRecorderRef = useRef<MediaRecorder | null>(null);
  const backstageStopPromiseRef = useRef<Promise<void> | null>(null);
  const backstageStopResolveRef = useRef<(() => void) | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const backstageChunksRef = useRef<Blob[]>([]);
  const recordingSessionIdRef = useRef<string | null>(null);
  const backstageSessionIdRef = useRef<string | null>(null);
  const recordingCheckpointQueueRef = useRef<Promise<void>>(Promise.resolve());
  const backstageCheckpointQueueRef = useRef<Promise<void>>(Promise.resolve());
  const recordingCheckpointFailedRef = useRef(false);
  const backstageCheckpointFailedRef = useRef(false);
  const activeFolderRecordingRef = useRef<ActiveFolderRecording | null>(null);
  const folderRecordingWriteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const backstageStartInFlightRef = useRef(false);
  const recordingStartedAtRef = useRef<number>(0);
  const backstageStartedAtRef = useRef<number>(0);
  const backstageManuallyStoppedRef = useRef(false);
  const showEndedAtRef = useRef<number | null>(null);
  const backstageNoticeShownRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const backgroundMusicAudioRef = useRef<HTMLAudioElement | null>(null);
  const backgroundMusicSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const backgroundMusicMonitorGainRef = useRef<GainNode | null>(null);
  const showStartedAtRef = useRef(Date.now());
  const programAudioCleanupRef = useRef<(() => void) | null>(null);
  const programAudioDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const programMusicGainRef = useRef<GainNode | null>(null);
  const programSoundGainRef = useRef<GainNode | null>(null);
  const soundPlaybackMasterGainRef = useRef<GainNode | null>(null);
  const soundPlaybackProgramGainRef = useRef<GainNode | null>(null);
  const programMicGainRef = useRef<GainNode | null>(null);
  const preRecordedAudioSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const stageClipVideoRef = useRef<HTMLVideoElement | null>(null);
  const stageClipAudioElementRef = useRef<HTMLVideoElement | null>(null);
  const stageClipAudioSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const stageClipMonitorGainRef = useRef<GainNode | null>(null);
  const guestReturnAudioMixesRef = useRef<Record<string, {
    destination: MediaStreamAudioDestinationNode;
    cleanup: (() => void) | null;
    senderAttached: boolean;
  }>>({});
  const customSoundBuffersRef = useRef<Map<string, AudioBuffer>>(new Map());
  const soundPlaybackSourcesRef = useRef<Set<AudioScheduledSourceNode>>(new Set());
  const soundPlaybackRequestRef = useRef(0);
  const soundboardMusicAutoPlayRef = useRef(false);
  const [soundPlaying, setSoundPlaying] = useState(false);
  useEffect(() => () => {
    soundPlaybackSourcesRef.current.forEach((source) => {
      try {
        source.stop();
      } catch {
        // Source already ended.
      }
    });
    soundPlaybackSourcesRef.current.clear();
    soundPlaybackMasterGainRef.current?.disconnect();
    soundPlaybackMasterGainRef.current = null;
    soundPlaybackProgramGainRef.current = null;
  }, []);
  const customBackgroundImageRef = useRef<HTMLImageElement | null>(null);
  const customBackgroundImageUrlRef = useRef<string | null>(null);
  const avatarImageRef = useRef<HTMLImageElement | null>(null);
  const avatarImageUrlRef = useRef<string | null>(null);
  const customLogoImageRef = useRef<HTMLImageElement | null>(null);
  const customLogoImageUrlRef = useRef<string | null>(null);
  const overlayImageRefs = useRef<Record<string, HTMLImageElement>>({});
  const remotePeerConnectionsRef = useRef<Record<string, RTCPeerConnection>>({});
  const compositeAnimationRef = useRef<number | null>(null);
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const virtualBackgroundCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositeOutputStreamRef = useRef<MediaStream | null>(null);
  const compositeConsumerCountRef = useRef(0);
  const compositeCameraSourceStreamRef = useRef<MediaStream | null>(null);
  const compositeScreenSourceStreamRef = useRef<MediaStream | null>(null);
  const compositeGuestSourceStreamRefs = useRef<Record<string, MediaStream | null>>({});
  const compositeGuestVideoRefs = useRef<Record<string, HTMLVideoElement>>({});
  const compositeClipVideoRef = useRef<HTMLVideoElement | null>(null);
  const compositeClipSourceUrlRef = useRef<string | null>(null);
  const compositePresentedVideoRef = useRef<HTMLVideoElement | null>(null);
  const compositePresentedImageRef = useRef<HTMLImageElement | null>(null);
  const compositePresentedSourceUrlRef = useRef<string | null>(null);
  const compositePresentedImageUrlRef = useRef<string | null>(null);
  const compositeExtraCameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const compositeExtraCameraSourceStreamRef = useRef<MediaStream | null>(null);
  const compositeBackgroundVideoRef = useRef<HTMLVideoElement | null>(null);
  const compositeBackgroundSourceUrlRef = useRef<string | null>(null);
  const compositePreRecordedVideoRef = useRef<HTMLVideoElement | null>(null);
  const compositePreRecordedSourceUrlRef = useRef<string | null>(null);
  const compositeStateRef = useRef<StudioCompositeState>({
    scrollAcrossTicker: false,
    preRecordedVideoUrl: undefined,
    activeScene: undefined,
    activeOverlayUrl: undefined,
    activeVideoClipUrl: undefined,
    presentedMediaKind: undefined,
    presentedMediaUrl: undefined,
    presentedPdfCanvas: null,
    novaPresentation: null,
    novaSlideIndex: 0,
    layoutLabelUntil: 0,
    ringTimerDuration: 20,
    ringTimerTheme: "classic",
    ringTimerEndsAt: null,
    showInformativeMessages: true,
    shiftVideosForOverlays: true,
    showAudioAvatars: true,
    cameraEnabled: media.cameraEnabled,
    programMicLevel: media.programMicLevel,
    cameraMirrored,
    visualEffects,
    customBackgroundUrl: customBackground?.previewUrl,
    customBackgroundIsVideo: Boolean(
      customBackground && (
        customBackground.mediaType === "video" || /\.(mp4|webm)$/i.test(customBackground.fileName)
      )
    ),
    customLogoUrl: customLogo?.previewUrl,
    logoPlacement,
    hostOnStage,
    profile,
    avatarUrl,
    screenStream: media.screenStream,
    extraCameraStream: media.extraCameraStream,
    extraCameraOnStage: false,
    selectedBackground,
    showLogo,
    styleSettings,
    widgetNow,
    widgetSettings,
    showStartedAt: showStartedAtRef.current,
    stagedGuests: [],
    userStream: media.userStream
  });
  const compositeCameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const compositeScreenVideoRef = useRef<HTMLVideoElement | null>(null);
  const presentationFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => () => {
    pdfRenderTokenRef.current += 1;
    presentedPdfRef.current?.doc.destroy().catch(() => undefined);
    if (presentedPdfUrlRef.current) window.URL.revokeObjectURL(presentedPdfUrlRef.current);
    if (presentedMedia?.kind === "pdf") {
      pdfRenderTokenRef.current += 1;
      presentedPdfRef.current?.doc.destroy().catch(() => undefined);
      presentedPdfRef.current = null;
      window.URL.revokeObjectURL(presentedMedia.url);
      presentedPdfUrlRef.current = null;
    } else if (presentedMedia) {
      window.URL.revokeObjectURL(presentedMedia.url);
    }
  }, []);

  // While screen sharing, the shared media is the program centerpiece and the
  // people rail docks to the left over it (StreamYard behavior).
  const stageHasHost = hostOnStage;
  const hostVoiceLevel = media.micEnabled ? media.programMicLevel : 0;
  const screenShareActive = Boolean(media.screenStream);
  const stagedGuests = guestPresences.filter((guest) => stagedGuestIds.includes(guest.id));
  const stageHasRemoteGuests = stagedGuests.length > 0 && !media.screenStream;
  const extraCameraChoices = media.cameraDevices.filter((device) => device.deviceId !== media.cameraDeviceId);
  const stagedGuestComposites = stagedGuests.map((guest) => ({
    ...guest,
    stream: remoteGuestStreams[guest.id] ?? null
  }));
  const activeScene = scenes.find((scene) => scene.id === activeSceneId) ?? scenes.find((scene) => scene.kind === "demo");
  const activeCustomLayout = layoutEditorDraft ?? activeScene?.customLayout;
  // Derive the visible catalog from both the dedicated key and Scene geometry.
  // Workspace hydration can update browser storage before React receives its
  // storage event; Scene fallback keeps a saved custom layout visible during
  // that narrow convergence window and migrates older saved layouts naturally.
  const availableCustomLayouts = customLayoutsFromStorage(scenes);
  const customLayoutOptions = availableCustomLayouts.map(customLayoutLabel);
  const allLayoutOptions = [...layoutOptions, ...customLayoutOptions];
  const visibleLayoutOptions = orderVisibleLayouts(allLayoutOptions, layoutPreferences);

  useEffect(() => {
    const refreshLayoutPreferences = () => {
      setLayoutPreferences(normalizeLayoutPreferences(readStoredValue(storageKeys.layoutPreferences, defaultLayoutPreferences), allLayoutOptions));
    };
    window.addEventListener("studioflow:configuration-changed", refreshLayoutPreferences);
    return () => window.removeEventListener("studioflow:configuration-changed", refreshLayoutPreferences);
  }, [allLayoutOptions]);

  useEffect(() => {
    const handleOpenLayoutEditor = (event: Event) => {
      if (layoutEditorSavingRef.current || !beginLayoutEditor()) return;
      const detail = (event as CustomEvent<{ newLayout?: boolean; label?: string }>).detail ?? {};
      if (detail.newLayout) {
        setLayoutEditorDraft(createDefaultCustomLayout());
        setLayoutEditorOpen(true);
        return;
      }
      const requested = detail.label
        ? availableCustomLayouts.find((item) => customLayoutLabel(item) === detail.label)
        : undefined;
      const scene = requested
        ? scenes.find((item) => item.kind === "demo" && item.customLayout?.id === requested.id)
        : scenes.find((item) => item.id === activeSceneId && item.kind === "demo") ?? scenes.find((item) => item.kind === "demo");
      if (scene) {
        if (scene.id !== activeSceneId) setActiveSceneId(scene.id);
        setLayoutEditorSaveError("");
        setLayoutEditorDraft(requested ? { ...requested, slots: requested.slots.map((slot) => ({ ...slot })) } : scene.customLayout ?? createEditablePresetLayout(scene.layout));
      } else {
        setLayoutEditorSaveError("");
        setLayoutEditorDraft(createDefaultCustomLayout());
      }
      setLayoutEditorOpen(true);
    };
    window.addEventListener("studioflow:open-layout-editor", handleOpenLayoutEditor);
    return () => window.removeEventListener("studioflow:open-layout-editor", handleOpenLayoutEditor);
  }, [activeSceneId, availableCustomLayouts, scenes]);

  useEffect(() => {
    if (!extraCameraOpen) return;
    if (!extraCameraChoices.some((device) => device.deviceId === extraCameraPickerId)) {
      setExtraCameraPickerId(extraCameraChoices[0]?.deviceId ?? "");
    }
  }, [extraCameraChoices, extraCameraOpen, extraCameraPickerId]);

  useEffect(() => {
    if (!media.extraCameraStream) setExtraCameraOnStage(false);
  }, [media.extraCameraStream]);

  // When the scene's layout changes, flash the layout name briefly then fade
  // it out (StreamYard shows the layout name for a moment, never permanently).
  const layoutLabelRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeScene?.layout) return;
    if (layoutLabelRef.current === activeScene.layout) return;
    layoutLabelRef.current = activeScene.layout;
    const until = Date.now() + 2600;
    setLayoutLabelVisibleUntil(until);
    const timer = window.setTimeout(() => {
      setLayoutLabelVisibleUntil((current) => (current === until ? 0 : current));
    }, 2600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [activeScene?.layout]);
  const activeVideoClip = activeScene?.kind === "intro" || activeScene?.kind === "outro" ? videoClips[activeScene.kind] : null;
  const activeVideoClipUrl = mediaAssetUrl(activeVideoClip);
  const backgroundMusicUrl = mediaAssetUrl(backgroundMusic);
  const programActive = recordingState === "recording" || streamingState === "streaming" || streamingState === "reconnecting";

  // Manual scene preview remains owned by the My Scenes controls. Recording
  // adds one deliberate production-owned sequence: assigned Intro at start,
  // normal demo scene when no Intro exists, and assigned Outro before a
  // recording is finalized.
  useEffect(() => {
    if (recordingState !== "recording") {
      recordingIntroPendingRef.current = false;
      recordingIntroQueuedRef.current = false;
      if (recordingIntroRetryTimerRef.current !== null) {
        window.clearTimeout(recordingIntroRetryTimerRef.current);
        recordingIntroRetryTimerRef.current = null;
      }
      return;
    }
    if (
      !recordingIntroPendingRef.current ||
      recordingIntroQueuedRef.current ||
      automaticRecordingCueRef.current ||
      endingRecordingWithOutroRef.current ||
      activeScene?.kind !== "demo"
    ) return;

    if (queueAutomaticRecordingScene("intro")) {
      recordingIntroPendingRef.current = false;
      recordingIntroQueuedRef.current = true;
      if (recordingIntroRetryTimerRef.current !== null) {
        window.clearTimeout(recordingIntroRetryTimerRef.current);
        recordingIntroRetryTimerRef.current = null;
      }
      showModeToast("Intro is playing — recording is on", "record");
    }
  }, [
    activeScene?.kind,
    recordingState,
    videoClips.intro?.blobKey,
    videoClips.intro?.previewUrl,
    videoClips.intro?.serverUrl
  ]);

  useEffect(() => {
    window.localStorage.setItem("studioflow.programActive", JSON.stringify(programActive));
    window.dispatchEvent(new CustomEvent("studioflow:program-state", { detail: { active: programActive } }));
  }, [programActive]);

  const presentedPdfDataUrl = useMemo(
    () => presentedPdfCanvas?.toDataURL("image/png") ?? "",
    [presentedPdfCanvas]
  );
  const activeBanner = activeBannerId ? banners.find((banner) => banner.id === activeBannerId) : undefined;
  const activeComment = tpiMode
    ? (activeLiveCommentId ? liveComments.find((comment) => comment.id === activeLiveCommentId && comment.status === "visible") : undefined)
    : (activeCommentId ? studioComments.find((comment) => comment.id === activeCommentId) : undefined);
  const activeOverlay = activeOverlayId ? overlayAssets.find((overlay) => overlay.id === activeOverlayId) : undefined;
  const customBackgroundIsVideo = Boolean(
    customBackground && (
      customBackground.mediaType === "video" || /\.(mp4|webm)$/i.test(customBackground.fileName)
    )
  );
  const virtualBackgroundActive = visualEffects.backgroundId !== "none";
  const widgetRows = getWidgetRows(widgetSettings, widgetNow, showStartedAtRef.current);
  const visualStageBackground = visualEffects.backgroundId !== "none" && visualEffects.backgroundId !== "blur"
    ? visualEffects.backgroundId
    : selectedBackground;
  const selectedBackgroundAsset = backgroundAssets.find((background) => background.id === visualStageBackground) ?? backgroundAssets[0];
  const roomId = showCode?.roomId ?? broadcast?.id ?? "studio";
  const inviteLink = useMemo(() => {
    if (!showCode) return "";
    return `${window.location.origin}/studio/guest/${encodeURIComponent(showCode.code)}?code=${encodeURIComponent(showCode.code)}`;
  }, [showCode]);

  function startPresentedMedia() {
    setActiveNovaPresentation(null);
    if (generalSettings.autoAddPresentedMedia) setHostOnStage(true);
    setPresentOpen(false);
    void media.startScreenShare().catch(() => undefined);
  }

  function choosePresentedMedia(kind: PresentedMedia["kind"]) {
    setPresentationPickerKind(kind);
    const input = presentationFileInputRef.current;
    if (input) {
      input.accept = kind === "image" ? "image/*" : kind === "video" ? "video/*" : "application/pdf,.pdf";
      input.value = "";
      input.click();
    }
  }

  function handlePresentedMediaFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const kind = file.type.startsWith("video/") ? "video" : file.type.startsWith("image/") ? "image" : file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf") ? "pdf" : null;
    if (!kind || kind !== presentationPickerKind) {
      setRecordingError(`Choose a ${presentationPickerKind === "pdf" ? "PDF document" : presentationPickerKind} for presentation.`);
      return;
    }
    setRecordingError("");
    setActiveNovaPresentation(null);
    if (kind === "pdf") {
      void openPdfPresentation(file);
      return;
    }
    if (presentedMedia && presentedMedia.kind !== "pdf") window.URL.revokeObjectURL(presentedMedia.url);
    setPresentedMedia({ kind, title: file.name, url: window.URL.createObjectURL(file) });
    setPresentedPdfCanvas(null);
    if (generalSettings.autoAddPresentedMedia) setHostOnStage(true);
    setPresentOpen(false);
  }

  // PDF lifecycle: load -> render page 1 -> attach. Uses the stale-render
  // token so a cancelled/failed load never updates the presentation area.
  async function openPdfPresentation(file: File) {
    const previousUrl = presentedMedia?.kind === "pdf" ? presentedMedia.url : null;
    const url = window.URL.createObjectURL(file);
    const token = ++pdfRenderTokenRef.current;
    setPdfBusy(true);
    setPdfRenderError("");
    try {
      const pdf = await loadPdfDocument(url);
      if (token !== pdfRenderTokenRef.current) {
        pdf.doc.destroy().catch(() => undefined);
        window.URL.revokeObjectURL(url);
        return;
      }
      const canvas = await renderPdfPage(pdf, 1);
      if (token !== pdfRenderTokenRef.current) {
        pdf.doc.destroy().catch(() => undefined);
        window.URL.revokeObjectURL(url);
        return;
      }
      if (previousUrl) {
        presentedPdfRef.current?.doc.destroy().catch(() => undefined);
        window.URL.revokeObjectURL(previousUrl);
      } else if (presentedMedia) {
        window.URL.revokeObjectURL(presentedMedia.url);
      }
      presentedPdfRef.current = pdf;
      presentedPdfUrlRef.current = url;
      setPresentedPdfCanvas(canvas);
      setPresentedMedia({ kind: "pdf", title: file.name, url, page: 1, pageCount: pdf.pageCount });
      if (generalSettings.autoAddPresentedMedia) setHostOnStage(true);
      setPresentOpen(false);
    } catch (e) {
      window.URL.revokeObjectURL(url);
      if (token === pdfRenderTokenRef.current) {
        setPdfRenderError(e instanceof Error ? e.message : "That PDF could not be opened.");
        setRecordingError(e instanceof Error ? e.message : "That PDF could not be opened.");
      }
    } finally {
      if (token === pdfRenderTokenRef.current) setPdfBusy(false);
    }
  }

  function changePdfPage(delta: number) {
    setPresentedMedia((current) => {
      if (!current || current.kind !== "pdf" || pdfBusy) return current;
      const pageCount = presentedPdfRef.current?.pageCount ?? current.pageCount ?? 1;
      const page = Math.min(pageCount, Math.max(1, (current.page ?? 1) + delta));
      if (page === current.page) return current;
      void renderCurrentPdfPage(page);
      return { ...current, page };
    });
  }

  function renderCurrentPdfPage(page: number) {
    const pdf = presentedPdfRef.current;
    if (!pdf) return;
    const token = ++pdfRenderTokenRef.current;
    setPdfBusy(true);
    void (async () => {
      try {
        const canvas = await renderPdfPage(pdf, page);
        // Stale render guard: a page render that finishes after Remove/Replace
        // must not resurrect old page content (Directive Task 5.6).
        if (token !== pdfRenderTokenRef.current) return;
        setPresentedPdfCanvas(canvas);
      } catch (e) {
        if (token === pdfRenderTokenRef.current) {
          setPdfRenderError(e instanceof Error ? e.message : "PDF page rendering failed.");
        }
      } finally {
        if (token === pdfRenderTokenRef.current) setPdfBusy(false);
      }
    })();
  }

  function clearPresentedMedia() {
    // Invalidate any in-flight PDF page render BEFORE clearing state, then
    // destroy the pdf.js document and revoke the local object URL.
    pdfRenderTokenRef.current += 1;
    presentedPdfRef.current?.doc.destroy().catch(() => undefined);
    presentedPdfRef.current = null;
    if (presentedMedia) window.URL.revokeObjectURL(presentedMedia.url);
    presentedPdfUrlRef.current = null;
    setPresentedPdfCanvas(null);
    setPdfRenderError("");
    setPresentedMedia(null);
  }
  // Load (and lazily create) the current show's guest code so the invite
  // modal never shows a stale link from a previous show.
  useEffect(() => {
    let cancelled = false;
    const loadCode = async () => {
      try {
        const code = await readCurrentRoomCode();
        if (!cancelled) setShowCode(code);
      } catch {
        if (!cancelled) setShowCode(null);
      }
    };
    void loadCode();
    const handleFocus = () => void loadCode();
    window.addEventListener("focus", handleFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", loadCode as EventListener);
    };
  }, [roomId]);
  // Opening the invite modal re-validates the code against the relay: if the
  // previous show ended (or another tab closed it), this mint the fresh code
  // for the next show and clears the expired banner.
  useEffect(() => {
    if (!inviteOpen) return;
    setShowCodeEnded(false);
    let cancelled = false;
    readCurrentRoomCode()
      .then((code) => {
        if (!cancelled) setShowCode(code);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [inviteOpen]);
  // TPI-STUDIOFLOW-035: Live interaction, Comments, and Widgets were removed
  // from the right rail (their underlying state and program-output services
  // remain intact). Teleprompter sits directly beneath Notes, and Recording &
  // Storage is the authoritative recording/storage management section.
  const rightRailTabs = [
    { label: "Banners", icon: <PanelTop size={23} /> },
    { label: "Media assets", icon: <Image size={23} /> },
    { label: "Voice FX", icon: <Mic2 size={23} /> },
    { label: "Style", icon: <Palette size={23} /> },
    { label: "Notes", icon: <ClipboardList size={23} />, displayLabel: "Nova Edit" },
    { label: "Teleprompter", icon: <BookOpenText size={23} /> },
    { label: "People", icon: <Users size={23} /> },
    { label: "Private chat", icon: <MessageSquare size={23} /> },
    { label: "Recording", icon: <CircleDot size={23} /> },
    { label: "Recording & Storage", icon: <HardDrive size={23} /> }
  ];
  const backstageStateLabel =
    backstageRecordingState === "recording"
      ? "Recording backstage"
      : backstageRecordingState === "stopping"
        ? "Saving backstage"
        : backstageRecordingState === "error"
          ? "Needs attention"
          : "Ready";
  const programStateLabel =
    recordingState === "recording"
      ? "Recording program"
      : recordingState === "stopping"
        ? "Saving program"
        : recordingState === "error"
          ? "Needs attention"
          : "Ready";
  const liveStateLabel =
    streamingState === "streaming"
      ? "Live"
      : streamingState === "starting"
        ? "Starting"
        : streamingState === "reconnecting"
          ? "Reconnecting"
          : streamingState === "stopping"
            ? "Stopping"
            : streamingState === "error"
              ? "Needs attention"
              : "Offline";
  const hostMediaLabel = media.userStream ? "Connected" : "Devices not connected";
  const stagedGuestCount = stagedGuestIds.filter((id) => guestPresences.some((guest) => guest.id === id)).length;

  function toggleGuestOnStage(guestId: string) {
    const admitted = !stagedGuestIdsRef.current.includes(guestId);
    setStagedGuestIds((ids) => (admitted ? [...ids, guestId] : ids.filter((id) => id !== guestId)));
    postRoomSignal(roomId, { type: "guest-stage-state", roomId, guestId, admitted });
  }

  function clearRemoteGuest(guestId: string) {
    clearGuestReturnAudioMix(guestId);
    remotePeerConnectionsRef.current[guestId]?.close();
    delete remotePeerConnectionsRef.current[guestId];
    delete pendingHostIceCandidatesRef.current[guestId];
    delete remoteGuestMediaStreamsRef.current[guestId];
    setRemoteGuestStreams((streams) => {
      const next = { ...streams };
      delete next[guestId];
      return next;
    });
    setRemoteGuestConnectionStates((states) => {
      const next = { ...states };
      delete next[guestId];
      return next;
    });
    setGuestBackstageConsent((current) => {
      if (!(guestId in current)) return current;
      const next = { ...current };
      delete next[guestId];
      return next;
    });
    setStagedGuestIds((ids) => ids.filter((id) => id !== guestId));
  }

  function removeGuestFromStudio(guestId: string) {
    postRoomSignal(roomId, { type: "guest-removed", roomId, guestId });
    removeRoomGuest(roomId, guestId);
    setGuestBackstageConsent((current) => {
      if (!(guestId in current)) return current;
      const nextConsent = { ...current };
      delete nextConsent[guestId];
      return nextConsent;
    });
    setGuestPresences((guests) => guests.filter((guest) => guest.id !== guestId));
    clearRemoteGuest(guestId);
  }

  useEffect(() => {
    const serialized = JSON.stringify(scenes);
    if (window.localStorage.getItem(storageKeys.studioScenes) === serialized) return;
    window.localStorage.setItem(storageKeys.studioScenes, serialized);
    window.dispatchEvent(new CustomEvent("studioflow:configuration-changed", { detail: { source: "scenes" } }));
  }, [scenes]);

  useEffect(() => {
    const serialized = JSON.stringify(customLayouts);
    if (window.localStorage.getItem(storageKeys.customLayouts) === serialized) return;
    window.localStorage.setItem(storageKeys.customLayouts, serialized);
    window.dispatchEvent(new CustomEvent("studioflow:configuration-changed", { detail: { source: "custom-layouts" } }));
  }, [customLayouts]);

  useEffect(() => {
    const normalized = normalizeLayoutPreferences(layoutPreferences, allLayoutOptions);
    const serialized = JSON.stringify(normalized);
    if (window.localStorage.getItem(storageKeys.layoutPreferences) === serialized) return;
    window.localStorage.setItem(storageKeys.layoutPreferences, serialized);
    window.dispatchEvent(new CustomEvent("studioflow:configuration-changed", { detail: { source: "layout-preferences" } }));
  }, [layoutPreferences, allLayoutOptions]);

  useEffect(() => {
    setScenePanelItems((current) => {
      const normalized = normalizeScenePanelItems(current, scenes);
      return JSON.stringify(normalized) === JSON.stringify(current) ? current : normalized;
    });
  }, [scenes]);

  useEffect(() => {
    // The bridge may hydrate a server-backed Studio immediately after the
    // first React render. Do not let the initial default panel write race that
    // hydration and overwrite a persisted Nova presentation row.
    if (!scenePanelItemsHydratedRef.current) {
      scenePanelItemsHydratedRef.current = true;
      return;
    }
    const serialized = JSON.stringify(scenePanelItems);
    if (window.localStorage.getItem(storageKeys.scenePanelItems) === serialized) return;
    window.localStorage.setItem(storageKeys.scenePanelItems, serialized);
    window.dispatchEvent(new CustomEvent("studioflow:configuration-changed", { detail: { source: "scene-panel" } }));
  }, [scenePanelItems]);

  useEffect(() => {
    const micGain = programMicGainRef.current;
    if (micGain) {
      micGain.gain.value = media.micVolume;
    }
  }, [media.micVolume]);

  useEffect(() => {
    const canvas = compositeCanvasRef.current;
    if (!canvas) return;
    const dimensions = programOutputDimensions[programOutput.resolution];
    const portrait = programOutput.orientation === "portrait";
    const nextWidth = portrait ? dimensions.height : dimensions.width;
    const nextHeight = portrait ? dimensions.width : dimensions.height;
    if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
      canvas.width = nextWidth;
      canvas.height = nextHeight;
    }
  }, [programOutput]);

  useEffect(() => {
    function isTypingTarget(target: EventTarget | null): boolean {
      return (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      );
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target)) return;
      const code = event.code;
      const meta = event.metaKey || event.ctrlKey;

      if (meta && !event.shiftKey && code === "KeyD") {
        event.preventDefault();
        media.toggleMic();
        return;
      }
      if (meta && !event.shiftKey && code === "KeyE") {
        event.preventDefault();
        media.toggleCamera();
        return;
      }
      if (event.shiftKey && !meta && code === "KeyS") {
        event.preventDefault();
        if (media.screenStream) {
          media.stopScreenShare();
        } else {
          media.startScreenShare().catch(() => undefined);
        }
        return;
      }
      if (meta && event.shiftKey && code === "KeyR") {
        event.preventDefault();
        if (recordingState === "idle" || recordingState === "error") {
          startProgramRecording();
        }
        return;
      }
      if (meta && event.shiftKey && code === "KeyX") {
        event.preventDefault();
        if (recordingState === "recording") {
          stopProgramRecording();
        }
        return;
      }
      if (event.shiftKey && !meta && code === "Digit1") {
        event.preventDefault();
        updateActiveSceneLayout("Speaker view");
        return;
      }
      if (event.shiftKey && !meta && code === "Digit3") {
        event.preventDefault();
        updateActiveSceneLayout("Group discussion");
        return;
      }
      if (!meta && !event.shiftKey && code === "KeyL") {
        event.preventDefault();
        const currentLayout = activeScene?.layout ?? "Speaker view";
        const currentIndex = visibleLayoutOptions.indexOf(currentLayout);
        const nextLayout = visibleLayoutOptions[(currentIndex + 1 + visibleLayoutOptions.length) % visibleLayoutOptions.length];
        if (nextLayout) updateActiveSceneLayout(nextLayout);
        return;
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  useEffect(() => {
    window.localStorage.setItem(storageKeys.selectedBackground, JSON.stringify(selectedBackground));
  }, [selectedBackground]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.studioNotes, JSON.stringify(studioNotes));
  }, [studioNotes]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.privateChatMessages, JSON.stringify(privateChatMessages));
  }, [privateChatMessages]);

  useEffect(() => {
    if (!tpiMode || !broadcast?.id) {
      setLiveInteractionState("disconnected");
      setLiveComments([]);
      setLiveReactionCounts({});
      return;
    }
    let cancelled = false;
    const broadcastId = broadcast.id;
    liveCursorRef.current = { after: "", afterId: "" };
    setLiveInteractionState("connecting");
    setLiveInteractionError("");

    const schedulePoll = () => {
      if (cancelled) return;
      if (livePollTimerRef.current !== null) window.clearTimeout(livePollTimerRef.current);
      livePollTimerRef.current = window.setTimeout(() => void poll(), 1800);
    };

    const poll = async () => {
      if (cancelled) return;
      try {
        const cursor = liveCursorRef.current;
        const query = new URLSearchParams({ limit: "100" });
        if (cursor.after) query.set("after", cursor.after);
        if (cursor.afterId) query.set("afterId", cursor.afterId);
        const response = await fetch(`/api/live-broadcasts/${encodeURIComponent(broadcastId)}/events?${query.toString()}`, { credentials: "same-origin" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error || `Live interaction request failed (${response.status}).`);
        if (cancelled) return;
        setLiveInteractionState("connected");
        setLiveInteractionError("");
        const incoming: StudioComment[] = Array.isArray(data.comments) ? data.comments.map((comment: {
          id: string;
          broadcastId: string;
          parentId?: string | null;
          memberId?: string;
          displayName: string;
          avatarUrl?: string;
          body: string;
          status?: string;
          starred?: boolean;
          displayed?: boolean;
          source?: string;
          createdAt?: string;
        }) => ({
          id: comment.id,
          broadcastId: comment.broadcastId,
          parentId: comment.parentId ?? null,
          memberId: comment.memberId,
          author: comment.displayName,
          avatarUrl: comment.avatarUrl,
          text: comment.body,
          status: comment.status,
          starred: Boolean(comment.starred),
          displayed: Boolean(comment.displayed),
          source: comment.source,
          createdAt: comment.createdAt
        })) : [];
        if (incoming.length > 0) {
          setLiveComments((current) => {
            const next = new Map(current.map((comment) => [comment.id, comment]));
            incoming.forEach((comment) => next.set(comment.id, comment));
            return Array.from(next.values()).sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
          });
        }
        if (data.nextAfter) liveCursorRef.current = { after: data.nextAfter, afterId: data.nextAfterId || "" };
        if (data.reactions?.reactionCounts) setLiveReactionCounts(data.reactions.reactionCounts);
      } catch (error) {
        if (!cancelled) {
          setLiveInteractionState("error");
          setLiveInteractionError(error instanceof Error ? error.message : "Live interaction is unavailable.");
        }
      } finally {
        schedulePoll();
      }
    };

    const register = async () => {
      try {
        const response = await fetch("/api/studio/live-broadcasts", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ broadcastId, title: broadcast.title, videoId: broadcast.source === "prerecorded" ? broadcast.id : null })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error || `Broadcast registration failed (${response.status}).`);
        liveBroadcastRegistrationRef.current = broadcastId;
        await poll();
      } catch (error) {
        if (!cancelled) {
          setLiveInteractionState("error");
          setLiveInteractionError(error instanceof Error ? error.message : "Broadcast interaction could not be connected.");
        }
      }
    };
    void register();
    return () => {
      cancelled = true;
      if (livePollTimerRef.current !== null) window.clearTimeout(livePollTimerRef.current);
      livePollTimerRef.current = null;
      liveBroadcastRegistrationRef.current = null;
    };
  }, [broadcast?.id, broadcast?.source, broadcast?.title, tpiMode]);

  // Automatic comment overlays are deliberately opt-in. The queue only admits
  // visible comments, marks each comment once, and yields to a manually
  // selected comment so a host always retains control of the program output.
  useEffect(() => {
    if (!tpiMode || !automaticLiveCommentsEnabled) {
      setAutomaticLiveCommentQueue([]);
      if (automaticLiveCommentTimerRef.current !== null) {
        window.clearTimeout(automaticLiveCommentTimerRef.current);
        automaticLiveCommentTimerRef.current = null;
      }
      if (automaticLiveCommentId !== null) {
        setAutomaticLiveCommentId(null);
        setActiveLiveCommentId((current) => current === automaticLiveCommentId ? null : current);
      }
      return;
    }

    const visibleComments = liveComments.filter((comment) => comment.status === "visible");
    const visibleIds = new Set(visibleComments.map((comment) => comment.id));
    setAutomaticLiveCommentQueue((current) => {
      const retained = current.filter((id) => visibleIds.has(id));
      const queued = new Set([...retained, automaticLiveCommentId].filter(Boolean) as string[]);
      const additions = visibleComments
        .filter((comment) => !automaticLiveCommentSeenRef.current.has(comment.id) && !queued.has(comment.id))
        .map((comment) => comment.id);
      additions.forEach((id) => automaticLiveCommentSeenRef.current.add(id));
      return [...retained, ...additions];
    });
  }, [automaticLiveCommentId, automaticLiveCommentsEnabled, liveComments, tpiMode]);

  useEffect(() => {
    if (!tpiMode || !automaticLiveCommentsEnabled) return;

    // A manual selection pauses the automatic queue until the host hides it.
    if (activeLiveCommentId && activeLiveCommentId !== automaticLiveCommentId) {
      if (automaticLiveCommentTimerRef.current !== null) {
        window.clearTimeout(automaticLiveCommentTimerRef.current);
        automaticLiveCommentTimerRef.current = null;
      }
      return;
    }

    if (automaticLiveCommentId) {
      const stillVisible = liveComments.some((comment) => comment.id === automaticLiveCommentId && comment.status === "visible");
      if (!stillVisible) {
        setAutomaticLiveCommentId(null);
        setActiveLiveCommentId((current) => current === automaticLiveCommentId ? null : current);
        return;
      }
      if (automaticLiveCommentTimerRef.current !== null) {
        window.clearTimeout(automaticLiveCommentTimerRef.current);
      }
      automaticLiveCommentTimerRef.current = window.setTimeout(() => {
        automaticLiveCommentTimerRef.current = null;
        setAutomaticLiveCommentId(null);
        setActiveLiveCommentId((current) => current === automaticLiveCommentId ? null : current);
      }, automaticLiveCommentDuration * 1000);
      return () => {
        if (automaticLiveCommentTimerRef.current !== null) {
          window.clearTimeout(automaticLiveCommentTimerRef.current);
          automaticLiveCommentTimerRef.current = null;
        }
      };
    }

    if (!activeLiveCommentId && automaticLiveCommentQueue.length > 0) {
      const nextId = automaticLiveCommentQueue[0];
      setAutomaticLiveCommentQueue((current) => current.slice(1));
      setAutomaticLiveCommentId(nextId);
      setActiveLiveCommentId(nextId);
    }
  }, [activeLiveCommentId, automaticLiveCommentDuration, automaticLiveCommentId, automaticLiveCommentQueue, automaticLiveCommentsEnabled, liveComments, tpiMode]);

  useEffect(() => () => {
    if (automaticLiveCommentTimerRef.current !== null) {
      window.clearTimeout(automaticLiveCommentTimerRef.current);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.studioComments, JSON.stringify(studioComments));
  }, [studioComments]);

  useEffect(() => {
    window.localStorage.setItem(
      storageKeys.customBackground,
      JSON.stringify(customBackground ? { ...customBackground, previewUrl: undefined } : null)
    );
  }, [customBackground]);

  useEffect(() => {
    window.localStorage.setItem(
      storageKeys.customLogo,
      JSON.stringify(customLogo ? { ...customLogo, previewUrl: undefined } : null)
    );
  }, [customLogo]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.showLogo, JSON.stringify(showLogo));
  }, [showLogo]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.logoPlacement, JSON.stringify(logoPlacement));
  }, [logoPlacement]);

  useEffect(() => {
    window.localStorage.setItem(
      storageKeys.overlayAssets,
      JSON.stringify(overlayAssets.map((overlay) => ({ ...overlay, previewUrl: undefined })))
    );
  }, [overlayAssets]);

  useEffect(() => {
    if (activeOverlayId) {
      window.localStorage.setItem(storageKeys.activeOverlayId, JSON.stringify(activeOverlayId));
      return;
    }
    window.localStorage.removeItem(storageKeys.activeOverlayId);
  }, [activeOverlayId]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.styleSettings, JSON.stringify(styleSettings));
  }, [styleSettings]);

  useEffect(() => {
    setStyleHexDraft(styleSettings.accentColor);
  }, [styleSettings.accentColor]);

  function updateStyleSettings(patch: Partial<Omit<StudioStyleSettings, "brandPreset">>) {
    setStyleSettings((current) => ({ ...current, ...patch, brandPreset: "custom" }));
  }

  function applyBrandPreset(preset: (typeof brandPresets)[number]) {
    setStyleSettings((current) => ({
      ...current,
      brandPreset: preset.id,
      accentColor: preset.accentColor,
      cameraFallbackStyle: preset.cameraFallbackStyle,
      fontFamily: preset.fontFamily,
      nameplateStyle: preset.nameplateStyle,
      roundedCorners: preset.roundedCorners,
      textSize: preset.textSize,
      theme: preset.theme
    }));
    setStyleHexDraft(preset.accentColor);
    setStyleColorError("");
  }

  useEffect(() => {
    window.localStorage.setItem(storageKeys.widgetSettings, JSON.stringify(widgetSettings));
  }, [widgetSettings]);

  useEffect(() => {
    const timer = window.setInterval(() => setWidgetNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.soundVolume, JSON.stringify(soundVolume));
  }, [soundVolume]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.customSounds, JSON.stringify(customSounds));
    // Keep the legacy metadata key in sync so older local StudioFlow builds
    // can still discover the first creator-owned sound without deleting it.
    window.localStorage.setItem(storageKeys.customSound, JSON.stringify(customSounds[0] ?? null));
  }, [customSounds]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.backgroundMusicVolume, JSON.stringify(backgroundMusicVolume));
  }, [backgroundMusicVolume]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.backgroundMusicLoop, JSON.stringify(backgroundMusicLoop));
  }, [backgroundMusicLoop]);

  useEffect(() => {
    window.localStorage.setItem(
      storageKeys.backgroundMusic,
      JSON.stringify(backgroundMusic ? { ...backgroundMusic, previewUrl: undefined } : null)
    );
  }, [backgroundMusic]);

  useEffect(() => {
    const clipsForStorage = Object.fromEntries(
      Object.entries(videoClips).map(([kind, clip]) => [kind, clip ? { ...clip, previewUrl: undefined } : null])
    );
    window.localStorage.setItem(storageKeys.videoClips, JSON.stringify(clipsForStorage));
  }, [videoClips]);

  useEffect(() => {
    let cancelled = false;
    async function hydrateVideoClips() {
      const entries = await Promise.all(
        (["intro", "outro"] as const).map(async (kind) => {
          const clip = videoClips[kind];
          if (!clip || clip.previewUrl || clip.serverUrl) return [kind, clip] as const;
          const blob = await loadRecordingBlob(clip.blobKey);
          if (!blob || cancelled) return [kind, clip] as const;
          return [kind, { ...clip, previewUrl: window.URL.createObjectURL(blob) }] as const;
        })
      );
      if (!cancelled) {
        setVideoClips((current) => {
          const next = { ...current };
          let changed = false;
          entries.forEach(([kind, hydrated]) => {
            const currentClip = current[kind];
            if (
              hydrated &&
              currentClip &&
              currentClip.blobKey === hydrated.blobKey &&
              !mediaAssetUrl(currentClip) &&
              mediaAssetUrl(hydrated)
            ) {
              next[kind] = hydrated;
              changed = true;
            }
          });
          return changed ? next : current;
        });
      }
    }
    hydrateVideoClips();
    return () => {
      cancelled = true;
    };
  }, [
    videoClips.intro?.blobKey,
    videoClips.intro?.previewUrl,
    videoClips.intro?.serverUrl,
    videoClips.outro?.blobKey,
    videoClips.outro?.previewUrl,
    videoClips.outro?.serverUrl
  ]);

  useEffect(() => {
    let cancelled = false;
    async function hydrateBackgroundMusic() {
      if (!backgroundMusic) {
        setBackgroundMusicLoading(false);
        return;
      }
      if (backgroundMusic.previewUrl || backgroundMusic.serverUrl) {
        setBackgroundMusicLoading(false);
        return;
      }
      const blob = await loadRecordingBlob(backgroundMusic.blobKey);
      if (cancelled) return;
      if (!blob) {
        setBackgroundMusicLoading(false);
        setBackgroundMusicError("Your saved music file is unavailable. Upload it again to restore playback.");
        return;
      }
      setBackgroundMusic((track) =>
        track ? { ...track, previewUrl: window.URL.createObjectURL(blob) } : track
      );
      setBackgroundMusicLoading(false);
    }
    hydrateBackgroundMusic();
    return () => {
      cancelled = true;
    };
  }, [backgroundMusic?.blobKey]);

  // The maintained media-section bridges update the existing workspace
  // metadata in localStorage after React has mounted. Keep the scene owner in
  // sync so My Scenes resolves assignments made from Video Clips immediately,
  // while retaining the browser-local blob fallback for offline assets.
  useEffect(() => {
    let cancelled = false;
    async function syncStoredVideoClips() {
      const stored = readStoredValue<Record<"intro" | "outro", VideoClipAsset | null>>(storageKeys.videoClips, { intro: null, outro: null });
      const entries = await Promise.all(((["intro", "outro"] as const)).map(async (kind) => {
        const clip = stored?.[kind] ?? null;
        if (!clip || clip.previewUrl || clip.serverUrl) return [kind, clip] as const;
        const blob = await loadRecordingBlob(clip.blobKey);
        return [kind, blob ? { ...clip, previewUrl: window.URL.createObjectURL(blob) } : clip] as const;
      }));
      if (cancelled) return;
      setVideoClips((current) => {
        const next = { ...current };
        entries.forEach(([kind, clip]) => {
          const existing = current[kind];
          if (clip && existing?.blobKey === clip.blobKey && existing.previewUrl && !clip.previewUrl && !clip.serverUrl) {
            next[kind] = { ...clip, previewUrl: existing.previewUrl };
          } else {
            next[kind] = clip;
          }
        });
        return next;
      });
    }
    function synchronizeStoredSceneMedia(event: Event) {
      const source = (event as CustomEvent<{ source?: string }>).detail?.source ?? "";
      if (!source || source === "video-organization") void syncStoredVideoClips();
      if (!source || source === "audio-soundboards") {
        const storedMusic = readStoredValue<MusicTrackAsset | null>(storageKeys.backgroundMusic, null);
        if (storedMusic) setBackgroundMusic((current) => preserveStoredPreview(current, storedMusic) as MusicTrackAsset | null);
      }
    }
    void syncStoredVideoClips();
    window.addEventListener("storage", synchronizeStoredSceneMedia);
    window.addEventListener("studioflow:storage-changed", synchronizeStoredSceneMedia);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", synchronizeStoredSceneMedia);
      window.removeEventListener("studioflow:storage-changed", synchronizeStoredSceneMedia);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function hydrateCustomBackground() {
      if (!customBackground || customBackground.previewUrl) return;
      const blob = await loadRecordingBlob(customBackground.blobKey);
      if (!blob || cancelled) return;
      setCustomBackground((background) =>
        background ? { ...background, previewUrl: window.URL.createObjectURL(blob) } : background
      );
    }
    hydrateCustomBackground();
    return () => {
      cancelled = true;
    };
  }, [customBackground?.blobKey]);

  useEffect(() => {
    let cancelled = false;
    async function hydrateCustomLogo() {
      if (!customLogo || customLogo.previewUrl) return;
      const blob = await loadRecordingBlob(customLogo.blobKey);
      if (!blob || cancelled) return;
      setCustomLogo((logo) => (logo ? { ...logo, previewUrl: window.URL.createObjectURL(blob) } : logo));
    }
    hydrateCustomLogo();
    return () => {
      cancelled = true;
    };
  }, [customLogo?.blobKey]);

  useEffect(() => {
    let cancelled = false;
    async function hydrateOverlays() {
      const hydrated = await Promise.all(
        overlayAssets.map(async (overlay) => {
          if (overlay.previewUrl) return overlay;
          const blob = await loadRecordingBlob(overlay.blobKey);
          if (!blob || cancelled) return overlay;
          return { ...overlay, previewUrl: window.URL.createObjectURL(blob) };
        })
      );
      if (!cancelled) setOverlayAssets(hydrated);
    }
    hydrateOverlays();
    return () => {
      cancelled = true;
    };
  }, [overlayAssets.map((overlay) => overlay.blobKey).join("|")]);

  useEffect(() => {
    const audio = backgroundMusicAudioRef.current;
    if (!audio) return;
    audio.volume = backgroundMusicVolume;
    if (backgroundMusicMonitorGainRef.current) {
      backgroundMusicMonitorGainRef.current.gain.value = backgroundMusicVolume;
    }
    if (programMusicGainRef.current) {
      programMusicGainRef.current.gain.value = backgroundMusicVolume;
    }
  }, [backgroundMusicVolume]);

  useEffect(() => {
    if (scenes.some((scene) => scene.id === activeSceneId)) {
      // Automatic recording cues are transient program moments. Do not write
      // Intro/Outro into the Studio workspace or trigger an autosave while a
      // recording is moving through its opening/closing sequence.
      if (!automaticRecordingCueRef.current) {
        window.localStorage.setItem(storageKeys.activeSceneId, JSON.stringify(activeSceneId));
      }
      const preview = scenePreviewIdRef.current === activeSceneId;
      scenePreviewIdRef.current = null;
      window.dispatchEvent(new CustomEvent("studioflow:scene-changed", { detail: { sceneId: activeSceneId, preview } }));
      return;
    }
    const fallbackSceneId = scenes.find((scene) => scene.kind === "demo")?.id ?? scenes[0]?.id ?? "scene-1";
    setActiveSceneId(fallbackSceneId);
  }, [activeSceneId, scenes]);

  useEffect(() => {
    const applyGuests = (guests: GuestPresence[]) => {
      const activeIds = new Set(guests.map((guest) => guest.id));
      Object.keys(remotePeerConnectionsRef.current).forEach((guestId) => {
        if (!activeIds.has(guestId)) clearRemoteGuest(guestId);
      });
      setGuestPresences(guests);
      setStagedGuestIds((ids) => ids.filter((id) => guests.some((guest) => guest.id === id)));
      setRemoteGuestStreams((streams) => {
        const nextStreams = { ...streams };
        Object.keys(nextStreams).forEach((guestId) => {
          if (!guests.some((guest) => guest.id === guestId)) delete nextStreams[guestId];
        });
        return nextStreams;
      });
    };

    const updateGuests = async () => {
      const localGuests = readRoomGuests(roomId);
      await Promise.allSettled([
        readRemoteRoomGuests(roomId)
          .then((guests) => {
            setRoomBridgeConnected(true);
            applyGuests(mergeGuestLists(localGuests, guests));
          })
          .catch(() => {
            // Server unreachable (local dev without the room server): fall back
            // to the same-browser list only.
            setRoomBridgeConnected(false);
            applyGuests(localGuests);
          }),
        readRoomBridgeStatus(roomId)
          .then((status) => {
            setRoomBridgeConnected(true);
            setRoomBridgeStatus(status);
          })
          .catch(() => undefined)
      ]);
    };

    const channel = new BroadcastChannel(`studioflow-room-${roomId}`);
    channel.onmessage = (event: MessageEvent<RoomSignal>) => {
      if (event.data.type === "guests-updated") void updateGuests();
    };
    let events: EventSource | null = null;
    // Production relays guests/status over the polled HTTP endpoints below.
    if (getRoomServerBaseUrl()) {
      try {
        events = createRoomEventSource(roomId);
        events.addEventListener("guests", (event) => {
          const payload = JSON.parse(event.data) as { guests?: GuestPresence[] };
          setRoomBridgeConnected(true);
          applyGuests(payload.guests ?? []);
        });
        events.addEventListener("status", (event) => {
          setRoomBridgeConnected(true);
          setRoomBridgeStatus(JSON.parse(event.data) as RoomBridgeStatus);
        });
        events.onerror = () => {
          setRoomBridgeConnected(false);
          events?.close();
          events = null;
        };
      } catch {
        events = null;
      }
    }
    let stopped = false;
    let pollTimer: number | null = null;
    const scheduleRoomState = (delay = document.visibilityState === "hidden" ? 60_000 : 10_000) => {
      if (stopped) return;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      pollTimer = window.setTimeout(async () => {
        await updateGuests();
        scheduleRoomState();
      }, delay);
    };
    const handleVisibility = () => scheduleRoomState(document.visibilityState === "hidden" ? 60_000 : 0);
    const handleStorage = () => { void updateGuests(); };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("storage", handleStorage);
    void updateGuests();
    scheduleRoomState();
    return () => {
      stopped = true;
      channel.close();
      events?.close();
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("storage", handleStorage);
    };
  }, [roomId]);

  useEffect(() => {
    const channel = new BroadcastChannel(`studioflow-room-${roomId}`);
    const shouldHandleSignal = createRoomSignalDeduper();

    function getHostPeerConnection(guestId: string) {
      const existingConnection = remotePeerConnectionsRef.current[guestId];
      if (existingConnection && !["closed", "failed", "disconnected"].includes(existingConnection.connectionState)) return existingConnection;
      if (existingConnection) {
        existingConnection.close();
        delete remotePeerConnectionsRef.current[guestId];
      }

      const connection = new RTCPeerConnection(studioRtcConfiguration);
      remotePeerConnectionsRef.current[guestId] = connection;
      setRemoteGuestConnectionStates((states) => ({ ...states, [guestId]: "connecting" }));

      connection.onicecandidate = (event) => {
        if (event.candidate) {
          postRoomSignal(roomId, {
            type: "host-ice-candidate",
            roomId,
            guestId,
            candidate: event.candidate.toJSON()
          });
        }
      };

      connection.ontrack = (event) => {
        // Some browsers and synthetic WebRTC sources deliver valid tracks
        // without populating RTCTrackEvent.streams. Keep one per-guest
        // receiver stream and add every track as it arrives so audio and
        // video remain available to the preview and compositor alike.
        const eventStream = event.streams[0];
        const stream = remoteGuestMediaStreamsRef.current[guestId] ?? eventStream ?? new MediaStream();
        remoteGuestMediaStreamsRef.current[guestId] = stream;
        eventStream?.getTracks().forEach((track) => {
          if (!stream.getTracks().some((existingTrack) => existingTrack.id === track.id)) {
            stream.addTrack(track);
          }
        });
        if (!stream.getTracks().some((track) => track.id === event.track.id)) {
          stream.addTrack(event.track);
        }
        setRemoteGuestStreams((streams) => ({ ...streams, [guestId]: stream }));
      };

      connection.onconnectionstatechange = () => {
        setRemoteGuestConnectionStates((states) => ({ ...states, [guestId]: connection.connectionState }));
        if (["closed", "disconnected", "failed"].includes(connection.connectionState)) {
          delete remoteGuestMediaStreamsRef.current[guestId];
          setRemoteGuestStreams((streams) => {
            const nextStreams = { ...streams };
            delete nextStreams[guestId];
            return nextStreams;
          });
        }
      };

      return connection;
    }

    const handleRoomSignal = async (message: RoomSignal) => {
      if (!shouldHandleSignal(message)) return;
      if (message.type === "guests-updated") return;
      if (message.roomId !== roomId) return;

      try {
        if (message.type === "guest-offer") {
          const connection = getHostPeerConnection(message.guestId);
          await connection.setRemoteDescription(message.description);
          ensureGuestReturnAudioMix(message.guestId, connection);
          const pendingCandidates = pendingHostIceCandidatesRef.current[message.guestId] ?? [];
          delete pendingHostIceCandidatesRef.current[message.guestId];
          for (const candidate of pendingCandidates) {
            await connection.addIceCandidate(candidate);
          }
          const answer = await connection.createAnswer();
          await connection.setLocalDescription(answer);
          if (connection.localDescription) {
            postRoomSignal(roomId, {
              type: "host-answer",
              roomId,
              guestId: message.guestId,
              description: connection.localDescription.toJSON()
            });
          }
          postRoomSignal(roomId, {
            type: "guest-stage-state",
            roomId,
            guestId: message.guestId,
            admitted: stagedGuestIdsRef.current.includes(message.guestId)
          });
        } else if (message.type === "guest-ice-candidate") {
          const connection = remotePeerConnectionsRef.current[message.guestId];
          if (!connection || !connection.remoteDescription) {
            pendingHostIceCandidatesRef.current[message.guestId] = [
              ...(pendingHostIceCandidatesRef.current[message.guestId] ?? []),
              message.candidate
            ];
          } else {
            await connection.addIceCandidate(message.candidate);
          }
        } else if (message.type === "backstage-consent") {
          setGuestBackstageConsent((current) => ({ ...current, [message.guestId]: message.allowed }));
          if (!message.allowed && backstageRecorderRef.current) {
            const guestName =
              guestPresencesRef.current.find((guest) => guest.id === message.guestId)?.displayName ?? "a guest";
            showModeToast(`Backstage recording disabled by ${guestName}`, "info");
          }
        } else if (message.type === "guest-left" || message.type === "guest-removed") {
          setGuestPresences((guests) => guests.filter((guest) => guest.id !== message.guestId));
          clearRemoteGuest(message.guestId);
        }
      } catch {
        setRecordingError("A guest connection could not be completed.");
      }
    };

    channel.onmessage = (event: MessageEvent<RoomSignal>) => {
      void handleRoomSignal(event.data);
    };

    const unsubscribeSignals = subscribeRoomSignalBus(roomId, (signal) => {
      void handleRoomSignal(signal);
    });

    return () => {
      channel.close();
      unsubscribeSignals();
      Object.values(remotePeerConnectionsRef.current).forEach((connection) => connection.close());
      Object.keys(guestReturnAudioMixesRef.current).forEach(clearGuestReturnAudioMix);
      remotePeerConnectionsRef.current = {};
      pendingHostIceCandidatesRef.current = {};
      remoteGuestMediaStreamsRef.current = {};
      setRemoteGuestStreams({});
      setRemoteGuestConnectionStates({});
    };
  }, [roomId]);

  useEffect(() => {
    window.localStorage.setItem(storageKeys.bannerScrollTicker, JSON.stringify(scrollAcrossTicker));
  }, [scrollAcrossTicker]);

  useEffect(() => {
    compositeStateRef.current = {
      activeBanner,
      scrollAcrossTicker,
      preRecordedVideoUrl,
      activeComment,
      activeOverlayUrl: activeOverlay?.previewUrl,
      activeScene,
      customLayout: activeCustomLayout,
      activeVideoClipUrl,
      presentedMediaKind: presentedMedia?.kind,
      presentedMediaUrl: presentedMedia?.url,
      presentedPdfCanvas,
      novaPresentation: activeNovaPresentation,
      novaSlideIndex: activeNovaSlideIndex,
      layoutLabelUntil: layoutLabelVisibleUntil,
      ringTimerDuration: ringTimer.duration,
      ringTimerTheme: ringTimer.theme,
      ringTimerEndsAt: ringTimerEndsAtRef.current,
      showInformativeMessages: generalSettings.showInformativeMessages,
      shiftVideosForOverlays: generalSettings.shiftVideosForOverlays,
      showAudioAvatars: generalSettings.showAudioAvatars,
      cameraEnabled: media.cameraEnabled,
      programMicLevel: media.programMicLevel,
      cameraMirrored,
      visualEffects,
      customBackgroundUrl: customBackground?.previewUrl,
      customBackgroundIsVideo,
      customLogoUrl: customLogo?.previewUrl,
      logoPlacement,
      hostOnStage,
      profile,
      avatarUrl,
      screenStream: media.screenStream,
      extraCameraStream: media.extraCameraStream,
      extraCameraOnStage,
      selectedBackground,
      showLogo,
      styleSettings,
      widgetNow,
      widgetSettings,
      showStartedAt: showStartedAtRef.current,
      stagedGuests: stagedGuestComposites,
      userStream: media.userStream
    };
  }, [activeBanner, activeComment, activeCustomLayout, activeNovaPresentation, activeNovaSlideIndex, activeOverlay?.previewUrl, activeScene, activeVideoClipUrl, avatarUrl, cameraMirrored, customBackground?.previewUrl, customBackgroundIsVideo, customLogo?.previewUrl, extraCameraOnStage, generalSettings.showAudioAvatars, generalSettings.showInformativeMessages, generalSettings.shiftVideosForOverlays, hostOnStage, layoutLabelVisibleUntil, logoPlacement, media.cameraEnabled, media.extraCameraStream, media.programMicLevel, media.screenStream, media.userStream, preRecordedVideoUrl, presentedMedia, presentedPdfCanvas, profile, ringTimer.duration, ringTimer.theme, scrollAcrossTicker, selectedBackground, showLogo, stagedGuestComposites, styleSettings, visualEffects, widgetNow, widgetSettings]);

  // Ring timer lifecycle: the canvas draws its own fade-out after zero, then
  // the timer returns to idle.
  useEffect(() => {
    ringTimerEndsAtRef.current = ringTimer.endsAt;
    if (ringTimer.endsAt === null) return;
    const remaining = ringTimer.endsAt - Date.now();
    if (remaining <= 0) {
      setRingTimer((current) => ({ ...current, endsAt: null }));
      return;
    }
    const timeout = window.setTimeout(() => {
      setRingTimer((current) => (current.endsAt === ringTimer.endsAt ? { ...current, endsAt: null } : current));
      if (sceneRehearsal.active) advanceSceneRehearsal();
    }, remaining + 1600);
    return () => window.clearTimeout(timeout);
  }, [ringTimer, sceneRehearsal.active]);

  function startRingTimer(seconds = ringTimer.duration) {
    setRingTimer({ duration: seconds, theme: ringTimer.theme, endsAt: Date.now() + seconds * 1000 });
  }

  function stopRingTimer() {
    setRingTimer((current) => ({ duration: current.duration, theme: current.theme, endsAt: null }));
  }

  // Paint the DOM ring-timer overlay with the same renderer the program uses.
  useEffect(() => {
    if (ringTimer.endsAt === null) return;
    const canvas = ringTimerDomCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let frame = 0;
    const paint = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      drawRingTimer(context, canvas.width, canvas.height, ringTimer.duration, ringTimer.endsAt, 1, ringTimer.theme);
      frame = window.requestAnimationFrame(paint);
    };
    paint();
    return () => window.cancelAnimationFrame(frame);
  }, [ringTimer]);

  // Countdown tile thumbnail: static golden dial preview at full ring.
  useEffect(() => {
    const canvas = countdownTileCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawRingTimer(context, canvas.width, canvas.height, ringTimer.duration, Date.now() + ringTimer.duration * 1000, 1.9, ringTimer.theme);
  }, [ringTimer.duration, ringTimer.theme, rightTab]);

  useEffect(() => {
    const previewEndsAt = Date.now() + ringTimer.duration * 1000;
    VIDEO_TIMER_THEMES.forEach((theme) => {
      const canvas = timerThemeCanvasRefs.current[theme.id];
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      context.clearRect(0, 0, canvas.width, canvas.height);
      drawRingTimer(context, canvas.width, canvas.height, ringTimer.duration, previewEndsAt, 1.15, theme.id);
    });
  }, [ringTimer.duration, ringTimer.theme, rightTab]);

  useEffect(() => {
    return () => {
      recorderRef.current?.state !== "inactive" && recorderRef.current?.stop();
      streamingRecorderRef.current?.state !== "inactive" && streamingRecorderRef.current?.stop();
      backstageRecorderRef.current?.state !== "inactive" && backstageRecorderRef.current?.stop();
      stopProgramCompositor(true);
    };
  }, []);

  useEffect(() => {
    if (!streamingSessionId) {
      setStreamingHealth(null);
      return;
    }

    let cancelled = false;
    const pollSession = async () => {
      try {
        const bridgeBaseUrl = getRtmpBridgeBaseUrl();
        if (!bridgeBaseUrl) throw new Error("RTMP bridge is not configured for this site.");
        const response = await fetch(`${bridgeBaseUrl}/api/rtmp/sessions/${streamingSessionId}`);
        const payload = (await response.json()) as RtmpSessionStatus;
        if (cancelled || !response.ok) return;
        setStreamingHealth(payload);
        if (payload.status === "error") {
          void reconnectLiveStream(payload.error || "The RTMP bridge reported a stream error.");
        }
      } catch {
        if (!cancelled) {
          void reconnectLiveStream("The RTMP bridge is not responding.");
        }
      }
    };

    void pollSession();
    const interval = window.setInterval(pollSession, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [streamingSessionId]);

  useEffect(() => {
    if (streamingStartedAtRef.current === null || (streamingState !== "streaming" && streamingState !== "reconnecting")) {
      return;
    }
    const interval = window.setInterval(() => setStreamingNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [streamingState, streamingSessionId]);

  // Backstage workflow: green room (nobody on stage) is private and records
  // nothing; the moment someone is on stage the stage recording runs; when
  // the show starts it hands over to the program recorder; when the show ends
  // the stage recording resumes.
  useEffect(() => {
    if (!backstageAllowed) {
      // Consent withheld: backstage recording may not run at all.
      if (backstageRecordingState === "recording") {
        stopBackstageRecording();
      }
      return;
    }
    const stageOccupied = hostOnStage || stagedGuestIds.length > 0;
    if (!stageOccupied) {
      if (backstageRecordingState === "recording") {
        stopBackstageRecording();
      } else if (backstageRecordingState === "idle") {
        backstageManuallyStoppedRef.current = false;
      }
      return;
    }
    // The "backstage is recorded" consent toast belongs to the stage, not the
    // green room: it only appears the first time someone is added to stage.
    if (!backstageNoticeShownRef.current) {
      backstageNoticeShownRef.current = true;
      setBackstageNoticeVisible(true);
      window.setTimeout(() => setBackstageNoticeVisible(false), 7100);
    }
    if (recordingState !== "idle") return;
    if (streamingState !== "idle" && streamingState !== "error") return;
    if (backstageRecordingState !== "idle") return;
    if (backstageManuallyStoppedRef.current) return;
    const showJustEnded = showEndedAtRef.current !== null && Date.now() - showEndedAtRef.current < 12000;
    if (showJustEnded) {
      if (!recordingPreferences.resumeBackstageAfterShow) return;
    } else if (!recordingPreferences.recordBackstageAutomatically) {
      return;
    }
    void startBackstageRecording(showJustEnded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    backstageAllowed,
    backstageRecordingState,
    hostOnStage,
    recordingPreferences.recordBackstageAutomatically,
    recordingPreferences.resumeBackstageAfterShow,
    recordingState,
    stagedGuestIds,
    streamingState
  ]);

  useEffect(() => {
    if (!exitPending) return;
    const programDone = recordingState === "idle" || recordingState === "error";
    const backstageDone = backstageRecordingState === "idle" || backstageRecordingState === "error";
    const streamingDone = streamingState === "idle" || streamingState === "error";
    if (programDone && backstageDone && streamingDone) {
      onFinish();
    }
  }, [backstageRecordingState, exitPending, onFinish, recordingState, streamingState]);

  function addScene(layout: string, afterSceneId?: string) {
    const usedSceneNumbers = new Set(
      scenes
        .map((scene) => /^scene\s+(\d+)$/i.exec(scene.title.trim())?.[1])
        .filter(Boolean)
        .map((value) => Number(value))
    );
    let nextSceneNumber = 1;
    while (usedSceneNumbers.has(nextSceneNumber)) nextSceneNumber += 1;
    const nextScene: StudioScene = {
      id: `scene-${Date.now()}`,
      kind: "demo",
      title: `Scene ${nextSceneNumber}`,
      layout
    };
    setScenes((items) => {
      if (afterSceneId) {
        const targetIndex = items.findIndex((scene) => scene.id === afterSceneId);
        if (targetIndex !== -1) {
          return [...items.slice(0, targetIndex + 1), nextScene, ...items.slice(targetIndex + 1)];
        }
      }
      const outroIndex = items.findIndex((scene) => scene.kind === "outro");
      if (outroIndex === -1) return [...items, nextScene];
      return [...items.slice(0, outroIndex), nextScene, ...items.slice(outroIndex)];
    });
    addScenePanelPair(nextScene.id, nextScene.title, afterSceneId);
    setActiveSceneId(nextScene.id);
    setNewSceneMenuOpen(false);
    setSceneMenuId(null);
    setAddBelowSceneId(null);
  }

  function duplicateScene(scene: StudioScene) {
    const duplicatedScene: StudioScene = {
      ...scene,
      id: `scene-${Date.now()}`,
      title: `${scene.title} copy`
    };
    setScenes((items) => {
      const targetIndex = items.findIndex((item) => item.id === scene.id);
      if (targetIndex === -1) return items;
      return [...items.slice(0, targetIndex + 1), duplicatedScene, ...items.slice(targetIndex + 1)];
    });
    addScenePanelPair(duplicatedScene.id, duplicatedScene.title, scene.id);
    setActiveSceneId(duplicatedScene.id);
    setSceneMenuId(null);
  }

  function deleteScene(scene: StudioScene) {
    if (!window.confirm(`Delete ${scene.title}? This removes the saved scene layout from this Studio but does not delete uploaded media or recordings.`)) return;
    const remainingDemoScenes = scenes.filter((item) => item.kind === "demo" && item.id !== scene.id);
    setScenes((items) => items.filter((item) => item.id !== scene.id));
    setScenePanelItems((items) => items.filter((item) => item.id !== `scene:${scene.id}` && item.id !== sceneMusicPanelId(scene.id)));
    if (activeSceneId === scene.id) {
      setActiveSceneId(remainingDemoScenes[0]?.id ?? "intro");
    }
    setSceneMenuId(null);
    setAddBelowSceneId(null);
  }

  function selectScene(scene: StudioScene) {
    if (scene.kind === "demo") {
      if (recordingState === "recording" && recordingIntroPendingRef.current) {
        // Choosing a live scene is an explicit decision to continue without a
        // delayed Intro that is still being restored after refresh.
        clearRecordingIntroRetry();
      }
      lastLiveSceneIdRef.current = scene.id;
      scenePreviewingIdRef.current = null;
      setActiveSceneId(scene.id);
      return;
    }

    const storedClips = readStoredValue<Record<"intro" | "outro", VideoClipAsset | null>>(storageKeys.videoClips, { intro: null, outro: null });
    const clip = videoClips[scene.kind] ?? storedClips?.[scene.kind] ?? null;
    if (!mediaAssetUrl(clip) && !clip?.blobKey) {
      setVideoClipModal(scene.kind);
      return;
    }
    if (clip && !videoClips[scene.kind]) setVideoClips((current) => ({ ...current, [scene.kind]: clip }));

    // TPI-STUDIOFLOW-037 Addendum D: clicking an already-playing Intro or
    // Outro shortcut stops that preview through the existing scene playback
    // path. It must not simply set the same React state again (which is a
    // no-op and leaves the video running).
    if (activeScene?.id === scene.id && scenePreviewingIdRef.current === scene.id) {
      if (sceneRehearsal.active) {
        stopSceneRehearsal();
        return;
      }
      finishVideoClipPlayback(scene.kind, false);
      return;
    }

    if (activeScene?.kind === "demo") {
      lastLiveSceneIdRef.current = activeScene.id;
    }
    scenePreviewIdRef.current = scene.id;
    scenePreviewingIdRef.current = scene.id;
    setActiveSceneId(scene.id);
  }

  function getAvailableVideoClip(kind: "intro" | "outro") {
    const storedClips = readStoredValue<Record<"intro" | "outro", VideoClipAsset | null>>(
      storageKeys.videoClips,
      { intro: null, outro: null }
    );
    return videoClips[kind] ?? storedClips?.[kind] ?? null;
  }

  function clearRecordingIntroRetry() {
    recordingIntroPendingRef.current = false;
    if (recordingIntroRetryTimerRef.current !== null) {
      window.clearTimeout(recordingIntroRetryTimerRef.current);
      recordingIntroRetryTimerRef.current = null;
    }
  }

  function queueAutomaticRecordingScene(kind: "intro" | "outro") {
    const clip = getAvailableVideoClip(kind);
    const scene = scenes.find((item) => item.kind === kind);
    if (!scene || !clip) return false;
    // A blobKey is only metadata. Automatic production cues must wait until
    // the local IndexedDB blob or the server URL has been hydrated; otherwise
    // recording starts on a scene that has nothing playable and silently
    // falls through to the live camera.
    if (!mediaAssetUrl(clip)) {
      if (!videoClips[kind]) setVideoClips((current) => ({ ...current, [kind]: clip }));
      return false;
    }
    if (!videoClips[kind]) setVideoClips((current) => ({ ...current, [kind]: clip }));
    if (activeScene?.kind === "demo") lastLiveSceneIdRef.current = activeScene.id;
    automaticRecordingCueRef.current = kind;
    scenePreviewIdRef.current = null;
    scenePreviewingIdRef.current = scene.id;
    setActiveSceneId(scene.id);
    return true;
  }

  function finishVideoClipPlayback(_kind?: SceneKind, advanceRehearsal = true) {
    const automaticCue = automaticRecordingCueRef.current;
    const shouldFinalizeRecording = automaticCue === "outro" && endingRecordingWithOutroRef.current;
    automaticRecordingCueRef.current = null;
    const returnScene = scenes.find(
      (scene) => scene.id === lastLiveSceneIdRef.current && scene.kind === "demo"
    ) ?? scenes.find((scene) => scene.kind === "demo");
    if (returnScene) {
      const wasPreview = scenePreviewingIdRef.current !== null;
      scenePreviewingIdRef.current = null;
      // Manual preview stops are marked preview=true so the music bridge does
      // not advance into After Intro. Natural completion and rehearsal
      // completion keep the production transition path (preview=false).
      if (wasPreview) scenePreviewIdRef.current = advanceRehearsal ? null : returnScene.id;
      setActiveSceneId(returnScene.id);
    }
    if (advanceRehearsal && sceneRehearsal.active) advanceSceneRehearsal();
    if (shouldFinalizeRecording && recordingStopTimerRef.current === null) {
      // Let the final Outro frame reach the compositor before MediaRecorder is
      // stopped. The error path uses this same route so a broken clip cannot
      // leave the recording stuck in a stopping state.
      recordingStopTimerRef.current = window.setTimeout(() => {
        recordingStopTimerRef.current = null;
        finalizeProgramRecordingStop();
      }, 100);
    }
  }

  function panelScene(item: ScenePanelItem) {
    const sceneId = item.sceneId || (item.kind === "intro" ? "intro" : item.kind === "outro" ? "outro" : "");
    return scenes.find((scene) => scene.id === sceneId);
  }

  function emitSceneMusicCommand(type: "activate" | "menu", item: ScenePanelItem) {
    window.dispatchEvent(new CustomEvent(`studioflow:scene-music-${type}`, {
      detail: {
        shortcutId: item.sceneId || "after-intro",
        itemId: item.id,
        sceneTitle: scenes.find((scene) => scene.id === item.sceneId)?.title || "Scene"
      }
    }));
  }

  function previewScenePanelItem(item: ScenePanelItem) {
    if (item.kind === "nova-presentation") {
      if (!item.novaPresentationId) {
        showModeToast("This Nova presentation is unavailable", "info");
        return;
      }
      if (!item.novaPresentation) {
        showModeToast("Open this presentation in Nova and use Add to Production again to refresh its preview", "info");
        if (canLeaveLayoutEditor()) onOpenNovaPresentation(item.novaPresentationId);
        return;
      }
      setActiveNovaPresentation(item.novaPresentation);
      setActiveNovaSlideIndex(0);
      setHostOnStage(true);
      return;
    }
    if (activeNovaPresentation) setActiveNovaPresentation(null);
    // TPI-STUDIOFLOW-125 / TPI-STUDIOFLOW-134 addendum: a Teleprompter script
    // shortcut is an actionable production item. It resolves its script by the
    // persisted id, loads it into the existing live presenter teleprompter,
    // cues it back to the start of the script, and leaves it paused so the
    // creator's next action is Play. A script that no longer exists in this
    // Studio cannot be cued and says so instead of failing silently.
    if (item.kind === "teleprompter-script") {
      if (item.teleprompterScriptId && studioScripts.some((script) => script.id === item.teleprompterScriptId)) {
        setPrompterScriptId(item.teleprompterScriptId);
        setPrompterCueToken((token) => token + 1);
        setPrompterOverlayOpen(true);
      } else {
        showModeToast("This teleprompter script is unavailable in the current Studio", "info");
      }
      return;
    }
    if (item.kind === "music") {
      emitSceneMusicCommand("activate", item);
      return;
    }
    if (item.kind === "timer") {
      if (ringTimer.endsAt !== null) {
        if (sceneRehearsal.active) stopSceneRehearsal();
        else stopRingTimer();
        return;
      }
      if (sceneRehearsal.active) stopSceneRehearsal();
      startRingTimer(ringTimer.duration);
      return;
    }
    if (item.kind === "video-clip") {
      window.dispatchEvent(new CustomEvent("studioflow:video-clip-preview", { detail: { slot: item.slot, source: "scene-panel", toggle: true } }));
      return;
    }
    const scene = panelScene(item);
    if (scene) selectScene(scene);
  }

  function toggleScenePanelSkip(item: ScenePanelItem) {
    setScenePanelItems((items) => items.map((candidate) => candidate.id === item.id ? { ...candidate, skipped: !candidate.skipped } : candidate));
    setScenePanelMenuId(null);
  }

  function removeScenePanelItem(item: ScenePanelItem) {
    // Every panel item is removable. This changes only the shortcut manifest;
    // Intro/Outro assignments, uploaded media, and scene configurations remain
    // intact unless the creator explicitly uses a scene-configuration delete.
    if (item.kind === "music") {
      window.dispatchEvent(new CustomEvent("studioflow:scene-music-remove", { detail: { shortcutId: item.sceneId || "after-intro" } }));
    } else if (item.kind === "timer" && ringTimer.endsAt !== null) {
      stopRingTimer();
    } else if (item.kind === "video-clip") {
      window.dispatchEvent(new CustomEvent("studioflow:video-clip-stop", { detail: { slot: item.slot, source: "scene-panel-remove" } }));
    } else if ((item.kind === "intro" || item.kind === "outro") && scenePreviewingIdRef.current === item.sceneId) {
      finishVideoClipPlayback(item.kind, false);
    }
    const musicId = item.kind === "scene" ? sceneMusicPanelId(item.sceneId || "") : null;
    setScenePanelItems((items) => items.filter((candidate) => candidate.id !== item.id && candidate.id !== musicId));
    setScenePanelMenuId(null);
  }

  useEffect(() => {
    const handlePanelRemove = (event: Event) => {
      const detail = (event as CustomEvent<{ itemId?: string }>).detail || {};
      if (!detail.itemId) return;
      const item = scenePanelItems.find((candidate) => candidate.id === detail.itemId);
      if (item) removeScenePanelItem(item);
    };
    window.addEventListener("studioflow:scene-panel-remove", handlePanelRemove as EventListener);
    return () => window.removeEventListener("studioflow:scene-panel-remove", handlePanelRemove as EventListener);
  }, [scenePanelItems, ringTimer.endsAt, activeSceneId]);

  function addScenePanelPair(sceneId: string, title: string, afterSceneId?: string) {
    setScenePanelItems((items) => {
      const pair: ScenePanelItem[] = [
        { id: `scene:${sceneId}`, kind: "scene", title, sceneId },
        { id: sceneMusicPanelId(sceneId), kind: "music", title: "Background Music", sceneId }
      ];
      const pairIds = new Set(pair.map((item) => item.id));
      const without = items.filter((item) => !pairIds.has(item.id));
      let insertAt = without.findIndex((item) => item.kind === "outro");
      if (afterSceneId) {
        const anchorIds = [`scene:${afterSceneId}`, sceneMusicPanelId(afterSceneId)];
        const anchorIndex = without.reduce((last, item, index) => anchorIds.includes(item.id) ? index : last, -1);
        if (anchorIndex >= 0) insertAt = anchorIndex + 1;
      }
      if (insertAt < 0) insertAt = without.length;
      return [...without.slice(0, insertAt), ...pair, ...without.slice(insertAt)];
    });
  }

  function scrollScenePanelWhileDragging(clientY: number) {
    const list = scenePanelListRef.current;
    if (!list) return;
    const bounds = list.getBoundingClientRect();
    const edge = 48;
    const distanceFromTop = clientY - bounds.top;
    const distanceFromBottom = bounds.bottom - clientY;
    let delta = 0;
    if (distanceFromTop >= 0 && distanceFromTop < edge) {
      delta = -Math.max(2, Math.round((edge - distanceFromTop) / 6));
    } else if (distanceFromBottom >= 0 && distanceFromBottom < edge) {
      delta = Math.max(2, Math.round((edge - distanceFromBottom) / 6));
    }
    if (delta !== 0) list.scrollTop += delta;
  }

  // TPI-STUDIOFLOW-037 Addendum C: rows glide between positions while a live
  // insertion gap follows the pointer, so the destination is visible during
  // the drag instead of only after the drop.
  function captureScenePanelRowRects() {
    const list = scenePanelListRef.current;
    if (!list) return;
    const rects = new Map<string, { top: number; left: number }>();
    list.querySelectorAll<HTMLElement>("[data-tpi-scene-panel-item]").forEach((row) => {
      const id = row.getAttribute("data-tpi-scene-panel-item");
      if (!id) return;
      const bounds = row.getBoundingClientRect();
      rects.set(id, { top: bounds.top, left: bounds.left });
    });
    scenePanelFlipRectsRef.current = rects;
  }

  function playScenePanelRowFlip() {
    const rects = scenePanelFlipRectsRef.current;
    const list = scenePanelListRef.current;
    scenePanelFlipRectsRef.current = null;
    if (!rects || !list) return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    list.querySelectorAll<HTMLElement>("[data-tpi-scene-panel-item]").forEach((row) => {
      const id = row.getAttribute("data-tpi-scene-panel-item");
      const before = id ? rects.get(id) : undefined;
      if (!before || typeof row.animate !== "function") return;
      const bounds = row.getBoundingClientRect();
      const dx = before.left - bounds.left;
      const dy = before.top - bounds.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      row.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" });
    });
  }

  function scenePanelSlotIndex(itemId: string, draggingId: string | null): number {
    // Slot space excludes the dragged row. The dragged item's own slot is its
    // position among the remaining rows, so a drag starts with the insertion
    // gap at the item's current spot — never pinned to the list's end.
    let slot = 0;
    for (const item of scenePanelItems) {
      if (item.id === itemId) return slot;
      if (item.id !== draggingId) slot += 1;
    }
    return slot;
  }

  function startScenePanelDrag(itemId: string) {
    scenePanelSuppressClickRef.current = true;
    setScenePanelDraggingId(itemId);
    setScenePanelDropIndex(scenePanelSlotIndex(itemId, itemId));
  }

  function finishScenePanelDrag() {
    setScenePanelDraggingId(null);
    setScenePanelDropIndex(null);
    window.setTimeout(() => {
      scenePanelSuppressClickRef.current = false;
    }, 0);
  }

  function cancelScenePanelDrag() {
    if (!scenePanelDraggingId) return;
    setScenePanelDraggingId(null);
    setScenePanelDropIndex(null);
    scenePanelSuppressClickRef.current = false;
  }

  function updateScenePanelDropPosition(event: ReactDragEvent<HTMLDivElement>) {
    // TPI-STUDIOFLOW-125: a Teleprompter script dragged from the script rail is
    // an external drag, not a reorder of this list. It is accepted while no row
    // reorder is in progress and previewed at the insertion point.
    const externalScriptDrag = !scenePanelDraggingId && event.dataTransfer.types.includes("application/x-studioflow-teleprompter-script");
    if (!scenePanelDraggingId && !externalScriptDrag) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = externalScriptDrag ? "copy" : "move";
    scrollScenePanelWhileDragging(event.clientY);
    const list = scenePanelListRef.current;
    if (!list) return;
    let insertAt = 0;
    list.querySelectorAll<HTMLElement>("[data-tpi-scene-panel-item]").forEach((row) => {
      if (!externalScriptDrag && row.getAttribute("data-tpi-scene-panel-item") === scenePanelDraggingId) return;
      const bounds = row.getBoundingClientRect();
      if (bounds.height > 0 && event.clientY >= bounds.top + bounds.height / 2) insertAt += 1;
    });
    if (externalScriptDrag) {
      const nextDropIndex = Math.max(0, Math.min(scenePanelItems.length, insertAt));
      if (nextDropIndex === scenePanelExternalDropIndex) return;
      setScenePanelExternalDropIndex(nextDropIndex);
      return;
    }
    const nextIndex = Math.max(0, Math.min(scenePanelItems.length - 1, insertAt));
    if (nextIndex === scenePanelDropIndex) return;
    captureScenePanelRowRects();
    setScenePanelDropIndex(nextIndex);
  }

  function dropExternalScenePanelItem(event: ReactDragEvent<HTMLDivElement>) {
    const scriptId = event.dataTransfer.getData("application/x-studioflow-teleprompter-script");
    if (!scriptId) return;
    addTeleprompterScriptPanelItem(scriptId, scenePanelExternalDropIndex ?? undefined);
    setScenePanelExternalDropIndex(null);
  }

  function dropScenePanelItem() {
    if (!scenePanelDraggingId || scenePanelDropIndex === null) {
      finishScenePanelDrag();
      return;
    }
    const draggedId = scenePanelDraggingId;
    const targetSlot = scenePanelDropIndex;
    finishScenePanelDrag();
    setScenePanelItems((items) => {
      const fromIndex = items.findIndex((item) => item.id === draggedId);
      if (fromIndex < 0 || fromIndex === targetSlot) return items;
      const next = [...items];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(Math.max(0, Math.min(next.length, targetSlot)), 0, moved);
      return next;
    });
    captureScenePanelRowRects();
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelScenePanelDrag();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [scenePanelDraggingId]);

  useLayoutEffect(() => {
    playScenePanelRowFlip();
  });

  function renameScenePanelItem(item: ScenePanelItem) {
    if (item.kind === "scene") {
      const scene = scenes.find((candidate) => candidate.id === item.sceneId);
      if (scene) {
        setScenePanelMenuId(null);
        setRenameScene(scene);
      }
      return;
    }
    const title = window.prompt(`Rename ${item.title}`, item.title)?.trim();
    if (!title) return;
    setScenePanelItems((items) => items.map((candidate) => candidate.id === item.id ? { ...candidate, title: title.slice(0, 120) } : candidate));
    setScenePanelMenuId(null);
  }

  function openNovaEdit() {
    if (!canLeaveLayoutEditor()) return;
    onOpenNovaEdit();
    setScenePanelAddOpen(false);
  }

  function addTeleprompterScriptPanelItem(scriptId: string, insertAt?: number) {
    const script = studioScripts.find((candidate) => candidate.id === scriptId);
    if (!script) return;
    const item: ScenePanelItem = {
      id: `teleprompter-script:${script.id}:${Date.now()}`,
      kind: "teleprompter-script",
      title: script.title,
      teleprompterScriptId: script.id
    };
    setScenePanelItems((items) => {
      if (insertAt === undefined) return [...items, item];
      const next = [...items];
      next.splice(Math.max(0, Math.min(next.length, insertAt)), 0, item);
      return next;
    });
    setScenePanelAddOpen(false);
    setScenePanelScriptPickerOpen(false);
  }

  function addProductionItem(kind: "scene" | "timer" | "music" | "video-clip" | "teleprompter-script") {
    if (kind === "scene") {
      addScene("Speaker view");
      setScenePanelAddOpen(false);
      return;
    }
    if (kind === "teleprompter-script") {
      setScenePanelAddOpen(false);
      setScenePanelScriptPickerOpen(true);
      return;
    }
    if (kind === "timer") {
      if (scenePanelItems.some((item) => item.kind === "timer")) return;
      setScenePanelItems((items) => [...items, { id: "timer", kind: "timer", title: "Countdown Timer", opening: true }]);
    } else if (kind === "music") {
      if (scenePanelItems.some((item) => item.kind === "music" && item.sceneId === "after-intro")) return;
      setScenePanelItems((items) => [...items, { id: sceneMusicPanelId("after-intro"), kind: "music", title: "Background Music", sceneId: "after-intro" }]);
    } else {
      const existing = new Set(scenePanelItems.filter((item) => item.kind === "video-clip").map((item) => item.slot));
      const slot = [4, 5, 6, 7, 8, 9].find((candidate) => !existing.has(candidate));
      if (slot === undefined) return;
      setScenePanelItems((items) => [...items, { id: `video-clip:${slot}`, kind: "video-clip", title: "Video Clip", slot }]);
    }
    setScenePanelAddOpen(false);
  }

  function startSceneRehearsal() {
    const opening = scenePanelItems.filter((item) => item.opening && !item.skipped && (item.kind === "intro" || item.kind === "timer"));
    if (!opening.length) return;
    if (sceneRehearsalAdvanceTimerRef.current !== null) {
      window.clearTimeout(sceneRehearsalAdvanceTimerRef.current);
      sceneRehearsalAdvanceTimerRef.current = null;
    }
    sceneRehearsalTokenRef.current += 1;
    setSceneRehearsal({ active: true, index: 0, items: opening });
    previewScenePanelItem(opening[0]);
  }

  function advanceSceneRehearsal() {
    const token = sceneRehearsalTokenRef.current;
    setSceneRehearsal((current) => {
      if (!current.active) return current;
      const nextIndex = current.index + 1;
      const next = current.items[nextIndex];
      if (!next) {
        sceneRehearsalAdvanceTimerRef.current = null;
        const startingScene = scenes.find((scene) => scene.kind === "demo");
        if (startingScene) setActiveSceneId(startingScene.id);
        return { active: false, index: -1, items: [] };
      }
      if (sceneRehearsalAdvanceTimerRef.current !== null) window.clearTimeout(sceneRehearsalAdvanceTimerRef.current);
      sceneRehearsalAdvanceTimerRef.current = window.setTimeout(() => {
        sceneRehearsalAdvanceTimerRef.current = null;
        if (sceneRehearsalTokenRef.current === token) previewScenePanelItem(next);
      }, 0);
      return { ...current, index: nextIndex };
    });
  }

  function stopSceneRehearsal() {
    sceneRehearsalTokenRef.current += 1;
    if (sceneRehearsalAdvanceTimerRef.current !== null) {
      window.clearTimeout(sceneRehearsalAdvanceTimerRef.current);
      sceneRehearsalAdvanceTimerRef.current = null;
    }
    setSceneRehearsal({ active: false, index: -1, items: [] });
    stopRingTimer();
    window.dispatchEvent(new CustomEvent("studioflow:video-clip-stop", { detail: { source: "scene-rehearsal" } }));
    window.dispatchEvent(new CustomEvent("studioflow:scene-music-stop", { detail: { source: "scene-rehearsal" } }));
    if (activeScene && activeScene.kind !== "demo" && scenePreviewingIdRef.current !== null) {
      finishVideoClipPlayback(activeScene.kind, false);
    }
  }

  function addBanner() {
    const text = bannerDraft.trim();
    if (!text) return;
    const banner = { id: `banner-${Date.now()}`, text };
    setBanners((items) => [banner, ...items]);
    setActiveBannerId(banner.id);
    setBannerDraft("");
  }

  function toggleBanner(bannerId: string) {
    setActiveBannerId((current) => (current === bannerId ? null : bannerId));
  }

  function deleteBanner(bannerId: string) {
    setBanners((items) => items.filter((banner) => banner.id !== bannerId));
    setActiveBannerId((current) => (current === bannerId ? null : current));
  }

  function sendPrivateChatMessage() {
    const text = privateChatDraft.trim();
    if (!text) return;
    setPrivateChatMessages((messages) => [
      ...messages,
      {
        id: `chat-${Date.now()}`,
        author: profile.displayName || "Host",
        text,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      }
    ]);
    setPrivateChatDraft("");
  }

  function addStudioComment() {
    const text = commentTextDraft.trim();
    if (!text) return;
    const comment = {
      id: `comment-${Date.now()}`,
      author: commentAuthorDraft.trim() || "Viewer",
      text
    };
    setStudioComments((comments) => [comment, ...comments]);
    setActiveCommentId(comment.id);
    setCommentTextDraft("");
  }

  function toggleStudioComment(commentId: string) {
    setActiveCommentId((current) => (current === commentId ? null : commentId));
  }

  function deleteStudioComment(commentId: string) {
    setStudioComments((comments) => comments.filter((comment) => comment.id !== commentId));
    setActiveCommentId((current) => (current === commentId ? null : current));
  }

  async function syncTpiBroadcastStatus(status: "start" | "stop") {
    if (!tpiMode || !broadcast?.id) return;
    const action = status === "start" ? "start" : "stop";
    try {
      const response = await fetch(`/api/studio/live-broadcasts/${encodeURIComponent(broadcast.id)}/${action}`, {
        method: "POST",
        credentials: "same-origin"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || `Broadcast status update failed (${response.status}).`);
      setLiveInteractionState("connected");
      setLiveInteractionError("");
    } catch (error) {
      setLiveInteractionState("error");
      setLiveInteractionError(error instanceof Error ? error.message : "Broadcast status could not be updated.");
    }
  }

  async function submitLiveComment() {
    const body = liveCommentDraft.trim();
    if (!body || !tpiMode || !broadcast?.id) return;
    try {
      const response = await fetch(`/api/live-broadcasts/${encodeURIComponent(broadcast.id)}/comments`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || `Comment could not be posted (${response.status}).`);
      if (data.comment) {
        const comment = data.comment;
        setLiveComments((current) => [...current.filter((item) => item.id !== comment.id), {
          id: comment.id,
          broadcastId: comment.broadcastId,
          parentId: comment.parentId,
          memberId: comment.memberId,
          author: comment.displayName,
          avatarUrl: comment.avatarUrl,
          text: comment.body,
          status: comment.status,
          starred: Boolean(comment.starred),
          displayed: Boolean(comment.displayed),
          source: comment.source,
          createdAt: comment.createdAt
        }]);
      }
      setLiveCommentDraft("");
    } catch (error) {
      setLiveInteractionState("error");
      setLiveInteractionError(error instanceof Error ? error.message : "Comment could not be posted.");
    }
  }

  async function submitLiveReply(commentId: string) {
    const body = liveReplyDraft.trim();
    if (!body || !tpiMode || !broadcast?.id) return;
    try {
      const response = await fetch(`/api/live-broadcasts/${encodeURIComponent(broadcast.id)}/comments/${encodeURIComponent(commentId)}/reply`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || `Reply could not be posted (${response.status}).`);
      if (data.comment) {
        const comment = data.comment;
        setLiveComments((current) => [...current.filter((item) => item.id !== comment.id), {
          id: comment.id,
          broadcastId: comment.broadcastId,
          parentId: comment.parentId,
          memberId: comment.memberId,
          author: comment.displayName,
          avatarUrl: comment.avatarUrl,
          text: comment.body,
          status: comment.status,
          starred: Boolean(comment.starred),
          displayed: Boolean(comment.displayed),
          source: comment.source,
          createdAt: comment.createdAt
        }]);
      }
      setLiveReplyDraft("");
      setLiveReplyTargetId(null);
    } catch (error) {
      setLiveInteractionState("error");
      setLiveInteractionError(error instanceof Error ? error.message : "Reply could not be posted.");
    }
  }

  async function controlLiveComment(commentId: string, action: "star" | "display" | "hide" | "moderate") {
    if (!tpiMode || !broadcast?.id) return;
    try {
      const response = await fetch(`/api/live-broadcasts/${encodeURIComponent(broadcast.id)}/comments/${encodeURIComponent(commentId)}/${action}`, {
        method: "POST",
        credentials: "same-origin"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || `Comment action failed (${response.status}).`);
      if (data.comment) {
        setLiveComments((current) => current.map((item) => data.comment.id === item.id ? {
          ...item,
          status: data.comment.status,
          starred: Boolean(data.comment.starred),
          displayed: Boolean(data.comment.displayed)
        } : action === "display" ? { ...item, displayed: false } : item));
      }
      if (action === "display") {
        if (automaticLiveCommentTimerRef.current !== null) {
          window.clearTimeout(automaticLiveCommentTimerRef.current);
          automaticLiveCommentTimerRef.current = null;
        }
        setAutomaticLiveCommentId(null);
        setActiveLiveCommentId(commentId);
      }
      if (action === "hide" || action === "moderate") {
        setAutomaticLiveCommentId((current) => current === commentId ? null : current);
        setActiveLiveCommentId((current) => current === commentId ? null : current);
      }
    } catch (error) {
      setLiveInteractionState("error");
      setLiveInteractionError(error instanceof Error ? error.message : "Comment action failed.");
    }
  }

  async function setLiveReaction(reaction: string) {
    if (!tpiMode || !broadcast?.id) return;
    try {
      const response = await fetch(`/api/live-broadcasts/${encodeURIComponent(broadcast.id)}/reactions`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reaction })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || `Reaction failed (${response.status}).`);
      if (data.reactionCounts) setLiveReactionCounts(data.reactionCounts);
    } catch (error) {
      setLiveInteractionState("error");
      setLiveInteractionError(error instanceof Error ? error.message : "Reaction failed.");
    }
  }

  async function saveVideoClip(kind: "intro" | "outro", file: File) {
    const blobKey = `media-video-${kind}`;
    const previewUrl = window.URL.createObjectURL(file);
    const title = kind === "intro" ? "Intro video" : "Outro video";
    await saveRecordingBlob(blobKey, file);
    setVideoClips((clips) => {
      const existingClip = clips[kind];
      if (existingClip?.previewUrl) window.URL.revokeObjectURL(existingClip.previewUrl);
      return {
        ...clips,
        [kind]: {
          blobKey,
          fileName: file.name,
          kind,
          previewUrl,
          size: file.size,
          title,
          uploadedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
        }
      };
    });
    setScenes((items) =>
      items.map((scene) => (scene.kind === kind ? { ...scene, title } : scene))
    );
  }

  async function deleteVideoClip(kind: "intro" | "outro") {
    const clip = videoClips[kind];
    if (!clip || !window.confirm(`Delete the ${kind} video?`)) return;
    try {
      if (clip.previewUrl) window.URL.revokeObjectURL(clip.previewUrl);
      await deleteRecordingBlob(clip.blobKey);
      setVideoClips((clips) => ({ ...clips, [kind]: null }));
      if (activeScene?.kind === kind) finishVideoClipPlayback();
      setRecordingError("");
    } catch {
      setRecordingError(`The ${kind} video could not be deleted.`);
    }
  }

  async function saveBackgroundMusic(file: File) {
    const allowedTypes = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/mp4", "audio/aac", "audio/ogg"];
    const fileName = file.name.toLowerCase();
    const allowedExtension = [".mp3", ".wav", ".m4a", ".aac", ".ogg"].some((extension) => fileName.endsWith(extension));
    const maxFileSize = 80 * 1024 * 1024;
    if (!allowedTypes.includes(file.type) && !allowedExtension) {
      setBackgroundMusicError("Use an MP3, WAV, M4A, AAC, or OGG file for background music.");
      return;
    }
    if (file.size > maxFileSize) {
      setBackgroundMusicError("This music file is over 80 MB. Choose a smaller file.");
      return;
    }

    setBackgroundMusicLoading(true);
    setBackgroundMusicError("");
    try {
      const audioContext = getAudioContext();
      await audioContext.decodeAudioData(await file.arrayBuffer());
      const blobKey = "media-background-music";
      const previewUrl = window.URL.createObjectURL(file);
      await saveRecordingBlob(blobKey, file);
      setBackgroundMusic((currentTrack) => {
        if (currentTrack?.previewUrl) window.URL.revokeObjectURL(currentTrack.previewUrl);
        return {
          blobKey,
          fileName: file.name,
          previewUrl,
          size: file.size,
          title: file.name.replace(/\.[^/.]+$/, ""),
          uploadedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
        };
      });
      setBackgroundMusicPlaying(false);
      setBackgroundMusicLoading(false);
    } catch {
      setBackgroundMusicLoading(false);
      setBackgroundMusicError("This music file could not be decoded by the browser. Choose a playable MP3, WAV, M4A, AAC, or OGG file.");
    }
  }

  async function deleteBackgroundMusic() {
    if (!backgroundMusic || !window.confirm("Delete the uploaded background music?")) return;
    try {
      stopBackgroundMusic();
      if (backgroundMusic.previewUrl) window.URL.revokeObjectURL(backgroundMusic.previewUrl);
      await deleteRecordingBlob(backgroundMusic.blobKey);
      setBackgroundMusic(null);
      setBackgroundMusicPlaying(false);
      setBackgroundMusicLoading(false);
      setBackgroundMusicError("");
    } catch {
      setBackgroundMusicError("The background music could not be deleted.");
    }
  }

  async function validateSoundFile(file: File) {
    const allowedTypes = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/mp4", "audio/aac", "audio/ogg"];
    const fileName = file.name.toLowerCase();
    const allowedExtension = [".mp3", ".wav", ".m4a", ".aac", ".ogg"].some((extension) => fileName.endsWith(extension));
    const maxFileSize = 24 * 1024 * 1024;
    if (!allowedTypes.includes(file.type) && !allowedExtension) {
      setSoundError("Use an MP3, WAV, M4A, AAC, or OGG file for custom sounds.");
      return false;
    }
    if (file.size > maxFileSize) {
      setSoundError("This sound file is over 24 MB. Choose a smaller effect file.");
      return false;
    }

    try {
      const audioContext = getAudioContext();
      await audioContext.decodeAudioData(await file.arrayBuffer());
    } catch {
      setSoundError("The selected file is not a valid browser-compatible audio file.");
      return false;
    }
    return true;
  }

  async function saveCustomSounds(files: File[]) {
    let savedCount = 0;
    for (const file of files) {
      if (!(await validateSoundFile(file))) continue;

      const sound = {
        blobKey: `media-custom-sound-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        fileName: file.name,
        size: file.size,
        title: file.name.replace(/\.[^/.]+$/, ""),
        uploadedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
      };
      await saveRecordingBlob(sound.blobKey, file);
      customSoundBuffersRef.current.delete(sound.blobKey);
      setCustomSounds((sounds) => [...sounds, sound]);
      savedCount += 1;
    }
    if (savedCount > 0) setSoundError("");
  }

  function renameCustomSound(sound: CustomSoundAsset) {
    setRenamingSoundId(sound.blobKey);
    setRenamingSoundTitle(sound.title);
  }

  function saveRenamedCustomSound() {
    const title = renamingSoundTitle.trim();
    if (!renamingSoundId || !title) return;
    setCustomSounds((sounds) => sounds.map((item) => item.blobKey === renamingSoundId ? { ...item, title } : item));
    setRenamingSoundId(null);
    setRenamingSoundTitle("");
  }

  async function deleteCustomSound(sound: CustomSoundAsset) {
    if (!window.confirm(`Delete the uploaded sound “${sound.title}”?`)) return;
    try {
      stopSoundPlayback();
      await deleteRecordingBlob(sound.blobKey);
      customSoundBuffersRef.current.delete(sound.blobKey);
      setCustomSounds((sounds) => sounds.filter((item) => item.blobKey !== sound.blobKey));
      setSoundError("");
    } catch {
      setSoundError("The uploaded sound could not be deleted.");
    }
  }

  async function saveCustomBackground(file: File) {
    const allowedImageTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    const allowedVideoTypes = ["video/mp4", "video/webm"];
    const fileName = file.name.toLowerCase();
    const imageExtension = [".png", ".jpg", ".jpeg", ".webp", ".gif"].some((extension) => fileName.endsWith(extension));
    const videoExtension = [".mp4", ".webm"].some((extension) => fileName.endsWith(extension));
    const isVideo = allowedVideoTypes.includes(file.type) || videoExtension;
    const isImage = allowedImageTypes.includes(file.type) || imageExtension;
    const maxFileSize = isVideo ? 200 * 1024 * 1024 : 24 * 1024 * 1024;
    if (!isImage && !isVideo) {
      setRecordingError("Use a PNG, JPG, WEBP, GIF, MP4, or WEBM background.");
      return;
    }
    if (file.size > maxFileSize) {
      setRecordingError(isVideo ? "This background video is over 200 MB." : "This background image is over 24 MB.");
      return;
    }

    const blobKey = "media-custom-background";
    const previewUrl = window.URL.createObjectURL(file);
    await saveRecordingBlob(blobKey, file);
    setCustomBackground((currentBackground) => {
      if (currentBackground?.previewUrl) window.URL.revokeObjectURL(currentBackground.previewUrl);
      return {
        blobKey,
        fileName: file.name,
        mediaType: isVideo ? "video" : "image",
        previewUrl,
        size: file.size,
        title: file.name.replace(/\.[^/.]+$/, ""),
        uploadedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
      };
    });
    if (!isVideo) {
      customBackgroundImageRef.current = null;
      customBackgroundImageUrlRef.current = null;
    }
    setSelectedBackground("custom-image");
    setRecordingError("");
  }

  async function deleteCustomBackground() {
    if (!customBackground || !window.confirm("Delete the uploaded background?")) return;
    try {
      if (customBackground.previewUrl) window.URL.revokeObjectURL(customBackground.previewUrl);
      await deleteRecordingBlob(customBackground.blobKey);
      customBackgroundImageRef.current = null;
      customBackgroundImageUrlRef.current = null;
      setSelectedBackground((current) => current === "custom-image" ? "default" : current);
      setCustomBackground(null);
      setRecordingError("");
    } catch {
      setRecordingError("The uploaded background could not be deleted.");
    }
  }

  async function saveCustomLogo(file: File) {
    const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
    const fileName = file.name.toLowerCase();
    const allowedExtension = [".png", ".jpg", ".jpeg", ".webp", ".svg"].some((extension) => fileName.endsWith(extension));
    const maxFileSize = 8 * 1024 * 1024;
    if (!allowedTypes.includes(file.type) && !allowedExtension) {
      setRecordingError("Use a PNG, JPG, WEBP, or SVG image for the logo.");
      return;
    }
    if (file.size > maxFileSize) {
      setRecordingError("This logo file is over 8 MB. Choose a smaller image.");
      return;
    }

    const blobKey = "media-custom-logo";
    const previewUrl = window.URL.createObjectURL(file);
    await saveRecordingBlob(blobKey, file);
    setCustomLogo((currentLogo) => {
      if (currentLogo?.previewUrl) window.URL.revokeObjectURL(currentLogo.previewUrl);
      return {
        blobKey,
        fileName: file.name,
        previewUrl,
        size: file.size,
        title: file.name.replace(/\.[^/.]+$/, ""),
        uploadedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
      };
    });
    customLogoImageRef.current = null;
    customLogoImageUrlRef.current = null;
    setShowLogo(true);
    setRecordingError("");
  }

  async function deleteCustomLogo() {
    if (!customLogo || !window.confirm("Delete the uploaded logo?")) return;
    try {
      if (customLogo.previewUrl) window.URL.revokeObjectURL(customLogo.previewUrl);
      await deleteRecordingBlob(customLogo.blobKey);
      customLogoImageRef.current = null;
      customLogoImageUrlRef.current = null;
      setCustomLogo(null);
      setShowLogo(true);
      setRecordingError("");
    } catch {
      setRecordingError("The uploaded logo could not be deleted.");
    }
  }

  async function saveOverlayAsset(file: File) {
    const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    const fileName = file.name.toLowerCase();
    const allowedExtension = [".png", ".jpg", ".jpeg", ".webp", ".gif"].some((extension) => fileName.endsWith(extension));
    const maxFileSize = 32 * 1024 * 1024;
    if (!allowedTypes.includes(file.type) && !allowedExtension) {
      setRecordingError("Use a PNG, JPG, WEBP, or GIF image for overlays.");
      return;
    }
    if (file.size > maxFileSize) {
      setRecordingError("This overlay is over 32 MB. Choose a smaller image.");
      return;
    }

    const id = `overlay-${Date.now()}`;
    const blobKey = `media-${id}`;
    const previewUrl = window.URL.createObjectURL(file);
    await saveRecordingBlob(blobKey, file);
    const overlay = {
      blobKey,
      fileName: file.name,
      id,
      previewUrl,
      size: file.size,
      title: file.name.replace(/\.[^/.]+$/, ""),
      uploadedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
    };
    setOverlayAssets((overlays) => [overlay, ...overlays]);
    setActiveOverlayId(id);
    setRecordingError("");
  }

  function toggleOverlay(overlayId: string) {
    setActiveOverlayId((current) => (current === overlayId ? null : overlayId));
  }

  async function deleteOverlay(overlayId: string) {
    const overlay = overlayAssets.find((item) => item.id === overlayId);
    if (!overlay || !window.confirm(`Delete ${overlay.title}?`)) return;
    setOverlayAssets((overlays) => {
      if (overlay?.previewUrl) window.URL.revokeObjectURL(overlay.previewUrl);
      return overlays.filter((item) => item.id !== overlayId);
    });
    setActiveOverlayId((current) => (current === overlayId ? null : current));
    if (overlay.previewUrl) delete overlayImageRefs.current[overlay.previewUrl];
    try {
      await deleteRecordingBlob(overlay.blobKey);
      setRecordingError("");
    } catch {
      setRecordingError("The overlay was removed from the studio, but its local file could not be deleted.");
    }
  }

  function toggleBackgroundMusic() {
    const audio = backgroundMusicAudioRef.current;
    if (!audio || !backgroundMusicUrl) return;
    audio.volume = backgroundMusicVolume;
    ensureBackgroundMusicSource();
    if (backgroundMusicPlaying) {
      audio.pause();
      setBackgroundMusicPlaying(false);
      return;
    }
    audio.play()
      .then(() => setBackgroundMusicPlaying(true))
      .catch(() => {
        setBackgroundMusicError("The browser could not play this background music file. Try uploading it again.");
        setBackgroundMusicPlaying(false);
      });
  }

  function stopBackgroundMusic() {
    const audio = backgroundMusicAudioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setBackgroundMusicPlaying(false);
  }

  function updateActiveSceneLayout(layout: string) {
    const selectedCustomLayout = availableCustomLayouts.find((item) => customLayoutLabel(item) === layout);
    const targetScene = scenes.find((scene) => scene.id === activeSceneId && scene.kind === "demo")
      ?? scenes.find((scene) => scene.id === lastLiveSceneIdRef.current && scene.kind === "demo")
      ?? scenes.find((scene) => scene.kind === "demo");
    if (!targetScene) return;
    if (targetScene.id !== activeSceneId) setActiveSceneId(targetScene.id);
    setScenes((items) =>
      items.map((scene) =>
        scene.id === targetScene.id && scene.kind === "demo"
          ? {
              ...scene,
              layout,
              customLayout: selectedCustomLayout ? { ...selectedCustomLayout, slots: selectedCustomLayout.slots.map((slot) => ({ ...slot })) } : undefined,
              title: scene.title.startsWith("Demo scene") ? layout : scene.title
            }
          : scene
      )
    );
  }

  function beginLayoutEditor() {
    if (exitPending) {
      window.alert("Wait for the Studio to finish closing before editing a layout.");
      return false;
    }
    const bridge = (window as unknown as {
      __tpiStudioWorkspace?: { beginLayoutEdit?: () => boolean }
    }).__tpiStudioWorkspace;
    if (layoutEditorGuardRef.current) return true;
    if (typeof bridge?.beginLayoutEdit !== "function" || !bridge.beginLayoutEdit()) {
      setLayoutEditorSaveError("The layout editor could not open safely. Wait for any save to finish, then try Edit layout again.");
      return false;
    }
    layoutEditorGuardRef.current = true;
    setLayoutEditorSaveError("");
    return true;
  }

  function openLayoutEditor() {
    const scene = scenes.find((item) => item.id === activeSceneId && item.kind === "demo")
      ?? scenes.find((item) => item.kind === "demo");
    if (!scene || layoutEditorSavingRef.current || !beginLayoutEditor()) return;
    if (scene.id !== activeSceneId) setActiveSceneId(scene.id);
    setLayoutEditorDraft(scene.customLayout ?? createEditablePresetLayout(scene.layout));
    setLayoutEditorOpen(true);
  }

  function openCustomLayoutEditor(customLayout: StudioCustomLayout) {
    if (layoutEditorSavingRef.current || !beginLayoutEditor()) return;
    const targetScene = scenes.find((item) => item.id === activeSceneId && item.kind === "demo")
      ?? scenes.find((item) => item.kind === "demo" && item.customLayout?.id === customLayout.id)
      ?? scenes.find((item) => item.kind === "demo");
    if (!targetScene) return;
    const layoutName = customLayoutLabel(customLayout);
    if (targetScene.id !== activeSceneId) setActiveSceneId(targetScene.id);
    // The pencil beside a custom layout is also a quick select action. Keep
    // the active Scene and the editor draft on the same saved geometry so the
    // creator can make a small adjustment without rebuilding the layout.
    setScenes((items) => items.map((scene) => scene.id === targetScene.id && scene.kind === "demo"
      ? { ...scene, layout: layoutName, customLayout: { ...customLayout, slots: customLayout.slots.map((slot) => ({ ...slot })) } }
      : scene));
    setLayoutEditorSaveError("");
    setLayoutEditorDraft({ ...customLayout, slots: customLayout.slots.map((slot) => ({ ...slot })) });
    setLayoutEditorOpen(true);
  }

  function closeLayoutEditor() {
    if (layoutEditorSavingRef.current) return;
    const bridge = (window as unknown as { __tpiStudioWorkspace?: { cancelLayoutSave?: () => boolean } }).__tpiStudioWorkspace;
    if (layoutEditorGuardRef.current && bridge?.cancelLayoutSave?.() === false) return;
    layoutEditorGuardRef.current = false;
    setLayoutEditorDraft(null);
    setLayoutEditorOpen(false);
    setLayoutEditorSaveError("");
  }

  function resetLayoutEditor() {
    setLayoutEditorDraft(createDefaultCustomLayout());
    setLayoutEditorSaveError("");
  }

  function createEditablePresetLayout(layout?: string): StudioCustomLayout {
    if (layout !== "Cinema layout") return createDefaultCustomLayout();
    return {
      id: "cinema-layout",
      name: "Cinema layout",
      slots: [
        { id: "camera", kind: "camera", label: "Camera", x: 5.7, y: 11.1, width: 88.6, height: 77.8, zIndex: 2 },
        { id: "guest-grid", kind: "guest-grid", label: "Guest grid", x: 77.3, y: 74.5, width: 16.7, height: 15.5, zIndex: 3 },
        { id: "media", kind: "media", label: "Media / screen", x: 5.7, y: 11.1, width: 88.6, height: 77.8, zIndex: 1 }
      ]
    };
  }

  async function saveLayoutEditor(asNew = false) {
    if (!layoutEditorDraft || layoutEditorSavingRef.current) return;
    const name = asNew
      ? window.prompt("Name this custom layout", layoutEditorDraft.name || "Custom layout")?.trim()
      : layoutEditorDraft.name;
    if (asNew && !name) return;
    layoutEditorSavingRef.current = true;
    setLayoutEditorSaving(true);
    setLayoutEditorSaveError("");
    const nextLayout: StudioCustomLayout = {
      ...layoutEditorDraft,
      slots: layoutEditorDraft.slots.map((slot) => ({ ...slot })),
      id: asNew ? `custom-layout-${Date.now()}` : layoutEditorDraft.id,
      name: (name || "Custom layout").slice(0, 80)
    };
    const nextCustomLayouts = [...customLayouts.filter((item) => item.id !== nextLayout.id), nextLayout];
    const nextScenes = scenes.map((scene) => (
      scene.id === activeSceneId && scene.kind === "demo"
        ? { ...scene, layout: `Custom: ${nextLayout.name}`, customLayout: nextLayout }
        : scene
    ));
    const workspaceBridge = (window as unknown as {
      __tpiStudioWorkspace?: {
        saveLayout?: (input: { sceneId: string; scenes: typeof nextScenes; customLayouts: StudioCustomLayout[]; layout: StudioCustomLayout }) => Promise<boolean>;
        lastStatusMessage?: () => { value?: string } | null;
      }
    }).__tpiStudioWorkspace;
    try {
      if (typeof workspaceBridge?.saveLayout !== "function") {
        throw new Error("The Studio save service is unavailable. The draft is still open; try Save again.");
      }
      if (!layoutEditorGuardRef.current && !beginLayoutEditor()) {
        throw new Error("The Studio could not protect this draft. Try Save again or cancel.");
      }
      // The bridge captures the complete save synchronously, before any await or
      // hydration can replace the Scene and catalog with an older snapshot.
      const save = workspaceBridge.saveLayout({ sceneId: activeSceneId, scenes: nextScenes, customLayouts: nextCustomLayouts, layout: nextLayout });
      if (!(await save)) {
        throw new Error(workspaceBridge.lastStatusMessage?.()?.value || "The layout could not be saved. The draft is still open; try Save again.");
      }
      // The bridge publishes the verified state and emits a storage event.
      // Its hydration listeners update the Scenes and custom layout catalog.
      layoutEditorGuardRef.current = false;
      setLayoutEditorDraft(null);
      setLayoutEditorOpen(false);
    } catch (error) {
      setLayoutEditorSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      layoutEditorSavingRef.current = false;
      if (!layoutEditorMountedRef.current && layoutEditorGuardRef.current) {
        const bridge = (window as unknown as { __tpiStudioWorkspace?: { cancelLayoutSave?: () => boolean } }).__tpiStudioWorkspace;
        bridge?.cancelLayoutSave?.();
        layoutEditorGuardRef.current = false;
      }
      if (layoutEditorMountedRef.current) setLayoutEditorSaving(false);
    }
  }

  function editSceneLayout(item: ScenePanelItem) {
    const scene = panelScene(item) ?? scenes.find((candidate) => candidate.kind === "demo");
    if (!scene || scene.kind !== "demo" || layoutEditorSavingRef.current) return;
    setScenePanelMenuId(null);
    if (!beginLayoutEditor()) return;
    selectScene(scene);
    setLayoutEditorDraft(scene.customLayout ?? createEditablePresetLayout(scene.layout));
    setLayoutEditorOpen(true);
  }

  function getAudioContext() {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext();
    }
    return audioContextRef.current;
  }

  // A suspended AudioContext outputs silence, so a capture started before the
  // context is running would record or stream a silent audio track. Wait
  // (bounded) for the context to run first; never block capture indefinitely.
  async function ensureAudioContextRunning() {
    const audioContext = getAudioContext();
    let state: AudioContextState = audioContext.state;
    if (state === "running") return;
    const resumed = audioContext.resume().catch(() => undefined);
    await Promise.race([resumed, new Promise((resolve) => window.setTimeout(resolve, 1200))]);
    state = audioContext.state;
    if (state !== "running") {
      await Promise.race([resumed, new Promise((resolve) => window.setTimeout(resolve, 800))]);
    }
  }

  function ensureBackgroundMusicSource() {
    const audio = backgroundMusicAudioRef.current;
    if (!audio) return null;

    const audioContext = getAudioContext();
    if (audioContext.state === "suspended") {
      audioContext.resume().catch(() => undefined);
    }

    if (!backgroundMusicSourceRef.current) {
      backgroundMusicSourceRef.current = audioContext.createMediaElementSource(audio);
    }

    if (!backgroundMusicMonitorGainRef.current) {
      const monitorGain = audioContext.createGain();
      monitorGain.gain.value = backgroundMusicVolume;
      backgroundMusicSourceRef.current.connect(monitorGain);
      monitorGain.connect(audioContext.destination);
      backgroundMusicMonitorGainRef.current = monitorGain;
    }

    return backgroundMusicSourceRef.current;
  }

  function createProgramAudioMix(audioInputs: Array<{ track: MediaStreamTrack; gain: number }>) {
    const hasBackgroundMusic = Boolean(backgroundMusicUrl && backgroundMusicAudioRef.current);
    const audioContext = getAudioContext();
    if (audioContext.state === "suspended") {
      audioContext.resume().catch(() => undefined);
    }

    const destination = programAudioDestinationRef.current ?? audioContext.createMediaStreamDestination();
    programAudioDestinationRef.current = destination;
    const cleanupNodes: AudioNode[] = [];

    audioInputs.forEach(({ track, gain: inputGain }) => {
      const source = audioContext.createMediaStreamSource(new MediaStream([track]));
      const gain = audioContext.createGain();
      // Host microphone honors the mic volume preference; screen share and
      // staged guest audio stay at their source gain. Backstage guests are
      // intentionally absent from this input list.
      gain.gain.value = inputGain;
      source.connect(gain);
      gain.connect(destination);
      if (media.userStream?.getAudioTracks().includes(track) || track === voiceFx.processedTrack) {
        programMicGainRef.current = gain;
      }
      cleanupNodes.push(source, gain);
    });

    const soundGain = audioContext.createGain();
    soundGain.gain.value = 1;
    soundGain.connect(destination);
    programSoundGainRef.current = soundGain;
    connectSoundPlaybackProgramGain();
    cleanupNodes.push(soundGain);

    if (hasBackgroundMusic) {
      const source = ensureBackgroundMusicSource();
      if (source) {
        const musicGain = audioContext.createGain();
        musicGain.gain.value = backgroundMusicVolume;
        source.connect(musicGain);
        musicGain.connect(destination);
        programMusicGainRef.current = musicGain;
        cleanupNodes.push(musicGain);
      }
    }

    if (compositeStateRef.current.preRecordedVideoUrl && compositePreRecordedVideoRef.current) {
      try {
        if (!preRecordedAudioSourceRef.current) {
          preRecordedAudioSourceRef.current = audioContext.createMediaElementSource(compositePreRecordedVideoRef.current);
        }
        const preRecordedGain = audioContext.createGain();
        preRecordedGain.gain.value = 1;
        preRecordedAudioSourceRef.current.connect(preRecordedGain);
        preRecordedGain.connect(destination);
        cleanupNodes.push(preRecordedGain);
      } catch {
        // A browser that cannot expose the local media element to Web Audio
        // will report the missing audio track at broadcast start.
      }
    }

    const stageClipSource = ensureStageClipAudioSource();
    if (stageClipSource) {
      const stageClipGain = audioContext.createGain();
      stageClipGain.gain.value = 1;
      stageClipSource.connect(stageClipGain);
      stageClipGain.connect(destination);
      cleanupNodes.push(stageClipGain);
    }

    programAudioCleanupRef.current = () => {
      cleanupNodes.forEach((node) => node.disconnect());
      programAudioCleanupRef.current = null;
      programMusicGainRef.current = null;
      programSoundGainRef.current = null;
      disconnectSoundPlaybackProgramGain();
      programMicGainRef.current = null;
    };

    return destination.stream.getAudioTracks();
  }

  function disconnectSoundPlaybackProgramGain() {
    const master = soundPlaybackMasterGainRef.current;
    const programGain = soundPlaybackProgramGainRef.current;
    if (master && programGain) {
      try {
        master.disconnect(programGain);
      } catch {
        // The connection may already have been disconnected during cleanup.
      }
    }
    soundPlaybackProgramGainRef.current = null;
  }

  function connectSoundPlaybackProgramGain() {
    const master = soundPlaybackMasterGainRef.current;
    const programGain = programSoundGainRef.current;
    if (!master || master === programGain || !programGain) return;
    disconnectSoundPlaybackProgramGain();
    master.connect(programGain);
    soundPlaybackProgramGainRef.current = programGain;
  }

  function ensureSoundPlaybackMasterGain() {
    const audioContext = getAudioContext();
    if (!soundPlaybackMasterGainRef.current) {
      const master = audioContext.createGain();
      master.gain.value = soundVolume;
      master.connect(audioContext.destination);
      soundPlaybackMasterGainRef.current = master;
    }
    connectSoundPlaybackProgramGain();
    return soundPlaybackMasterGainRef.current;
  }

  function ensureStageClipAudioSource() {
    const video = stageClipVideoRef.current;
    if (!video || !activeVideoClipUrl) return null;
    if (stageClipAudioElementRef.current === video && stageClipAudioSourceRef.current) {
      return stageClipAudioSourceRef.current;
    }

    stageClipAudioSourceRef.current?.disconnect();
    stageClipMonitorGainRef.current?.disconnect();
    stageClipAudioSourceRef.current = null;
    stageClipMonitorGainRef.current = null;
    try {
      const audioContext = getAudioContext();
      const source = audioContext.createMediaElementSource(video);
      const monitorGain = audioContext.createGain();
      monitorGain.gain.value = 1;
      source.connect(monitorGain);
      monitorGain.connect(audioContext.destination);
      stageClipAudioElementRef.current = video;
      stageClipAudioSourceRef.current = source;
      stageClipMonitorGainRef.current = monitorGain;
      return source;
    } catch {
      // A browser may reject a second media-element source for a reused node.
      // The visible clip remains playable locally; the return path reports no
      // clip audio until a fresh element can be attached.
      stageClipAudioElementRef.current = null;
      return null;
    }
  }

  function createGuestReturnAudioMix(guestId: string, destination: MediaStreamAudioDestinationNode) {
    const audioContext = getAudioContext();
    if (audioContext.state === "suspended") audioContext.resume().catch(() => undefined);
    const cleanupNodes: AudioNode[] = [];
    const addTrack = (track: MediaStreamTrack, gainValue: number) => {
      const source = audioContext.createMediaStreamSource(new MediaStream([track]));
      const gain = audioContext.createGain();
      gain.gain.value = gainValue;
      source.connect(gain);
      gain.connect(destination);
      cleanupNodes.push(source, gain);
    };

    getProgramAudioInputs(guestId).forEach(({ track, gain }) => addTrack(track, gain));

    if (backgroundMusicUrl && backgroundMusicSourceRef.current) {
      const musicGain = audioContext.createGain();
      musicGain.gain.value = backgroundMusicVolume;
      backgroundMusicSourceRef.current.connect(musicGain);
      musicGain.connect(destination);
      cleanupNodes.push(musicGain);
    }

    if (preRecordedAudioSourceRef.current) {
      const preRecordedGain = audioContext.createGain();
      preRecordedGain.gain.value = 1;
      preRecordedAudioSourceRef.current.connect(preRecordedGain);
      preRecordedGain.connect(destination);
      cleanupNodes.push(preRecordedGain);
    }

    const stageClipSource = ensureStageClipAudioSource();
    if (stageClipSource) {
      const stageClipGain = audioContext.createGain();
      stageClipGain.gain.value = 1;
      stageClipSource.connect(stageClipGain);
      stageClipGain.connect(destination);
      cleanupNodes.push(stageClipGain);
    }

    return () => cleanupNodes.forEach((node) => node.disconnect());
  }

  function refreshGuestReturnAudioMixes() {
    Object.entries(guestReturnAudioMixesRef.current).forEach(([guestId, entry]) => {
      entry.cleanup?.();
      entry.cleanup = createGuestReturnAudioMix(guestId, entry.destination);
    });
  }

  function ensureGuestReturnAudioMix(guestId: string, connection: RTCPeerConnection) {
    let entry = guestReturnAudioMixesRef.current[guestId];
    if (!entry) {
      const audioContext = getAudioContext();
      const destination = audioContext.createMediaStreamDestination();
      entry = { destination, cleanup: null, senderAttached: false };
      guestReturnAudioMixesRef.current[guestId] = entry;
    }
    if (!entry.senderAttached) {
      const track = entry.destination.stream.getAudioTracks()[0];
      if (track) {
        connection.addTrack(track, entry.destination.stream);
        entry.senderAttached = true;
      }
    }
    entry.cleanup?.();
    entry.cleanup = createGuestReturnAudioMix(guestId, entry.destination);
  }

  function clearGuestReturnAudioMix(guestId: string) {
    const entry = guestReturnAudioMixesRef.current[guestId];
    if (!entry) return;
    entry.cleanup?.();
    entry.destination.stream.getAudioTracks().forEach((track) => track.stop());
    delete guestReturnAudioMixesRef.current[guestId];
  }

  function getProgramAudioInputs(excludeGuestId?: string) {
    // Voice FX is an optional processing layer. If it has not finished
    // initializing, preserve the live microphone instead of creating a
    // recording with no host-audio track at all.
    const processedHostTracks = voiceFx.settings.enabled && voiceFx.outputReady && voiceFx.processedTrack
      ? [voiceFx.processedTrack]
      : [];
    const hostAudioTracks = processedHostTracks.length > 0
      ? processedHostTracks
      : (media.userStream?.getAudioTracks().filter((track) => track.readyState === "live") ?? []);
    return [
      ...hostAudioTracks.map((track) => ({ track, gain: media.micVolume })),
      ...(media.screenStream?.getAudioTracks().map((track) => ({ track, gain: 1 })) ?? []),
      ...stagedGuestComposites.filter((guest) => guest.id !== excludeGuestId).flatMap((guest) =>
        guest.stream?.getAudioTracks().map((track) => ({ track, gain: 1 })) ?? []
      )
    ];
  }

  useEffect(() => {
    if (activeVideoClipUrl) {
      window.setTimeout(() => {
        ensureStageClipAudioSource();
        refreshGuestReturnAudioMixes();
      }, 0);
    } else {
      stageClipAudioSourceRef.current?.disconnect();
      stageClipMonitorGainRef.current?.disconnect();
      stageClipAudioElementRef.current = null;
      stageClipAudioSourceRef.current = null;
      stageClipMonitorGainRef.current = null;
      refreshGuestReturnAudioMixes();
    }
  }, [activeVideoClipUrl]);

  useEffect(() => {
    refreshGuestReturnAudioMixes();
  }, [backgroundMusicUrl, backgroundMusicVolume, media.screenStream, media.userStream, stagedGuestIds, remoteGuestStreams, preRecordedVideoUrl, voiceFx.processedTrack, voiceFx.outputReady, voiceFx.settings.enabled]);

  useEffect(() => {
    if (soundPlaybackMasterGainRef.current) {
      soundPlaybackMasterGainRef.current.gain.value = soundVolume;
    }
  }, [soundVolume]);

  useEffect(() => () => {
    Object.keys(guestReturnAudioMixesRef.current).forEach(clearGuestReturnAudioMix);
    stageClipAudioSourceRef.current?.disconnect();
    stageClipMonitorGainRef.current?.disconnect();
  }, []);

  function registerSoundSource(source: AudioScheduledSourceNode) {
    soundPlaybackSourcesRef.current.add(source);
    setSoundPlaying(true);
    source.addEventListener("ended", () => {
      soundPlaybackSourcesRef.current.delete(source);
      if (soundPlaybackSourcesRef.current.size === 0) setSoundPlaying(false);
    }, { once: true });
  }

  function stopSoundPlayback() {
    soundPlaybackRequestRef.current += 1;
    soundPlaybackSourcesRef.current.forEach((source) => {
      try {
        source.stop();
      } catch {
        // A source that already ended does not need further cleanup.
      }
    });
    soundPlaybackSourcesRef.current.clear();
    setSoundPlaying(false);
  }

  function playTone(
    audioContext: AudioContext,
    frequency: number,
    startTime: number,
    duration: number,
    options: { gain?: number; type?: OscillatorType } = {}
  ) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = options.type ?? "sine";
    oscillator.frequency.setValueAtTime(frequency, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, options.gain ?? 0.5), startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    oscillator.connect(gain);
    gain.connect(ensureSoundPlaybackMasterGain());
    registerSoundSource(oscillator);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.02);
  }

  function playNoiseBurst(audioContext: AudioContext, startTime: number, duration: number, gainAmount: number) {
    const sampleRate = audioContext.sampleRate;
    const buffer = audioContext.createBuffer(1, Math.ceil(sampleRate * duration), sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < channel.length; index += 1) {
      channel[index] = (Math.random() * 2 - 1) * (1 - index / channel.length);
    }
    const source = audioContext.createBufferSource();
    const gain = audioContext.createGain();
    source.buffer = buffer;
    gain.gain.setValueAtTime(gainAmount, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    source.connect(gain);
    gain.connect(ensureSoundPlaybackMasterGain());
    registerSoundSource(source);
    source.start(startTime);
  }

  async function getCustomSoundBuffer(sound: CustomSoundAsset) {
    const cachedBuffer = customSoundBuffersRef.current.get(sound.blobKey);
    if (cachedBuffer) return cachedBuffer;

    const blob = await loadRecordingBlob(sound.blobKey);
    if (!blob) {
      setSoundError("The uploaded sound data is unavailable.");
      return null;
    }
    const audioContext = getAudioContext();
    const buffer = await audioContext.decodeAudioData(await blob.arrayBuffer());
    customSoundBuffersRef.current.set(sound.blobKey, buffer);
    return buffer;
  }

  async function playCustomSound(sound: CustomSoundAsset, options: { monitor?: boolean } = {}) {
    try {
      stopSoundPlayback();
      const requestId = soundPlaybackRequestRef.current;
      // Keep Stop sound available while a creator file is being decoded so a
      // slow or suspended browser audio context cannot create a second play.
      setSoundPlaying(true);
      const audioContext = getAudioContext();
      await ensureAudioContextRunning();
      const buffer = await getCustomSoundBuffer(sound);
      if (requestId !== soundPlaybackRequestRef.current) return;
      if (!buffer) {
        setSoundPlaying(false);
        setSoundError("The uploaded sound data is unavailable.");
        return;
      }
      const source = audioContext.createBufferSource();
      const gain = audioContext.createGain();
      source.buffer = buffer;
      gain.gain.value = 1;
      source.connect(gain);
      if (options.monitor !== false) gain.connect(ensureSoundPlaybackMasterGain());
      else if (programSoundGainRef.current) gain.connect(programSoundGainRef.current);
      registerSoundSource(source);
      source.addEventListener("ended", () => {
        window.dispatchEvent(new CustomEvent("studioflow:audio-ended", { detail: { category: "sound", blobKey: sound.blobKey } }));
      }, { once: true });
      source.start();
    } catch {
      setSoundPlaying(false);
      setSoundError("The browser could not play this custom sound.");
    }
  }

  async function selectSoundboardMusic(command: SoundboardAudioCommand) {
    if (!command.blobKey) return;
    try {
      const remoteUrl = command.serverUrl;
      const blob = remoteUrl ? null : await loadRecordingBlob(command.blobKey);
      if (!remoteUrl && !blob) throw new Error("The selected music file is unavailable.");
      const previewUrl = remoteUrl || window.URL.createObjectURL(blob!);
      setBackgroundMusic((current) => {
        if (current?.previewUrl && current.previewUrl !== remoteUrl) window.URL.revokeObjectURL(current.previewUrl);
        return {
          id: command.id ?? command.blobKey!,
          blobKey: command.blobKey!,
          fileName: command.fileName ?? command.title ?? "Background music",
          mediaType: command.mediaType ?? (blob?.type || "audio/mpeg"),
          serverAssetId: command.serverAssetId,
          serverUrl: command.serverUrl,
          size: command.size ?? blob?.size ?? 0,
          title: command.title ?? command.fileName?.replace(/\.[^/.]+$/, "") ?? "Background music",
          uploadedAt: new Date().toLocaleString(),
          previewUrl
        };
      });
      setBackgroundMusicError("");
      setBackgroundMusicLoading(false);
      soundboardMusicAutoPlayRef.current = true;
    } catch (error) {
      setBackgroundMusicError(error instanceof Error ? error.message : "The selected music file could not be loaded.");
    }
  }

  useEffect(() => {
    if (!backgroundMusicUrl || !soundboardMusicAutoPlayRef.current) return;
    soundboardMusicAutoPlayRef.current = false;
    const audio = backgroundMusicAudioRef.current;
    if (!audio) return;
    audio.loop = backgroundMusicLoop;
    audio.volume = backgroundMusicVolume;
    if (backgroundMusicMonitorGainRef.current) {
      backgroundMusicMonitorGainRef.current.gain.value = backgroundMusicVolume;
    }
    if (programMusicGainRef.current) {
      programMusicGainRef.current.gain.value = backgroundMusicVolume;
    }
    ensureBackgroundMusicSource();
    audio.play().catch(() => {
      setBackgroundMusicError("Click Smart Play again to start this background music.");
    });
  }, [backgroundMusicUrl, backgroundMusicLoop, backgroundMusicVolume]);

  useEffect(() => {
    const handleAudioCommand = (event: Event) => {
      const command = (event as CustomEvent<SoundboardAudioCommand>).detail;
      if (!command?.category) return;
      if (command.category === "sound" && command.action === "play" && command.blobKey) {
        event.preventDefault();
        void playCustomSound(command as unknown as CustomSoundAsset);
      }
      if (command.category === "sound" && command.action === "stop") {
        event.preventDefault();
        stopSoundPlayback();
        window.dispatchEvent(new CustomEvent("studioflow:audio-ended", { detail: { category: "sound" } }));
      }
      if (command.category === "sound" && command.action === "settings") {
        event.preventDefault();
        if (typeof command.volume === "number") setSoundVolume(Math.max(0, Math.min(1, command.volume)));
      }
      if (command.category === "music" && command.action === "play" && command.blobKey) {
        event.preventDefault();
        if (typeof command.loop === "boolean") setBackgroundMusicLoop(command.loop);
        void selectSoundboardMusic(command);
      }
      if (command.category === "music" && command.action === "settings") {
        event.preventDefault();
        if (typeof command.loop === "boolean") setBackgroundMusicLoop(command.loop);
        if (typeof command.volume === "number") setBackgroundMusicVolume(Math.max(0, Math.min(1, command.volume)));
      }
      if (command.category === "music" && command.action === "stop") {
        event.preventDefault();
        stopBackgroundMusic();
        window.dispatchEvent(new CustomEvent("studioflow:audio-ended", { detail: { category: "music" } }));
      }
    };
    window.addEventListener("studioflow:audio-command", handleAudioCommand);
    return () => window.removeEventListener("studioflow:audio-command", handleAudioCommand);
  }, [backgroundMusicLoop, backgroundMusicVolume, soundVolume]);

  function playSoundEffect(soundId: SoundEffectId) {
    stopSoundPlayback();
    const audioContext = getAudioContext();
    const now = audioContext.currentTime + 0.02;

    if (soundId === "applause") {
      [0, 0.08, 0.16, 0.24, 0.34, 0.46].forEach((offset) => playNoiseBurst(audioContext, now + offset, 0.18, 0.36));
    } else if (soundId === "bounce") {
      playTone(audioContext, 420, now, 0.09, { gain: 0.46, type: "triangle" });
      playTone(audioContext, 640, now + 0.09, 0.12, { gain: 0.42, type: "triangle" });
    } else if (soundId === "heartbeat") {
      playTone(audioContext, 90, now, 0.11, { gain: 0.68, type: "sine" });
      playTone(audioContext, 72, now + 0.18, 0.16, { gain: 0.58, type: "sine" });
    } else if (soundId === "gong") {
      playTone(audioContext, 120, now, 1.2, { gain: 0.62, type: "sine" });
      playTone(audioContext, 181, now + 0.01, 1.05, { gain: 0.22, type: "triangle" });
      playTone(audioContext, 244, now + 0.02, 0.82, { gain: 0.14, type: "sine" });
    } else if (soundId === "drum-roll") {
      Array.from({ length: 10 }).forEach((_, index) => {
        playTone(audioContext, index % 2 === 0 ? 165 : 220, now + index * 0.055, 0.055, { gain: 0.34, type: "square" });
        playNoiseBurst(audioContext, now + index * 0.055, 0.045, 0.14);
      });
    }
  }

  function createRecorder(stream: MediaStream) {
    // VP8 WebM is the broadest reliable MediaRecorder output across the
    // Firefox/Chromium browsers supported by StudioFlow. VP9 can report as
    // supported while producing a file that another browser profile cannot
    // decode, leaving a broken Library thumbnail after refresh.
    const mimeTypes = [
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp9,opus",
      "video/webm",
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4"
    ];
    const supportedMimeType = mimeTypes.find((mimeType) => MediaRecorder.isTypeSupported(mimeType));
    return supportedMimeType ? new MediaRecorder(stream, { mimeType: supportedMimeType }) : new MediaRecorder(stream);
  }

  function getProgramCameraStream(state: StudioCompositeState) {
    return state.hostOnStage && state.cameraEnabled ? state.userStream : null;
  }

  function setCompositeVideoSource(
    videoRef: { current: HTMLVideoElement | null },
    sourceRef: { current: MediaStream | null },
    stream: MediaStream | null
  ) {
    const video = videoRef.current;
    if (!video || sourceRef.current === stream) return;
    sourceRef.current = stream;
    video.srcObject = stream;
    if (stream) {
      video.play().catch(() => undefined);
    }
  }

  function getCompositeGuestVideo(guestId: string) {
    const existingVideo = compositeGuestVideoRefs.current[guestId];
    if (existingVideo) return existingVideo;

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    compositeGuestVideoRefs.current[guestId] = video;
    return video;
  }

  function syncCompositeGuestVideos(guests: Array<GuestPresence & { stream: MediaStream | null }>) {
    const activeIds = new Set(guests.map((guest) => guest.id));
    Object.keys(compositeGuestVideoRefs.current).forEach((guestId) => {
      if (!activeIds.has(guestId)) {
        compositeGuestVideoRefs.current[guestId].pause();
        compositeGuestVideoRefs.current[guestId].srcObject = null;
        delete compositeGuestVideoRefs.current[guestId];
        delete compositeGuestSourceStreamRefs.current[guestId];
      }
    });

    guests.forEach((guest) => {
      const video = getCompositeGuestVideo(guest.id);
      if (compositeGuestSourceStreamRefs.current[guest.id] === guest.stream) return;
      compositeGuestSourceStreamRefs.current[guest.id] = guest.stream;
      video.srcObject = guest.stream;
      if (guest.stream) {
        video.play().catch(() => undefined);
      }
    });
  }

  function setCompositeClipVideoSource(video: HTMLVideoElement, url: string | undefined) {
    if (!url) {
      if (compositeClipSourceUrlRef.current) {
        video.pause();
        video.removeAttribute("src");
        video.load();
        compositeClipSourceUrlRef.current = null;
      }
      return;
    }

    if (compositeClipSourceUrlRef.current === url) return;
    compositeClipSourceUrlRef.current = url;
    video.src = url;
    video.currentTime = 0;
    video.play().catch(() => undefined);
  }

  function setCompositePresentedMediaSource(url: string | undefined, kind: PresentedMedia["kind"] | undefined) {
    const video = compositePresentedVideoRef.current;
    const image = compositePresentedImageRef.current;
    if (!url || !kind) {
      if (video && compositePresentedSourceUrlRef.current) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      if (image) image.removeAttribute("src");
      compositePresentedSourceUrlRef.current = null;
      compositePresentedImageUrlRef.current = null;
      return;
    }

    if (kind === "video") {
      if (!video || compositePresentedSourceUrlRef.current === url) return;
      compositePresentedSourceUrlRef.current = url;
      compositePresentedImageUrlRef.current = null;
      video.src = url;
      video.currentTime = 0;
      video.loop = true;
      video.muted = true;
      video.play().catch(() => undefined);
      return;
    }

    if (kind === "pdf") {
      if (video && compositePresentedSourceUrlRef.current) {
        video.pause();
        video.removeAttribute("src");
        video.load();
        compositePresentedSourceUrlRef.current = null;
      }
      if (image && compositePresentedImageUrlRef.current) {
        image.removeAttribute("src");
        compositePresentedImageUrlRef.current = null;
      }
      return;
    }

    if (!image || compositePresentedImageUrlRef.current === url) return;
    compositePresentedImageUrlRef.current = url;
    compositePresentedSourceUrlRef.current = null;
    image.src = url;
  }

  function setCompositePreRecordedVideoSource(url: string | undefined) {
    const video = compositePreRecordedVideoRef.current;
    if (!video) return;
    if (!url) {
      if (compositePreRecordedSourceUrlRef.current) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      compositePreRecordedSourceUrlRef.current = null;
      return;
    }
    if (compositePreRecordedSourceUrlRef.current === url) return;
    compositePreRecordedSourceUrlRef.current = url;
    video.src = url;
    video.currentTime = 0;
    video.loop = false;
    video.muted = false;
    video.play().catch(() => undefined);
  }

  function setCompositeBackgroundVideoSource(video: HTMLVideoElement, url: string | undefined) {
    if (!url) {
      if (compositeBackgroundSourceUrlRef.current) {
        video.pause();
        video.removeAttribute("src");
        video.load();
        compositeBackgroundSourceUrlRef.current = null;
      }
      return;
    }

    if (compositeBackgroundSourceUrlRef.current === url) return;
    compositeBackgroundSourceUrlRef.current = url;
    video.src = url;
    video.currentTime = 0;
    video.loop = true;
    video.muted = true;
    video.play().catch(() => undefined);
  }

  function drawContainedVideo(
    context: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    canvasWidth: number,
    canvasHeight: number
  ) {
    const videoWidth = video.videoWidth || canvasWidth;
    const videoHeight = video.videoHeight || canvasHeight;
    const scale = Math.min(canvasWidth / videoWidth, canvasHeight / videoHeight);
    const width = videoWidth * scale;
    const height = videoHeight * scale;
    context.drawImage(video, (canvasWidth - width) / 2, (canvasHeight - height) / 2, width, height);
  }

  function drawContainedImage(
    context: CanvasRenderingContext2D,
    image: HTMLImageElement | HTMLCanvasElement,
    canvasWidth: number,
    canvasHeight: number
  ) {
    const imageWidth = image instanceof HTMLCanvasElement ? image.width : image.naturalWidth || canvasWidth;
    const imageHeight = image instanceof HTMLCanvasElement ? image.height : image.naturalHeight || canvasHeight;
    const scale = Math.min(canvasWidth / imageWidth, canvasHeight / imageHeight);
    const width = imageWidth * scale;
    const height = imageHeight * scale;
    context.drawImage(image, (canvasWidth - width) / 2, (canvasHeight - height) / 2, width, height);
  }

  function drawCoveredVideo(
    context: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    canvasWidth: number,
    canvasHeight: number
  ) {
    const videoWidth = video.videoWidth || canvasWidth;
    const videoHeight = video.videoHeight || canvasHeight;
    const scale = Math.max(canvasWidth / videoWidth, canvasHeight / videoHeight);
    const width = videoWidth * scale;
    const height = videoHeight * scale;
    context.drawImage(video, (canvasWidth - width) / 2, (canvasHeight - height) / 2, width, height);
  }

  function drawVideoInRect(
    context: CanvasRenderingContext2D,
    video: ProgramVideoSource,
    x: number,
    y: number,
    width: number,
    height: number,
    fit: "contain" | "cover",
    mirrored = false,
    filter = "none"
  ) {
    const videoWidth = video instanceof HTMLVideoElement ? video.videoWidth || width : video.width || width;
    const videoHeight = video instanceof HTMLVideoElement ? video.videoHeight || height : video.height || height;
    const scale = fit === "contain" ? Math.min(width / videoWidth, height / videoHeight) : Math.max(width / videoWidth, height / videoHeight);
    const drawWidth = videoWidth * scale;
    const drawHeight = videoHeight * scale;
    const drawX = x + (width - drawWidth) / 2;
    const drawY = y + (height - drawHeight) / 2;

    context.save();
    context.filter = filter;
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
    if (mirrored) {
      context.translate(x + width, y);
      context.scale(-1, 1);
      context.drawImage(video, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    } else {
      context.drawImage(video, drawX, drawY, drawWidth, drawHeight);
    }
    context.restore();
  }

  function drawRoundedRect(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number
  ) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
    context.fill();
  }

  function getBroadcastFontFamily(fontFamily: BroadcastFont) {
    switch (fontFamily) {
      case "serif":
        return "Georgia, Times New Roman, serif";
      case "mono":
        return "ui-monospace, SFMono-Regular, Menlo, monospace";
      case "system":
        return "system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
      case "theme":
      default:
        return "Inter, system-ui, sans-serif";
    }
  }

  function getBroadcastTextScale(textSize: BroadcastTextSize) {
    return textSize === "small" ? 0.86 : textSize === "large" ? 1.16 : 1;
  }

  function getBroadcastFont(style: StudioStyleSettings, weight: number, baseSize: number) {
    return `${weight} ${Math.max(12, baseSize * getBroadcastTextScale(style.textSize))}px ${getBroadcastFontFamily(style.fontFamily)}`;
  }

  function getBroadcastGraphicFill(style: StudioStyleSettings) {
    switch (style.theme) {
      case "classic":
        return "#111827";
      case "minimal":
        return "rgba(10, 13, 20, 0.78)";
      case "block":
        return style.accentColor;
      case "bubble":
      default:
        return style.accentColor;
    }
  }

  function getBroadcastRadius(style: StudioStyleSettings, baseRadius: number) {
    if (!style.roundedCorners) return 0;
    if (style.theme === "block") return Math.min(8, baseRadius);
    if (style.theme === "minimal") return Math.min(16, baseRadius);
    return baseRadius;
  }

  function getStyleCssVariables(style: StudioStyleSettings): CSSProperties {
    return {
      "--stage-accent": style.accentColor,
      "--stage-font-family": getBroadcastFontFamily(style.fontFamily),
      "--stage-nameplate-bg": getBroadcastGraphicFill(style),
      "--stage-nameplate-radius": `${getBroadcastRadius(style, style.nameplateStyle === "bar" ? 8 : 999)}px`,
      "--stage-text-scale": getBroadcastTextScale(style.textSize)
    } as CSSProperties;
  }

  function drawAvatarInRect(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    name: string,
    style: StudioStyleSettings,
    avatarUrl?: string | null
  ) {
    context.save();
    const frameRadius = getBroadcastRadius(style, 18);
    context.fillStyle = style.cameraFallbackStyle === "alternate" ? "#202b42" : "#171d2a";
    drawRoundedRect(context, x, y, width, height, frameRadius);
    if (style.cameraFallbackStyle === "alternate") {
      const gradient = context.createLinearGradient(x, y, x + width, y + height);
      gradient.addColorStop(0, style.accentColor);
      gradient.addColorStop(1, "#111827");
      context.globalAlpha = 0.72;
      context.fillStyle = gradient;
      drawRoundedRect(context, x, y, width, height, frameRadius);
      context.globalAlpha = 1;
    }
    const radius = Math.min(92, Math.max(52, Math.min(width, height) * 0.14));
    const avatarImage = getAvatarImage(avatarUrl);
    if (avatarImage?.complete && avatarImage.naturalWidth > 0) {
      const diameter = Math.min(Math.min(width, height) * 0.48, 250);
      const imageScale = Math.max(diameter / avatarImage.naturalWidth, diameter / avatarImage.naturalHeight);
      const imageWidth = avatarImage.naturalWidth * imageScale;
      const imageHeight = avatarImage.naturalHeight * imageScale;
      context.save();
      context.beginPath();
      context.arc(x + width / 2, y + height / 2, diameter / 2, 0, Math.PI * 2);
      context.clip();
      context.drawImage(avatarImage, x + (width - imageWidth) / 2, y + (height - imageHeight) / 2, imageWidth, imageHeight);
      context.restore();
    } else if (style.cameraFallbackStyle === "avatar") {
      context.fillStyle = style.accentColor;
      drawRoundedRect(context, x + width / 2 - radius, y + height / 2 - radius, radius * 2, radius * 2, radius);
    } else {
      context.fillStyle = "rgba(107, 114, 128, 0.78)";
      drawRoundedRect(context, x + width / 2 - radius, y + height / 2 - radius, radius * 2, radius * 2, style.cameraFallbackStyle === "standard" ? radius : 18);
    }
    if (!avatarImage?.complete || avatarImage.naturalWidth === 0) {
      context.fillStyle = "#f6f7fb";
      context.font = getBroadcastFont(style, 800, Math.max(28, radius * 0.54));
      context.textAlign = "center";
      context.fillText(getInitials(name || "Guest"), x + width / 2, y + height / 2 + radius * 0.18);
    }
    context.restore();
  }

  function drawVoiceRing(
    context: CanvasRenderingContext2D,
    rect: { x: number; y: number; width: number; height: number },
    level: number,
    color: string
  ) {
    const clampedLevel = Math.max(0, Math.min(1, level));
    if (clampedLevel <= 0.08) return;
    const pulse = (Math.sin(performance.now() / 120) + 1) / 2;
    const diameter = Math.min(Math.min(rect.width, rect.height) * 0.48, 250);
    const radius = diameter / 2 + 10 + clampedLevel * 12 + pulse * (2 + clampedLevel * 5);
    context.save();
    context.strokeStyle = color;
    context.lineWidth = 3 + clampedLevel * 4;
    context.globalAlpha = 0.6 + clampedLevel * 0.35;
    context.shadowColor = color;
    context.shadowBlur = 12 + clampedLevel * 16;
    context.beginPath();
    context.arc(rect.x + rect.width / 2, rect.y + rect.height / 2, radius, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  function drawBanner(
    context: CanvasRenderingContext2D,
    banner: StudioBanner,
    width: number,
    height: number,
    style: StudioStyleSettings,
    ticker = false
  ) {
    const text = banner.text.slice(0, 120);
    const tickerHeight = Math.max(68, Math.round(height * 0.085));
    const y = ticker ? height - tickerHeight : height - 126;
    const textFont = getBroadcastFont(style, 800, 31);
    context.save();
    context.font = textFont;
    const textWidth = context.measureText(text).width;
    const bannerWidth = ticker
      ? Math.max(540, textWidth + 68)
      : Math.min(width - 108, Math.max(540, text.length * 22 + 96));

    if (ticker) {
      const tickerGap = Math.max(54, Math.round(width * 0.025));
      const cycleDistance = bannerWidth + tickerGap;
      const elapsed = performance.now();
      const offset = (elapsed * 92 / 1000) % cycleDistance;
      const firstX = width - offset - Math.ceil(width / cycleDistance) * cycleDistance;
      const tickerTop = Math.max(0, y);
      const tickerBottom = height;
      context.fillStyle = getBroadcastGraphicFill(style);
      context.fillRect(0, tickerTop, width, Math.max(0, tickerBottom - tickerTop));
      context.beginPath();
      context.rect(0, tickerTop, width, Math.max(0, tickerBottom - tickerTop));
      context.clip();

      for (let x = firstX; x < width; x += cycleDistance) {
        context.fillStyle = style.theme === "classic" ? style.accentColor : "#f6f7fb";
        context.textAlign = "left";
        context.textBaseline = "middle";
        context.fillText(text, x + 34, tickerTop + (tickerBottom - tickerTop) / 2);
      }
      context.restore();
      return;
    }

    const x = 54;
    context.fillStyle = getBroadcastGraphicFill(style);
    drawRoundedRect(context, x, y, bannerWidth, 72, getBroadcastRadius(style, 36));
    context.fillStyle = "#f6f7fb";
    context.font = textFont;
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillText(text, x + 34, y + 37);
    context.restore();
  }

  function drawComment(context: CanvasRenderingContext2D, comment: StudioComment, width: number, height: number, style: StudioStyleSettings) {
    const x = 54;
    const y = height - 232;
    const commentWidth = Math.min(width - 108, 1120);
    context.save();
    context.fillStyle = getBroadcastGraphicFill({ ...style, theme: style.theme === "bubble" ? "classic" : style.theme });
    drawRoundedRect(context, x, y, commentWidth, 112, getBroadcastRadius(style, 16));
    context.fillStyle = style.accentColor;
    context.font = getBroadcastFont(style, 800, 24);
    context.textAlign = "left";
    context.textBaseline = "top";
    context.fillText(comment.author.slice(0, 42), x + 30, y + 22);
    context.fillStyle = "#f6f7fb";
    context.font = getBroadcastFont(style, 700, 30);
    context.fillText(comment.text.slice(0, 92), x + 30, y + 58);
    context.restore();
  }

  function drawNameLabel(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    name: string,
    headline: string | undefined,
    style: StudioStyleSettings
  ) {
    if (!style.showDisplayNames) return;
    const visibleHeadline = style.showHeadlines ? headline : undefined;
    const plateWidth = Math.min(520, Math.max(220, name.length * 17 + 72));
    const plateHeight = visibleHeadline ? 70 * getBroadcastTextScale(style.textSize) : style.nameplateStyle === "minimal" ? 42 : 50;
    const radius = getBroadcastRadius(style, style.nameplateStyle === "bar" ? 8 : style.nameplateStyle === "minimal" ? 21 : 25);
    context.save();
    context.fillStyle = style.nameplateStyle === "minimal" ? "rgba(10, 13, 20, 0.72)" : getBroadcastGraphicFill(style);
    drawRoundedRect(context, x, y, plateWidth, plateHeight, radius);
    context.fillStyle = "#f6f7fb";
    context.textAlign = "left";
    context.font = getBroadcastFont(style, 800, 26);
    context.fillText(name, x + 24, y + 32);
    if (visibleHeadline) {
      context.fillStyle = "#dbe8ff";
      context.font = getBroadcastFont(style, 600, 17);
      context.fillText(visibleHeadline.slice(0, 58), x + 24, y + 56);
    }
    context.restore();
  }

  function getProgramParticipantRects(count: number, width: number, height: number, layout: StageLayoutKey, customLayout?: StudioCustomLayout) {
    if (customLayout?.slots.length) {
      const camera = customLayoutSlot(customLayout, "camera") ?? customLayout.slots[0];
      const guestGrid = customLayoutSlot(customLayout, "guest-grid") ?? camera;
      const toPixels = (slot: StudioLayoutSlot) => ({
        x: width * slot.x / 100,
        y: height * slot.y / 100,
        width: width * slot.width / 100,
        height: height * slot.height / 100
      });
      const cameraRect = camera ? toPixels(camera) : { x: 0, y: 0, width, height };
      const guestRect = guestGrid ? toPixels(guestGrid) : cameraRect;
      if (count <= 1) return [cameraRect];
      const guestCount = count - 1;
      const columns = guestCount <= 2 ? guestCount : Math.ceil(Math.sqrt(guestCount));
      const rows = Math.ceil(guestCount / columns);
      const gap = Math.min(16, guestRect.width * 0.02);
      const tileWidth = (guestRect.width - gap * (columns - 1)) / columns;
      const tileHeight = (guestRect.height - gap * (rows - 1)) / rows;
      return [cameraRect, ...Array.from({ length: guestCount }, (_, index) => ({
        x: guestRect.x + (index % columns) * (tileWidth + gap),
        y: guestRect.y + Math.floor(index / columns) * (tileHeight + gap),
        width: tileWidth,
        height: tileHeight
      }))];
    }
    // StreamYard parity: landscape split/grid frames are 16:9 tiles,
    // letterboxed and centered with the background visible around them.
    // Portrait canvases stack full-width frames edge to edge instead.
    const portrait = height > width;
    const margin = count <= 1 ? 0 : portrait ? 0 : 24;
    const gap = 24;
    const stageWidth = width - margin * 2;
    const stageHeight = height - margin * 2;

    if (count <= 1) return [{ x: 0, y: 0, width, height }];

    if (layout === "speaker" || layout === "screen" || layout === "pip") {
      const thumbnailWidth = Math.min(360, width * 0.22);
      const thumbnailHeight = thumbnailWidth * 9 / 16;
      const thumbnailGap = 18;
      const thumbnailBottom = 64;
      return [
        { x: 0, y: 0, width, height },
        ...Array.from({ length: count - 1 }, (_, index) => ({
          x: width - 64 - thumbnailWidth - index * (thumbnailWidth + thumbnailGap),
          y: height - thumbnailBottom - thumbnailHeight,
          width: thumbnailWidth,
          height: thumbnailHeight
        }))
      ];
    }

    if (layout === "spotlight") {
      const sideWidth = Math.min(360, width * 0.22);
      const primaryWidth = width - margin * 2 - sideWidth - gap;
      const sideHeight = Math.min((stageHeight - gap * Math.max(0, count - 2)) / Math.max(1, count - 1), 260);
      return [
        { x: margin + sideWidth + gap, y: margin, width: primaryWidth, height: stageHeight },
        ...Array.from({ length: count - 1 }, (_, index) => ({
          x: margin,
          y: margin + index * (sideHeight + gap),
          width: sideWidth,
          height: sideHeight
        }))
      ];
    }

    if (layout === "news") {
      const leftWidth = Math.min(620, stageWidth * 0.36);
      const remaining = count - 1;
      const rightHeight = (stageHeight - gap * Math.max(0, remaining - 1)) / Math.max(1, remaining);
      return [
        { x: margin, y: margin, width: leftWidth, height: stageHeight },
        ...Array.from({ length: remaining }, (_, index) => ({
          x: margin + leftWidth + gap,
          y: margin + index * (rightHeight + gap),
          width: stageWidth - leftWidth - gap,
          height: rightHeight
        }))
      ];
    }

    if (layout === "cinema") {
      const cinemaMarginX = 110;
      const cinemaMarginY = 120;
      const thumbnailWidth = Math.min(320, width * 0.2);
      const thumbnailHeight = thumbnailWidth * 9 / 16;
      return [
        { x: cinemaMarginX, y: cinemaMarginY, width: width - cinemaMarginX * 2, height: height - cinemaMarginY * 2 },
        ...Array.from({ length: count - 1 }, (_, index) => ({
          x: width - cinemaMarginX - thumbnailWidth - index * (thumbnailWidth + 18),
          y: height - cinemaMarginY - thumbnailHeight,
          width: thumbnailWidth,
          height: thumbnailHeight
        }))
      ];
    }

    const columns = portrait ? 1 : layout === "split" ? count : count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / columns);

    if (portrait) {
      // Portrait canvases stack full-width frames edge to edge.
      const slotHeight = (stageHeight - gap * (rows - 1)) / rows;
      return Array.from({ length: count }, (_, index) => ({
        x: 0,
        y: Math.floor(index / columns) * (slotHeight + gap),
        width,
        height: slotHeight
      }));
    }

    // 16:9 tiles: sized to fill the width, shrinking only if the stacked
    // rows would overflow the canvas height. The whole block is centered so
    // the background shows around the frames (StreamYard's look).
    const tileWidth = Math.min(
      (stageWidth - gap * (columns - 1)) / columns,
      ((stageHeight - gap * (rows - 1)) / rows) * (16 / 9)
    );
    const tileHeight = tileWidth * (9 / 16);
    const offsetX = (width - (tileWidth * columns + gap * (columns - 1))) / 2;
    const offsetY = (height - (tileHeight * rows + gap * (rows - 1))) / 2;
    return Array.from({ length: count }, (_, index) => ({
      x: offsetX + (index % columns) * (tileWidth + gap),
      y: offsetY + Math.floor(index / columns) * (tileHeight + gap),
      width: tileWidth,
      height: tileHeight
    }));
  }

  function drawParticipantTile(
    context: CanvasRenderingContext2D,
    participant: {
      cameraEnabled: boolean;
      hasFrame: boolean;
      headline?: string;
      mirrored?: boolean;
      name: string;
      style: StudioStyleSettings;
      showAudioAvatar: boolean;
      avatarUrl?: string | null;
      audioLevel?: number;
      video: ProgramVideoSource | null;
    },
    rect: { x: number; y: number; width: number; height: number }
  ) {
    context.save();
    context.fillStyle = "#171d2a";
    drawRoundedRect(context, rect.x, rect.y, rect.width, rect.height, getBroadcastRadius(participant.style, 18));
    context.clip();
    if (participant.cameraEnabled && participant.hasFrame && participant.video) {
      drawVideoInRect(context, participant.video, rect.x, rect.y, rect.width, rect.height, "cover", participant.mirrored, visualEffectsFilter(compositeStateRef.current.visualEffects));
    } else if (participant.showAudioAvatar) {
      drawAvatarInRect(context, rect.x, rect.y, rect.width, rect.height, participant.name, participant.style, participant.avatarUrl);
    } else {
      context.fillStyle = "#171d2a";
      context.fillRect(rect.x, rect.y, rect.width, rect.height);
    }
    context.restore();
    if (!participant.cameraEnabled && participant.showAudioAvatar) {
      drawVoiceRing(context, rect, participant.audioLevel ?? 0, participant.style.accentColor);
    }
    drawNameLabel(
      context,
      rect.x + 22,
      rect.y + rect.height - (participant.headline && participant.style.showHeadlines ? 88 : 68),
      participant.name,
      participant.headline,
      participant.style
    );
  }

  function drawParticipantGrid(
    context: CanvasRenderingContext2D,
    participants: Array<{
      cameraEnabled: boolean;
      hasFrame: boolean;
      headline?: string;
      mirrored?: boolean;
      name: string;
      style: StudioStyleSettings;
      showAudioAvatar: boolean;
      avatarUrl?: string | null;
      audioLevel?: number;
      video: ProgramVideoSource | null;
    }>,
    width: number,
    height: number,
    layout: StageLayoutKey
  ) {
    const rects = getProgramParticipantRects(participants.length, width, height, layout, compositeStateRef.current.customLayout);
    participants.forEach((participant, index) => {
      const rect = rects[index];
      if (rect) drawParticipantTile(context, participant, rect);
    });
  }

  function getCustomBackgroundImage(url: string | undefined) {
    if (!url) return null;
    if (customBackgroundImageRef.current && customBackgroundImageUrlRef.current === url) {
      return customBackgroundImageRef.current;
    }
    const image = new window.Image();
    image.src = url;
    customBackgroundImageRef.current = image;
    customBackgroundImageUrlRef.current = url;
    return image;
  }

  function getAvatarImage(url: string | null | undefined) {
    if (!url) return null;
    if (avatarImageRef.current && avatarImageUrlRef.current === url) return avatarImageRef.current;
    const image = new window.Image();
    image.src = url;
    avatarImageRef.current = image;
    avatarImageUrlRef.current = url;
    return image;
  }

  function getCustomLogoImage(url: string | undefined) {
    if (!url) return null;
    if (customLogoImageRef.current && customLogoImageUrlRef.current === url) {
      return customLogoImageRef.current;
    }
    const image = new window.Image();
    image.src = url;
    customLogoImageRef.current = image;
    customLogoImageUrlRef.current = url;
    return image;
  }

  function drawStudioLogo(
    context: CanvasRenderingContext2D,
    width: number,
    placement: LogoPlacement,
    customLogoUrl?: string
  ) {
    const anchorRight = placement === "top-right";
    const x = anchorRight ? width - 48 : 48;
    const y = 58;
    const logoImage = getCustomLogoImage(customLogoUrl);
    if (logoImage?.complete && logoImage.naturalWidth > 0) {
      const maxWidth = 180;
      const maxHeight = 82;
      const scale = Math.min(maxWidth / logoImage.naturalWidth, maxHeight / logoImage.naturalHeight);
      const drawWidth = logoImage.naturalWidth * scale;
      const drawHeight = logoImage.naturalHeight * scale;
      context.drawImage(logoImage, anchorRight ? x - drawWidth : x, y - drawHeight / 2, drawWidth, drawHeight);
      return;
    }

    // Default logo: the bundled, edge-cleaned SF icon (replaces the old SF text).
    const defaultLogo = getBackgroundAssetImage(sfIconLogo);
    if (defaultLogo) {
      const scale = Math.min(150 / defaultLogo.naturalWidth, 74 / defaultLogo.naturalHeight);
      const drawWidth = defaultLogo.naturalWidth * scale;
      const drawHeight = defaultLogo.naturalHeight * scale;
      context.drawImage(defaultLogo, anchorRight ? x - drawWidth : x, y - drawHeight / 2, drawWidth, drawHeight);
    }
  }

  function getOverlayImage(url: string | undefined) {
    if (!url) return null;
    const existing = overlayImageRefs.current[url];
    if (existing) return existing;
    const image = new window.Image();
    image.src = url;
    overlayImageRefs.current[url] = image;
    return image;
  }

  function drawOverlayImage(context: CanvasRenderingContext2D, width: number, height: number, overlayUrl?: string) {
    const image = getOverlayImage(overlayUrl);
    if (!image?.complete || image.naturalWidth === 0) return;
    const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  }

  function drawWidgets(context: CanvasRenderingContext2D, width: number, height: number, state: StudioCompositeState) {
    const rows = getWidgetRows(state.widgetSettings, state.widgetNow, state.showStartedAt);
    if (rows.length === 0) return;

    const paddingX = 28;
    const rowHeight = 48;
    const panelWidth = 330;
    const panelHeight = rows.length * rowHeight + 26;
    const margin = 42;
    const x = state.widgetSettings.placement.endsWith("right") ? width - margin - panelWidth : margin;
    const y = state.widgetSettings.placement.startsWith("bottom") ? height - margin - panelHeight : margin + 74;
    context.save();
    context.fillStyle = "rgba(10, 13, 20, 0.78)";
    drawRoundedRect(context, x, y, panelWidth, panelHeight, 18);
    context.strokeStyle = "rgba(219, 232, 255, 0.16)";
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, panelWidth - 2, panelHeight - 2);
    rows.forEach((row, index) => {
      const rowY = y + 18 + index * rowHeight;
      context.fillStyle = state.styleSettings.accentColor;
      context.font = getBroadcastFont(state.styleSettings, 800, 18);
      context.textAlign = "left";
      context.fillText(row.label, x + paddingX, rowY + 17);
      context.fillStyle = "#f6f7fb";
      context.font = getBroadcastFont(state.styleSettings, 900, 31);
      context.textAlign = "right";
      context.fillText(row.value, x + panelWidth - paddingX, rowY + 26);
    });
    context.restore();
  }

  function drawCanvasBackground(
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
    backgroundId: string,
    customBackgroundUrl?: string,
    customBackgroundVideo?: HTMLVideoElement | null
  ) {
    if (backgroundId === "custom-image") {
      if (customBackgroundVideo && customBackgroundVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        context.fillStyle = "#0b0c10";
        context.fillRect(0, 0, width, height);
        drawCoveredVideo(context, customBackgroundVideo, width, height);
        return;
      }
      const image = getCustomBackgroundImage(customBackgroundUrl);
      if (image?.complete && image.naturalWidth > 0) {
        const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
        const drawWidth = image.naturalWidth * scale;
        const drawHeight = image.naturalHeight * scale;
        context.fillStyle = "#0b0c10";
        context.fillRect(0, 0, width, height);
        context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
        return;
      }
    }

    const backgroundAsset = backgroundAssets.find((asset) => asset.id === backgroundId);
    if (backgroundAsset?.image) {
      const assetImage = getBackgroundAssetImage(backgroundAsset.image);
      if (assetImage) {
        const scale = Math.max(width / assetImage.naturalWidth, height / assetImage.naturalHeight);
        const drawWidth = assetImage.naturalWidth * scale;
        const drawHeight = assetImage.naturalHeight * scale;
        context.fillStyle = "#0b0c10";
        context.fillRect(0, 0, width, height);
        context.drawImage(assetImage, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
        return;
      }
    }

    if (backgroundId === "blue-waves") {
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, "#1c56ff");
      gradient.addColorStop(0.52, "#79d7ff");
      gradient.addColorStop(1, "#07122f");
      context.fillStyle = gradient;
    } else if (backgroundId === "black-mountains") {
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, "#08090d");
      gradient.addColorStop(0.55, "#161b25");
      gradient.addColorStop(1, "#010205");
      context.fillStyle = gradient;
    } else if (backgroundId === "purple-waves") {
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, "#4f38d9");
      gradient.addColorStop(0.55, "#f05bd8");
      gradient.addColorStop(1, "#e8d6ff");
      context.fillStyle = gradient;
    } else if (backgroundId === "cyan-sky") {
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, "#4ad7ef");
      gradient.addColorStop(1, "#91ffe0");
      context.fillStyle = gradient;
    } else if (backgroundId === "cyan-waves") {
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, "#0a6df2");
      gradient.addColorStop(0.5, "#46f0ff");
      gradient.addColorStop(1, "#76ffc9");
      context.fillStyle = gradient;
    } else if (backgroundId === "blue-pink-gradient") {
      const gradient = context.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, "#235cff");
      gradient.addColorStop(1, "#ff4ea3");
      context.fillStyle = gradient;
    } else if (backgroundId === "cyan-gradient") {
      const gradient = context.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, "#44f0f1");
      gradient.addColorStop(1, "#7cffb5");
      context.fillStyle = gradient;
    } else {
      context.fillStyle = "#0b0c10";
    }
    context.fillRect(0, 0, width, height);
  }

  function drawRingTimer(
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
    durationSeconds: number,
    endsAt: number | null,
    dialScale = 1,
    theme: VideoTimerTheme = "classic"
  ) {
    if (endsAt === null) return;
    if (theme !== "classic") {
      drawVideoTimerTheme(context, width, height, theme, durationSeconds, endsAt, dialScale);
      return;
    }
    const remaining = Math.max(0, (endsAt - Date.now()) / 1000);
    const progress = durationSeconds > 0 ? Math.min(1, Math.max(0, remaining / durationSeconds)) : 0;
    const fadeStart = 1.6;
    if (remaining <= 0 && Date.now() - endsAt > fadeStart * 1000) return;
    const fadeAlpha = remaining <= 0 ? Math.max(0, 1 - (Date.now() - endsAt) / (fadeStart * 1000)) : 1;
    const seconds = Math.ceil(remaining);

    const size = Math.round(Math.min(width, height) * 0.24 * dialScale);
    const cx = Math.round(width / 2);
    const cy = Math.round(height / 2);
    context.save();
    context.globalAlpha = fadeAlpha;
    context.translate(cx, cy);

    // Soft golden backdrop glow behind the whole dial.
    const glow = context.createRadialGradient(0, 0, size * 0.1, 0, 0, size * 0.72);
    glow.addColorStop(0, "rgba(255, 178, 64, 0.30)");
    glow.addColorStop(0.55, "rgba(255, 158, 27, 0.12)");
    glow.addColorStop(1, "rgba(255, 158, 27, 0)");
    context.fillStyle = glow;
    context.beginPath();
    context.arc(0, 0, size * 0.72, 0, Math.PI * 2);
    context.fill();

    // Tick dashes around the dial, golden when lit inside the remaining arc.
    const tickCount = 60;
    const litEndAngle = -Math.PI / 2 + Math.PI * 2 * progress;
    for (let index = 0; index < tickCount; index += 1) {
      const angle = -Math.PI / 2 + Math.PI * 2 * (index / tickCount);
      const inner = size * 0.66;
      const outer = size * 0.76;
      context.save();
      context.rotate(angle);
      context.fillStyle = angle <= litEndAngle ? "#ffc45d" : "rgba(140, 96, 26, 0.35)";
      context.fillRect(-size * 0.014, -outer, size * 0.028, outer - inner);
      context.restore();
    }

    // Progress arc along the outside of the ticks.
    context.strokeStyle = "#ffb23f";
    context.lineWidth = Math.max(3, size * 0.035);
    context.lineCap = "round";
    context.shadowColor = "rgba(255, 178, 63, 0.85)";
    context.shadowBlur = size * 0.09;
    context.beginPath();
    context.arc(0, 0, size * 0.83, -Math.PI / 2, litEndAngle);
    context.stroke();
    context.shadowBlur = 0;

    // Dark inner dial.
    context.fillStyle = "rgba(6, 6, 8, 0.92)";
    context.beginPath();
    context.arc(0, 0, size * 0.6, 0, Math.PI * 2);
    context.fill();

    // Seven-segment style remaining-seconds readout.
    drawSevenSegmentDigits(context, String(Math.max(0, Math.min(99, seconds))), size);
    context.restore();
  }

  function drawScreenGuestRow(
    context: CanvasRenderingContext2D,
    participants: Array<{
      cameraEnabled: boolean;
      hasFrame: boolean;
      headline?: string;
      mirrored?: boolean;
      name: string;
      style: StudioStyleSettings;
      showAudioAvatar: boolean;
      video: ProgramVideoSource | null;
    }>,
    width: number,
    height: number
  ) {
    const visibleParticipants = participants.slice(0, 4);
    if (visibleParticipants.length === 0) return;

    const gap = 18;
    const tileWidth = 260;
    const tileHeight = 146;
    const startX = width - 42 - tileWidth;
    const startY = height - 42 - visibleParticipants.length * tileHeight - (visibleParticipants.length - 1) * gap;
    visibleParticipants.forEach((participant, index) => {
      drawParticipantTile(context, participant, {
        x: startX,
        y: startY + index * (tileHeight + gap),
        width: tileWidth,
        height: tileHeight
      });
    });
  }

  function drawLayoutSlot(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    muted = false
  ) {
    context.save();
    context.fillStyle = muted ? "rgba(31, 38, 54, 0.48)" : "rgba(86, 96, 117, 0.42)";
    drawRoundedRect(context, x, y, width, height, 18);
    context.strokeStyle = muted ? "rgba(148, 163, 184, 0.24)" : "rgba(148, 163, 184, 0.52)";
    context.lineWidth = 4;
    context.strokeRect(x + 2, y + 2, width - 4, height - 4);
    context.fillStyle = muted ? "rgba(219, 232, 255, 0.46)" : "#dbe8ff";
    context.font = "700 26px Inter, system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText(label, x + width / 2, y + height / 2 + 10);
    context.restore();
  }

  function drawLayoutGuide(context: CanvasRenderingContext2D, width: number, height: number, layout?: string, hasPrimary = false) {
    const key = getLayoutKey(layout);
    if (hasPrimary) return;

    const marginX = 210;
    const marginY = 150;
    const stageWidth = width - marginX * 2;
    const stageHeight = height - marginY * 2;
    const gap = 28;
    const alpha = hasPrimary ? 0.58 : 1;

    context.save();
    context.globalAlpha = alpha;

    if (key === "split") {
      const slotWidth = (stageWidth - gap) / 2;
      const slotHeight = slotWidth * 9 / 16;
      const slotY = (height - slotHeight) / 2;
      drawLayoutSlot(context, marginX, slotY, slotWidth, slotHeight, "Host", hasPrimary);
      drawLayoutSlot(context, marginX + slotWidth + gap, slotY, slotWidth, slotHeight, "Guest");
    } else if (key === "grid") {
      const slotWidth = (stageWidth - gap) / 2;
      const slotHeight = slotWidth * 9 / 16;
      const gridTop = (height - (slotHeight * 2 + gap)) / 2;
      ["Host", "Guest 1", "Guest 2", "Guest 3"].forEach((label, index) => {
        const column = index % 2;
        const row = Math.floor(index / 2);
        drawLayoutSlot(context, marginX + column * (slotWidth + gap), gridTop + row * (slotHeight + gap), slotWidth, slotHeight, label);
      });
    } else if (key === "spotlight") {
      drawLayoutSlot(context, marginX + 260, marginY, stageWidth - 520, stageHeight, "Spotlight", hasPrimary);
      drawLayoutSlot(context, marginX, marginY + 72, 220, 160, "Guest");
      drawLayoutSlot(context, width - marginX - 220, marginY + 72, 220, 160, "Guest");
    } else if (key === "screen") {
      drawLayoutSlot(context, marginX, marginY, stageWidth, stageHeight, "Screen share", hasPrimary);
      drawLayoutSlot(context, marginX + 36, height - marginY - 190, 280, 158, "Host");
    } else if (key === "pip") {
      drawLayoutSlot(context, marginX, marginY, stageWidth, stageHeight, "Main", hasPrimary);
      drawLayoutSlot(context, width - marginX - 360, marginY + 36, 320, 180, "Host");
    } else if (key === "news") {
      drawLayoutSlot(context, marginX, marginY, 390, stageHeight, "Host");
      drawLayoutSlot(context, marginX + 390 + gap, marginY, stageWidth - 390 - gap, stageHeight, "Media");
    } else if (key === "cinema") {
      context.fillStyle = "rgba(0, 0, 0, 0.42)";
      context.fillRect(0, 0, width, 115);
      context.fillRect(0, height - 115, width, 115);
      drawLayoutSlot(context, marginX + 90, marginY + 40, stageWidth - 180, stageHeight - 80, "Cinema", hasPrimary);
    } else if (!hasPrimary) {
      drawLayoutSlot(context, marginX + 180, marginY, stageWidth - 360, stageHeight, "Speaker");
    }

    context.restore();
  }

  function drawResolutionBadge(context: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
  try {
    const label = `${canvas.height}p`;
    context.save();
    context.font = "600 22px Inter, system-ui, sans-serif";
    const metrics = context.measureText(label);
    const padding = 12;
    const boxWidth = metrics.width + padding * 2;
    const boxHeight = 34;
    const x = 24;
    const y = canvas.height - boxHeight - 24;
    context.fillStyle = "rgba(8, 10, 14, 0.62)";
    context.beginPath();
    context.roundRect(x, y, boxWidth, boxHeight, 8);
    context.fill();
    context.fillStyle = "rgba(255, 255, 255, 0.88)";
    context.textBaseline = "middle";
    context.fillText(label, x + padding, y + boxHeight / 2 + 1);
    context.restore();
  } catch {
    /* badge is cosmetic; never break the program draw */
  }
}

const sevenSegmentPatterns: Record<string, string[]> = {
  "0": ["1", "1", "1", "1", "1", "1", "0"],
  "1": ["0", "1", "1", "0", "0", "0", "0"],
  "2": ["1", "1", "0", "1", "1", "0", "1"],
  "3": ["1", "1", "1", "1", "0", "0", "1"],
  "4": ["0", "1", "1", "0", "0", "1", "1"],
  "5": ["1", "0", "1", "1", "0", "1", "1"],
  "6": ["1", "0", "1", "1", "1", "1", "1"],
  "7": ["1", "1", "1", "0", "0", "0", "0"],
  "8": ["1", "1", "1", "1", "1", "1", "1"],
  "9": ["1", "1", "1", "1", "0", "1", "1"]
};

// Classic seven-segment digit: segments a(top) b(top-right) c(bottom-right)
// d(bottom) e(bottom-left) f(top-left) g(middle), drawn as tapered bars.
function drawSevenSegmentDigit(
  context: CanvasRenderingContext2D,
  character: string,
  centerX: number,
  centerY: number,
  digitHeight: number
) {
  const pattern = sevenSegmentPatterns[character];
  if (!pattern) return;
  const digitWidth = digitHeight * 0.52;
  const thickness = digitHeight * 0.16;
  const halfW = digitWidth / 2;
  const halfH = digitHeight / 2;
  const halfT = thickness / 2;

  const drawSegment = (x1: number, y1: number, x2: number, y2: number, lit: boolean) => {
    if (!lit) return;
    context.save();
    context.translate((x1 + x2) / 2, (y1 + y2) / 2);
    context.rotate(Math.atan2(y2 - y1, x2 - x1));
    const length = Math.hypot(x2 - x1, y2 - y1);
    const gradient = context.createLinearGradient(0, -halfT, 0, halfT);
    gradient.addColorStop(0, "#e9edf5");
    gradient.addColorStop(0.5, "#ffffff");
    gradient.addColorStop(1, "#c4cad6");
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(-length / 2 + halfT, -halfT);
    context.lineTo(length / 2 - halfT, -halfT);
    context.lineTo(length / 2, 0);
    context.lineTo(length / 2 - halfT, halfT);
    context.lineTo(-length / 2 + halfT, halfT);
    context.lineTo(-length / 2, 0);
    context.closePath();
    context.fill();
    context.restore();
  };

  const innerW = halfW - halfT * 0.55;
  const innerH = halfH - halfT * 0.55;
  drawSegment(centerX - innerW, centerY - innerH, centerX + innerW, centerY - innerH, pattern[0] === "1");
  drawSegment(centerX + innerW, centerY - innerH + halfT * 0.4, centerX + innerW, centerY - halfT * 0.4, pattern[1] === "1");
  drawSegment(centerX + innerW, centerY + halfT * 0.4, centerX + innerW, centerY + innerH - halfT * 0.4, pattern[2] === "1");
  drawSegment(centerX - innerW, centerY + innerH, centerX + innerW, centerY + innerH, pattern[3] === "1");
  drawSegment(centerX - innerW, centerY + halfT * 0.4, centerX - innerW, centerY + innerH - halfT * 0.4, pattern[4] === "1");
  drawSegment(centerX - innerW, centerY - innerH + halfT * 0.4, centerX - innerW, centerY - halfT * 0.4, pattern[5] === "1");
  drawSegment(centerX - innerW, centerY, centerX + innerW, centerY, pattern[6] === "1");
}

function drawSevenSegmentDigits(
  context: CanvasRenderingContext2D,
  text: string,
  dialSize: number
) {
  const digitHeight = dialSize * 0.42;
  const gap = digitHeight * 0.22;
  const totalWidth = text.length * digitHeight * 0.52 + (text.length - 1) * gap;
  let cursorX = -totalWidth / 2 + (digitHeight * 0.52) / 2;
  context.save();
  context.shadowColor = "rgba(255, 214, 140, 0.55)";
  context.shadowBlur = dialSize * 0.05;
  for (const character of text) {
    drawSevenSegmentDigit(context, character, cursorX, 0, digitHeight);
    cursorX += digitHeight * 0.52 + gap;
  }
  context.restore();
}

function drawProgramFrame(
    context: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    cameraVideo: HTMLVideoElement,
    screenVideo: HTMLVideoElement
  ) {
    const state = compositeStateRef.current;
    const selectedBackground = state.visualEffects.backgroundId !== "none" && state.visualEffects.backgroundId !== "blur"
      ? state.visualEffects.backgroundId
      : state.selectedBackground;
    const width = canvas.width;
    const height = canvas.height;
    const cameraStream = getProgramCameraStream(state);
    const screenStream = state.screenStream;
    const layoutKey = getLayoutKey(state.activeScene?.layout);
    const virtualBackgroundCanvas = virtualBackgroundCanvasRef.current;
    const cameraSource: ProgramVideoSource = state.visualEffects.backgroundId !== "none" && virtualBackgroundCanvas?.dataset.virtualBackgroundReady === "true"
      ? virtualBackgroundCanvas
      : cameraVideo;
    const hasCameraFrame = Boolean(
      cameraStream && (
        cameraSource instanceof HTMLVideoElement
          ? cameraSource.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
          : cameraSource.width > 0 && cameraSource.height > 0
      )
    );
    const hasScreenFrame = Boolean(screenStream && screenVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA);
    const extraCameraVideo = compositeExtraCameraVideoRef.current;
    const extraCameraStream = state.extraCameraOnStage ? state.extraCameraStream : null;
    const hasExtraCameraFrame = Boolean(extraCameraStream && extraCameraVideo && extraCameraVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA);
    const clipVideo = compositeClipVideoRef.current;
    const presentedVideo = compositePresentedVideoRef.current;
    const presentedImage = compositePresentedImageRef.current;
    const presentedPdfCanvas = state.presentedPdfCanvas;
    const backgroundVideo = compositeBackgroundVideoRef.current;
    const preRecordedVideo = compositePreRecordedVideoRef.current;
    const overlaySafeHeight = state.shiftVideosForOverlays && (state.activeBanner || state.activeComment)
      ? Math.max(240, Math.round(height * 0.86))
      : height;

    setCompositeVideoSource(compositeCameraVideoRef, compositeCameraSourceStreamRef, cameraStream);
    setCompositeVideoSource(compositeScreenVideoRef, compositeScreenSourceStreamRef, screenStream);
    setCompositeVideoSource(compositeExtraCameraVideoRef, compositeExtraCameraSourceStreamRef, extraCameraStream);
    setCompositePresentedMediaSource(state.presentedMediaUrl, state.presentedMediaKind);
    setCompositePreRecordedVideoSource(state.preRecordedVideoUrl);
    syncCompositeGuestVideos(state.stagedGuests);
    if (clipVideo) setCompositeClipVideoSource(clipVideo, state.activeScene?.kind !== "demo" ? state.activeVideoClipUrl : undefined);
    if (backgroundVideo) {
      setCompositeBackgroundVideoSource(
        backgroundVideo,
        selectedBackground === "custom-image" && state.customBackgroundIsVideo
          ? state.customBackgroundUrl
          : undefined
      );
    }

    const guestParticipants = state.stagedGuests.map((guest) => {
      const video = getCompositeGuestVideo(guest.id);
      return {
        cameraEnabled: guest.cameraEnabled,
        hasFrame: Boolean(guest.stream && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA),
        headline: guest.headline,
        name: guest.displayName || "Guest",
        style: state.styleSettings,
        avatarUrl: undefined,
        showAudioAvatar: state.showAudioAvatars,
        video
      };
    });
    const hostParticipant = state.hostOnStage
      ? [{
          cameraEnabled: state.cameraEnabled,
          hasFrame: hasCameraFrame,
          headline: state.profile.headline,
          mirrored: state.cameraMirrored,
          name: state.profile.displayName || "Todd Wayne",
          style: state.styleSettings,
          avatarUrl: state.avatarUrl,
          showAudioAvatar: state.showAudioAvatars,
          audioLevel: state.programMicLevel,
          video: cameraSource
        }]
      : [];
    const programParticipants = [...hostParticipant, ...guestParticipants];
    if (state.extraCameraOnStage && extraCameraVideo) {
      programParticipants.push({
        cameraEnabled: true,
        hasFrame: hasExtraCameraFrame,
        headline: "",
        name: "Extra camera",
        style: state.styleSettings,
        avatarUrl: undefined,
        showAudioAvatar: false,
        video: extraCameraVideo
      });
    }
    const drewParticipantGrid = !hasScreenFrame && programParticipants.length > 0;

    context.save();
    drawCanvasBackground(
      context,
      width,
      height,
      selectedBackground,
      state.customBackgroundIsVideo ? undefined : state.customBackgroundUrl,
      state.customBackgroundIsVideo ? backgroundVideo : null
    );

    // The ring countdown is a program moment (like the intro clip): it shows
    // FIRST on black, then the chosen background fades in as it hits zero.
    if (state.ringTimerEndsAt !== null) {
      const timerNow = Date.now();
      const timerRemaining = state.ringTimerEndsAt - timerNow;
      context.fillStyle = "#050507";
      context.fillRect(0, 0, width, height);
      if (timerRemaining > 0) {
        drawRingTimer(context, width, height, state.ringTimerDuration, state.ringTimerEndsAt, 1, state.ringTimerTheme);
      } else {
        const fadeIn = Math.min(1, -timerRemaining / 1200);
        context.save();
        context.globalAlpha = fadeIn;
        drawCanvasBackground(
          context,
          width,
          height,
          selectedBackground,
          state.customBackgroundIsVideo ? undefined : state.customBackgroundUrl,
          state.customBackgroundIsVideo ? backgroundVideo : null
        );
        context.restore();
        drawRingTimer(context, width, height, state.ringTimerDuration, state.ringTimerEndsAt, 1, state.ringTimerTheme);
      }
      context.restore();
      return;
    }

    const hasPresentedVideoFrame = state.presentedMediaKind === "video" && Boolean(presentedVideo && presentedVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA);
    const hasPresentedImageFrame = state.presentedMediaKind === "image" && Boolean(presentedImage?.complete && presentedImage.naturalWidth > 0);
    const hasPresentedPdfFrame = state.presentedMediaKind === "pdf" && Boolean(presentedPdfCanvas && presentedPdfCanvas.width > 0 && presentedPdfCanvas.height > 0);
    const hasNovaPresentationFrame = Boolean(state.novaPresentation?.slides.length);
    const hasPreRecordedVideoFrame = Boolean(state.preRecordedVideoUrl && preRecordedVideo && preRecordedVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA);

    if (hasPreRecordedVideoFrame && preRecordedVideo) {
      drawContainedVideo(context, preRecordedVideo, width, overlaySafeHeight);
    } else if (state.activeScene && state.activeScene.kind !== "demo" && clipVideo && state.activeVideoClipUrl) {
      if (clipVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        drawContainedVideo(context, clipVideo, width, height);
      } else {
        drawLayoutSlot(context, width / 2 - 310, height / 2 - 90, 620, 180, `${state.activeScene.kind === "intro" ? "Intro" : "Outro"} video`);
      }
    } else if (hasPresentedVideoFrame && presentedVideo) {
      drawContainedVideo(context, presentedVideo, width, overlaySafeHeight);
    } else if (hasPresentedImageFrame && presentedImage) {
      drawContainedImage(context, presentedImage, width, overlaySafeHeight);
    } else if (hasPresentedPdfFrame && presentedPdfCanvas) {
      drawContainedImage(context, presentedPdfCanvas, width, overlaySafeHeight);
    } else if (hasNovaPresentationFrame && state.novaPresentation) {
      drawNovaPresentationSlide(context, state.novaPresentation, state.novaSlideIndex, width, overlaySafeHeight);
    } else if (hasScreenFrame) {
      // StreamYard screen-share layout: the shared screen is the centerpiece
      // and everyone docks into a rail along the left edge, nameplates under
      // each tile.
      const railWidth = Math.min(320, Math.round(width * 0.2));
      const railTileHeight = Math.round(railWidth * 9 / 16);
      const railGap = 18;
      const railMarginTop = 48;
      const railParticipants = [
        ...guestParticipants.map((participant) => ({ video: participant.video, mirrored: false, cameraEnabled: participant.cameraEnabled, name: participant.name, headline: participant.headline, style: participant.style, showAudioAvatar: participant.showAudioAvatar, avatarUrl: participant.avatarUrl })),
        ...(state.hostOnStage ? [{ video: cameraSource, mirrored: state.cameraMirrored, cameraEnabled: state.cameraEnabled, name: state.profile.displayName || "Todd Wayne", headline: state.profile.headline, style: state.styleSettings, showAudioAvatar: state.showAudioAvatars, avatarUrl: state.avatarUrl }] : []),
        ...(state.extraCameraOnStage && extraCameraVideo ? [{ video: extraCameraVideo, mirrored: false, cameraEnabled: true, name: "Extra camera", headline: "", style: state.styleSettings, showAudioAvatar: false }] : [])
      ];
      const railRows = Math.max(1, railParticipants.length);
      const railSlotHeight = Math.min(
        railTileHeight,
        Math.max(110, (overlaySafeHeight - railMarginTop * 2 - railGap * (railRows - 1)) / railRows)
      );
      const shareWidth = width - railWidth - 64 - 48;
      const shareHeight = overlaySafeHeight - 96;
      drawVideoInRect(context, screenVideo, railWidth + 64, 48, shareWidth, shareHeight, "contain");
      railParticipants.forEach((participant, index) => {
        const tileY = railMarginTop + index * (railSlotHeight + railGap);
        const rect = { x: 48, y: tileY, width: railWidth, height: railSlotHeight };
        if (participant.cameraEnabled && participant.video && (
          participant.video instanceof HTMLVideoElement
            ? participant.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
            : participant.video.width > 0 && participant.video.height > 0
        )) {
          drawVideoInRect(context, participant.video, rect.x, rect.y, rect.width, rect.height, "cover", participant.mirrored, visualEffectsFilter(state.visualEffects));
        } else if (participant.showAudioAvatar) {
          drawAvatarInRect(context, rect.x, rect.y, rect.width, rect.height, participant.name, participant.style, participant.avatarUrl);
        } else {
          context.fillStyle = "#171d2a";
          context.fillRect(rect.x, rect.y, rect.width, rect.height);
        }
        if (participant.style.showDisplayNames) {
          const plateHeight = 34;
          const plateWidth = Math.min(rect.width - 16, participant.name.length * 15 + 46);
          context.save();
          context.fillStyle = participant.style.nameplateStyle === "minimal" ? "rgba(10, 13, 20, 0.72)" : getBroadcastGraphicFill(participant.style);
          drawRoundedRect(context, rect.x + 8, rect.y + rect.height - plateHeight - 8, plateWidth, plateHeight, getBroadcastRadius(participant.style, 17));
          context.fillStyle = "#f6f7fb";
          context.textAlign = "left";
          context.font = getBroadcastFont(participant.style, 800, 17);
          context.fillText(participant.name, rect.x + 22, rect.y + rect.height - plateHeight / 2 - 3);
          context.restore();
        }
      });
    } else if (drewParticipantGrid) {
      drawParticipantGrid(context, programParticipants, width, overlaySafeHeight, layoutKey);
    }
    context.restore();

    drawLayoutGuide(context, width, overlaySafeHeight, state.activeScene?.layout, Boolean(hasPreRecordedVideoFrame || hasCameraFrame || hasScreenFrame || hasExtraCameraFrame || state.hostOnStage || state.extraCameraOnStage || guestParticipants.length > 0 || hasPresentedVideoFrame || hasPresentedImageFrame || hasPresentedPdfFrame || hasNovaPresentationFrame));

    if (state.showLogo) {
      context.fillStyle = "#f6f7fb";
      drawStudioLogo(context, width, state.logoPlacement, state.customLogoUrl);
    }

    // Layout name flashes briefly when the layout changes, then disappears
    // (StreamYard parity) — it is never a permanent part of the program.
    if (state.showInformativeMessages && state.activeScene?.layout && state.layoutLabelUntil > Date.now()) {
      context.fillStyle = "rgba(0, 0, 0, 0.42)";
      drawRoundedRect(context, width - 350, height - 88, 308, 46, 23);
      context.fillStyle = "#dbe8ff";
      context.font = "700 21px Inter, system-ui, sans-serif";
      context.textAlign = "center";
      context.fillText(state.activeScene.layout, width - 196, height - 58);
    }

    if (state.hostOnStage && !drewParticipantGrid) {
      const name = state.profile.displayName || "Todd Wayne";
      const headline = state.styleSettings.showHeadlines ? state.profile.headline : undefined;
      if (!state.styleSettings.showDisplayNames) {
        drawOverlayImage(context, width, height, state.activeOverlayUrl);
        drawWidgets(context, width, height, state);

        if (state.activeComment) {
          drawComment(context, state.activeComment, width, height, state.styleSettings);
        }

        if (state.activeBanner) {
          drawBanner(context, state.activeBanner, width, height, state.styleSettings, state.scrollAcrossTicker);
        }
        return;
      }
      const plateWidth = Math.min(620, Math.max(260, name.length * 18 + 78));
      const plateHeight = headline ? 74 * getBroadcastTextScale(state.styleSettings.textSize) : state.styleSettings.nameplateStyle === "minimal" ? 46 : 52;
      const x = 36;
      const y = overlaySafeHeight - plateHeight - 34;
      context.fillStyle = state.styleSettings.nameplateStyle === "minimal" ? "rgba(10, 13, 20, 0.72)" : getBroadcastGraphicFill(state.styleSettings);
      drawRoundedRect(context, x, y, plateWidth, plateHeight, getBroadcastRadius(state.styleSettings, state.styleSettings.nameplateStyle === "bar" ? 8 : 28));
      context.fillStyle = "#f6f7fb";
      context.textAlign = "left";
      context.font = getBroadcastFont(state.styleSettings, 800, 28);
      context.fillText(name, x + 28, y + 34);
      if (headline) {
        context.fillStyle = "#dbe8ff";
        context.font = getBroadcastFont(state.styleSettings, 600, 18);
        context.fillText(headline.slice(0, 70), x + 28, y + 58);
      }
    }

    drawOverlayImage(context, width, height, state.activeOverlayUrl);
    drawWidgets(context, width, height, state);

    if (state.activeComment) {
      drawComment(context, state.activeComment, width, height, state.styleSettings);
    }

    if (state.activeBanner) {
      drawBanner(context, state.activeBanner, width, height, state.styleSettings, state.scrollAcrossTicker);
    }
  }

  function createProgramCaptureStream() {
    if (compositeOutputStreamRef.current && compositeAnimationRef.current !== null) {
      compositeConsumerCountRef.current += 1;
      return compositeOutputStreamRef.current;
    }

    const canvas = document.createElement("canvas");
    const outputDimensions = programOutputDimensions[programOutput.resolution];
    const portraitOutput = programOutput.orientation === "portrait";
    canvas.width = portraitOutput ? outputDimensions.height : outputDimensions.width;
    canvas.height = portraitOutput ? outputDimensions.width : outputDimensions.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Program canvas could not be created.");

    const cameraVideo = document.createElement("video");
    cameraVideo.muted = true;
    cameraVideo.playsInline = true;
    cameraVideo.autoplay = true;

    const screenVideo = document.createElement("video");
    screenVideo.muted = true;
    screenVideo.playsInline = true;
    screenVideo.autoplay = true;

    const clipVideo = document.createElement("video");
    clipVideo.playsInline = true;
    clipVideo.autoplay = true;
    // Intro and outro clips are finite program moments. Background and
    // presented-media videos retain their own looping behavior below.
    clipVideo.loop = false;
    clipVideo.muted = true;

    const presentedVideo = document.createElement("video");
    presentedVideo.playsInline = true;
    presentedVideo.autoplay = true;
    presentedVideo.loop = true;
    presentedVideo.muted = true;

    const presentedImage = document.createElement("img");

    const extraCameraVideo = document.createElement("video");
    extraCameraVideo.muted = true;
    extraCameraVideo.playsInline = true;
    extraCameraVideo.autoplay = true;

    const backgroundVideo = document.createElement("video");
    backgroundVideo.playsInline = true;
    backgroundVideo.autoplay = true;
    backgroundVideo.loop = true;
    backgroundVideo.muted = true;

    const preRecordedVideo = document.createElement("video");
    preRecordedVideo.playsInline = true;
    preRecordedVideo.autoplay = false;
    // The prerecorded source is routed through MediaElementAudioSourceNode
    // into the program audio bus. Muting the element here also mutes that
    // source node and produces silent prerecorded broadcasts.
    preRecordedVideo.muted = false;
    preRecordedVideo.onended = () => {
      if (broadcast?.source === "prerecorded" && streamingRecorderRef.current) {
        showModeToast("Pre-recorded video finished — broadcast ended", "info");
        stopLiveStream();
      }
    };

    compositeCanvasRef.current = canvas;
    compositeCameraVideoRef.current = cameraVideo;
    compositeScreenVideoRef.current = screenVideo;
    compositeClipVideoRef.current = clipVideo;
    compositePresentedVideoRef.current = presentedVideo;
    compositePresentedImageRef.current = presentedImage;
    compositeExtraCameraVideoRef.current = extraCameraVideo;
    compositeBackgroundVideoRef.current = backgroundVideo;
    compositePreRecordedVideoRef.current = preRecordedVideo;

    const canvasStream = canvas.captureStream(30);
    const mixedAudioTracks = createProgramAudioMix(getProgramAudioInputs());
    const outputStream = new MediaStream([...canvasStream.getVideoTracks(), ...mixedAudioTracks]);
    compositeOutputStreamRef.current = outputStream;
    compositeConsumerCountRef.current += 1;

    const draw = () => {
      drawProgramFrame(context, canvas, cameraVideo, screenVideo);
      if (readStoredValue("studioflow.showResolutionBadge", true)) {
        drawResolutionBadge(context, canvas);
      }
      compositeAnimationRef.current = window.requestAnimationFrame(draw);
    };
    draw();

    return outputStream;
  }

  // The compositor can stay alive while guests are added to or removed from
  // stage. Refresh only the audio graph in that case so the canvas/video
  // pipeline remains uninterrupted and backstage audio never leaks into the
  // program output.
  useEffect(() => {
    const outputStream = compositeOutputStreamRef.current;
    if (!outputStream || compositeAnimationRef.current === null) return;
    programAudioCleanupRef.current?.();
    // Keep the original MediaStreamAudioDestination track in the output
    // stream. Replacing tracks while MediaRecorder is active raises
    // InvalidModificationError in Chromium; rebuilding only the graph keeps
    // live recording/broadcasting stable while still refreshing stage audio.
    createProgramAudioMix(getProgramAudioInputs());
  }, [activeVideoClipUrl, backgroundMusicUrl, media.screenStream, media.userStream, stagedGuestIds, remoteGuestStreams, voiceFx.processedTrack, voiceFx.outputReady, voiceFx.settings.enabled]);

  function stopProgramCompositor(force = false) {
    if (!force && compositeConsumerCountRef.current > 1) {
      compositeConsumerCountRef.current -= 1;
      return;
    }

    compositeConsumerCountRef.current = 0;
    if (compositeAnimationRef.current !== null) {
      window.cancelAnimationFrame(compositeAnimationRef.current);
      compositeAnimationRef.current = null;
    }
    compositeCameraVideoRef.current?.pause();
    compositeScreenVideoRef.current?.pause();
    compositeExtraCameraVideoRef.current?.pause();
    compositeClipVideoRef.current?.pause();
    compositePresentedVideoRef.current?.pause();
    compositeBackgroundVideoRef.current?.pause();
    compositePreRecordedVideoRef.current?.pause();
    if (compositeCameraVideoRef.current) compositeCameraVideoRef.current.srcObject = null;
    if (compositeScreenVideoRef.current) compositeScreenVideoRef.current.srcObject = null;
    if (compositeExtraCameraVideoRef.current) compositeExtraCameraVideoRef.current.srcObject = null;
    if (compositeClipVideoRef.current) compositeClipVideoRef.current.src = "";
    if (compositePresentedVideoRef.current) compositePresentedVideoRef.current.src = "";
    if (compositePresentedImageRef.current) compositePresentedImageRef.current.src = "";
    if (compositeBackgroundVideoRef.current) compositeBackgroundVideoRef.current.src = "";
    if (compositePreRecordedVideoRef.current) compositePreRecordedVideoRef.current.src = "";
    Object.values(compositeGuestVideoRefs.current).forEach((video) => {
      video.pause();
      video.srcObject = null;
    });
    compositeOutputStreamRef.current?.getVideoTracks().forEach((track) => track.stop());
    programAudioCleanupRef.current?.();
    programAudioDestinationRef.current?.stream.getAudioTracks().forEach((track) => track.stop());
    programAudioDestinationRef.current = null;
    compositeCanvasRef.current = null;
    compositeOutputStreamRef.current = null;
    compositeCameraSourceStreamRef.current = null;
    compositeScreenSourceStreamRef.current = null;
    compositeGuestSourceStreamRefs.current = {};
    compositeGuestVideoRefs.current = {};
    compositeCameraVideoRef.current = null;
    compositeScreenVideoRef.current = null;
    compositeExtraCameraVideoRef.current = null;
    compositeExtraCameraSourceStreamRef.current = null;
    compositeClipVideoRef.current = null;
    compositeClipSourceUrlRef.current = null;
    compositePresentedVideoRef.current = null;
    compositePresentedSourceUrlRef.current = null;
    compositePresentedImageRef.current = null;
    compositePresentedImageUrlRef.current = null;
    compositeBackgroundVideoRef.current = null;
    compositeBackgroundSourceUrlRef.current = null;
    compositePreRecordedVideoRef.current = null;
    compositePreRecordedSourceUrlRef.current = null;
    preRecordedAudioSourceRef.current = null;
  }

  async function openDirectFolderRecording(title: string, source: RecordingSource): Promise<ActiveFolderRecording | null> {
    if (!recordingStorage.saveAutomatically || recordingStorage.recordingDestination !== "folder" || !storageDirectoryHandle) return null;
    if (!(await ensureDirectoryPermission(storageDirectoryHandle))) {
      return null;
    }
    try {
      const fileName = createRecordingFileName(title, source);
      const fileHandle = await storageDirectoryHandle.getFileHandle(fileName, { create: true });
      const writer = await fileHandle.createWritable({ keepExistingData: false });
      return { fileHandle, writer, fileName, bytesWritten: 0, writeFailed: false };
    } catch {
      return null;
    }
  }

  function queueDirectFolderChunk(chunk: Blob) {
    const active = activeFolderRecordingRef.current;
    if (!active) return;
    folderRecordingWriteQueueRef.current = folderRecordingWriteQueueRef.current
      .then(async () => {
        if (active.writeFailed) return;
        await active.writer.write(chunk);
        active.bytesWritten += chunk.size;
      })
      .catch(() => {
        active.writeFailed = true;
      });
  }

  async function finalizeDirectFolderRecording(): Promise<{
    fileHandle: StudioFileHandle;
    fileName: string;
    fileSize: number;
  } | null> {
    const active = activeFolderRecordingRef.current;
    if (!active) return null;
    await folderRecordingWriteQueueRef.current.catch(() => undefined);
    activeFolderRecordingRef.current = null;
    if (active.writeFailed) {
      await active.writer.abort?.("StudioFlow folder recording write failed").catch(() => undefined);
      return null;
    }
    try {
      await active.writer.close();
      const file = await active.fileHandle.getFile();
      if (file.size <= 0 || file.size !== active.bytesWritten) throw new Error("Folder recording integrity check failed.");
      return { fileHandle: active.fileHandle, fileName: active.fileName, fileSize: file.size };
    } catch {
      await active.writer.abort?.("StudioFlow folder recording finalization failed").catch(() => undefined);
      return null;
    }
  }

  // TPI-STUDIOFLOW-035: never silently switch storage destinations. When the
  // configured folder destination is unavailable at recording start, the
  // creator approves the Local Browser Storage fallback, or recording stays
  // stopped in the "awaiting action" state until the destination is fixed.
  async function confirmRecordingDestinationFallback(title: string, source: "Program" | "Backstage"): Promise<boolean> {
    if (recordingStorage.recordingDestination !== "folder" || !recordingStorage.saveAutomatically) return true;
    let folderReady = false;
    if (storageDirectoryHandle) {
      try {
        folderReady = await ensureDirectoryPermission(storageDirectoryHandle);
      } catch {
        folderReady = false;
      }
    }
    if (folderReady) return true;
    const proceed = window.confirm(
      "The selected folder destination is unavailable.\n\n" +
      "OK = record and save to Local Browser Storage instead.\n" +
      "Cancel = do not start recording until the destination is fixed."
    );
    if (!proceed) {
      setRecordingError(`${source} recording was not started: the selected folder destination is unavailable. Reconnect the folder or change the destination in Recording & Storage.`);
      setRecordingSaveStatus({
        phase: "awaiting-action",
        source,
        title,
        plannedDestination: "Computer Folder / External Drive (unavailable)",
        destination: "Not saved — awaiting destination decision",
        reason: "The selected folder destination is unavailable.",
        recordedAt: Date.now()
      });
    }
    return proceed;
  }

  function describePlannedRecordingDestination(): string {
    if (recordingStorage.recordingDestination === "folder") {
      if (recordingStorage.saveAutomatically && storageDirectoryHandle) {
        return `Computer Folder — ${storageDirectoryHandle.name}${recordingStorage.keepLocalBackup ? " + Browser Library backup" : ""}`;
      }
      if (recordingStorage.saveAutomatically) {
        return "Local Browser Storage (the folder destination is unavailable — fallback approved)";
      }
      return "Local Browser Storage (automatic folder saving is off)";
    }
    return "Local Browser Storage";
  }

  function describeActualRecordingDestination(folderResult: { fileName: string } | null): string {
    if (folderResult) {
      return recordingStorage.keepLocalBackup
        ? `Computer Folder — ${recordingStorage.folderName ?? "selected folder"} (Browser Library backup kept)`
        : `Computer Folder — ${recordingStorage.folderName ?? "selected folder"}`;
    }
    return "Local Browser Storage";
  }

  async function startProgramRecording() {
    if (recordingStartInFlightRef.current) return;
    if (!media.userStream && !media.screenStream && stagedGuestComposites.length === 0 && !(extraCameraOnStage && media.extraCameraStream)) {
      setRecordingError("Connect a camera or share a screen before recording.");
      setRecordingState("error");
      return;
    }
    const programRecordingTitle = broadcast?.title ?? "Untitled recording";
    if (!(await confirmRecordingDestinationFallback(programRecordingTitle, "Program"))) return;
    recordingStartInFlightRef.current = true;

    try {
      // The show is starting: the backstage recording hands the same stage
      // stream over to the program recording and stops; it resumes when the
      // show ends.
      const hadBackstageRecording = Boolean(backstageRecorderRef.current);
      if (hadBackstageRecording) await stopBackstageRecording();
      await ensureAudioContextRunning();
      const stream = createProgramCaptureStream();
      const recorder = createRecorder(stream);
      const sessionId = `program-${Date.now()}`;
      const checkpoint: RecordingCheckpoint = {
        sessionId,
        broadcastId: broadcast?.id,
        title: broadcast?.title ?? "Untitled recording",
        source: "Program",
        startedAt: Date.now(),
        updatedAt: Date.now(),
        mimeType: recorder.mimeType || "video/webm",
        chunkCount: 0
      };
      recordingChunksRef.current = [];
      recordingStartedAtRef.current = checkpoint.startedAt;
      recordingSessionIdRef.current = sessionId;
      recordingCheckpointQueueRef.current = Promise.resolve();
      recordingCheckpointFailedRef.current = false;
      try {
        await saveRecordingCheckpoint(checkpoint);
      } catch {
        // Keep the owner-verified local recording path alive if checkpoint
        // storage is unavailable; finalization still uses the in-memory chunks.
        recordingCheckpointFailedRef.current = true;
      }
      const directFolderRecording = await openDirectFolderRecording(checkpoint.title, checkpoint.source);
      activeFolderRecordingRef.current = directFolderRecording;
      folderRecordingWriteQueueRef.current = Promise.resolve();
      recorderRef.current = recorder;
      let chunkIndex = 0;
      recorder.ondataavailable = (event) => {
        if (event.data.size === 0) return;
        if (!activeFolderRecordingRef.current || recordingStorage.keepLocalBackup || recordingCheckpointFailedRef.current) {
          recordingChunksRef.current.push(event.data);
        }
        queueDirectFolderChunk(event.data);
        if (recordingCheckpointFailedRef.current) return;
        const index = chunkIndex++;
        recordingCheckpointQueueRef.current = recordingCheckpointQueueRef.current
          .then(() => appendRecordingChunk(checkpoint, index, event.data))
          .catch(() => {
            recordingCheckpointFailedRef.current = true;
          });
      };
      recorder.onstop = async () => {
        await recordingCheckpointQueueRef.current;
        setRecordingSaveStatus((current) => current ? { ...current, phase: "preparing" } : current);
        const folderResult = await finalizeDirectFolderRecording();
        const persistedChunks = recordingCheckpointFailedRef.current ? [] : await loadRecordingChunks(sessionId).catch(() => []);
        const chunks = persistedChunks.length > 0 ? persistedChunks : recordingChunksRef.current;
        const durationMs = Date.now() - recordingStartedAtRef.current;
        setRecordingSaveStatus((current) => current ? { ...current, phase: "saving" } : current);
        const libraryId = `library-${Date.now()}`;
        const thumbnailUrl = compositeCanvasRef.current?.toDataURL("image/jpeg", 0.78);
        try {
          if (folderResult && !recordingStorage.keepLocalBackup) {
            await saveLibraryFileHandle(libraryId, folderResult.fileHandle);
            const file = await folderResult.fileHandle.getFile();
            onRecordingComplete({
              id: libraryId,
              broadcastId: broadcast?.id,
              title: broadcast?.title ?? "Untitled recording",
              duration: formatDuration(durationMs),
              completedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
              previewUrl: window.URL.createObjectURL(file),
              thumbnailUrl,
              fileHandleKey: libraryId,
              fileName: folderResult.fileName,
              fileSize: folderResult.fileSize,
              storageLocation: "folder",
              source: "Program"
            });
          } else {
            const blob = await ensurePlayableRecordingBlob(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
            if (!blob) throw new Error("The browser could not decode the completed recording. The recovery checkpoint was kept.");
            const previewUrl = window.URL.createObjectURL(blob);
            await saveRecordingBlob(libraryId, blob);
            if (folderResult) await saveLibraryFileHandle(libraryId, folderResult.fileHandle);
            onRecordingComplete({
              id: libraryId,
              broadcastId: broadcast?.id,
              title: broadcast?.title ?? "Untitled recording",
              duration: formatDuration(durationMs),
              completedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
              previewUrl,
              thumbnailUrl,
              recordingBlobKey: libraryId,
              ...(folderResult
                ? {
                    fileHandleKey: libraryId,
                    fileName: folderResult.fileName,
                    fileSize: folderResult.fileSize,
                    storageLocation: "folder" as const
                  }
                : {}),
              source: "Program"
            });
          }
          await deleteRecordingCheckpoint(sessionId).catch(() => undefined);
          setRecordingSaveStatus({
            phase: "saved",
            source: "Program",
            title: broadcast?.title ?? "Untitled recording",
            plannedDestination: describePlannedRecordingDestination(),
            destination: describeActualRecordingDestination(folderResult),
            fileName: folderResult?.fileName,
            fileSize: folderResult?.fileSize,
            durationLabel: formatDuration(durationMs),
            recordedAt: recordingStartedAtRef.current,
            savedAt: Date.now()
          });
          showModeToast("Recording saved successfully", "record");
          setRecordingState("idle");
        } catch (saveError) {
          setRecordingError("Recording finished, but the browser could not save it locally.");
          setRecordingSaveStatus((current) => ({
            ...(current ?? {
              phase: "failed" as const,
              source: "Program" as const,
              title: broadcast?.title ?? "Untitled recording",
              plannedDestination: describePlannedRecordingDestination(),
              destination: "Not saved",
              recordedAt: Date.now()
            }),
            phase: "failed",
            destination: "Not saved — the local save failed",
            reason: saveError instanceof Error ? saveError.message : "The browser could not save the recording locally."
          }));
          showModeToast("Recording could not be saved", "record");
          setRecordingState("error");
        } finally {
          recordingChunksRef.current = [];
          recordingSessionIdRef.current = null;
          recorderRef.current = null;
          endingRecordingWithOutroRef.current = false;
          if (recordingStopTimerRef.current !== null) {
            window.clearTimeout(recordingStopTimerRef.current);
            recordingStopTimerRef.current = null;
          }
          stopProgramCompositor();
        }
      };
      recorder.onerror = () => {
        setRecordingError("Recording stopped because the browser reported a recorder error.");
        setRecordingSaveStatus((current) => ({
          ...(current ?? {
            phase: "failed" as const,
            source: "Program" as const,
            title: checkpoint.title,
            plannedDestination: describePlannedRecordingDestination(),
            destination: "Not saved",
            recordedAt: checkpoint.startedAt
          }),
          phase: "failed",
          reason: "The browser reported a recorder error before the recording was saved."
        }));
        endingRecordingWithOutroRef.current = false;
        if (recordingStopTimerRef.current !== null) {
          window.clearTimeout(recordingStopTimerRef.current);
          recordingStopTimerRef.current = null;
        }
        stopProgramCompositor();
        setRecordingState("error");
      };
      recorder.start(1000);
      setRecordingError(
        recordingStorage.recordingDestination === "folder" && !recordingStorage.saveAutomatically
          ? "Automatic folder saving is off. This recording will be finalized in Local Browser Storage."
          : recordingStorage.recordingDestination === "folder" && !directFolderRecording
            ? "The selected folder is unavailable. This recording will use Local Browser Storage."
          : ""
      );
      setRecordingState("recording");
      const introQueued = queueAutomaticRecordingScene("intro");
      recordingIntroQueuedRef.current = introQueued;
      const introPendingForRecording = !introQueued && Boolean(scenes.find((scene) => scene.kind === "intro"));
      const introWasAvailableAtStart = Boolean(getAvailableVideoClip("intro"));
      recordingIntroPendingRef.current = introPendingForRecording;
      if (introPendingForRecording) {
        if (recordingIntroRetryTimerRef.current !== null) window.clearTimeout(recordingIntroRetryTimerRef.current);
        recordingIntroRetryTimerRef.current = window.setTimeout(() => {
          recordingIntroRetryTimerRef.current = null;
          recordingIntroPendingRef.current = false;
        }, 4000);
      }
      onShowStarted();
      setRecordingSaveStatus({
        phase: "recording",
        source: "Program",
        title: checkpoint.title,
        plannedDestination: describePlannedRecordingDestination(),
        destination: "Not saved yet — recording in progress",
        recordedAt: checkpoint.startedAt
      });
      showModeToast(
        introQueued
          ? "Intro is playing — recording is on"
          : introWasAvailableAtStart
            ? "Recording is on — restoring Intro"
          : hadBackstageRecording
            ? "Backstage recording stopped — Recording is on"
            : "Recording is on",
        "record"
      );
      postRoomSignal(roomId, { type: "show-mode", roomId, mode: "record" });
      recordingStartInFlightRef.current = false;
    } catch (error) {
      const reason = error instanceof DOMException && error.name === "AbortError"
        ? "Recording could not start because the browser canceled a media operation. Reconnect the camera or microphone and try again."
        : error instanceof Error ? error.message : "Recording could not start.";
      recordingStartInFlightRef.current = false;
      setRecordingError(reason);
      setRecordingState("error");
    }
  }

  function finalizeProgramRecordingStop() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      endingRecordingWithOutroRef.current = false;
      setRecordingState("idle");
      return;
    }
    // The show is over: the broadcast comes off the Home page so it cannot be
    // reused; the recording lives in the library from here on.
    onShowEnded();
    showEndedAtRef.current = Date.now();
    setRecordingState("stopping");
    // Stopping is not saving: the status stays "preparing" until the save
    // operation itself completes.
    setRecordingSaveStatus((current) => current ? { ...current, phase: "preparing" } : current);
    recorder.stop();
  }

  function stopProgramRecording() {
    if (endingRecordingWithOutroRef.current || recordingState === "stopping") return;
    clearRecordingIntroRetry();
    recordingIntroQueuedRef.current = false;
    if (queueAutomaticRecordingScene("outro")) {
      endingRecordingWithOutroRef.current = true;
      showModeToast("Outro is playing — recording will finish when it ends", "record");
      return;
    }
    finalizeProgramRecordingStop();
  }

  function toggleProgramRecording() {
    if (recordingState === "recording") {
      stopProgramRecording();
      return;
    }
    if (recordingState === "idle" || recordingState === "error") {
      startProgramRecording();
    }
  }

  function requestStopProgramRecording() {
    // Stopping mid-show is easy to hit by accident: confirm before the
    // recording finalizes. Starting a recording needs no confirmation.
    if (recordingState === "recording") {
      setStopConfirmKind("program");
      return;
    }
    toggleProgramRecording();
  }

  async function createStreamingSession() {
    // Push to every destination selected on the broadcast; fall back to the
    // RTMP settings destination when the show has none.
    // Check the relay before creating provider-side live ingests. Otherwise a
    // missing relay can leave an orphaned YouTube/Facebook broadcast behind.
    const bridgeBaseUrl = await requireRtmpDeliveryReady();
    const activeDestinations = getActiveStreamDestinations();
    if (activeDestinations.length === 0) {
      throw new Error("Configure at least one RTMP destination before going live.");
    }
    const sessionDestinations = await Promise.all(activeDestinations.map(async (destination) => {
      if (!destination.providerManaged || !destination.connectionId) {
        return {
          destinationName: destination.destinationName,
          rtmpUrl: destination.rtmpUrl,
          streamKey: destination.streamKey
        };
      }
      const cached = streamingDestinationRuntimeRef.current.get(destination.id);
      if (cached) return cached;
      const provider = socialProviderForPlatform(destination.platform);
      if (!provider) throw new Error(`${destination.destinationName} is missing its provider connection.`);
      const ingestResponse = await fetch("/api/social/destinations/" + encodeURIComponent(destination.connectionId) + "/live", {
        method: "POST",
        headers: { "X-Requested-With": "StudioFlow", "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          provider,
          title: broadcast?.title ?? "StudioFlow live stream",
          description: broadcast?.description ?? "Live from StudioFlow"
        })
      });
      const response = await ingestResponse.json().catch(() => ({})) as { rtmpUrl?: string; streamKey?: string; destinationName?: string; error?: string };
      if (!ingestResponse.ok) throw new Error(response.error || `Could not create the ${provider} live destination.`);
      const resolved = {
        destinationName: response.rtmpUrl && response.streamKey ? (response.destinationName || destination.destinationName) : destination.destinationName,
        rtmpUrl: String(response.rtmpUrl || ""),
        streamKey: String(response.streamKey || "")
      };
      if (!/^rtmps?:\/\//i.test(resolved.rtmpUrl) || !resolved.streamKey) {
        throw new Error(`${destination.destinationName} did not return usable live ingest details.`);
      }
      streamingDestinationRuntimeRef.current.set(destination.id, resolved);
      return resolved;
    }));
    const response = await fetch(`${bridgeBaseUrl}/api/rtmp/sessions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        destinations: sessionDestinations,
        destinationName: sessionDestinations[0]?.destinationName,
        rtmpUrl: sessionDestinations[0]?.rtmpUrl,
        streamKey: sessionDestinations[0]?.streamKey,
        title: broadcast?.title ?? "StudioFlow stream"
      })
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Could not create RTMP stream session.");
    return payload as { id: string };
  }

  async function startStreamingSession(sessionId: string) {
    const bridgeBaseUrl = getRtmpBridgeBaseUrl();
    if (!bridgeBaseUrl) throw new Error("Live destinations are not configured for this hosted StudioFlow yet.");
    const response = await fetch(`${bridgeBaseUrl}/api/rtmp/sessions/${sessionId}/start`, { method: "POST" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Could not start RTMP stream session.");
  }

  async function stopStreamingSession(sessionId: string) {
    const bridgeBaseUrl = getRtmpBridgeBaseUrl();
    if (!bridgeBaseUrl) return;
    await fetch(`${bridgeBaseUrl}/api/rtmp/sessions/${sessionId}/stop`, { method: "POST" }).catch(() => undefined);
  }

  async function sendStreamingChunk(sessionId: string, blob: Blob) {
    const bridgeBaseUrl = getRtmpBridgeBaseUrl();
    if (!bridgeBaseUrl) throw new Error("Live destinations are not configured for this hosted StudioFlow yet.");
    const response = await fetch(`${bridgeBaseUrl}/api/rtmp/sessions/${sessionId}/chunk`, {
      method: "POST",
      headers: { "content-type": "video/webm" },
      body: blob
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error ?? "The RTMP bridge rejected a media chunk.");
  }

  function getActiveStreamDestinations() {
    const selectedDestinations = broadcast?.destinations?.filter(
      (destination) => destination.providerManaged
        ? Boolean(destination.connectionId)
        : Boolean(destination.rtmpUrl.trim() && destination.streamKey.trim())
    );
    if (selectedDestinations && selectedDestinations.length > 0) return selectedDestinations;
    return rtmpDestination.rtmpUrl.trim() && rtmpDestination.streamKey.trim()
      ? [{
          id: "settings-rtmp",
          destinationName: rtmpDestination.destinationName || "Custom RTMP",
          platform: "Custom RTMP" as Destination,
          rtmpUrl: rtmpDestination.rtmpUrl,
          streamKey: rtmpDestination.streamKey
        }]
      : [];
  }

  function hasRtmpDestination() {
    return getActiveStreamDestinations().length > 0;
  }

  function getBroadcastReadiness() {
    const issues: string[] = [];
    if (!hasRtmpDestination()) issues.push("Configure at least one RTMP destination.");
    if (broadcast?.source === "prerecorded") {
      if (!preRecordedVideoUrl || preRecordedVideoError) issues.push("Select or reselect an accessible source video.");
      if (broadcast.sourceMediaHasAudio === false) issues.push("The selected video has no usable audio track.");
    } else if (!media.userStream && !media.screenStream && stagedGuestComposites.length === 0) {
      issues.push("Connect a camera, share a screen, or stage a guest.");
    }
    return { ready: issues.length === 0, issues };
  }

  async function handlePreRecordedReplacement(file?: File) {
    if (!file) return;
    setPreRecordedReplacementBusy(true);
    setPreRecordedVideoError("");
    try {
      const selection = await inspectPreRecordedVideo(file);
      if (selection.hasAudio === false) throw new Error("Choose a video with an audio track for a pre-recorded broadcast.");
      await onSourceVideoReplaced(selection);
    } catch (error) {
      setPreRecordedVideoError(error instanceof Error ? error.message : "The replacement video could not be saved locally.");
    } finally {
      setPreRecordedReplacementBusy(false);
    }
  }

  async function preparePreRecordedPlayback() {
    if (broadcast?.source !== "prerecorded") return;
    if (!preRecordedVideoUrl || !compositePreRecordedVideoRef.current) {
      throw new Error(preRecordedVideoError || "The selected local video is unavailable. Reopen the broadcast and select it again.");
    }
    const video = compositePreRecordedVideoRef.current;
    setCompositePreRecordedVideoSource(preRecordedVideoUrl);
    video.currentTime = 0;
    video.muted = false;
    video.loop = false;
    await video.play();
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await new Promise<void>((resolve, reject) => {
        const onReady = () => {
          video.removeEventListener("loadeddata", onReady);
          video.removeEventListener("error", onError);
          resolve();
        };
        const onError = () => {
          video.removeEventListener("loadeddata", onReady);
          video.removeEventListener("error", onError);
          reject(new Error("The selected video could not be decoded for broadcast."));
        };
        video.addEventListener("loadeddata", onReady, { once: true });
        video.addEventListener("error", onError, { once: true });
      });
    }
  }

  async function reconnectLiveStream(reason: string) {
    if (streamingReconnectInFlightRef.current) return;
    const recorder = streamingRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    if (streamingState === "stopping" || streamingState === "idle") return;

    const nextAttempt = streamingReconnectAttemptsRef.current + 1;
    if (nextAttempt > 3) {
      setStreamingError(`${reason} Reconnect failed after 3 attempts. Local recording can continue, but the live stream stopped.`);
      setStreamingState("error");
      stopLiveStream("failed");
      return;
    }

    streamingReconnectInFlightRef.current = true;
    streamingReconnectAttemptsRef.current = nextAttempt;
    setStreamingState("reconnecting");
    setStreamingError(`${reason} Reconnecting (${nextAttempt}/3)...`);

    const oldSessionId = streamingSessionIdRef.current;
    streamingSessionIdRef.current = null;
    setStreamingSessionId(null);
    if (oldSessionId) await stopStreamingSession(oldSessionId);

    await new Promise((resolve) => window.setTimeout(resolve, 1200 * nextAttempt));
    if (streamingStopRequestedRef.current || !streamingRecorderRef.current || streamingRecorderRef.current.state === "inactive") {
      streamingReconnectInFlightRef.current = false;
      return;
    }

    try {
      const session = await createStreamingSession();
      streamingReplayInFlightRef.current = true;
      await startStreamingSession(session.id);
      // A fresh ffmpeg process needs the WebM/EBML header. MediaRecorder
      // emits that header only in its first chunk, so replay it before
      // allowing new rolling chunks into a reconnected bridge session.
      if (streamingInitialChunkRef.current) {
        await sendStreamingChunk(session.id, streamingInitialChunkRef.current);
      }
      while (streamingPendingChunksRef.current.length > 0) {
        const pendingChunks = streamingPendingChunksRef.current.splice(0);
        for (const chunk of pendingChunks) {
          await sendStreamingChunk(session.id, chunk);
        }
      }
      streamingSessionIdRef.current = session.id;
      setStreamingSessionId(session.id);
      streamingReplayInFlightRef.current = false;
      setStreamingError("");
      setStreamingState("streaming");
    } catch (error) {
      streamingReplayInFlightRef.current = false;
      streamingReconnectInFlightRef.current = false;
      await reconnectLiveStream(error instanceof Error ? error.message : "Reconnect failed.");
      return;
    }

    streamingReconnectInFlightRef.current = false;
  }

  async function startLiveStream() {
    if (!hasRtmpDestination()) {
      setRtmpModalOpen(true);
      return;
    }
    if (streamingState === "starting" || streamingState === "streaming") return;
    if (broadcast?.source !== "prerecorded" && !media.userStream && !media.screenStream && stagedGuestComposites.length === 0) {
      setStreamingError("Connect a camera, share a screen, or stage a guest before going live.");
      setStreamingState("error");
      return;
    }
    if (broadcast?.source === "prerecorded" && (!preRecordedVideoUrl || preRecordedVideoError || broadcast.sourceMediaHasAudio === false)) {
      setStreamingError(getBroadcastReadiness().issues.join(" ") || "The selected video is not ready to broadcast.");
      setStreamingState("error");
      return;
    }

    try {
      streamingStopRequestedRef.current = false;
      setStreamingState("starting");
      setStreamingError("");
      const session = await createStreamingSession();
      streamingSessionIdRef.current = session.id;
      setStreamingSessionId(session.id);
      await startStreamingSession(session.id);
      await ensureAudioContextRunning();
      const hadBackstageRecording = Boolean(backstageRecorderRef.current);
      if (hadBackstageRecording) await stopBackstageRecording();
      const stream = createProgramCaptureStream();
      await preparePreRecordedPlayback();
      const recorder = createRecorder(stream);
      streamingRecorderRef.current = recorder;
      streamingChunkQueueRef.current = Promise.resolve();
      streamingReconnectAttemptsRef.current = 0;
      streamingReconnectInFlightRef.current = false;
      streamingStopRequestedRef.current = false;
      streamingInitialChunkRef.current = null;
      streamingPendingChunksRef.current = [];
      streamingReplayInFlightRef.current = false;
      recorder.ondataavailable = (event) => {
        if (event.data.size === 0) return;
        const chunk = event.data.slice(0, event.data.size, event.data.type || "video/webm");
        if (!streamingInitialChunkRef.current) {
          streamingInitialChunkRef.current = chunk;
        }
        const sessionId = streamingSessionIdRef.current;
        if (!sessionId || streamingReplayInFlightRef.current) {
          streamingPendingChunksRef.current.push(chunk);
          return;
        }
        streamingChunkQueueRef.current = streamingChunkQueueRef.current
          .then(() => sendStreamingChunk(sessionId, chunk))
          .catch((error) => {
            if (streamingStopRequestedRef.current) return;
            void reconnectLiveStream(error instanceof Error ? error.message : "Live stream chunk upload failed.");
          });
      };
      recorder.onstop = async () => {
        await streamingChunkQueueRef.current.catch(() => undefined);
        const sessionId = streamingSessionIdRef.current;
        if (sessionId) await stopStreamingSession(sessionId);
        streamingRecorderRef.current = null;
        streamingSessionIdRef.current = null;
        setStreamingSessionId(null);
        streamingReconnectAttemptsRef.current = 0;
        streamingReconnectInFlightRef.current = false;
        streamingStopRequestedRef.current = false;
        streamingStartedAtRef.current = null;
        streamingInitialChunkRef.current = null;
        streamingPendingChunksRef.current = [];
        streamingReplayInFlightRef.current = false;
        streamingDestinationRuntimeRef.current.clear();
        setStreamingNow(Date.now());
        streamingChunkQueueRef.current = Promise.resolve();
        stopProgramCompositor();
        setStreamingState((current) => (current === "error" ? "error" : "idle"));
      };
      recorder.onerror = (event) => {
        const mediaError = (event as ErrorEvent).error;
        const detail = mediaError?.name || mediaError?.message;
        const reason = `Live streaming stopped because the browser reported a recorder error${detail ? ` (${detail})` : ""}.`;
        setStreamingError(reason);
        onShowFailed(reason);
        setStreamingState("error");
        stopProgramCompositor();
      };
      recorder.start(1000);
      streamingStartedAtRef.current = Date.now();
      setStreamingNow(Date.now());
      setStreamingState("streaming");
      onShowStarted();
      void syncTpiBroadcastStatus("start");
      showModeToast(
        hadBackstageRecording ? "Backstage recording stopped — Go Live is on" : "Go Live is on",
        "live"
      );
      postRoomSignal(roomId, { type: "show-mode", roomId, mode: "live" });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Live stream could not start.";
      setStreamingError(reason);
      onShowFailed(reason);
      setStreamingState("error");
      if (streamingSessionIdRef.current) {
        void stopStreamingSession(streamingSessionIdRef.current);
      }
      streamingSessionIdRef.current = null;
      setStreamingSessionId(null);
      streamingReconnectAttemptsRef.current = 0;
      streamingReconnectInFlightRef.current = false;
      streamingStopRequestedRef.current = false;
      streamingStartedAtRef.current = null;
      streamingInitialChunkRef.current = null;
      streamingPendingChunksRef.current = [];
      streamingReplayInFlightRef.current = false;
      setStreamingNow(Date.now());
      stopProgramCompositor();
    }
  }

  function stopLiveStream(outcome: "completed" | "failed" = "completed") {
    const recorder = streamingRecorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      if (outcome === "failed") {
        onShowFailed(streamingError || "The broadcast stopped unexpectedly.");
      } else {
        onShowEnded();
      }
      void syncTpiBroadcastStatus("stop");
      streamingStartedAtRef.current = null;
      streamingInitialChunkRef.current = null;
      streamingPendingChunksRef.current = [];
      streamingReplayInFlightRef.current = false;
      setStreamingNow(Date.now());
      setStreamingState("idle");
      return;
    }
    streamingReconnectInFlightRef.current = false;
    streamingStopRequestedRef.current = true;
    if (outcome === "failed") {
      onShowFailed(streamingError || "The broadcast stopped unexpectedly.");
    } else {
      onShowEnded();
    }
    void syncTpiBroadcastStatus("stop");
    showEndedAtRef.current = Date.now();
    setStreamingState("stopping");
    recorder.stop();
  }

  function requestStopLiveStream() {
    if (streamingState === "streaming" || streamingState === "reconnecting" || streamingState === "starting") {
      setStopConfirmKind("live");
    }
  }

  function toggleLiveStream() {
    if (streamingState === "streaming" || streamingState === "starting" || streamingState === "reconnecting") {
      requestStopLiveStream();
      return;
    }
    const readiness = getBroadcastReadiness();
    if (!readiness.ready && broadcast?.source === "prerecorded") {
      setStreamingError(readiness.issues.join(" "));
      setStreamingState("error");
      return;
    }
    void startLiveStream();
  }

  async function startBackstageRecording(resume = false) {
    if (backstageStartInFlightRef.current || backstageRecorderRef.current) return;
    const backstageRecordingTitle = `${broadcast?.title ?? "Untitled recording"} - Backstage`;
    if (!(await confirmRecordingDestinationFallback(backstageRecordingTitle, "Backstage"))) return;
    backstageStartInFlightRef.current = true;
    try {
      backstageManuallyStoppedRef.current = false;
      // Backstage = the stage while the show is not live. The compositor's
      // stage output is recorded so staged participants and stage audio are
      // captured for content creation; when the show starts, the consumer
      // counting hands this exact stream over to the program recorder.
      await ensureAudioContextRunning();
      const stream = createProgramCaptureStream();
      const recorder = createRecorder(stream);
      const sessionId = `backstage-${Date.now()}`;
      const checkpoint: RecordingCheckpoint = {
        sessionId,
        broadcastId: broadcast?.id,
        title: `${broadcast?.title ?? "Untitled recording"} - Backstage`,
        source: "Backstage",
        startedAt: Date.now(),
        updatedAt: Date.now(),
        mimeType: recorder.mimeType || "video/webm",
        chunkCount: 0
      };
      backstageChunksRef.current = [];
      backstageStartedAtRef.current = checkpoint.startedAt;
      backstageSessionIdRef.current = sessionId;
      backstageCheckpointQueueRef.current = Promise.resolve();
      backstageCheckpointFailedRef.current = false;
      try {
        await saveRecordingCheckpoint(checkpoint);
      } catch {
        backstageCheckpointFailedRef.current = true;
      }
      const directFolderRecording = await openDirectFolderRecording(checkpoint.title, checkpoint.source);
      activeFolderRecordingRef.current = directFolderRecording;
      folderRecordingWriteQueueRef.current = Promise.resolve();
      backstageRecorderRef.current = recorder;
      let chunkIndex = 0;
      recorder.ondataavailable = (event) => {
        if (event.data.size === 0) return;
        if (!activeFolderRecordingRef.current || recordingStorage.keepLocalBackup || backstageCheckpointFailedRef.current) {
          backstageChunksRef.current.push(event.data);
        }
        queueDirectFolderChunk(event.data);
        if (backstageCheckpointFailedRef.current) return;
        const index = chunkIndex++;
        backstageCheckpointQueueRef.current = backstageCheckpointQueueRef.current
          .then(() => appendRecordingChunk(checkpoint, index, event.data))
          .catch(() => {
            backstageCheckpointFailedRef.current = true;
          });
      };
      recorder.onstop = async () => {
        await backstageCheckpointQueueRef.current;
        setRecordingSaveStatus((current) => current ? { ...current, phase: "preparing" } : current);
        const folderResult = await finalizeDirectFolderRecording();
        const persistedChunks = backstageCheckpointFailedRef.current ? [] : await loadRecordingChunks(sessionId).catch(() => []);
        const chunks = persistedChunks.length > 0 ? persistedChunks : backstageChunksRef.current;
        const durationMs = Date.now() - backstageStartedAtRef.current;
        setRecordingSaveStatus((current) => current ? { ...current, phase: "saving" } : current);
        const libraryId = `library-${Date.now()}`;
        const thumbnailUrl = compositeCanvasRef.current?.toDataURL("image/jpeg", 0.78);
        try {
          if (folderResult && !recordingStorage.keepLocalBackup) {
            await saveLibraryFileHandle(libraryId, folderResult.fileHandle);
            const file = await folderResult.fileHandle.getFile();
            onRecordingComplete({
              id: libraryId,
              broadcastId: broadcast?.id,
              title: `${broadcast?.title ?? "Untitled recording"} - Backstage`,
              duration: formatDuration(durationMs),
              completedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
              previewUrl: window.URL.createObjectURL(file),
              thumbnailUrl,
              fileHandleKey: libraryId,
              fileName: folderResult.fileName,
              fileSize: folderResult.fileSize,
              storageLocation: "folder",
              source: "Backstage"
            });
          } else {
            const blob = await ensurePlayableRecordingBlob(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
            if (!blob) throw new Error("The browser could not decode the completed backstage recording. The recovery checkpoint was kept.");
            const previewUrl = window.URL.createObjectURL(blob);
            await saveRecordingBlob(libraryId, blob);
            if (folderResult) await saveLibraryFileHandle(libraryId, folderResult.fileHandle);
            onRecordingComplete({
              id: libraryId,
              broadcastId: broadcast?.id,
              title: `${broadcast?.title ?? "Untitled recording"} - Backstage`,
              duration: formatDuration(durationMs),
              completedAt: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
              previewUrl,
              thumbnailUrl,
              recordingBlobKey: libraryId,
              ...(folderResult
                ? {
                    fileHandleKey: libraryId,
                    fileName: folderResult.fileName,
                    fileSize: folderResult.fileSize,
                    storageLocation: "folder" as const
                  }
                : {}),
              source: "Backstage"
            });
          }
          await deleteRecordingCheckpoint(sessionId).catch(() => undefined);
          setRecordingSaveStatus({
            phase: "saved",
            source: "Backstage",
            title: `${broadcast?.title ?? "Untitled recording"} - Backstage`,
            plannedDestination: describePlannedRecordingDestination(),
            destination: describeActualRecordingDestination(folderResult),
            fileName: folderResult?.fileName,
            fileSize: folderResult?.fileSize,
            durationLabel: formatDuration(durationMs),
            recordedAt: backstageStartedAtRef.current,
            savedAt: Date.now()
          });
          showModeToast("Backstage recording saved successfully", "backstage");
          setBackstageRecordingState("idle");
        } catch (saveError) {
          setRecordingError("Backstage recording finished, but the browser could not save it locally.");
          setRecordingSaveStatus((current) => ({
            ...(current ?? {
              phase: "failed" as const,
              source: "Backstage" as const,
              title: `${broadcast?.title ?? "Untitled recording"} - Backstage`,
              plannedDestination: describePlannedRecordingDestination(),
              destination: "Not saved",
              recordedAt: Date.now()
            }),
            phase: "failed",
            destination: "Not saved — the local save failed",
            reason: saveError instanceof Error ? saveError.message : "The browser could not save the backstage recording locally."
          }));
          showModeToast("Backstage recording could not be saved", "backstage");
          setBackstageRecordingState("error");
        } finally {
          backstageChunksRef.current = [];
          backstageSessionIdRef.current = null;
          backstageRecorderRef.current = null;
          stopProgramCompositor();
          backstageStopResolveRef.current?.();
          backstageStopResolveRef.current = null;
          backstageStopPromiseRef.current = null;
        }
      };
      recorder.onerror = () => {
        setRecordingError("Backstage recording stopped because the browser reported a recorder error.");
        setRecordingSaveStatus((current) => ({
          ...(current ?? {
            phase: "failed" as const,
            source: "Backstage" as const,
            title: checkpoint.title,
            plannedDestination: describePlannedRecordingDestination(),
            destination: "Not saved",
            recordedAt: checkpoint.startedAt
          }),
          phase: "failed",
          reason: "The browser reported a recorder error before the backstage recording was saved."
        }));
        setBackstageRecordingState("error");
      };
      recorder.start(1000);
      setRecordingError(
        recordingStorage.recordingDestination === "folder" && !recordingStorage.saveAutomatically
          ? "Automatic folder saving is off. This recording will be finalized in Local Browser Storage."
          : recordingStorage.recordingDestination === "folder" && !directFolderRecording
            ? "The selected folder is unavailable. This recording will use Local Browser Storage."
          : ""
      );
      setBackstageRecordingState("recording");
      setRecordingSaveStatus({
        phase: "recording",
        source: "Backstage",
        title: checkpoint.title,
        plannedDestination: describePlannedRecordingDestination(),
        destination: "Not saved yet — recording in progress",
        recordedAt: checkpoint.startedAt
      });
      showModeToast(resume ? "Backstage recording continues" : "Backstage is now recording", "backstage");
      postRoomSignal(roomId, { type: "show-mode", roomId, mode: "backstage" });
    } catch (error) {
      setRecordingError(error instanceof Error ? error.message : "Backstage recording could not start.");
      setBackstageRecordingState("error");
    } finally {
      backstageStartInFlightRef.current = false;
    }
  }

  function stopBackstageRecording(): Promise<void> {
    const recorder = backstageRecorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      setBackstageRecordingState("idle");
      return Promise.resolve();
    }
    if (backstageStopPromiseRef.current) return backstageStopPromiseRef.current;
    setBackstageRecordingState("stopping");
    setRecordingSaveStatus((current) => current ? { ...current, phase: "preparing" } : current);
    backstageStopPromiseRef.current = new Promise<void>((resolve) => {
      backstageStopResolveRef.current = resolve;
    });
    recorder.stop();
    return backstageStopPromiseRef.current;
  }

  function toggleBackstageRecording() {
    if (backstageRecordingState === "recording") {
      backstageManuallyStoppedRef.current = true;
      stopBackstageRecording();
      return;
    }
    if (backstageRecordingState === "idle" || backstageRecordingState === "error") {
      backstageManuallyStoppedRef.current = false;
      void startBackstageRecording(false);
    }
  }

  function requestStopBackstageRecording() {
    if (backstageRecordingState === "recording") {
      setStopConfirmKind("backstage");
      return;
    }
    toggleBackstageRecording();
  }

  function canLeaveLayoutEditor() {
    if (!layoutEditorOpen && !layoutEditorGuardRef.current && !layoutEditorSavingRef.current) return true;
    window.alert(layoutEditorSavingRef.current
      ? "Wait for the layout save to finish before leaving the Studio."
      : "Save or cancel the layout editor before leaving the Studio.");
    return false;
  }

  function exitStudio() {
    if (!canLeaveLayoutEditor()) return;
    setExitPending(true);
    backstageManuallyStoppedRef.current = true;

    // Show is over: expire this show's guest code so its invite links stop
    // working, and tell any still-connected guests the show has ended.
    setShowCodeEnded(true);
    if (showCode) {
      postRoomSignal(roomId, { type: "show-ended", roomId });
      void closeCurrentRoomCode();
    }

    if (streamingState === "streaming" || streamingState === "starting" || streamingState === "reconnecting") {
      stopLiveStream();
    }
    if (recordingState === "recording") {
      stopProgramRecording();
    }
    if (backstageRecordingState === "recording") {
      stopBackstageRecording();
    }
    if (
      (streamingState === "idle" || streamingState === "error") &&
      (recordingState === "idle" || recordingState === "error") &&
      (backstageRecordingState === "idle" || backstageRecordingState === "error")
    ) {
      onFinish();
    }
  }

  return (
    <div className={`studio ${leftOpen ? "" : "left-collapsed"} ${rightOpen ? "" : "right-collapsed"}`}>
      {backgroundMusicUrl && (
          <audio
          loop={backgroundMusicLoop}
          ref={backgroundMusicAudioRef}
          src={backgroundMusicUrl}
          onEnded={() => {
            setBackgroundMusicPlaying(false);
            window.dispatchEvent(new CustomEvent("studioflow:audio-ended", { detail: { category: "music" } }));
          }}
          onPause={() => setBackgroundMusicPlaying(false)}
          onPlay={() => setBackgroundMusicPlaying(true)}
        />
      )}
      {Object.entries(remoteGuestStreams).map(([guestId, stream]) => (
        <StreamAudio key={guestId} outputDeviceId={media.speakerDeviceId} stream={stream} />
      ))}
      {broadcast?.source === "prerecorded" && (
        <input
          ref={preRecordedReplacementInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
          hidden
          onChange={(event) => {
            void handlePreRecordedReplacement(event.currentTarget.files?.[0]);
            event.currentTarget.value = "";
          }}
        />
      )}
      <header className="studio-header">
        <LogoLockup compact />
        {tpiMode && (
          <button className="ghost-button tpi-back-button" onClick={() => { if (canLeaveLayoutEditor()) window.location.href = getTpiBackUrl(tpiMode); }}>
            Back to TPI
          </button>
        )}
        {tpiMode && <span className="tpi-mode-badge">{tpiMode === "live" ? "Live Video" : "Podcast"}</span>}
        <span>{broadcast?.title ?? "Untitled recording"}</span>
        <button className="icon-button" onClick={() => onOpenSettings("general")}><Settings size={17} /></button>
        <div className="header-spacer" />
        <button className="outline-button add-destination-button" onClick={onAddDestination}>Add destination</button>
        <button className="outline-button rtmp-settings-button" onClick={() => setRtmpModalOpen(true)}>
          RTMP
        </button>
        <button
          className={`go-live-button ${streamingState === "streaming" || streamingState === "reconnecting" ? "streaming" : ""}`}
          disabled={streamingState === "starting" || streamingState === "stopping"}
          onClick={toggleLiveStream}
        >
          {streamingState === "streaming"
            ? "End live"
            : streamingState === "reconnecting"
              ? "Reconnecting"
              : streamingState === "starting"
                ? "Starting"
                : streamingState === "stopping"
                  ? "Stopping"
                  : "Go live"}
        </button>
        <button className={`record-button ${recordingState === "recording" ? "recording" : ""}`} onClick={requestStopProgramRecording}>
          {recordingState === "recording" ? "Stop" : recordingState === "stopping" ? "Saving" : "Record"}
        </button>
      </header>
      <button
        aria-label={leftOpen ? "Hide scenes panel" : "Show scenes panel"}
        className="studio-panel-handle studio-panel-handle-left"
        onClick={() => setLeftOpen((open) => !open)}
        title={leftOpen ? "Hide scenes panel" : "Show scenes panel"}
      >
        {leftOpen ? "<" : ">"}
      </button>
      <button
        aria-label={rightOpen ? "Hide production tools" : "Show production tools"}
        className="studio-panel-handle studio-panel-handle-right"
        onClick={() => setRightOpen((open) => !open)}
        title={rightOpen ? "Hide production tools" : "Show production tools"}
      >
        {rightOpen ? ">" : "<"}
      </button>
      <aside className="scene-panel">
        <h2>Scenes</h2>
        <div className="my-scenes-row">
          <span><ChevronDown size={16} /> My Scenes</span>
          <button aria-label="Scene options" onClick={() => setScenePanelAddOpen((open) => !open)}><MoreVertical size={18} /></button>
        </div>
        {scenePanelAddOpen && (
          <div className="scene-panel-add-menu" role="menu">
            <button className="production-menu-item production-menu-item-scene" onClick={() => addProductionItem("scene")}><Users size={16} /> Production Scene</button>
            <button className="production-menu-item production-menu-item-script" onClick={() => addProductionItem("teleprompter-script")}><FileText size={16} /> Teleprompter Script</button>
            <button className="production-menu-item production-menu-item-timer" onClick={() => addProductionItem("timer")}><Gauge size={16} /> Countdown Timer</button>
            <button className="production-menu-item production-menu-item-music" onClick={() => addProductionItem("music")}><Music2 size={16} /> Background Music</button>
            <button className="production-menu-item production-menu-item-video" onClick={() => addProductionItem("video-clip")}><FileVideo size={16} /> Video Clip</button>
            <button className="production-menu-item production-menu-item-nova" onClick={openNovaEdit}><Sparkles size={16} /> Open Nova Edit</button>
          </div>
        )}
        {scenePanelScriptPickerOpen && (
          <div className="scene-panel-add-menu scene-panel-script-picker" role="dialog" aria-label="Choose a teleprompter script">
            <div className="scene-panel-script-picker-heading">
              <strong>Choose a teleprompter script</strong>
              <button type="button" aria-label="Close script picker" onClick={() => setScenePanelScriptPickerOpen(false)}>×</button>
            </div>
            {studioScripts.length === 0 ? (
              <p className="scene-panel-script-picker-empty">Create a script in Teleprompter before adding it to My Scenes.</p>
            ) : studioScripts.map((script) => (
              <button className="production-menu-item production-menu-item-script" key={script.id} onClick={() => addTeleprompterScriptPanelItem(script.id)}>
                <FileText size={16} />
                <span><strong>{script.title}</strong><small>{script.body.trim() ? "Ready to read" : "Empty script"}</small></span>
              </button>
            ))}
          </div>
        )}
        <div
          className="scene-panel-items"
          data-tpi-scenes-panel="true"
          ref={scenePanelListRef}
          onDragOver={(event) => updateScenePanelDropPosition(event)}
          onDrop={(event) => { event.preventDefault(); if (scenePanelDraggingId) dropScenePanelItem(); else dropExternalScenePanelItem(event); }}
          onDragEnd={() => { finishScenePanelDrag(); setScenePanelExternalDropIndex(null); }}
        >
          {scenePanelItems.map((item, index) => {
            const slotIndex = scenePanelDraggingId ? scenePanelSlotIndex(item.id, scenePanelDraggingId) : index;
            return (
              <Fragment key={item.id}>
                {scenePanelDraggingId && item.id !== scenePanelDraggingId && scenePanelDropIndex === slotIndex && (
                  <div className="scene-panel-drop-placeholder" aria-hidden="true" data-tpi-scene-drop-placeholder="true"><span>Move here</span></div>
                )}
                {!scenePanelDraggingId && scenePanelExternalDropIndex === index && (
                  <div className="scene-panel-drop-placeholder script-drop-placeholder" aria-hidden="true" data-tpi-scene-drop-placeholder="true"><span>Place script here</span></div>
                )}
                <ScenePanelCard
                  item={item}
                  available={item.kind !== "teleprompter-script" || Boolean(item.teleprompterScriptId && studioScripts.some((script) => script.id === item.teleprompterScriptId))}
                  selected={item.kind === "teleprompter-script" ? prompterScriptId === item.teleprompterScriptId : item.kind === "timer" ? ringTimer.endsAt !== null : item.kind === "video-clip" ? false : item.kind === "nova-presentation" ? activeNovaPresentation?.id === item.novaPresentation?.id : panelScene(item)?.id === activeSceneId}
                  menuOpen={scenePanelMenuId === item.id}
                  dragging={scenePanelDraggingId === item.id}
                  onSelect={() => {
                    setScenePanelMenuId(null);
                    if (scenePanelSuppressClickRef.current) {
                      scenePanelSuppressClickRef.current = false;
                      return;
                    }
                    previewScenePanelItem(item);
                  }}
                  onMenu={() => {
                    if (item.kind === "music") {
                      emitSceneMusicCommand("menu", item);
                      return;
                    }
                    setScenePanelMenuId((current) => current === item.id ? null : item.id);
                  }}
                  onOpenNovaEdit={item.kind === "nova-presentation" && item.novaPresentationId ? () => { if (canLeaveLayoutEditor()) { setScenePanelMenuId(null); onOpenNovaPresentation(item.novaPresentationId as string); } } : undefined}
                  onEditLayout={() => editSceneLayout(item)}
                  onContextMenu={() => {
                    if (item.kind === "music") {
                      emitSceneMusicCommand("menu", item);
                      return;
                    }
                    setScenePanelMenuId(item.id);
                  }}
                  onRename={() => renameScenePanelItem(item)}
                  onSkip={() => toggleScenePanelSkip(item)}
                  onRemove={() => removeScenePanelItem(item)}
                  onDragStart={() => startScenePanelDrag(item.id)}
                  onDragEnd={finishScenePanelDrag}
                />
              </Fragment>
            );
          })}
          {scenePanelDraggingId && scenePanelDropIndex === scenePanelItems.length - 1 && (
            <div className="scene-panel-drop-placeholder" aria-hidden="true" data-tpi-scene-drop-placeholder="true"><span>Move here</span></div>
          )}
          {!scenePanelDraggingId && scenePanelExternalDropIndex === scenePanelItems.length && (
            <div className="scene-panel-drop-placeholder script-drop-placeholder" aria-hidden="true" data-tpi-scene-drop-placeholder="true"><span>Place script here</span></div>
          )}
        </div>
        <div className="scene-panel-footer">
          <button className="scene-panel-add-button" onClick={() => setScenePanelAddOpen((open) => !open)}><Plus size={16} /> Add production item</button>
          <button className="scene-panel-rehearsal-button" onClick={sceneRehearsal.active ? stopSceneRehearsal : startSceneRehearsal} disabled={!sceneRehearsal.active && !scenePanelItems.some((item) => item.opening && !item.skipped)}>
            {sceneRehearsal.active ? <Square size={15} /> : <Play size={15} />} {sceneRehearsal.active ? "Stop Sequence" : "Play Sequence"}
          </button>
        </div>
      </aside>
      <section className="stage-area">
        {backstageNoticeVisible && (
          <div className="backstage-recording-toast" role="note">
            <Video size={16} />
            <span>
              <strong>Backstage is recorded.</strong> Audio and video from everyone in backstage are recorded and saved for content creation.
            </span>
          </div>
        )}
        <div
          ref={programStageRef}
          className={`program-stage${programOutput.orientation === "portrait" ? " orientation-portrait" : ""}${generalSettings.shiftVideosForOverlays && (activeComment || activeBanner) ? " shift-videos-for-overlays" : ""} background-${visualStageBackground}${ringTimer.endsAt !== null ? (Date.now() >= ringTimer.endsAt ? " ring-timer-active ring-timer-fade" : " ring-timer-active") : ""}`}
          style={
            visualStageBackground === "custom-image" && customBackground?.previewUrl && !customBackgroundIsVideo
              ? { "--stage-accent": styleSettings.accentColor, backgroundImage: `url(${customBackground.previewUrl})`, backgroundSize: "cover", backgroundPosition: "center" } as CSSProperties
              : selectedBackgroundAsset?.image
                ? { "--stage-accent": styleSettings.accentColor, backgroundImage: `url(${selectedBackgroundAsset.image})`, backgroundSize: "cover", backgroundPosition: "center" } as CSSProperties
                : { "--stage-accent": styleSettings.accentColor } as CSSProperties
          }
        >
          {generalSettings.showInformativeMessages && modeToast && (
            <div className={`mode-toast ${modeToast.tone}`} key={modeToast.key} role="status">
              <span className="mode-dot" />
              {modeToast.text}
            </div>
          )}
          {selectedBackground === "custom-image" && customBackgroundIsVideo && customBackground?.previewUrl && (
            <video
              autoPlay
              className="stage-background-video"
              loop
              muted
              playsInline
              src={customBackground.previewUrl}
            />
          )}
          {ringTimer.endsAt !== null && <div className="stage-countdown-dim" />}
          {ringTimer.endsAt !== null && (
            <canvas ref={ringTimerDomCanvasRef} className="stage-ring-timer" height={420} width={420} />
          )}
          {activeScene?.kind !== "demo" && activeVideoClipUrl ? (
            <video
              autoPlay
              className="stage-video contain"
              key={`${activeScene?.id ?? "clip"}-${activeVideoClipUrl}`}
              onEnded={() => finishVideoClipPlayback(activeScene?.kind)}
              onError={() => finishVideoClipPlayback(activeScene?.kind)}
              onLoadedData={(event) => { void event.currentTarget.play().catch(() => undefined); }}
              playsInline
              ref={stageClipVideoRef}
              src={activeVideoClipUrl}
            />
          ) : activeScene?.kind !== "demo" ? (
            <div className="stage-scene-placeholder">
              <FileVideo size={44} />
              <strong>{activeScene?.title ?? "Scene"}</strong>
              <span>Add a video clip from Media assets to play it here.</span>
            </div>
          ) : null}
          {activeScene?.kind === "demo" && (media.screenStream || presentedMedia || activeNovaPresentation) ? (
            <div className="stage-share-layout">
              <div className="stage-share-media">
                {media.screenStream ? (
                  <StreamVideo stream={media.screenStream} className="stage-video contain" />
                ) : activeNovaPresentation ? (
                  <NovaPresentationCanvas presentation={activeNovaPresentation} slideIndex={activeNovaSlideIndex} className="stage-video contain" />
                ) : presentedMedia?.kind === "video" ? (
                  <video className="stage-video contain" autoPlay loop muted playsInline src={presentedMedia.url} />
                ) : presentedMedia?.kind === "pdf" && presentedPdfDataUrl ? (
                  <img className="stage-video contain" src={presentedPdfDataUrl} alt={`${presentedMedia.title}, page ${presentedMedia.page ?? 1}`} />
                ) : presentedMedia ? (
                  <img className="stage-video contain" src={presentedMedia.url} alt={presentedMedia.title} />
                ) : null}
                {activeNovaPresentation && !media.screenStream && (
                  <div className="stage-nova-controls" role="group" aria-label="Nova presentation controls">
                    <button type="button" onClick={() => setActiveNovaSlideIndex((index) => Math.max(0, index - 1))} disabled={activeNovaSlideIndex === 0}>Previous</button>
                    <span>Slide {activeNovaSlideIndex + 1} of {activeNovaPresentation.slides.length}</span>
                    <button type="button" onClick={() => setActiveNovaSlideIndex((index) => Math.min(activeNovaPresentation.slides.length - 1, index + 1))} disabled={activeNovaSlideIndex >= activeNovaPresentation.slides.length - 1}>Next</button>
                  </div>
                )}
              </div>
              {(stageHasHost || stagedGuests.length > 0) && (
                <div className="stage-share-rail">
                  {stageHasHost && (
                    <div className="stage-share-tile">
                      {virtualBackgroundActive ? (
                        <VirtualBackgroundCanvas ref={virtualBackgroundCanvasRef} stream={media.cameraEnabled ? media.userStream : null} backgroundId={visualEffects.backgroundId} className="program-live-video" mirrored={cameraMirrored} />
                      ) : (
                        <StreamVideo stream={media.cameraEnabled ? media.userStream : null} className={`program-live-video ${cameraMirrored ? "mirrored" : ""}`} style={{ filter: visualEffectsFilter(visualEffects) }} />
                      )}
                      {generalSettings.showAudioAvatars && (!media.userStream || !media.cameraEnabled) && <ReactiveStudioAvatar src={avatarUrl} name={profile.displayName} level={hostVoiceLevel} className={`program-live-avatar ${styleSettings.cameraFallbackStyle}`} />}
                      {styleSettings.showDisplayNames && (
                        <div className={`program-live-nameplate ${styleSettings.nameplateStyle} theme-${styleSettings.theme} ${styleSettings.roundedCorners ? "" : "square"}`} style={getStyleCssVariables(styleSettings)}>
                          <strong>{profile.displayName}</strong>
                          {styleSettings.showHeadlines && profile.headline && <span>{profile.headline}</span>}
                        </div>
                      )}
                    </div>
                  )}
                  {stagedGuests.map((guest) => {
                    const remoteStream = remoteGuestStreams[guest.id] ?? null;
                    return (
                      <div className="stage-share-tile" key={guest.id}>
                        <StreamVideo stream={guest.cameraEnabled ? remoteStream : null} className="program-live-video" />
                        {generalSettings.showAudioAvatars && (!remoteStream || !guest.cameraEnabled) && <div className={`program-live-avatar ${styleSettings.cameraFallbackStyle}`}>{getInitials(guest.displayName)}</div>}
                        {styleSettings.showDisplayNames && (
                          <div className={`program-live-nameplate ${styleSettings.nameplateStyle} theme-${styleSettings.theme} ${styleSettings.roundedCorners ? "" : "square"}`} style={getStyleCssVariables(styleSettings)}>
                            <strong>{guest.displayName}</strong>
                            {styleSettings.showHeadlines && guest.headline && <span>{guest.headline}</span>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {extraCameraOnStage && (
                    <div className="stage-share-tile">
                      <StreamVideo stream={media.extraCameraStream} className="program-live-video" />
                      <div className={`program-live-nameplate theme-${styleSettings.theme} ${styleSettings.roundedCorners ? "" : "square"}`} style={getStyleCssVariables(styleSettings)}>Extra camera</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : activeScene?.kind === "demo" && (stageHasHost || stageHasRemoteGuests || extraCameraOnStage) ? (
            <div className={`program-live-grid layout-${getLayoutKey(activeScene?.layout)} count-${(stageHasHost ? 1 : 0) + stagedGuests.length + (extraCameraOnStage ? 1 : 0)}${activeCustomLayout ? " custom-layout" : ""}`}>
              {stageHasHost && (
                <div className="program-live-tile" style={customLayoutSlotStyle(activeCustomLayout, "camera")}>
                  {virtualBackgroundActive ? (
                    <VirtualBackgroundCanvas ref={virtualBackgroundCanvasRef} stream={media.cameraEnabled ? media.userStream : null} backgroundId={visualEffects.backgroundId} className="program-live-video" mirrored={cameraMirrored} />
                  ) : (
                    <StreamVideo stream={media.cameraEnabled ? media.userStream : null} className={`program-live-video ${cameraMirrored ? "mirrored" : ""}`} />
                  )}
                  {generalSettings.showAudioAvatars && (!media.userStream || !media.cameraEnabled) && <ReactiveStudioAvatar src={avatarUrl} name={profile.displayName} level={hostVoiceLevel} className={`program-live-avatar ${styleSettings.cameraFallbackStyle}`} />}
                  {styleSettings.showDisplayNames && (
                    <div className={`program-live-nameplate ${styleSettings.nameplateStyle} theme-${styleSettings.theme} ${styleSettings.roundedCorners ? "" : "square"}`} style={getStyleCssVariables(styleSettings)}>
                      <strong>{profile.displayName}</strong>
                      {styleSettings.showHeadlines && profile.headline && <span>{profile.headline}</span>}
                    </div>
                  )}
                </div>
              )}
              {stagedGuests.map((guest, guestIndex) => {
                const remoteStream = remoteGuestStreams[guest.id] ?? null;
                return (
                  <div className="program-live-tile" key={guest.id} style={customLayoutSlotStyle(activeCustomLayout, "guest-grid", guestIndex, stagedGuests.length)}>
                    <StreamVideo stream={guest.cameraEnabled ? remoteStream : null} className="program-live-video" />
                    {generalSettings.showAudioAvatars && (!remoteStream || !guest.cameraEnabled) && <div className={`program-live-avatar ${styleSettings.cameraFallbackStyle}`}>{getInitials(guest.displayName)}</div>}
                    {styleSettings.showDisplayNames && (
                      <div className={`program-live-nameplate ${styleSettings.nameplateStyle} theme-${styleSettings.theme} ${styleSettings.roundedCorners ? "" : "square"}`} style={getStyleCssVariables(styleSettings)}>
                        <strong>{guest.displayName}</strong>
                        {styleSettings.showHeadlines && guest.headline && <span>{guest.headline}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
              {extraCameraOnStage && (
                <div className="program-live-tile" style={customLayoutSlotStyle(activeCustomLayout, "camera")}>
                  <StreamVideo stream={media.extraCameraStream} className="program-live-video" />
                  <div className={`program-live-nameplate theme-${styleSettings.theme} ${styleSettings.roundedCorners ? "" : "square"}`} style={getStyleCssVariables(styleSettings)}>Extra camera</div>
                </div>
              )}
            </div>
          ) : null}
          {stageHasHost && !media.userStream && (
            <div className="stage-connect-panel">
              <Video size={34} />
              <strong>Camera and microphone are not connected</strong>
              <button className="outline-button" onClick={media.requestMedia}>Connect devices</button>
              {media.error && <small>{media.error}</small>}
            </div>
          )}
          <button className="quality-badge quality-button" onClick={() => onOpenSettings("general")}>1080p</button>
          {showLogo && (
            <div className={`stage-logo ${logoPlacement}`}>
              {customLogo?.previewUrl ? (
                <img src={customLogo.previewUrl} alt={customLogo.title} />
              ) : (
                <img alt="StudioFlow" src={sfIconLogo} />
              )}
            </div>
          )}
          {activeOverlay?.previewUrl && <img className="stage-overlay-image" src={activeOverlay.previewUrl} alt={activeOverlay.title} />}
          {widgetRows.length > 0 && (
            <div className={`stage-widget-stack ${widgetSettings.placement}`} style={getStyleCssVariables(styleSettings)}>
              {widgetRows.map((row) => (
                <div className="stage-widget-row" key={row.label}>
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </div>
              ))}
            </div>
          )}
          {activeComment && (
            <div className="stage-comment" style={getStyleCssVariables(styleSettings)}>
              <strong>{activeComment.author}</strong>
              <span>{activeComment.text}</span>
            </div>
          )}
          {activeBanner && (
            scrollAcrossTicker ? (
              <div className={`stage-banner stage-banner-ticker theme-${styleSettings.theme}`} style={getStyleCssVariables(styleSettings)} aria-label={activeBanner.text}>
                <div className="stage-banner-ticker-track">
                  <span>{activeBanner.text}</span>
                  <span aria-hidden="true">{activeBanner.text}</span>
                </div>
              </div>
            ) : (
              <div className={`stage-banner theme-${styleSettings.theme} ${styleSettings.roundedCorners ? "" : "square"}`} style={getStyleCssVariables(styleSettings)}>{activeBanner.text}</div>
            )
          )}
          {generalSettings.showInformativeMessages && activeScene?.kind === "demo" && activeScene.layout && layoutLabelVisibleUntil > Date.now() && (
            <div className="stage-layout-badge flash">{activeScene.layout}</div>
          )}
          {recordingState === "recording" && <div className="recording-badge"><CircleDot size={14} /> Recording</div>}
          {backstageRecordingState === "recording" && recordingState !== "recording" && (
            <div className="backstage-badge"><CircleDot size={14} /> Backstage recording</div>
          )}
          {(streamingState === "streaming" || streamingState === "reconnecting") && (
            <div className={`live-badge ${streamingState === "reconnecting" ? "reconnecting" : ""}`}>
              <CircleDot size={14} /> Live
              {streamingState === "reconnecting" ? <strong>Reconnecting</strong> : null}
              <span>{formatDuration(streamingStartedAtRef.current ? streamingNow - streamingStartedAtRef.current : 0)}</span>
              {streamingHealth ? <span>{formatDataSize(streamingHealth.bytesReceived)}</span> : null}
            </div>
          )}
          {recordingState === "error" && recordingError && <div className="stage-error">{recordingError}</div>}
          {backstageRecordingState === "error" && recordingError && <div className="stage-error">{recordingError}</div>}
          {broadcast?.source === "prerecorded" && preRecordedVideoError && (
            <div className="stage-error live-error">
              <strong>The video for this scheduled broadcast is no longer accessible.</strong>
              <span>{preRecordedVideoError}</span>
              <button className="outline-button compact-action" type="button" onClick={() => preRecordedReplacementInputRef.current?.click()} disabled={preRecordedReplacementBusy}>
                {preRecordedReplacementBusy ? "Checking video…" : "Re-select video"}
              </button>
            </div>
          )}
          {streamingState === "error" && streamingError && <div className="stage-error live-error">{streamingError}</div>}
          {layoutEditorOpen && layoutEditorDraft && (
            <LayoutEditor
              layout={layoutEditorDraft}
              onChange={setLayoutEditorDraft}
              onSave={() => saveLayoutEditor(false)}
              onSaveAsNew={() => saveLayoutEditor(true)}
              onCancel={closeLayoutEditor}
              onReset={resetLayoutEditor}
              saving={layoutEditorSaving}
              saveError={layoutEditorSaveError}
            />
          )}
        </div>
        <div className="layout-controls-row">
          <div ref={layoutStripRef} className="layout-strip" aria-label="Video layout editor" data-tpi-layout-editor="true" tabIndex={-1}>
            {visibleLayoutOptions.map((layout) => {
              const customLayout = availableCustomLayouts.find((item) => customLayoutLabel(item) === layout);
              return (
                <div className={`layout-option ${customLayout ? "custom" : ""}`} key={layout}>
                  <button
                    aria-label={layout}
                    aria-pressed={activeScene?.layout === layout}
                    className={`layout-button ${customLayout ? "custom-layout-button" : ""} ${activeScene?.layout === layout ? "selected" : ""}`}
                    onClick={() => updateActiveSceneLayout(layout)}
                    title={layout}
                    type="button"
                  >
                    <span className={`layout-button-preview ${customLayout ? "custom" : getLayoutKey(layout)}`} aria-hidden="true">
                      <span />
                      <span />
                      <span />
                      <span />
                    </span>
                  </button>
                  {customLayout && (
                    <button
                      aria-label={`Edit ${layout}`}
                      className="layout-custom-edit-button"
                      onClick={(event) => { event.stopPropagation(); openCustomLayoutEditor(customLayout); }}
                      title={`Edit ${layout}`}
                      type="button"
                    >
                      <Pencil size={11} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <button className={`layout-edit-button ${layoutEditorOpen ? "active" : ""}`} onClick={openLayoutEditor} type="button" aria-label="Edit custom video layout">
            <Pencil size={15} /> Edit layout
          </button>
        </div>
        {!layoutEditorOpen && layoutEditorSaveError && <div className="stage-error" role="alert">{layoutEditorSaveError}</div>}
        <div className="participants">
          <div
            aria-label={`${hostOnStage ? "Remove" : "Add"} ${profile.displayName || "host"} ${hostOnStage ? "from" : "to"} stage`}
            className={`participant-card owner-participant-card ${hostOnStage ? "on-stage" : ""}`}
            role="button"
            tabIndex={0}
            style={{ position: "relative" }}
            onClick={() => {
              setHostOnStage((current) => !current);
              setHostMenuOpen(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                setHostOnStage((current) => !current);
                setHostMenuOpen(false);
              }
            }}
          >
            <StreamVideo stream={media.cameraEnabled ? media.userStream : null} className={`participant-video ${cameraMirrored ? "mirrored" : ""}`} />
            {generalSettings.showAudioAvatars && !media.cameraEnabled && <StudioAvatar src={avatarUrl} name={profile.displayName} className="participant-avatar" />}
            <span className="participant-stage-action">{hostOnStage ? "Remove" : "Add to stage"}</span>
            <span>{profile.displayName}</span>
            {profile.headline && <small>{profile.headline}</small>}
            <button
              aria-label="Host options"
              className="scene-menu-trigger"
              ref={hostMenuTriggerRef}
              style={{ position: "absolute", right: 6, top: 6 }}
              onClick={(event) => {
                event.stopPropagation();
                setHostMenuOpen((current) => !current);
              }}
            >
              <MoreVertical size={15} />
            </button>
            {hostMenuOpen && typeof document !== "undefined" && createPortal(
              <div
                ref={hostMenuRef}
                className="scene-action-menu host-participant-action-menu"
                style={{
                  top: hostMenuPlacement?.top ?? 0,
                  left: hostMenuPlacement?.left ?? 0,
                  maxWidth: `${hostMenuPlacement?.maxWidth ?? Math.max(0, window.innerWidth - 24)}px`,
                  visibility: hostMenuPlacement ? "visible" : "hidden",
                  zIndex: 1000
                }}
                onClick={(event) => event.stopPropagation()}
              >
                <button onClick={() => {
                  const nextName = window.prompt("Display name", profile.displayName);
                  if (nextName !== null) setProfile((current) => ({ ...current, displayName: nextName }));
                  setHostMenuOpen(false);
                }}><Pencil size={16} /> Edit name</button>
                <button onClick={() => { onOpenAvatarEditor(); setHostMenuOpen(false); }}><UserRound size={16} /> Edit avatar</button>
                <button onClick={() => { onOpenSettings("visual"); setHostMenuOpen(false); }}><Sparkles size={16} /> Visual effects</button>
                <button onClick={() => { onOpenSettings("audio"); setHostMenuOpen(false); }}><Mic size={16} /> Edit mic settings</button>
                <button onClick={() => { media.toggleCamera(); setHostMenuOpen(false); }}>{media.cameraEnabled ? <VideoOff size={16} /> : <Video size={16} />} {media.cameraEnabled ? "Stop camera" : "Start camera"}</button>
                <button onClick={() => { media.toggleMic(); setHostMenuOpen(false); }}>{media.micEnabled ? <MicOff size={16} /> : <Mic size={16} />} {media.micEnabled ? "Stop mic" : "Start mic"}</button>
              </div>
            , document.body)}
          </div>
          {guestPresences.map((guest) => {
            const staged = stagedGuestIds.includes(guest.id);
            const remoteStream = remoteGuestStreams[guest.id] ?? null;
            const connectionState = remoteGuestConnectionStates[guest.id] ?? (remoteStream ? "connected" : "waiting");
            const connectionLabel = remoteStream
              ? "Media connected"
              : connectionState === "failed"
                ? "Media failed"
                : connectionState === "disconnected" || connectionState === "closed"
                  ? "Media disconnected"
                  : connectionState === "connecting"
                    ? "Connecting media"
                    : "Waiting for media";
            return (
              <button
                aria-label={`${staged ? "Remove" : "Add"} ${guest.displayName} ${staged ? "from" : "to"} stage`}
                className={`participant-card remote-guest-card ${staged ? "on-stage" : ""}`}
                key={guest.id}
                onClick={() => toggleGuestOnStage(guest.id)}
              >
                <StreamVideo stream={guest.cameraEnabled ? remoteStream : null} className="participant-video" />
                {generalSettings.showAudioAvatars && (!remoteStream || !guest.cameraEnabled) && <span className="participant-avatar"><UserRound size={24} /></span>}
                <span className="participant-stage-action">{staged ? "Remove" : "Add to stage"}</span>
                <span>{guest.displayName}</span>
                {guest.headline && <small>{guest.headline}</small>}
                <small className={`guest-connection-label ${remoteStream ? "connected" : connectionState === "failed" ? "failed" : ""}`}>
                  {connectionLabel}
                </small>
                <span className="participant-status">
                  {guest.micEnabled ? <Mic size={15} /> : <MicOff size={15} />}
                  {guest.cameraEnabled ? <Video size={15} /> : <VideoOff size={15} />}
                </span>
              </button>
            );
          })}
          <button className="invite-card backstage-invite-card" onClick={() => setPresentOpen(!presentOpen)}>
            <MonitorUp size={24} /> Present or invite
          </button>
          {presentOpen && (
            <div className="present-menu">
              <button onClick={() => choosePresentedMedia("pdf")}><FileText size={16} /> Slides and PDFs</button>
              <button onClick={() => { setExtraCameraOpen(true); setPresentOpen(false); }}><Video size={16} /> Extra camera</button>
              <button onClick={() => choosePresentedMedia("video")}><FileVideo size={16} /> Video file</button>
              <button onClick={() => choosePresentedMedia("image")}><Image size={16} /> Image file</button>
              {presentedMedia && <button onClick={clearPresentedMedia}><Trash2 size={16} /> Remove presented media</button>}
              {presentedMedia?.kind === "pdf" && (
                <div className="present-pdf-controls">
                  <span>{pdfBusy ? "Rendering page…" : `Page ${presentedMedia.page ?? 1} of ${presentedMedia.pageCount ?? 1}`}</span>
                  <div>
                    <button disabled={pdfBusy || (presentedMedia.page ?? 1) <= 1} onClick={() => changePdfPage(-1)}>Previous</button>
                    <button disabled={pdfBusy || (presentedMedia.page ?? 1) >= (presentedMedia.pageCount ?? 1)} onClick={() => changePdfPage(1)}>Next</button>
                  </div>
                </div>
              )}
              {pdfRenderError && <small className="present-error">{pdfRenderError}</small>}
              <button onClick={startPresentedMedia}><ScreenShare size={16} /> Share screen</button>
              <button onClick={() => setInviteOpen(true)}><Users size={16} /> Invite guest</button>
            </div>
          )}
          <input
            ref={presentationFileInputRef}
            type="file"
            accept={presentationPickerKind === "image" ? "image/*" : presentationPickerKind === "video" ? "video/*" : "application/pdf,.pdf"}
            onChange={handlePresentedMediaFile}
            hidden
          />
          {extraCameraOpen && (
            <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setExtraCameraOpen(false); }}>
              <div className="modal narrow" role="dialog" aria-modal="true" aria-labelledby="extra-camera-title">
                <div className="modal-head">
                  <div>
                    <h1 id="extra-camera-title">Extra camera</h1>
                    <p>Select a second available video input without replacing the primary camera.</p>
                  </div>
                  <button className="icon-button" onClick={() => setExtraCameraOpen(false)} aria-label="Close Extra camera">×</button>
                </div>
                <label>
                  Camera
                  <select value={extraCameraPickerId} onChange={(event) => setExtraCameraPickerId(event.target.value)} disabled={extraCameraChoices.length === 0}>
                    <option value="">{extraCameraChoices.length === 0 ? "No additional camera detected" : "Select a camera"}</option>
                    {extraCameraChoices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
                  </select>
                </label>
                {media.error && <small className="present-error">{media.error}</small>}
                {media.extraCameraStream && <StreamVideo stream={media.extraCameraStream} className="extra-camera-preview" />}
                <div className="modal-actions">
                  <button className="outline-button" onClick={() => media.refreshDevices()}>Refresh devices</button>
                  <button className="outline-button" disabled={!media.extraCameraStream} onClick={() => { setExtraCameraOnStage(false); media.stopExtraCamera(); }}>Stop extra camera</button>
                  <button className="primary-action" disabled={!extraCameraPickerId || extraCameraPickerId === media.cameraDeviceId} onClick={() => { void media.startExtraCamera(extraCameraPickerId); }}>Start extra camera</button>
                  <button className={extraCameraOnStage ? "selected-action" : "outline-button"} disabled={!media.extraCameraStream} onClick={() => setExtraCameraOnStage((current) => !current)}>{extraCameraOnStage ? "Remove from stage" : "Add to stage"}</button>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="production-bar">
          <button className={!media.micEnabled ? "danger-active" : ""} onClick={media.toggleMic}>
            {media.micEnabled ? <Mic size={22} /> : <MicOff size={22} />}
          </button>
          <button className={!media.cameraEnabled ? "danger-active" : ""} onClick={media.toggleCamera}>
            {media.cameraEnabled ? <Video size={22} /> : <VideoOff size={22} />}
          </button>
          <button className={media.screenStream ? "selected-action" : ""} onClick={media.screenStream ? media.stopScreenShare : startPresentedMedia}>
            <MonitorUp size={22} />
          </button>
          <button className={inviteOpen ? "selected-action" : ""} onClick={() => setInviteOpen(true)}><Users size={22} /></button>
          <button className={teleprompterOpen ? "selected-action" : ""} onClick={() => setTeleprompterOpen(true)} title="Teleprompter">
            <BookOpenText size={22} />
          </button>
          <button aria-label="Studio settings" onClick={() => onOpenSettings("general")}><Settings size={22} /></button>
          <button className={backstageRecordingState === "recording" ? "backstage-action" : ""} onClick={requestStopBackstageRecording} title="Backstage recording">
            <ClipboardList size={22} />
          </button>
          <button className={recordingState === "recording" ? "recording-action" : ""} onClick={requestStopProgramRecording}>
            {recordingState === "recording" ? <CircleDot size={22} /> : <Radio size={22} />}
          </button>
          <button className="exit-button" onClick={exitStudio}>{exitPending ? "Saving" : "Exit"}</button>
        </div>
      </section>
      <aside className="asset-panel">
        <div className="brand-row">Brand 1 <ChevronDown size={15} /></div>
        {rightTab === "Banners" ? (
          <div className="banner-panel">
            <AssetSection title="Banners" items={[]}>
              <label className="banner-compose">
                <span>Banner text</span>
                <textarea
                  value={bannerDraft}
                  onChange={(event) => setBannerDraft(event.currentTarget.value)}
                  placeholder="Add a lower-third banner"
                  rows={3}
                />
              </label>
              <button className="wide-action" onClick={addBanner}>Create banner</button>
              <label className="asset-checkbox">
                <input
                  type="checkbox"
                  checked={scrollAcrossTicker}
                  onChange={(event) => setScrollAcrossTicker(event.currentTarget.checked)}
                />
                Scroll Across Ticker
              </label>
              <AssetSection title="On-stage widgets" items={[]}>
                <p className="settings-note">Choose which time widgets appear in the program output and where the widget stack sits on screen.</p>
                <label className="asset-checkbox">
                  <input type="checkbox" checked={widgetSettings.showClock} onChange={(event) => setWidgetSettings((current) => ({ ...current, showClock: event.currentTarget.checked }))} />
                  Show clock
                </label>
                <label className="asset-checkbox">
                  <input type="checkbox" checked={widgetSettings.showElapsed} onChange={(event) => setWidgetSettings((current) => ({ ...current, showElapsed: event.currentTarget.checked }))} />
                  Show elapsed time
                </label>
                <label className="asset-checkbox">
                  <input type="checkbox" checked={widgetSettings.showCountdown} onChange={(event) => setWidgetSettings((current) => ({ ...current, showCountdown: event.currentTarget.checked }))} />
                  Show countdown
                </label>
                <label className="widget-number-input">
                  Countdown minutes
                  <input
                    type="number"
                    min="1"
                    max="180"
                    value={widgetSettings.countdownMinutes}
                    onChange={(event) => setWidgetSettings((current) => ({ ...current, countdownMinutes: Math.min(180, Math.max(1, Number(event.currentTarget.value) || 1)), countdownStartedAt: null }))}
                  />
                </label>
                <div className="widget-actions">
                  <button className="outline-button" type="button" onClick={() => setWidgetSettings((current) => ({ ...current, showCountdown: true, countdownStartedAt: Date.now() }))}>Start countdown</button>
                  <button className="ghost-button" type="button" onClick={() => setWidgetSettings((current) => ({ ...current, countdownStartedAt: null }))}>Stop</button>
                </div>
                <div className="widget-placement-grid" aria-label="Widget placement">
                  {(["top-left", "top-right", "bottom-left", "bottom-right"] as WidgetPlacement[]).map((placement) => (
                    <button className={widgetSettings.placement === placement ? "selected" : ""} type="button" key={placement} onClick={() => setWidgetSettings((current) => ({ ...current, placement }))} aria-pressed={widgetSettings.placement === placement}>
                      {placement.replace("-", " ")}
                    </button>
                  ))}
                </div>
              </AssetSection>
              <div className="banner-list">
                {banners.map((banner) => (
                  <div className={`banner-item ${activeBannerId === banner.id ? "active" : ""}`} key={banner.id}>
                    <button onClick={() => toggleBanner(banner.id)}>
                      <strong>{banner.text}</strong>
                      <span>{activeBannerId === banner.id ? "Hide from stream" : "Show on stream"}</span>
                    </button>
                    <button className="icon-button danger-mini" onClick={() => deleteBanner(banner.id)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </AssetSection>
          </div>
        ) : rightTab === "Notes" ? (
          <div className="notes-panel">
            <AssetSection title="Nova Edit" items={[]}>
              <textarea
                value={studioNotes}
                onChange={(event) => setStudioNotes(event.currentTarget.value)}
                placeholder="Write private show notes..."
                rows={14}
              />
              <div className="notes-meta">
                <span>{studioNotes.trim() ? `${studioNotes.trim().split(/\s+/).length} words` : "No notes yet"}</span>
                <button className="ghost-button" onClick={() => setStudioNotes("")}>Clear</button>
              </div>
            </AssetSection>
          </div>
        ) : rightTab === "Teleprompter" ? (
          <div className="teleprompter-rail-panel">
            <AssetSection title="Teleprompter" items={[]}>
              {studioScripts.length === 0 ? (
                <p className="empty-panel-note">No saved scripts yet. Write scripts in the Teleprompter workspace, then open the reader here.</p>
              ) : (
                <div className="teleprompter-script-list">
                  {studioScripts.map((script) => (
                    <article className="teleprompter-script-card" key={script.id}>
                      <button
                        type="button"
                        draggable
                        data-teleprompter-script-id={script.id}
                        title="Drag into My Scenes, or select to open the prompter"
                        onClick={() => { setPrompterScriptId(script.id); setPrompterOverlayOpen(true); }}
                        onDragStart={(event) => {
                          // TPI-STUDIOFLOW-125: the Scenes panel accepts this
                          // exact payload as a production-item drop.
                          event.dataTransfer.effectAllowed = "copy";
                          event.dataTransfer.setData("application/x-studioflow-teleprompter-script", script.id);
                          event.dataTransfer.setData("text/plain", script.title);
                        }}
                        aria-pressed={prompterOverlayOpen && prompterScriptId === script.id}
                      >
                        {script.title}{script.studioId ? "" : " · Unassigned (shared)"}
                      </button>
                      <span>{script.body.trim() ? `${script.body.trim().split(/\s+/).length} words` : "Empty script"}</span>
                    </article>
                  ))}
                </div>
              )}
              <button className="wide-action" onClick={() => setTeleprompterOpen(true)}>Open teleprompter</button>
              <p className="settings-note">The overlay is presenter-only in normal program output. Sharing your screen or browser window may expose it. Older unassigned scripts are shared.</p>
            </AssetSection>
          </div>
        ) : rightTab === "Private chat" ? (
          <div className="private-chat-panel">
            <AssetSection title="Private chat" items={[]}>
              <div className="private-chat-log">
                {privateChatMessages.length === 0 ? (
                  <p>No private messages yet.</p>
                ) : (
                  privateChatMessages.map((message) => (
                    <article className="private-chat-message" key={message.id}>
                      <div>
                        <strong>{message.author}</strong>
                        <span>{message.time}</span>
                      </div>
                      <p>{message.text}</p>
                    </article>
                  ))
                )}
              </div>
              <label className="private-chat-compose">
                <span>Message</span>
                <textarea
                  value={privateChatDraft}
                  onChange={(event) => setPrivateChatDraft(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      sendPrivateChatMessage();
                    }
                  }}
                  placeholder="Write a private backstage note..."
                  rows={3}
                />
              </label>
              <div className="private-chat-actions">
                <button className="wide-action" onClick={sendPrivateChatMessage}>Send</button>
                <button className="ghost-button" onClick={() => setPrivateChatMessages([])}>Clear</button>
              </div>
            </AssetSection>
          </div>
        ) : rightTab === "People" ? (
          <div className="people-panel">
            <AssetSection title="People" items={[]}>
              <div className="people-summary">
                <div>
                  <strong>{guestPresences.length + 1}</strong>
                  <span>Total</span>
                </div>
                <div>
                  <strong>{Number(hostOnStage) + stagedGuestCount}</strong>
                  <span>On stage</span>
                </div>
                <div>
                  <strong>{roomBridgeConnected ? "On" : "Local"}</strong>
                  <span>Room bridge</span>
                  <small>
                    {guestPresences.length} guest{guestPresences.length === 1 ? "" : "s"}
                    {roomBridgeStatus ? ` · ${roomBridgeStatus.signalCount} signals` : ""}
                  </small>
                </div>
              </div>
              <article className={`people-card ${hostOnStage ? "on-stage" : ""}`}>
                <div className="people-avatar">TW</div>
                <div className="people-card-main">
                  <strong>{profile.displayName || "Todd Wayne"}</strong>
                  {profile.headline && <span>{profile.headline}</span>}
                  <small>{hostMediaLabel}</small>
                </div>
                <div className="people-card-icons">
                  {media.micEnabled ? <Mic size={15} /> : <MicOff size={15} />}
                  {media.cameraEnabled ? <Video size={15} /> : <VideoOff size={15} />}
                </div>
                <button className="outline-button compact-action" onClick={() => setHostOnStage((current) => !current)}>
                  {hostOnStage ? "Remove" : "Add"}
                </button>
              </article>
              <div className="people-list">
                {guestPresences.length === 0 ? (
                  <p className="empty-panel-note">Guest cards will appear here after someone opens the invite link.</p>
                ) : (
                  guestPresences.map((guest) => {
                    const staged = stagedGuestIds.includes(guest.id);
                    const remoteStream = remoteGuestStreams[guest.id] ?? null;
                    const connectionState = remoteGuestConnectionStates[guest.id] ?? (remoteStream ? "connected" : "waiting");
                    const connectionLabel = remoteStream
                      ? "Media connected"
                      : connectionState === "failed"
                        ? "Media failed"
                        : connectionState === "disconnected" || connectionState === "closed"
                          ? "Media disconnected"
                          : connectionState === "connecting"
                            ? "Connecting media"
                            : "Waiting for media";
                    return (
                      <article className={`people-card ${staged ? "on-stage" : ""}`} key={guest.id}>
                        <div className="people-avatar">
                          {remoteStream
                            ? <StreamVideo className="people-preview" stream={remoteStream} />
                            : <UserRound size={18} />}
                        </div>
                        <div className="people-card-main">
                          <strong>{guest.displayName}</strong>
                          {guest.headline && <span>{guest.headline}</span>}
                          <small className={remoteStream ? "connected" : connectionState === "failed" ? "failed" : ""}>
                            {connectionLabel}
                          </small>
                        </div>
                        <div className="people-card-icons">
                          {guest.micEnabled ? <Mic size={15} /> : <MicOff size={15} />}
                          {guest.cameraEnabled ? <Video size={15} /> : <VideoOff size={15} />}
                        </div>
                        <button className="outline-button compact-action" onClick={() => toggleGuestOnStage(guest.id)}>
                          {staged ? "Remove" : "Add"}
                        </button>
                        <button className="icon-button danger-mini" onClick={() => removeGuestFromStudio(guest.id)} title="Remove guest">
                          <Trash2 size={15} />
                        </button>
                      </article>
                    );
                  })
                )}
              </div>
              <button className="wide-action" onClick={() => setInviteOpen(true)}>Invite guests</button>
            </AssetSection>
          </div>
        ) : rightTab === "Recording" ? (
          <div className="recording-panel">
            <AssetSection title="Recording" items={[]}>
              <article className={`recording-control-card ${recordingState === "recording" ? "active" : ""}`}>
                <div>
                  <strong>Program recording</strong>
                  <span>{programStateLabel}</span>
                </div>
                <button className="wide-action" disabled={recordingState === "stopping"} onClick={requestStopProgramRecording}>
                  {recordingState === "recording" ? "Stop recording" : recordingState === "stopping" ? "Saving" : "Record program"}
                </button>
              </article>
              <article className={`recording-control-card backstage ${backstageRecordingState === "recording" ? "active" : ""}`}>
                <div>
                  <strong>Backstage recording</strong>
                  <span>{backstageStateLabel}</span>
                </div>
                <button className="wide-action" disabled={backstageRecordingState === "stopping"} onClick={requestStopBackstageRecording}>
                  {backstageRecordingState === "recording"
                    ? "Stop backstage"
                    : backstageRecordingState === "stopping"
                      ? "Saving"
                      : "Record backstage"}
                </button>
              </article>
              <div className="backstage-toggle-row">
                <div>
                  <strong>Backstage recording allowed</strong>
                  <span>Turn off if anyone would rather their backstage conversation not be recorded.</span>
                </div>
                <label className="toggle-switch">
                  <input
                    type="checkbox"
                    checked={backstageRecordingEnabled}
                    onChange={(event) => {
                      const next = event.target.checked;
                      setBackstageRecordingEnabled(next);
                      if (!next && backstageRecorderRef.current) {
                        showModeToast("Backstage recording disabled", "info");
                        postRoomSignal(roomId, { type: "show-mode", roomId, mode: "idle" });
                      }
                    }}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>
              <article className={`recording-control-card live ${streamingState === "streaming" || streamingState === "reconnecting" ? "active" : ""}`}>
                <div>
                  <strong>Live stream</strong>
                  <span>{liveStateLabel}</span>
                  {streamingState === "streaming" || streamingState === "reconnecting" ? (
                    <small>
                      {formatDuration(streamingStartedAtRef.current ? streamingNow - streamingStartedAtRef.current : 0)} live
                      {streamingHealth ? ` · ${formatDataSize(streamingHealth.bytesReceived)} sent through bridge` : ""}
                    </small>
                  ) : streamingHealth ? (
                    <small>{formatDataSize(streamingHealth.bytesReceived)} sent through bridge</small>
                  ) : null}
                </div>
                <button
                  className="wide-action"
                  disabled={streamingState === "starting" || streamingState === "stopping"}
                  onClick={toggleLiveStream}
                >
                  {streamingState === "streaming" || streamingState === "reconnecting"
                    ? "End live"
                    : streamingState === "starting"
                      ? "Starting"
                      : streamingState === "stopping"
                        ? "Stopping"
                        : "Go live"}
                </button>
              </article>
              {(recordingError || streamingError) && (
                <div className="recording-alert">
                  {recordingError && <p>{recordingError}</p>}
                  {streamingError && <p>{streamingError}</p>}
                </div>
              )}
              <div className="recording-settings-list">
                <div>
                  <span>Auto backstage</span>
                  <strong>{recordingPreferences.recordBackstageAutomatically ? "On" : "Off"}</strong>
                </div>
                <div>
                  <span>Resume after show</span>
                  <strong>{recordingPreferences.resumeBackstageAfterShow ? "On" : "Off"}</strong>
                </div>
                <div>
                  <span>Separate backstage file</span>
                  <strong>{recordingPreferences.saveBackstageSeparately ? "On" : "Off"}</strong>
                </div>
                <div>
                  <span>RTMP destination</span>
                  <strong>{hasRtmpDestination() ? rtmpDestination.destinationName || "Configured" : "Not set"}</strong>
                </div>
              </div>
              <div className="recording-actions">
                <button className="outline-button" onClick={() => setRightTab("Recording & Storage")}>Recording &amp; Storage</button>
                <button className="outline-button" onClick={() => setRtmpModalOpen(true)}>RTMP settings</button>
              </div>
              {streamingSessionId && <small className="recording-session-id">Bridge session: {streamingSessionId}</small>}
            </AssetSection>
          </div>
        ) : rightTab === "Recording & Storage" ? (
          <RecordingStorageRailPanel
            recordingPreferences={recordingPreferences}
            recordingStorage={recordingStorage}
            saveStatus={recordingSaveStatus}
            setRecordingPreferences={setRecordingPreferences}
            setRecordingStorage={setRecordingStorage}
            storageDirectoryHandle={storageDirectoryHandle}
            errorText={recordingError || streamingError}
            onOpenLibrary={() => { if (canLeaveLayoutEditor()) onOpenLibrary(); }}
            onRestoreDefaultLibraryLocation={onRestoreDefaultLibraryLocation}
            onSelectRecordingFolder={onSelectRecordingFolder}
          />
        ) : rightTab === "Voice FX" ? (
          <div className="voice-fx-rail-panel">
            <VoiceFxPanel controller={voiceFx} onOpenSettings={() => onOpenSettings("voice-fx")} />
          </div>
        ) : rightTab === "Style" ? (
          <div className="style-panel">
            <AssetSection title="Style" items={[]}>
              <div className="style-preview-card" style={getStyleCssVariables(styleSettings)}>
                <div className={`program-live-nameplate ${styleSettings.nameplateStyle} theme-${styleSettings.theme} ${styleSettings.roundedCorners ? "" : "square"}`} style={getStyleCssVariables(styleSettings)}>
                  <strong>{styleSettings.showDisplayNames ? profile.displayName || "Todd Wayne" : "Names hidden"}</strong>
                  {styleSettings.showHeadlines && profile.headline && <span>{profile.headline}</span>}
                </div>
              </div>
              <div className="style-control-group">
                <strong>Brand Presets</strong>
                <div className="style-preset-grid">
                  {brandPresets.map((preset) => (
                    <button
                      className={styleSettings.brandPreset === preset.id ? "selected" : ""}
                      key={preset.id}
                      onClick={() => applyBrandPreset(preset)}
                      title={preset.description}
                    >
                      <span>{preset.label}</span>
                      <small>{preset.description}</small>
                    </button>
                  ))}
                  <button className={styleSettings.brandPreset === "custom" ? "selected" : ""} onClick={() => updateStyleSettings({})}>
                    <span>Custom</span>
                    <small>Individual settings</small>
                  </button>
                </div>
              </div>
              <div className="style-control-group">
                <strong>Brand color</strong>
                <div className="style-swatch-grid">
                  {styleAccentOptions.map((option) => (
                    <button
                      className={styleSettings.accentColor === option.value ? "selected" : ""}
                      key={option.value}
                      onClick={() => {
                        setStyleHexDraft(option.value);
                        setStyleColorError("");
                        updateStyleSettings({ accentColor: option.value });
                      }}
                      title={option.label}
                    >
                      <span style={{ background: option.value }} />
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="style-color-input">
                <span>HEX value</span>
                <input
                  type="color"
                  value={styleSettings.accentColor}
                  aria-label="Brand color swatch"
                  onChange={(event) => {
                    setStyleHexDraft(event.currentTarget.value);
                    setStyleColorError("");
                    updateStyleSettings({ accentColor: event.currentTarget.value });
                  }}
                />
                <input
                  type="text"
                  value={styleHexDraft}
                  aria-label="Brand color HEX value"
                  maxLength={7}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setStyleHexDraft(value);
                    if (/^#[0-9a-f]{6}$/i.test(value)) {
                      setStyleColorError("");
                      updateStyleSettings({ accentColor: value.toLowerCase() });
                    } else {
                      setStyleColorError("Enter a 6-digit HEX color such as #1266e3.");
                    }
                  }}
                />
              </label>
              {styleColorError && <p className="inline-error" role="alert">{styleColorError}</p>}
              <div className="style-control-group">
                <strong>Theme</strong>
                <div className="style-segmented">
                  {(["bubble", "classic", "minimal", "block"] as const).map((theme) => (
                    <button
                      className={styleSettings.theme === theme ? "selected" : ""}
                      key={theme}
                      onClick={() => updateStyleSettings({ theme })}
                    >
                      {theme[0].toUpperCase() + theme.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="style-control-group">
                <strong>Name style</strong>
                <div className="style-segmented">
                  {(["rounded", "bar", "minimal"] as const).map((style) => (
                    <button
                      className={styleSettings.nameplateStyle === style ? "selected" : ""}
                      key={style}
                      onClick={() => updateStyleSettings({ nameplateStyle: style })}
                    >
                      {style === "rounded" ? "Rounded" : style === "bar" ? "Bar" : "Minimal"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="style-control-group">
                <strong>Text size</strong>
                <div className="style-segmented">
                  {(["small", "default", "large"] as const).map((size) => (
                    <button className={styleSettings.textSize === size ? "selected" : ""} key={size} onClick={() => updateStyleSettings({ textSize: size })}>
                      {size === "default" ? "Default" : size[0].toUpperCase() + size.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <label className="style-select-row">
                <span>Font</span>
                <select value={styleSettings.fontFamily} onChange={(event) => updateStyleSettings({ fontFamily: event.currentTarget.value as BroadcastFont })}>
                  <option value="theme">Use the default theme font</option>
                  <option value="system">System Sans</option>
                  <option value="serif">Broadcast Serif</option>
                  <option value="mono">Broadcast Mono</option>
                </select>
              </label>
              <div className="style-control-group">
                <strong>Default camera</strong>
                <div className="style-segmented">
                  {(["standard", "alternate", "avatar"] as const).map((fallback) => (
                    <button className={styleSettings.cameraFallbackStyle === fallback ? "selected" : ""} key={fallback} onClick={() => updateStyleSettings({ cameraFallbackStyle: fallback })}>
                      {fallback === "avatar" ? "Circular avatar" : fallback[0].toUpperCase() + fallback.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <label className="asset-checkbox">
                <input type="checkbox" checked={styleSettings.roundedCorners} onChange={(event) => updateStyleSettings({ roundedCorners: event.currentTarget.checked })} />
                Rounded corners
              </label>
              <label className="asset-checkbox">
                <input
                  type="checkbox"
                  checked={styleSettings.showDisplayNames}
                  onChange={(event) => updateStyleSettings({ showDisplayNames: event.currentTarget.checked })}
                />
                Show display names
              </label>
              <label className="asset-checkbox">
                <input
                  type="checkbox"
                  checked={styleSettings.showHeadlines}
                  onChange={(event) => updateStyleSettings({ showHeadlines: event.currentTarget.checked })}
                />
                Show headlines
              </label>
              <button className="outline-button" onClick={() => { setStyleSettings(defaultStyleSettings); setStyleHexDraft(defaultStyleSettings.accentColor); setStyleColorError(""); }}>Restore style defaults</button>
            </AssetSection>
          </div>
        ) : rightTab !== "Media assets" ? (
          <div className="inspector-placeholder">
            <strong>{rightTab}</strong>
            <p>This panel is next in the StreamYard-style feature pass.</p>
          </div>
        ) : (
          <>
        <AssetSection title="Logo" items={[]}>
          <div className="logo-control-grid">
            <button className={`logo-preview-button ${showLogo && !customLogo ? "selected" : ""}`} onClick={() => setShowLogo(true)}>
              <img alt="StudioFlow" className="default-logo" src={sfIconLogo} />
              <span>StudioFlow</span>
            </button>
            {customLogo ? (
              <button className={`logo-preview-button ${showLogo ? "selected" : ""}`} onClick={() => setShowLogo(true)}>
                {customLogo.previewUrl ? <img src={customLogo.previewUrl} alt={customLogo.title} /> : <img alt="StudioFlow" className="default-logo" src={sfIconLogo} />}
                <span>{customLogo.title}</span>
              </button>
            ) : (
              <label className="logo-preview-button upload-logo-button">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file) void saveCustomLogo(file);
                    event.currentTarget.value = "";
                  }}
                />
                <Plus size={22} />
                <span>Upload logo</span>
              </label>
            )}
          </div>
          {customLogo && (
            <div className="asset-current-file selected">
              <strong>{customLogo.title}</strong>
              <span>{formatFileSize(customLogo.size)} · {customLogo.fileName}</span>
            </div>
          )}
          <label className="asset-checkbox">
            <input type="checkbox" checked={showLogo} onChange={(event) => setShowLogo(event.currentTarget.checked)} />
            Show logo on stage
          </label>
          <div className="logo-placement-controls">
            <button className={logoPlacement === "top-left" ? "selected" : ""} onClick={() => setLogoPlacement("top-left")}>
              Top left
            </button>
            <button className={logoPlacement === "top-right" ? "selected" : ""} onClick={() => setLogoPlacement("top-right")}>
              Top right
            </button>
          </div>
          {customLogo && (
            <div className="uploaded-asset-actions">
              <label className="outline-button upload-button music-upload-button">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file) void saveCustomLogo(file);
                    event.currentTarget.value = "";
                  }}
                />
                <Upload size={16} /> Replace logo
              </label>
              <button className="outline-button danger-button" onClick={() => void deleteCustomLogo()}><Trash2 size={16} /> Delete logo</button>
            </div>
          )}
        </AssetSection>
        <AssetSection title="Overlay" items={[]}>
          <label className="outline-button upload-button music-upload-button">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void saveOverlayAsset(file);
                event.currentTarget.value = "";
              }}
            />
            <Upload size={16} /> Upload overlay
          </label>
          <div className="overlay-list">
            {overlayAssets.length === 0 ? (
              <p className="empty-panel-note">Upload transparent PNG or WEBP overlays for frames, calls to action, and show graphics.</p>
            ) : (
              overlayAssets.map((overlay) => (
                <article className={`overlay-item ${activeOverlayId === overlay.id ? "active" : ""}`} key={overlay.id}>
                  <button onClick={() => toggleOverlay(overlay.id)}>
                    {overlay.previewUrl ? <img src={overlay.previewUrl} alt={overlay.title} /> : <span />}
                    <strong>{overlay.title}</strong>
                    <small>{activeOverlayId === overlay.id ? "Hide from stream" : "Show on stream"}</small>
                  </button>
                  <button className="icon-button danger-mini" onClick={() => deleteOverlay(overlay.id)}>
                    <Trash2 size={15} />
                  </button>
                </article>
              ))
            )}
          </div>
        </AssetSection>
        <AssetSection
          title="Video clips"
          items={["Thank you", "Be Right Back"]}
          trailing={
            <div className="countdown-duration-row">
              {VIDEO_TIMER_DURATIONS.map((preset) => (
                <button
                  className={ringTimer.duration === preset ? "active" : ""}
                  key={preset}
                  onClick={() => {
                    setVideoTimerDuration(preset);
                    setRingTimer((current) => ({ duration: preset, theme: current.theme, endsAt: null }));
                  }}
                >
                  {preset}s
                </button>
              ))}
              {ringTimer.endsAt !== null && (
                <button className="countdown-stop" onClick={stopRingTimer}>Stop</button>
              )}
            </div>
          }
        >
          <div className="background-picker-grid">
            <button
              className="background-picker-tile"
              onClick={() => setVideoClipModal("intro")}
              onContextMenu={(event) => {
                if (!videoClips.intro) return;
                event.preventDefault();
                void deleteVideoClip("intro");
              }}
              title={videoClips.intro ? `${videoClips.intro.fileName} · right-click to delete` : "Click to upload an MP4"}
            >
              <span className={`background-picker-swatch ${videoClips.intro ? "" : "clip-tile-empty"}`}>
                {videoClips.intro?.previewUrl
                  ? <video className="background-picker-video" muted onLoadedMetadata={(event) => { event.currentTarget.currentTime = 0.05; }} playsInline preload="metadata" src={videoClips.intro.previewUrl} />
                  : <Upload size={22} />}
              </span>
              <span className="background-picker-name">Intro video</span>
            </button>
            <button
              className="background-picker-tile"
              onClick={() => setVideoClipModal("outro")}
              onContextMenu={(event) => {
                if (!videoClips.outro) return;
                event.preventDefault();
                void deleteVideoClip("outro");
              }}
              title={videoClips.outro ? `${videoClips.outro.fileName} · right-click to delete` : "Click to upload an MP4"}
            >
              <span className={`background-picker-swatch ${videoClips.outro ? "" : "clip-tile-empty"}`}>
                {videoClips.outro?.previewUrl
                  ? <video className="background-picker-video" muted onLoadedMetadata={(event) => { event.currentTarget.currentTime = 0.05; }} playsInline preload="metadata" src={videoClips.outro.previewUrl} />
                  : <Upload size={22} />}
              </span>
              <span className="background-picker-name">Outro video</span>
            </button>
            <button
              className="background-picker-tile"
              onClick={() => startRingTimer(ringTimer.duration)}
              title={`Start the ${ringTimer.duration}s ${VIDEO_TIMER_THEMES.find((theme) => theme.id === ringTimer.theme)?.name ?? "video timer"}`}
            >
              <span className="background-picker-swatch countdown-tile">
                <canvas ref={countdownTileCanvasRef} height={180} width={320} />
              </span>
              <span className="background-picker-name">{ringTimer.endsAt !== null ? "Countdown · running" : "Countdown timer"}</span>
            </button>
          </div>
          <div className="video-timer-theme-grid" data-video-timer-theme-grid="true" aria-label="Video timer designs">
            {VIDEO_TIMER_THEMES.map((theme) => (
              <button
                className={`video-timer-theme-tile ${ringTimer.theme === theme.id ? "selected" : ""}`}
                data-video-timer-theme={theme.id}
                key={theme.id}
                type="button"
                aria-pressed={ringTimer.theme === theme.id}
                title={`Select ${theme.name}`}
                onClick={() => {
                  setVideoTimerTheme(theme.id);
                  setRingTimer((current) => ({ duration: current.duration, theme: theme.id, endsAt: null }));
                }}
              >
                <span className="video-timer-theme-preview">
                  <canvas
                    ref={(canvas) => { timerThemeCanvasRefs.current[theme.id] = canvas; }}
                    width={320}
                    height={180}
                    aria-hidden="true"
                  />
                </span>
                <span className="video-timer-theme-name">{theme.name}</span>
                <span className="video-timer-theme-subtitle">{theme.subtitle}</span>
              </button>
            ))}
          </div>
        </AssetSection>
        <AssetSection title="Backgrounds" items={[]}>
          <div className="asset-subsection">
            <h4>BACKGROUNDS</h4>
            <div className="background-picker-grid">
              {backgroundAssets.map((background) => (
                <button
                  className={`background-picker-tile ${background.id === selectedBackground ? "selected" : ""}`}
                  key={background.id}
                  onClick={() => setSelectedBackground(background.id)}
                  title={background.name}
                >
                  <span className="background-picker-swatch">
                    {background.image
                      ? <img alt="" src={background.image} />
                      : <span className={`background-picker-gradient background-${background.id}`} />}
                  </span>
                  <span className="background-picker-name">{background.name}</span>
                </button>
              ))}
              {customBackground && !customBackgroundIsVideo && (
                <button
                  className={`background-picker-tile ${selectedBackground === "custom-image" ? "selected" : ""}`}
                  onClick={() => setSelectedBackground("custom-image")}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    void deleteCustomBackground();
                  }}
                  title={`${customBackground.title} · ${formatFileSize(customBackground.size)} · ${customBackground.fileName} · right-click to delete`}
                >
                  <span className="background-picker-swatch">
                    {customBackground.previewUrl ? <img alt="" src={customBackground.previewUrl} /> : <span className="background-picker-gradient" />}
                  </span>
                  <span className="background-picker-name">{customBackground.title}</span>
                </button>
              )}
            </div>
          </div>
          <div className="asset-subsection">
            <h4>MOTION BACKGROUNDS</h4>
            <div className="background-picker-grid">
              {customBackground && customBackgroundIsVideo && (
                <button
                  className={`background-picker-tile ${selectedBackground === "custom-image" ? "selected" : ""}`}
                  onClick={() => setSelectedBackground("custom-image")}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    void deleteCustomBackground();
                  }}
                  title={`${customBackground.title} · ${formatFileSize(customBackground.size)} · ${customBackground.fileName} · right-click to delete`}
                >
                  <span className="background-picker-swatch">
                    {customBackground.previewUrl
                      ? <video className="background-picker-video" muted onLoadedMetadata={(event) => { event.currentTarget.currentTime = 0.05; }} playsInline preload="metadata" src={customBackground.previewUrl} />
                      : <span className="background-picker-gradient" />}
                  </span>
                  <span className="background-picker-name">{customBackground.title}</span>
                </button>
              )}
            </div>
          </div>
          <label className="outline-button upload-button music-upload-button">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void saveCustomBackground(file);
                event.currentTarget.value = "";
              }}
            />
            <Upload size={16} /> Upload background
          </label>
        </AssetSection>
        <AssetSection
          title="Sounds"
          items={[]}
          leadingItems={[
            ...soundEffectAssets.map((sound) => ({
              detail: `Example sound · ${sound.detail}`,
              label: sound.name,
              onClick: () => playSoundEffect(sound.id)
            })),
            ...customSounds.map((sound) => ({
              key: sound.blobKey,
              detail: `Uploaded sound · ${formatFileSize(sound.size)} · ${sound.fileName}`,
              label: sound.title,
              onClick: () => void playCustomSound(sound),
              onDelete: () => void deleteCustomSound(sound),
              onRename: () => renameCustomSound(sound)
            }))
          ]}
        >
          <label className="asset-slider">
            <Volume2 size={17} />
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={soundVolume}
              onChange={(event) => setSoundVolume(Number(event.currentTarget.value))}
            />
          </label>
          <button className="outline-button" disabled={!soundPlaying} onClick={stopSoundPlayback}>
            <RotateCcw size={16} /> Stop sound
          </button>
          {soundError && <p className="inline-error" role="alert">{soundError}</p>}
          {renamingSoundId && (
            <div className="sound-rename-form">
              <label>
                <span>Sound name</span>
                <input
                  aria-label="Sound name"
                  value={renamingSoundTitle}
                  onChange={(event) => setRenamingSoundTitle(event.currentTarget.value)}
                />
              </label>
              <div className="sound-rename-actions">
                <button className="wide-action" onClick={saveRenamedCustomSound}>Save name</button>
                <button className="ghost-button" onClick={() => setRenamingSoundId(null)}>Cancel</button>
              </div>
            </div>
          )}
          <label className="outline-button upload-button music-upload-button">
            <input
              type="file"
              multiple
              accept="audio/mpeg,audio/wav,audio/mp4,audio/aac,audio/ogg,.mp3,.wav,.m4a,.aac,.ogg"
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? []);
                if (files.length > 0) void saveCustomSounds(files);
                event.currentTarget.value = "";
              }}
            />
            <Upload size={16} /> Upload sound
          </label>
        </AssetSection>
        <AssetSection title="Background music" items={[]}>
          {backgroundMusicLoading ? (
            <div className="music-empty-state" role="status" aria-live="polite">
              <strong>Background music</strong>
              <span>Loading your music library…</span>
            </div>
          ) : backgroundMusic ? (
            <div className="music-selection-state">
              <strong>{backgroundMusic.title}</strong>
              <span>Selected track</span>
            </div>
          ) : (
            <div className="music-empty-state">
              <strong>Background music</strong>
              <span>No track selected</span>
              <p>Upload your own music tracks to build your personal music library. Once uploaded, your tracks will appear below, ready to use during your recordings and live broadcasts.</p>
            </div>
          )}
          {backgroundMusicError && <p className="inline-error" role="alert">{backgroundMusicError}</p>}
          <label className="outline-button upload-button music-upload-button">
            <input
              type="file"
              accept="audio/mpeg,audio/wav,audio/mp4,audio/aac,audio/ogg,.mp3,.wav,.m4a,.aac,.ogg"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void saveBackgroundMusic(file);
                event.currentTarget.value = "";
              }}
            />
            <Upload size={16} /> Upload Music
          </label>
          {backgroundMusic && !backgroundMusicLoading && (
            <>
              <div className="music-library-heading">Creator&apos;s Music Tracks</div>
              <div className="music-card selected">
                <button
                  className={`music-play-button ${backgroundMusicPlaying ? "playing" : ""}`}
                  disabled={!backgroundMusicUrl}
                  onClick={toggleBackgroundMusic}
                  aria-label={backgroundMusicPlaying ? `Pause ${backgroundMusic.title}` : `Play ${backgroundMusic.title}`}
                >
                  {backgroundMusicPlaying ? <Pause size={18} /> : <Play size={18} />}
                </button>
                <div>
                  <strong>{backgroundMusic.title}</strong>
                  <span>{`${formatFileSize(backgroundMusic.size)} · ${backgroundMusic.fileName}`}</span>
                </div>
                <button className="icon-button" disabled={!backgroundMusic} onClick={stopBackgroundMusic} title="Stop music" aria-label="Stop music">
                  <RotateCcw size={16} />
                </button>
              </div>
            </>
          )}
          <label className="asset-slider">
            <Volume2 size={17} />
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={backgroundMusicVolume}
              onChange={(event) => setBackgroundMusicVolume(Number(event.currentTarget.value))}
            />
          </label>
          {backgroundMusic && (
            <button className="outline-button danger-button" onClick={() => void deleteBackgroundMusic()}><Trash2 size={16} /> Delete music</button>
          )}
        </AssetSection>
          </>
        )}
      </aside>
      <aside className="right-rail">
        {rightRailTabs.map((tab) => (
          <button
            aria-label={tab.label}
            className={`right-rail-tab ${rightTab === tab.label ? "selected" : ""}`}
            data-studio-panel-tab={tab.label}
            key={tab.label}
            onClick={() => setRightTab(tab.label)}
            type="button"
          >
            {tab.icon}
            <span>{tab.displayLabel ?? tab.label}</span>
          </button>
        ))}
      </aside>
      {inviteOpen && (
        <InviteGuestsModal
          inviteLink={inviteLink}
          showCode={showCode}
          showCodeEnded={showCodeEnded}
          onClose={() => setInviteOpen(false)}
        />
      )}
      <StudioTeleprompterModal
        activeScene={activeScene}
        scripts={studioScripts}
        selectedScriptId={prompterScriptId}
        cueToken={prompterCueToken}
        onSelectScript={setPrompterScriptId}
        open={teleprompterOpen}
        overlayOpen={prompterOverlayOpen}
        onShowOverlay={() => setPrompterOverlayOpen(true)}
        onHideOverlay={() => setPrompterOverlayOpen(false)}
        stage={programStageRef.current}
        onClose={() => setTeleprompterOpen(false)}
      />
      {renameScene && (
        <RenameSceneModal
          scene={renameScene}
          onClose={() => setRenameScene(null)}
          onSave={(title) => {
            const nextTitle = title.trim().slice(0, 120);
            if (!nextTitle) return;
            setScenes((items) =>
              items.map((item) => (item.id === renameScene.id ? { ...item, title: nextTitle } : item))
            );
            setScenePanelItems((items) =>
              items.map((item) => (item.kind === "scene" && item.sceneId === renameScene.id ? { ...item, title: nextTitle } : item))
            );
            setRenameScene(null);
          }}
        />
      )}
      {videoClipModal && (
        <VideoClipModal
          clip={videoClips[videoClipModal]}
          kind={videoClipModal}
          onClose={() => setVideoClipModal(null)}
          onSave={async (file) => {
            await saveVideoClip(videoClipModal, file);
            setVideoClipModal(null);
          }}
        />
      )}
      {rtmpModalOpen && (
        <RtmpDestinationModal
          initialConfig={rtmpDestination}
          streamingState={streamingState}
          onClose={() => setRtmpModalOpen(false)}
          onSave={(config) => {
            setRtmpDestination(config);
            setStreamingError("");
            setRtmpModalOpen(false);
          }}
        />
      )}
      {stopConfirmKind && (
        <ConfirmDeleteModal
          title={stopConfirmKind === "live" ? "End broadcast?" : stopConfirmKind === "program" ? "Stop recording?" : "Stop backstage recording?"}
          message={
            stopConfirmKind === "live"
              ? "The broadcast will stop now, close its active RTMP session, and preserve its history."
              : stopConfirmKind === "program"
              ? "The recording will stop now, save to your library, and the show comes off the Home page."
              : "The backstage recording will stop now and save to your library."
          }
          confirmLabel={stopConfirmKind === "live" ? "End broadcast" : "Stop recording"}
          onCancel={() => setStopConfirmKind(null)}
          onDelete={() => {
            const kind = stopConfirmKind;
            setStopConfirmKind(null);
            if (kind === "live") {
              stopLiveStream();
            } else if (kind === "backstage") {
              backstageManuallyStoppedRef.current = true;
              stopBackstageRecording();
            } else {
              stopProgramRecording();
            }
          }}
        />
      )}
    </div>
  );
}

function GuestJoinView({ media, onBack }: { media: StudioMedia; onBack: () => void }) {
  // Per-show invite code: /studio/guest/<code>?code=<code> — the query param
  // is canonical (the worker copies it through), the path segment is a
  // fallback for links shared without it.
  const inviteCode = useMemo(() => {
    if (typeof window === "undefined") return "";
    const fromQuery = new URLSearchParams(window.location.search).get("code");
    if (fromQuery) return fromQuery.trim();
    const pathParts = window.location.pathname.split("/").filter(Boolean);
    const guestIndex = pathParts.indexOf("guest");
    return guestIndex >= 0 ? decodeURIComponent(pathParts[guestIndex + 1] ?? "") : "";
  }, []);
  // Host and guests must share one relay room; the host's room id is derived
  // from the code (`show-<code>`, see functions/api room-codes endpoints).
  const roomId = useMemo(() => (inviteCode ? `show-${inviteCode}` : getGuestRoomId()), [inviteCode]);
  const guestId = useMemo(() => {
    const existingId = window.sessionStorage.getItem("studioflow.guestId");
    if (existingId) return existingId;
    const nextId = `guest-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    window.sessionStorage.setItem("studioflow.guestId", nextId);
    return nextId;
  }, []);
  const guestPeerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const guestAudioSenderRef = useRef<RTCRtpSender | null>(null);
  const pendingGuestIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const [guestName, setGuestName] = useState("Guest");
  const [guestHeadline, setGuestHeadline] = useState("");
  const [waitingBackstage, setWaitingBackstage] = useState(false);
  const [guestAdmitted, setGuestAdmitted] = useState(false);
  const [hasLeft, setHasLeft] = useState(false);
  const [removedByHost, setRemovedByHost] = useState(false);
  const [guestConnectionState, setGuestConnectionState] = useState<RTCPeerConnectionState | "idle">("idle");
  const [guestReconnectNonce, setGuestReconnectNonce] = useState(0);
  const [guestProgramAudioStream, setGuestProgramAudioStream] = useState<MediaStream | null>(null);
  const guestProgramAudioElementRef = useRef<HTMLAudioElement | null>(null);
  const guestReconnectTimerRef = useRef<number | null>(null);
  const hasMedia = media.state === "ready" && media.userStream;
  const isSpeaking = media.micEnabled && media.micLevel > 0.08;
  const voiceFx = useVoiceFx(media.userStream, `studioflow.voiceFx.guest.${guestId}.v1`, media.speakerDeviceId);
  // Per-show invite codes: the guest's link carries the show's code, and the
  // relay expires it when the host ends the show. Ended links show a
  // "this show has ended" screen instead of the backstage lobby.
  const [codeState, setCodeState] = useState<"checking" | "valid" | "ended" | "not-found" | "error">("checking");
  const [showMode, setShowMode] = useState<"backstage" | "live" | "record" | "idle" | null>(null);
  const [backstageConsent, setBackstageConsent] = useState(true);
  const [modeToast, setModeToast] = useState<{ text: string; tone: "backstage" | "live" | "record" | "info"; key: number } | null>(null);
  const modeToastTimerRef = useRef<number | null>(null);
  // Ended or invalid code: show the "show has ended" screen and hide the
  // join controls — the link's show is over (or never existed).
  const showEndedScreen = codeState !== "valid";

  useEffect(() => {
    if (!inviteCode) {
      setCodeState("not-found");
      return;
    }
    let cancelled = false;
    readRoomCode(inviteCode)
      .then((state: RoomCodeValidation) => {
        if (cancelled) return;
        setCodeState(state.valid ? "valid" : state.reason === "show-ended" ? "ended" : "not-found");
      })
      .catch(() => {
        if (!cancelled) setCodeState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [inviteCode]);

  // Live expiry: if the host ends the show while the guest has the link open
  // (waiting backstage or still on the join screen), bounce them immediately.
  // mediaRef keeps this from re-subscribing on every mic-level tick.
  const mediaRef = useRef(media);
  mediaRef.current = media;
  useEffect(() => {
    const audio = guestProgramAudioElementRef.current;
    if (!audio) return;
    audio.srcObject = guestProgramAudioStream;
    const sinkElement = audio as HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> };
    if (media.speakerDeviceId && sinkElement.setSinkId) {
      void sinkElement.setSinkId(media.speakerDeviceId).catch(() => undefined);
    }
    if (guestProgramAudioStream) void audio.play().catch(() => undefined);
    return () => {
      if (audio.srcObject === guestProgramAudioStream) audio.srcObject = null;
    };
  }, [guestProgramAudioStream, media.speakerDeviceId]);
  useEffect(() => {
    if (codeState !== "valid") return;
    const shouldHandleSignal = createRoomSignalDeduper();
    return subscribeRoomSignalBus(roomId, (signal) => {
      if (!shouldHandleSignal(signal)) return;
      if (signal.type === "show-ended") {
        setCodeState("ended");
        setWaitingBackstage(false);
        setGuestAdmitted(false);
        mediaRef.current.stopMedia();
        setHasLeft(false);
        setRemovedByHost(false);
      } else if (signal.type === "guest-removed" && signal.guestId === guestId) {
        setWaitingBackstage(false);
        setGuestAdmitted(false);
        mediaRef.current.stopMedia();
        setHasLeft(true);
        setRemovedByHost(true);
      } else if (signal.type === "guest-stage-state" && signal.guestId === guestId) {
        setGuestAdmitted(signal.admitted);
      } else if (signal.type === "show-mode") {
        setShowMode(signal.mode);
        const text =
          signal.mode === "backstage"
            ? "Backstage is now recording"
            : signal.mode === "live"
              ? "Go Live is on — backstage recording stopped"
              : signal.mode === "record"
                ? "Recording is on — backstage recording stopped"
                : "Backstage recording stopped";
        const tone =
          signal.mode === "backstage" ? "backstage" : signal.mode === "live" ? "live" : signal.mode === "record" ? "record" : "info";
        if (modeToastTimerRef.current !== null) window.clearTimeout(modeToastTimerRef.current);
        setModeToast({ text, tone, key: Date.now() });
        modeToastTimerRef.current = window.setTimeout(() => setModeToast(null), 4600);
      }
    });
  }, [codeState, roomId]);

  function toggleBackstageConsent(next: boolean) {
    setBackstageConsent(next);
    postRoomSignal(roomId, { type: "backstage-consent", roomId, guestId, allowed: next });
  }

  // StreamYard-style leave: stop every capture track (camera light off), drop
  // room presence and the peer connection, and show the left state.
  const leaveStudio = () => {
    setWaitingBackstage(false);
    setGuestAdmitted(false);
    media.stopMedia();
    setHasLeft(true);
    setRemovedByHost(false);
  };

  useEffect(() => {
    if (!waitingBackstage) {
      removeRoomGuest(roomId, guestId);
      return;
    }

    const joinedAt = Date.now();
    const writePresence = () => {
      upsertRoomGuest(roomId, {
        id: guestId,
        displayName: guestName.trim() || "Guest",
        headline: guestHeadline.trim(),
        cameraEnabled: media.cameraEnabled,
        micEnabled: media.micEnabled,
        screenSharing: Boolean(media.screenStream),
        joinedAt,
        lastSeen: Date.now(),
        waiting: true
      });
    };
    writePresence();
    const interval = window.setInterval(writePresence, 3000);
    return () => {
      window.clearInterval(interval);
    };
  }, [guestHeadline, guestId, guestName, media.cameraEnabled, media.micEnabled, media.screenStream, roomId, waitingBackstage]);

  useEffect(() => {
    const removeGuest = () => removeRoomGuest(roomId, guestId);
    window.addEventListener("pagehide", removeGuest);
    return () => {
      window.removeEventListener("pagehide", removeGuest);
      removeGuest();
    };
  }, [guestId, roomId]);

  useEffect(() => {
    const outboundAudioStream = voiceFx.settings.enabled
      ? (voiceFx.outputReady ? voiceFx.processedStream : null)
      : (media.userStream ?? media.screenStream);
    const outboundVideoStream = media.screenStream ?? media.userStream;
    if (!waitingBackstage || (!outboundAudioStream && !outboundVideoStream)) {
      if (guestReconnectTimerRef.current !== null) {
        window.clearTimeout(guestReconnectTimerRef.current);
        guestReconnectTimerRef.current = null;
      }
      guestPeerConnectionRef.current?.close();
      guestPeerConnectionRef.current = null;
      setGuestConnectionState("idle");
      return;
    }

    let cancelled = false;
    const channel = new BroadcastChannel(`studioflow-room-${roomId}`);
    const shouldHandleSignal = createRoomSignalDeduper();
    const connection = new RTCPeerConnection(studioRtcConfiguration);
    guestPeerConnectionRef.current = connection;
    setGuestConnectionState("connecting");

    const audioStream = outboundAudioStream;
    audioStream?.getAudioTracks().forEach((track) => {
      guestAudioSenderRef.current = connection.addTrack(track, audioStream);
    });
    outboundVideoStream?.getVideoTracks().slice(0, 1).forEach((track) => {
      connection.addTrack(track, outboundVideoStream);
    });

    connection.onicecandidate = (event) => {
      if (event.candidate) {
        postRoomSignal(roomId, {
          type: "guest-ice-candidate",
          roomId,
          guestId,
          candidate: event.candidate.toJSON()
        });
      }
    };

    connection.ontrack = (event) => {
      if (event.track.kind !== "audio") return;
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      setGuestProgramAudioStream(stream);
    };

    connection.onconnectionstatechange = () => {
      const nextState = connection.connectionState;
      setGuestConnectionState(nextState);
      if (nextState === "connected") {
        if (guestReconnectTimerRef.current !== null) {
          window.clearTimeout(guestReconnectTimerRef.current);
          guestReconnectTimerRef.current = null;
        }
      } else if ((nextState === "disconnected" || nextState === "failed") && guestReconnectTimerRef.current === null) {
        // A short, bounded reconnect gives the host a fresh offer after a
        // transient network/device interruption without creating a retry loop.
        guestReconnectTimerRef.current = window.setTimeout(() => {
          guestReconnectTimerRef.current = null;
          if (waitingBackstage) setGuestReconnectNonce((nonce) => nonce + 1);
        }, nextState === "failed" ? 1200 : 4000);
      }
    };

    const handleRoomSignal = async (message: RoomSignal) => {
      if (!shouldHandleSignal(message)) return;
      if (
        message.type === "guests-updated" ||
        message.type === "show-ended" ||
        message.type === "show-mode" ||
        message.type === "backstage-consent" ||
        message.roomId !== roomId ||
        message.guestId !== guestId
      )
        return;

      try {
        if (message.type === "host-answer") {
          await connection.setRemoteDescription(message.description);
          const pendingCandidates = pendingGuestIceCandidatesRef.current.splice(0);
          for (const candidate of pendingCandidates) {
            await connection.addIceCandidate(candidate);
          }
        } else if (message.type === "host-ice-candidate") {
          if (!connection.remoteDescription) {
            pendingGuestIceCandidatesRef.current.push(message.candidate);
          } else {
            await connection.addIceCandidate(message.candidate);
          }
        }
      } catch {
        // Local browser-room signaling is best effort until the real room backend exists.
      }
    };

    channel.onmessage = (event: MessageEvent<RoomSignal>) => {
      void handleRoomSignal(event.data);
    };

    const unsubscribeSignals = subscribeRoomSignalBus(roomId, (signal) => {
      void handleRoomSignal(signal);
    });

    async function sendOffer() {
      const offer = await connection.createOffer();
      if (cancelled) return;
      await connection.setLocalDescription(offer);
      if (connection.localDescription) {
        postRoomSignal(roomId, {
          type: "guest-offer",
          roomId,
          guestId,
          description: connection.localDescription.toJSON()
        });
      }
    }

    sendOffer().catch(() => undefined);

    return () => {
      cancelled = true;
      channel.close();
      unsubscribeSignals();
      postRoomSignal(roomId, { type: "guest-left", roomId, guestId });
      connection.close();
      pendingGuestIceCandidatesRef.current = [];
      setGuestProgramAudioStream(null);
      setGuestConnectionState("idle");
      if (guestReconnectTimerRef.current !== null) {
        window.clearTimeout(guestReconnectTimerRef.current);
        guestReconnectTimerRef.current = null;
      }
      if (guestPeerConnectionRef.current === connection) {
        guestPeerConnectionRef.current = null;
      }
      if (guestAudioSenderRef.current?.track && guestAudioSenderRef.current.track.kind === "audio") {
        guestAudioSenderRef.current = null;
      }
    };
  }, [guestId, guestReconnectNonce, media.screenStream, media.userStream, roomId, waitingBackstage, voiceFx.outputReady, voiceFx.processedStream]);

  useEffect(() => {
    const sender = guestAudioSenderRef.current;
    if (!waitingBackstage || !sender) return;
    const nextTrack = voiceFx.settings.enabled
      ? (voiceFx.outputReady ? voiceFx.processedTrack : null)
      : (media.userStream?.getAudioTracks()[0] ?? media.screenStream?.getAudioTracks()[0] ?? null);
    if (sender.track === nextTrack) return;
    sender.replaceTrack(nextTrack).catch(() => {
      setGuestConnectionState("failed");
    });
  }, [media.screenStream, media.userStream, waitingBackstage, voiceFx.outputReady, voiceFx.processedTrack, voiceFx.settings.enabled]);

  return (
    <div className="setup-page">
      <audio ref={guestProgramAudioElementRef} autoPlay playsInline aria-label="Studio program audio" style={{ display: "none" }} />
      {modeToast && (
        <div className={`mode-toast guest ${modeToast.tone}`} key={modeToast.key} role="status">
          <span className="mode-dot" />
          {modeToast.text}
        </div>
      )}
      <LogoLockup />
      <button className="ghost-button back-button" onClick={onBack}>Back</button>
      <div className="tip-bar">Tip: Set your camera and microphone before joining backstage.</div>
      <section className="guest-setup-grid">
        <div className={`camera-preview guest-preview${hasMedia ? "" : " no-media"}`}>
          <StreamVideo stream={media.cameraEnabled ? media.userStream : null} className="preview-video" />
          {hasMedia && (
            <div className={`mic-check-panel${!media.micEnabled ? " off" : isSpeaking ? " live" : ""}`}>
              {media.micEnabled ? <Mic size={20} /> : <MicOff size={20} />}
              <span className="mic-check-bar">
                <i style={{ height: `${Math.round((media.micEnabled ? media.micLevel : 0) * 100)}%` }} />
              </span>
              <small>{!media.micEnabled ? "Mic is off" : isSpeaking ? "Mic is working" : "Say something"}</small>
            </div>
          )}
          {!hasMedia && (
            <div className="permission-panel">
              <Video size={34} />
              <strong>{media.state === "requesting" ? "Requesting camera and microphone" : "Camera and microphone are not connected"}</strong>
              <button className="outline-button" onClick={media.requestMedia}>Connect devices</button>
              {media.error && <small>{media.error}</small>}
            </div>
          )}
          {hasMedia && !media.cameraEnabled && (
            <div
              className={`camera-off-preview ${isSpeaking ? "speaking" : ""}`}
              style={{ "--voice": `${Math.max(0.25, media.micLevel)}` } as React.CSSProperties}
            >
              <div className="setup-avatar-ring">
                <UserRound size={64} />
              </div>
            </div>
          )}
          <div className={`name-pill ${!media.micEnabled ? "muted" : ""}`}>
            <strong>{guestName || "Guest"}</strong>
            {guestHeadline && <span>{guestHeadline}</span>}
            {!media.micEnabled && <MicOff size={14} />}
          </div>
          <div className="preview-controls">
            <button className={!media.micEnabled ? "danger-active" : ""} onClick={media.toggleMic}>
              {media.micEnabled ? <Mic size={18} /> : <MicOff size={18} />}
            </button>
            <button className={!media.cameraEnabled ? "danger-active" : ""} onClick={media.toggleCamera}>
              {media.cameraEnabled ? <Video size={18} /> : <VideoOff size={18} />}
            </button>
          </div>
          <div className="device-bar">
            <DeviceSelect icon={<Video size={16} />} label="Camera" options={media.cameraDevices} value={media.cameraDeviceId} onChange={media.setCameraDeviceId} />
            <DeviceSelect icon={<Mic size={16} />} label="Microphone" options={media.microphoneDevices} value={media.microphoneDeviceId} onChange={media.setMicrophoneDeviceId} />
            <DeviceSelect icon={<Volume2 size={16} />} label="Speaker" options={media.speakerDevices} value={media.speakerDeviceId} onChange={media.setSpeakerDeviceId} />
          </div>
        </div>
        <div className="guest-card">
          <h1>{showEndedScreen ? "This show has ended" : removedByHost ? "The host removed you" : hasLeft ? "You left the studio" : waitingBackstage ? (guestAdmitted ? "You're on stage" : "You're backstage") : "Join StudioFlow"}</h1>
          <p>
            {showEndedScreen
              ? codeState === "checking"
                ? "Checking your invite link…"
                : codeState === "error"
                  ? "We could not reach the studio right now. Check your connection and refresh to try again."
                  : "Every show gets a fresh invite link. Ask the host for the new link for the next show."
              : removedByHost
                ? "The host ended your participation in this studio. Ask the host for a new invite if you need to join another show."
                : hasLeft
                  ? "Your camera and microphone are off and the host can no longer see you. Rejoin any time while the show is still running."                  : waitingBackstage
                    ? guestAdmitted
                      ? "You are on stage. Your audio and video can participate in the show."
                      : "You are backstage. You can hear the show, but the studio cannot hear you until you are added to the stage."
                    : "Enter your details and join the studio backstage."}
          </p>
          {!showEndedScreen && !waitingBackstage && <GuestConnectionGuidance />}
          {!showEndedScreen && <VoiceFxPanel controller={voiceFx} compact />}
          {waitingBackstage && !hasLeft && !showEndedScreen && !guestAdmitted && (
            <>
              <div className="backstage-recording-notice" role="note">
                <Video size={16} />
                <span>
                  <strong>You are backstage.</strong> You can hear the show, but the studio cannot hear you until the host adds you to the stage.
                </span>
              </div>
              <div className="backstage-toggle-row guest">
                <div>
                  <strong>Backstage recording</strong>
                  <span>Turn off if you would rather your backstage conversation not be recorded.</span>
                </div>
                <label className="toggle-switch">
                  <input
                    type="checkbox"
                    checked={backstageConsent}
                    onChange={(event) => toggleBackstageConsent(event.target.checked)}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>
            </>
          )}
          {!hasLeft && !showEndedScreen && (
            <>
              <label>Display name<input value={guestName} onChange={(event) => setGuestName(event.target.value)} /></label>
              <label>Headline (Optional)<input value={guestHeadline} onChange={(event) => setGuestHeadline(event.target.value)} /></label>
            </>
          )}
          {showEndedScreen ? null : hasLeft ? (
            <button
              className="wide-action"
              onClick={() => {
                setHasLeft(false);
                setRemovedByHost(false);
                setGuestAdmitted(false);
                media.requestMedia().catch(() => undefined);
              }}
            >
              Join backstage again
            </button>
          ) : (
            <button className="wide-action" disabled={showEndedScreen} onClick={() => setWaitingBackstage(true)}>
              {waitingBackstage ? "Waiting backstage" : hasMedia || media.screenStream ? "Join backstage" : "Join without camera or microphone"}
            </button>
          )}
          {waitingBackstage && (
            <small className={`guest-waiting-status ${guestConnectionState === "connected" ? "connected" : ""}`}>
              Media {guestConnectionState === "idle" ? "waiting for host" : guestConnectionState}
            </small>
          )}
          {waitingBackstage ? (
            <>
              <button className="outline-button" onClick={media.screenStream ? media.stopScreenShare : media.startScreenShare}>
                <ScreenShare size={16} /> {media.screenStream ? "Stop sharing" : "Share screen"}
              </button>
              <button className="leave-button" onClick={leaveStudio}>
                <LogOut size={18} /> Leave
              </button>
            </>
          ) : !hasLeft && !showEndedScreen ? (
            <button className="outline-button" onClick={media.startScreenShare}><ScreenShare size={16} /> Share screen</button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function InviteGuestsModal({
  inviteLink,
  showCode,
  showCodeEnded,
  onClose
}: {
  inviteLink: string;
  showCode: RoomCodeState | null;
  showCodeEnded: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [roomBridgeStatus, setRoomBridgeStatus] = useState<"checking" | "connected" | "offline">("checking");

  useEffect(() => {
    let cancelled = false;
    fetch(`${getRoomServerBaseUrl()}/api/room/health`)
      .then((response) => {
        if (!cancelled) setRoomBridgeStatus(response.ok ? "connected" : "offline");
      })
      .catch(() => {
        if (!cancelled) setRoomBridgeStatus("offline");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  if (!inviteLink) return null;

  return (
    <Modal>
      <div className="modal-head">
        <h1>Invite guests to the studio</h1>
        <button className="icon-button" onClick={onClose}>x</button>
      </div>
      <p className="invite-copy">
        Send this link to your guests. They can join from a browser, set up their camera and microphone, and wait backstage.
      </p>
      <GuestConnectionGuidance />
      <p className="invite-copy">You can have up to 6 people on screen at once.</p>
      <div className="invite-link-row">
        <input value={inviteLink} readOnly />
        <button className="wide-action" onClick={copyInvite}>{copied ? "Copied" : "Copy"}</button>
      </div>
      <div className="invite-code-status">
        <span className="invite-code-chip">Guest code: <strong>{showCode?.code ?? "—"}</strong></span>
        {showCodeEnded ? (
          <span className="invite-code-expired">Expired — ended with the last show</span>
        ) : (
          <span className="invite-code-valid">Valid until this show ends</span>
        )}
      </div>
      <div className={`room-bridge-status ${roomBridgeStatus}`}>
        <span />
        Local room bridge: {roomBridgeStatus === "checking" ? "Checking" : roomBridgeStatus === "connected" ? "Connected" : "Same-browser fallback"}
      </div>
      <div className="share-row">
        <button>Gmail</button>
        <button>Email</button>
        <button>Messenger</button>
      </div>
    </Modal>
  );
}

function StudioTeleprompterModal({
  activeScene, scripts, selectedScriptId, cueToken, onSelectScript, open, overlayOpen, onShowOverlay, onHideOverlay, stage, onClose
}: {
  activeScene?: StudioScene;
  scripts: TeleprompterScript[];
  selectedScriptId: string;
  cueToken: number;
  onSelectScript: (id: string) => void;
  open: boolean;
  overlayOpen: boolean;
  onShowOverlay: () => void;
  onHideOverlay: () => void;
  stage: HTMLDivElement | null;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState<TeleprompterSettings>({
    countdown: 3,
    fontSize: 46,
    lineHeight: 1.45,
    mirror: false,
    speed: 36
  });
  const [isRunning, setIsRunning] = useState(false);
  const [countdownLeft, setCountdownLeft] = useState<number | null>(null);
  const displayRef = useRef<HTMLDivElement | null>(null);
  const modalDisplayRef = useRef<HTMLDivElement | null>(null);
  const scrollPositionRef = useRef(0);
  const animationRef = useRef<number | null>(null);

  const selectedScript = scripts.find((script) => script.id === selectedScriptId);
  const scriptBody = selectedScript?.body.trim() || "";

  useEffect(() => {
    if (!selectedScriptId && scripts.length) {
      onSelectScript(scripts[0].id);
      return;
    }
    if (!selectedScriptId || scripts.some((script) => script.id === selectedScriptId)) return;
    onSelectScript("");
    onHideOverlay();
  }, [scripts, selectedScriptId]);

  useEffect(() => {
    if (!open && !overlayOpen) {
      setIsRunning(false);
      setCountdownLeft(null);
    }
  }, [open, overlayOpen]);

  useEffect(() => {
    setIsRunning(false);
    setCountdownLeft(null);
    scrollPositionRef.current = 0;
    if (displayRef.current) displayRef.current.scrollTop = 0;
    if (modalDisplayRef.current) modalDisplayRef.current.scrollTop = 0;
  }, [selectedScript?.id]);

  useEffect(() => {
    if (!isRunning || countdownLeft === null || countdownLeft <= 0) return;
    const timer = window.setTimeout(() => {
      setCountdownLeft((current) => (current === null ? null : Math.max(0, current - 1)));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdownLeft, isRunning]);

  useEffect(() => {
    if (!isRunning || countdownLeft !== 0) return;

    let previousTime = performance.now();
    function tick(time: number) {
      const display = displayRef.current ?? modalDisplayRef.current;
      if (!display) return;
      const elapsed = time - previousTime;
      previousTime = time;
      display.scrollTop += (settings.speed * elapsed) / 1000;
      scrollPositionRef.current = display.scrollTop;
      if (displayRef.current && modalDisplayRef.current) modalDisplayRef.current.scrollTop = display.scrollTop;

      if (display.scrollTop + display.clientHeight >= display.scrollHeight - 2) {
        setIsRunning(false);
        return;
      }

      animationRef.current = window.requestAnimationFrame(tick);
    }

    animationRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (animationRef.current) window.cancelAnimationFrame(animationRef.current);
    };
  }, [countdownLeft, isRunning, settings.speed, overlayOpen, open]);

  useEffect(() => {
    if (displayRef.current) displayRef.current.scrollTop = scrollPositionRef.current;
    if (modalDisplayRef.current) modalDisplayRef.current.scrollTop = scrollPositionRef.current;
  }, [open, overlayOpen]);

  // TPI-STUDIOFLOW-134 addendum: cueing a script from a Scene loads it at the
  // beginning of the script and paused, even when it is already the selected
  // script. It never starts playback on its own.
  useEffect(() => {
    if (!cueToken) return;
    setIsRunning(false);
    setCountdownLeft(null);
    scrollPositionRef.current = 0;
    if (displayRef.current) displayRef.current.scrollTop = 0;
    if (modalDisplayRef.current) modalDisplayRef.current.scrollTop = 0;
  }, [cueToken]);

  function startPrompt() {
    if (!scriptBody) return;
    const display = displayRef.current ?? modalDisplayRef.current;
    if (display && display.scrollTop >= display.scrollHeight - display.clientHeight - 2) {
      display.scrollTop = 0;
      scrollPositionRef.current = 0;
    }
    setCountdownLeft(settings.countdown);
    setIsRunning(true);
  }

  function resetPrompt() {
    setIsRunning(false);
    setCountdownLeft(null);
    scrollPositionRef.current = 0;
    if (displayRef.current) displayRef.current.scrollTop = 0;
    if (modalDisplayRef.current) modalDisplayRef.current.scrollTop = 0;
  }

  return (<>
    {overlayOpen && selectedScript && stage && createPortal(
      <div className="stage-teleprompter" aria-label="Presenter teleprompter">
        <div className="stage-teleprompter-controls">
          <button type="button" onClick={isRunning ? () => setIsRunning(false) : startPrompt} disabled={!scriptBody}>{isRunning ? "Pause" : "Play"}</button>
          <button type="button" onClick={resetPrompt}>Reset</button>
          <label>Speed <input aria-label="Overlay speed" type="range" min="12" max="120" value={settings.speed} onChange={(event) => setSettings((current) => ({ ...current, speed: Number(event.target.value) }))} /></label>
          <button type="button" aria-label="Decrease text size" onClick={() => setSettings((current) => ({ ...current, fontSize: Math.max(28, current.fontSize - 4) }))}>A−</button>
          <button type="button" aria-label="Increase text size" onClick={() => setSettings((current) => ({ ...current, fontSize: Math.min(90, current.fontSize + 4) }))}>A+</button>
          <button type="button" onClick={() => { setIsRunning(false); setCountdownLeft(null); onHideOverlay(); }}>Hide</button>
        </div>
        <div className="stage-teleprompter-reader" ref={displayRef} onScroll={(event) => { scrollPositionRef.current = event.currentTarget.scrollTop; }}>
          {countdownLeft !== null && countdownLeft > 0 && <div className="stage-teleprompter-countdown">{countdownLeft}</div>}
          <article className={`prompter-text ${settings.mirror ? "mirrored-text" : ""}`} style={{ fontSize: settings.fontSize, lineHeight: settings.lineHeight }}>{scriptBody}</article>
        </div>
      </div>, stage
    )}
    {open && <div className="modal-backdrop">
      <div className="studio-prompter-dialog">
        <div className="modal-head">
          <div>
            <h1>Teleprompter</h1>
            <p className="studio-prompter-subtitle">
              {activeScene?.title ?? "Current scene"} {selectedScript ? `- ${selectedScript.title}` : ""}
            </p>
          </div>
          <button className="icon-button" onClick={onClose}>x</button>
        </div>

        <div className="studio-prompter-body">
          <aside className="studio-prompter-sidebar">
            <label>
              Script
              <select
                value={selectedScript?.id ?? ""}
                onChange={(event) => { onSelectScript(event.target.value); if (event.target.value) onShowOverlay(); }}
                disabled={scripts.length === 0}
              >
                <option value="">{scripts.length === 0 ? "No saved scripts" : "Select a script"}</option>
                {scripts.map((script) => (
                  <option value={script.id} key={script.id}>{script.title}{script.studioId ? "" : " · Unassigned (shared)"}</option>
                ))}
              </select>
            </label>

            <div className="studio-prompter-control-stack">
              <label>
                Speed
                <input
                  type="range"
                  min="12"
                  max="120"
                  value={settings.speed}
                  onChange={(event) => setSettings((current) => ({ ...current, speed: Number(event.target.value) }))}
                />
                <span>{settings.speed}px/s</span>
              </label>
              <label>
                Text size
                <input
                  type="range"
                  min="28"
                  max="90"
                  value={settings.fontSize}
                  onChange={(event) => setSettings((current) => ({ ...current, fontSize: Number(event.target.value) }))}
                />
                <span>{settings.fontSize}px</span>
              </label>
              <label>
                Countdown
                <select
                  value={settings.countdown}
                  onChange={(event) => setSettings((current) => ({ ...current, countdown: Number(event.target.value) }))}
                >
                  <option value={0}>None</option>
                  <option value={3}>3 seconds</option>
                  <option value={5}>5 seconds</option>
                  <option value={10}>10 seconds</option>
                </select>
              </label>
              <label className="checkbox-line">
                <input
                  type="checkbox"
                  checked={settings.mirror}
                  onChange={(event) => setSettings((current) => ({ ...current, mirror: event.target.checked }))}
                />
                Mirror text
              </label>
            </div>

            <div className="studio-prompter-actions">
              <button className="primary-action" onClick={isRunning ? () => setIsRunning(false) : startPrompt} disabled={!scriptBody}>
                {isRunning ? <Pause size={16} /> : <Play size={16} />}
                {isRunning ? "Pause" : "Start"}
              </button>
              <button className="outline-button" onClick={resetPrompt}><RotateCcw size={16} /> Reset</button>
              <button className="outline-button" disabled={!selectedScript} onClick={onShowOverlay}>Show on stage</button>
            </div>
          </aside>

          <section className="studio-prompter-reader" ref={modalDisplayRef} onScroll={(event) => { if (!displayRef.current) scrollPositionRef.current = event.currentTarget.scrollTop; }}>
            {countdownLeft !== null && countdownLeft > 0 && <div className="countdown-overlay">{countdownLeft}</div>}
            <article
              className={`prompter-text ${settings.mirror ? "mirrored-text" : ""}`}
              style={{ fontSize: settings.fontSize, lineHeight: settings.lineHeight }}
            >
              {scriptBody || "No saved script selected. Add scripts from the Teleprompter workspace, then return here."}
            </article>
          </section>
        </div>
      </div>
    </div>}
  </>);
}

function DestinationFormFields({
  destinationName,
  setDestinationName,
  platform,
  setPlatform,
  rtmpUrl,
  setRtmpUrl,
  streamKey,
  setStreamKey,
  interactionUrl,
  setInteractionUrl,
  streamLabel,
  setStreamLabel,
  showPlatformSelect = true
}: {
  destinationName: string;
  setDestinationName: (value: string) => void;
  platform: Destination;
  setPlatform: (value: Destination) => void;
  rtmpUrl: string;
  setRtmpUrl: (value: string) => void;
  streamKey: string;
  setStreamKey: (value: string) => void;
  interactionUrl: string;
  setInteractionUrl: (value: string) => void;
  streamLabel: string;
  setStreamLabel: (value: string) => void;
  showPlatformSelect?: boolean;
}) {
  return (
    <>
      <label>Name<input value={destinationName} onChange={(event) => setDestinationName(event.target.value)} placeholder="e.g. Facebook — Crossroads of the Unknown" /></label>
      {showPlatformSelect && (
        <label>Platform
          <select value={platform} onChange={(event) => setPlatform(event.target.value as Destination)}>
            {destinationPlatformCatalog.map((entry) => <option key={entry.platform} value={entry.platform}>{entry.label}</option>)}
          </select>
        </label>
      )}
      <label>RTMP server URL<input value={rtmpUrl} onChange={(event) => setRtmpUrl(event.target.value)} placeholder="rtmps://live-api-s.facebook.com:443/rtmp" /></label>
      <label>Stream key<input type="password" value={streamKey} onChange={(event) => setStreamKey(event.target.value)} placeholder="Paste the stream key" /></label>
      {platform === "Odysee" ? (
        <label>Stream label (optional)<input value={streamLabel} onChange={(event) => setStreamLabel(event.target.value)} placeholder="Optional Odysee stream label" /></label>
      ) : (
        <>
          <label>Live chat URL (optional)<input type="url" value={interactionUrl} onChange={(event) => setInteractionUrl(event.target.value)} placeholder="https://..." /></label>
          <small className="settings-note">RTMP carries video and audio only. Save a provider chat URL here when you have a valid destination link; StudioFlow does not invent or embed chat.</small>
        </>
      )}
    </>
  );
}

function buildDestinationConfig(
  destinationName: string,
  platform: Destination,
  rtmpUrl: string,
  streamKey: string,
  interactionUrl: string,
  streamLabel: string,
  id = `dest-${Date.now()}-${Math.floor(Math.random() * 1000)}`
): DestinationConfig {
  return {
    id,
    destinationName: destinationName.trim() || platform,
    platform,
    rtmpUrl: rtmpUrl.trim(),
    streamKey: streamKey.trim(),
    interactionUrl: /^https:\/\//i.test(interactionUrl.trim()) ? interactionUrl.trim() : undefined,
    streamLabel: platform === "Odysee" ? streamLabel.trim() || undefined : undefined
  };
}

function isDestinationConfigValid(destinationName: string, rtmpUrl: string, streamKey: string) {
  return destinationName.trim().length > 0 && /^rtmps?:\/\//i.test(rtmpUrl.trim()) && streamKey.trim().length > 0;
}

function socialProviderForPlatform(platform: Destination | null): SocialProvider | null {
  if (platform === "YouTube") return "youtube";
  if (platform === "Facebook") return "facebook";
  return null;
}

function buildConnectedDestinationConfig(
  destinationName: string,
  platform: Destination,
  connectionId: string,
  interactionUrl: string,
  id = `dest-${Date.now()}-${Math.floor(Math.random() * 1000)}`
): DestinationConfig {
  return {
    id,
    destinationName: destinationName.trim() || platform,
    platform,
    rtmpUrl: "",
    streamKey: "",
    interactionUrl: /^https:\/\//i.test(interactionUrl.trim()) ? interactionUrl.trim() : undefined,
    connectionId,
    providerManaged: true
  };
}

function DestinationModal({
  initialConfig,
  onClose,
  onSave,
  socialProviders,
  socialConnections,
  onConnectSocial
}: {
  initialConfig?: DestinationConfig | null;
  onClose: () => void;
  onSave: (config: DestinationConfig) => void;
  socialProviders: SocialProviderInfo[];
  socialConnections: SocialDestinationConnection[];
  onConnectSocial: (provider: SocialProvider) => void;
}) {
  const [destinationName, setDestinationName] = useState(initialConfig?.destinationName ?? "");
  const [platform, setPlatform] = useState<Destination | null>(initialConfig?.platform ?? null);
  const [rtmpUrl, setRtmpUrl] = useState(initialConfig?.rtmpUrl ?? "");
  const [streamKey, setStreamKey] = useState(initialConfig?.streamKey ?? "");
  const [interactionUrl, setInteractionUrl] = useState(initialConfig?.interactionUrl ?? "");
  const [streamLabel, setStreamLabel] = useState(initialConfig?.streamLabel ?? "");
  const [manualMode, setManualMode] = useState(Boolean(initialConfig && !initialConfig.providerManaged));
  const [selectedConnectionId, setSelectedConnectionId] = useState(initialConfig?.connectionId ?? "");
  const platformDefinition = platform ? getDestinationPlatformDefinition(platform) : null;
  const socialProvider = socialProviderForPlatform(platform);
  const providerInfo = socialProviders.find((provider) => provider.provider === socialProvider);
  const providerConnections = socialConnections.filter((connection) => connection.provider === socialProvider);
  const selectedConnection = providerConnections.find((connection) => connection.id === selectedConnectionId)
    ?? providerConnections[0];
  useEffect(() => {
    if (socialProvider && providerInfo && !providerInfo.configured && !initialConfig?.providerManaged) {
      setManualMode(true);
    }
  }, [initialConfig?.providerManaged, providerInfo, socialProvider]);
  const automaticValid = Boolean(platform && socialProvider && selectedConnection && !manualMode);
  const manualValid = Boolean(platform && platformDefinition?.manualRtmpSupported && isDestinationConfigValid(destinationName, rtmpUrl, streamKey));
  const valid = automaticValid || (manualMode && manualValid) || (!socialProvider && manualValid);
  return (
    <Modal className="destination-modal" ariaLabelledBy="destination-modal-title">
      <div className="modal-head">
        <h1 id="destination-modal-title">{initialConfig ? "Edit destination" : "Add destination"}</h1>
        <button className="icon-button" onClick={onClose}>x</button>
      </div>
      <p className="settings-note destination-modal-intro">Connect YouTube or a Facebook Page once, then StudioFlow will create the live destination when you start the show. Manual RTMP remains available for every supported endpoint.</p>
      <div className="destination-platform-grid" role="list" aria-label="Streaming platforms">
        {destinationPlatformCatalog.map((entry) => (
          <button
            key={entry.platform}
            type="button"
            className={`destination-platform-option ${platform === entry.platform ? "selected" : ""}`}
            aria-pressed={platform === entry.platform}
            aria-label={`${entry.label}. ${entry.automaticConnectionSupported ? "Account connection available" : entry.manualRtmpSupported ? "Manual RTMP available" : "Provider setup required"}`}
            style={{ "--destination-brand": entry.logo?.kind === "path" ? entry.logo.hex : "#aab7d4" } as CSSProperties}
            onClick={() => {
              setPlatform(entry.platform);
              setManualMode(!entry.automaticConnectionSupported);
              if (entry.platform !== "Custom RTMP") setDestinationName((current) => current || entry.label);
            }}
          >
            <DestinationLogo entry={entry} />
            <strong>{entry.label}</strong>
            <small>{entry.automaticConnectionSupported ? "Connect account" : entry.manualRtmpSupported ? "Manual RTMP" : "Setup required"}</small>
          </button>
        ))}
      </div>
      {platformDefinition && (
        <div className={`destination-capability-note ${platformDefinition.manualRtmpSupported ? "available" : "unavailable"}`}>
          <strong>{platformDefinition.status}</strong>
          <span>{platformDefinition.detail}</span>
          {platform === "Odysee" && <DestinationSetupInstructions />}
          {!platformDefinition.manualRtmpSupported && (
            <button className="ghost-button" type="button" onClick={() => { setPlatform("Custom RTMP"); setDestinationName((current) => current || "Other platform"); }}>
              Use Other Platforms
            </button>
          )}
        </div>
      )}
      {platform && socialProvider && !manualMode && (
        <div className="destination-connected-account">
          <strong>{providerInfo?.configured ? `Connect ${providerInfo.label}` : `${providerInfo?.label ?? (socialProvider === "youtube" ? "YouTube" : "Facebook")} connection unavailable`}</strong>
          {providerInfo?.configured ? (
            providerConnections.length > 0 ? (
              <>
                <label>Connected account
                  <select
                    value={selectedConnection?.id ?? ""}
                    onChange={(event) => {
                      const connection = providerConnections.find((item) => item.id === event.target.value);
                      if (connection) {
                        setSelectedConnectionId(connection.id);
                        setDestinationName(connection.displayName);
                      }
                    }}
                  >
                    {providerConnections.map((connection) => <option value={connection.id} key={connection.id}>{connection.displayName}</option>)}
                  </select>
                </label>
                <small className="settings-note">StudioFlow keeps the provider credentials on the TPI server. Your stream key is created only when this show starts.</small>
              </>
            ) : (
              <>
                <span>Sign in with {providerInfo.label} to attach the account to StudioFlow.</span>
                <button className="ghost-button" type="button" onClick={() => onConnectSocial(socialProvider)}>Connect {providerInfo.label}</button>
              </>
            )
          ) : (
            <span>Provider authorization is not configured for this TPI environment yet. You can still use manual RTMP below.</span>
          )}
          <button className="ghost-button" type="button" onClick={() => setManualMode(true)}>Use manual RTMP instead</button>
        </div>
      )}
      {platformDefinition?.manualRtmpSupported && platform && (
        (manualMode || !socialProvider) && <>
          <DestinationFormFields
            destinationName={destinationName}
            setDestinationName={setDestinationName}
            platform={platform}
            setPlatform={(value) => setPlatform(value)}
            rtmpUrl={rtmpUrl}
            setRtmpUrl={setRtmpUrl}
            streamKey={streamKey}
            setStreamKey={setStreamKey}
            interactionUrl={interactionUrl}
            setInteractionUrl={setInteractionUrl}
            streamLabel={streamLabel}
            setStreamLabel={setStreamLabel}
            showPlatformSelect={false}
          />
          <button
            className="wide-action"
            disabled={!valid}
            onClick={() => onSave(buildDestinationConfig(
              destinationName,
              platform,
              rtmpUrl,
              streamKey,
              interactionUrl,
              streamLabel,
              initialConfig?.id
            ))}
          >
            {initialConfig ? "Update destination" : "Save destination"}
          </button>
        </>
      )}
      {platform && socialProvider && !manualMode && selectedConnection && (
        <button
          className="wide-action"
          disabled={!valid}
          onClick={() => onSave(buildConnectedDestinationConfig(
            destinationName || selectedConnection.displayName,
            platform,
            selectedConnection.id,
            interactionUrl,
            initialConfig?.id
          ))}
        >
          {initialConfig ? "Update connected destination" : "Save connected destination"}
        </button>
      )}
    </Modal>
  );
}

function RecordingModal({
  onClose,
  onCreate,
  studios,
  defaultStudioKey
}: {
  onClose: () => void;
  onCreate: (title: string, studioId: string | null) => void;
  studios: StudioEntry[];
  defaultStudioKey: string | null;
}) {
  const [title, setTitle] = useState("");
  const [studioId, setStudioId] = useState<string | null>(defaultStudioKey);
  return (
    <Modal>
      <div className="modal-head">
        <h1>Create recording</h1>
        <button className="icon-button" onClick={onClose}>x</button>
      </div>
      <label>Recording title<input value={title} placeholder="Episode or recording title" onChange={(event) => setTitle(event.target.value)} autoFocus /></label>
      <label>Owning Studio (optional)
        <select className="studio-owner-select" value={studioId ?? ""} onChange={(event) => setStudioId(event.target.value || null)} aria-label="Owning Studio">
          <option value="">No Studio selected</option>
          {studios.map((studio) => (
            <option key={studio.key} value={studio.key}>{studio.title}</option>
          ))}
        </select>
      </label>
      <small className="modal-help">Leave this unselected for a one-off recording. It will still open normally and save to your StudioFlow Library.</small>
      <button className="wide-action" onClick={() => onCreate(title, studioId)}>Continue to setup</button>
    </Modal>
  );
}

function AddDestinationInlineForm({ onSave }: { onSave: (config: DestinationConfig) => void }) {
  const [destinationName, setDestinationName] = useState("");
  const [platform, setPlatform] = useState<Destination | null>(null);
  const [rtmpUrl, setRtmpUrl] = useState("");
  const [streamKey, setStreamKey] = useState("");
  const [interactionUrl, setInteractionUrl] = useState("");
  const [streamLabel, setStreamLabel] = useState("");
  const platformDefinition = platform ? getDestinationPlatformDefinition(platform) : null;
  const valid = Boolean(platform && platformDefinition?.manualRtmpSupported && isDestinationConfigValid(destinationName, rtmpUrl, streamKey));
  return (
    <div className="dest-form">
      <strong className="modal-field-label">Choose a destination platform</strong>
      <div className="destination-platform-grid" role="list" aria-label="Streaming platforms">
        {destinationPlatformCatalog.map((entry) => (
          <button
            key={entry.platform}
            type="button"
            className={`destination-platform-option ${platform === entry.platform ? "selected" : ""}`}
            aria-pressed={platform === entry.platform}
            aria-label={`${entry.label}. ${entry.manualRtmpSupported ? "Manual RTMP available" : "Provider setup required"}`}
            style={{ "--destination-brand": entry.logo?.kind === "path" ? entry.logo.hex : "#aab7d4" } as CSSProperties}
            onClick={() => {
              setPlatform(entry.platform);
              if (entry.platform !== "Custom RTMP") setDestinationName((current) => current || entry.label);
            }}
          >
            <DestinationLogo entry={entry} />
            <strong>{entry.label}</strong>
            <small>{entry.manualRtmpSupported ? "Manual RTMP" : "Setup required"}</small>
          </button>
        ))}
      </div>
      {platformDefinition && (
        <div className={`destination-capability-note ${platformDefinition.manualRtmpSupported ? "available" : "unavailable"}`}>
          <strong>{platformDefinition.status}</strong>
          <span>{platformDefinition.detail}</span>
          {platform === "Odysee" && <DestinationSetupInstructions />}
          {!platformDefinition.manualRtmpSupported && (
            <button className="ghost-button" type="button" onClick={() => { setPlatform("Custom RTMP"); setDestinationName((current) => current || "Other platform"); }}>
              Use Other Platforms
            </button>
          )}
        </div>
      )}
      {platformDefinition?.manualRtmpSupported && platform && (
        <>
          <DestinationFormFields
            destinationName={destinationName}
            setDestinationName={setDestinationName}
            platform={platform}
            setPlatform={(value) => setPlatform(value)}
            rtmpUrl={rtmpUrl}
            setRtmpUrl={setRtmpUrl}
            streamKey={streamKey}
            setStreamKey={setStreamKey}
            interactionUrl={interactionUrl}
            setInteractionUrl={setInteractionUrl}
            streamLabel={streamLabel}
            setStreamLabel={setStreamLabel}
            showPlatformSelect={false}
          />
          <button
            className="wide-action"
            disabled={!valid}
            onClick={() => onSave(buildDestinationConfig(destinationName, platform, rtmpUrl, streamKey, interactionUrl, streamLabel))}
          >
            Save destination
          </button>
        </>
      )}
    </div>
  );
}

function inspectPreRecordedVideo(file: File): Promise<PreRecordedVideoSelection> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    };
    video.onloadedmetadata = () => {
      const duration = video.duration;
      if (!Number.isFinite(duration) || duration <= 0) {
        cleanup();
        reject(new Error("This video does not contain a readable duration."));
        return;
      }
      const canPlay = video.canPlayType(file.type || "video/mp4");
      if (!canPlay) {
        cleanup();
        reject(new Error("This browser cannot decode the selected video format."));
        return;
      }
      const audioTracks = (video as HTMLVideoElement & { audioTracks?: { length: number } }).audioTracks;
      const hasAudio = typeof audioTracks?.length === "number"
        ? audioTracks.length > 0
        : typeof (video as HTMLVideoElement & { mozHasAudio?: boolean }).mozHasAudio === "boolean"
          ? Boolean((video as HTMLVideoElement & { mozHasAudio?: boolean }).mozHasAudio)
          : null;
      const width = video.videoWidth;
      const height = video.videoHeight;
      cleanup();
      resolve({
        file,
        previewUrl: "",
        fileName: file.name,
        mimeType: file.type || "video/mp4",
        size: file.size,
        duration,
        width,
        height,
        hasAudio
      });
    };
    video.onerror = () => {
      cleanup();
      reject(new Error("The selected video could not be decoded. Choose a readable MP4, MOV, or WebM file."));
    };
    video.src = url;
  });
}

function formatVideoFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function CreateLiveStreamModal({
  kind,
  savedDestinations,
  onAddDestination,
  onClose,
  onCreate,
  studios,
  defaultStudioKey
}: {
  kind: BroadcastKind;
  savedDestinations: DestinationConfig[];
  onAddDestination: (config: DestinationConfig) => void;
  onClose: () => void;
  onCreate: (payload: CreateLiveStreamPayload) => void;
  studios: StudioEntry[];
  defaultStudioKey: string | null;
}) {
  const [source, setSource] = useState<BroadcastSource>("studio");
  const [studioId, setStudioId] = useState<string | null>(defaultStudioKey);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [thumbnail, setThumbnail] = useState<{ blob: Blob; url: string } | null>(null);
  const [orientation, setOrientation] = useState<"landscape" | "portrait">("landscape");
  const [scheduleForLater, setScheduleForLater] = useState(false);
  const [scheduleDate, setScheduleDate] = useState(() => localDateInputValue(new Date(Date.now() + 60 * 60_000)));
  const [scheduleTime, setScheduleTime] = useState(() => localTimeInputValue(new Date(Date.now() + 60 * 60_000)));
  const [scheduleError, setScheduleError] = useState("");
  const [preRecordedVideo, setPreRecordedVideo] = useState<PreRecordedVideoSelection | null>(null);
  const [preRecordedError, setPreRecordedError] = useState("");
  const [preRecordedBusy, setPreRecordedBusy] = useState(false);
  const [addDestinationOpen, setAddDestinationOpen] = useState(false);
  const thumbnailInputRef = useRef<HTMLInputElement | null>(null);
  const preRecordedInputRef = useRef<HTMLInputElement | null>(null);
  const preRecordedPreviewRef = useRef<HTMLVideoElement | null>(null);
  const isWebinar = kind === "webinar";

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  useEffect(() => () => {
    if (preRecordedVideo?.previewUrl) URL.revokeObjectURL(preRecordedVideo.previewUrl);
  }, [preRecordedVideo]);

  const scheduledAt = (() => {
    if (!scheduleForLater || !scheduleDate || !scheduleTime) return null;
    const date = new Date(`${scheduleDate}T${scheduleTime}`);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  })();

  function toggleDestination(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleThumbnail(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (thumbnail) URL.revokeObjectURL(thumbnail.url);
    setThumbnail({ blob: file, url: URL.createObjectURL(file) });
    event.target.value = "";
  }

  async function handlePreRecordedVideo(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPreRecordedBusy(true);
    setPreRecordedError("");
    try {
      const inspected = await inspectPreRecordedVideo(file);
      setPreRecordedVideo({ ...inspected, previewUrl: URL.createObjectURL(file) });
    } catch (error) {
      setPreRecordedVideo(null);
      setPreRecordedError(error instanceof Error ? error.message : "The selected video could not be validated.");
    } finally {
      setPreRecordedBusy(false);
    }
  }

  function removePreRecordedVideo() {
    setPreRecordedVideo(null);
    setPreRecordedError("");
  }

  function submit() {
    if (scheduleForLater && (!scheduledAt || Number.isNaN(new Date(scheduledAt).getTime()) || new Date(scheduledAt).getTime() <= Date.now())) {
      setScheduleError("Choose a future date and time for the scheduled broadcast.");
      return;
    }
    setScheduleError("");
    onCreate({
      title,
      description,
      source,
      destinations: savedDestinations.filter((destination) => selectedIds.has(destination.id)),
      scheduledAt,
      orientation,
      thumbnail: thumbnail?.blob ?? null,
      preRecorded: source === "prerecorded" ? preRecordedVideo : null,
      studioId
    });
  }

  return (
    <Modal className="create-live-stream-modal" ariaLabelledBy="create-live-stream-title">
      <div className="modal-head">
        <h1 id="create-live-stream-title">{isWebinar ? "Create webinar" : "Create live stream"}</h1>
        <button className="icon-button" aria-label="Close create live stream dialog" onClick={onClose}>x</button>
      </div>

      <div className="create-live-stream-body">
        <div className="stream-form-section">
          <strong className="modal-field-label">Owning Studio</strong>
          <select className="studio-owner-select" value={studioId ?? ""} onChange={(event) => setStudioId(event.target.value || null)} aria-label="Owning Studio">
            <option value="">No Studio selected</option>
            {studios.map((studio) => (
              <option key={studio.key} value={studio.key}>{studio.title}</option>
            ))}
          </select>
          <p className="settings-note">This production belongs to the selected Studio and appears on its dashboard. Creating a production never creates a new Studio.</p>
        </div>
        <div className="stream-form-section">
          <strong className="modal-field-label">Source</strong>
          <div className="source-row">
            <button className={`source-option ${source === "studio" ? "active" : ""}`} onClick={() => setSource("studio")}>
              <Video size={18} /> Studio
            </button>
            <button className={`source-option ${source === "prerecorded" ? "active" : ""}`} onClick={() => setSource("prerecorded")}>
              <FileVideo size={18} /> Pre-recorded video
            </button>
          </div>
          {source === "studio" ? (
            <p className="settings-note">Studio uses your existing camera, microphone, screen, and stage compositor.</p>
          ) : (
            <div className="prerecorded-source-panel">
              <p className="settings-note">Select a video from this computer. StudioFlow validates and broadcasts it locally through the existing compositor; the file is not uploaded to TPI.</p>
              <input ref={preRecordedInputRef} hidden type="file" accept="video/mp4,video/quicktime,video/webm,video/*" onChange={handlePreRecordedVideo} />
              {!preRecordedVideo ? (
                <button className="outline-button" type="button" onClick={() => preRecordedInputRef.current?.click()} disabled={preRecordedBusy}>
                  <Upload size={16} /> {preRecordedBusy ? "Checking video…" : "Select video"}
                </button>
              ) : (
                <div className="prerecorded-video-card">
                  <video ref={preRecordedPreviewRef} src={preRecordedVideo.previewUrl} controls playsInline preload="metadata" />
                  <div className="prerecorded-video-details">
                    <strong>{preRecordedVideo.fileName}</strong>
                    <span>{formatDuration(preRecordedVideo.duration * 1000)} · {preRecordedVideo.width}×{preRecordedVideo.height} · {preRecordedVideo.mimeType || "video"} · {formatVideoFileSize(preRecordedVideo.size)}</span>
                    <small>{preRecordedVideo.hasAudio === false ? "Audio track not detected" : preRecordedVideo.hasAudio === true ? "Audio track detected" : "Audio track will be checked when playback starts"}</small>
                  </div>
                  <div className="row-actions">
                    <button className="outline-button compact-action" type="button" onClick={() => preRecordedInputRef.current?.click()}>Replace video</button>
                    <button className="ghost-button compact-action" type="button" onClick={removePreRecordedVideo}>Remove video</button>
                  </div>
                </div>
              )}
              {preRecordedError && <div className="stage-error inline-error">{preRecordedError}</div>}
              {preRecordedVideo?.hasAudio === false && <div className="stage-error inline-error">This file has no detected audio track. Choose a video with AAC or another browser-decodable audio track before broadcasting.</div>}
            </div>
          )}
        </div>

        <div className="stream-form-section destinations-section">
          <strong className="modal-field-label">Select destinations</strong>
          <div className="dest-chips">
            {savedDestinations.map((destination) => (
              <button
                className={`dest-chip ${selectedIds.has(destination.id) ? "selected" : ""}`}
                key={destination.id}
                onClick={() => toggleDestination(destination.id)}
                title={`${destination.destinationName} (${destination.platform})`}
              >
                {destination.platform === "Facebook"
                  ? "F"
                  : destination.platform === "YouTube"
                    ? "Y"
                    : destination.platform === "Rumble"
                      ? "R"
                      : <Radio size={18} />}
                {selectedIds.has(destination.id) && <span className="dest-check">✓</span>}
              </button>
            ))}
            <button className="dest-add-chip" onClick={() => setAddDestinationOpen((open) => !open)} title="Add a destination">
              <Plus size={20} />
            </button>
            <button className="ghost-button" onClick={() => setSelectedIds(new Set())}>Skip for now</button>
          </div>
          {addDestinationOpen && (
            <AddDestinationInlineForm
              onSave={(config) => {
                onAddDestination(config);
                setSelectedIds((current) => new Set(current).add(config.id));
                setAddDestinationOpen(false);
              }}
            />
          )}
        </div>

        <div className="stream-form-field">
          <label>Title
            <input value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} placeholder="Name your live stream" />
          </label>
          <div className="char-counter">{title.length}/100</div>
        </div>

        <div className="stream-form-field">
          <label>Description
            <textarea
              value={description}
              maxLength={5000}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Say something about this live stream"
              rows={3}
            />
          </label>
          <div className="char-counter">{description.length}/5000</div>
        </div>

        <div className="stream-form-section media-options-section">
          <strong className="modal-field-label">Thumbnail</strong>
          <div className="thumb-drop">
            <button className="thumb-tile" onClick={() => thumbnailInputRef.current?.click()}>
              {thumbnail ? (
                <img src={thumbnail.url} alt="Thumbnail preview" />
              ) : (
                <>
                  <Upload size={20} />
                  <span>Upload thumbnail</span>
                </>
              )}
            </button>
            {thumbnail && (
              <button
                className="outline-button"
                onClick={() => {
                  URL.revokeObjectURL(thumbnail.url);
                  setThumbnail(null);
                }}
              >
                Remove
              </button>
            )}
            <input hidden ref={thumbnailInputRef} type="file" accept="image/*" onChange={handleThumbnail} />
          </div>
        </div>

        <div className="stream-form-section">
          <label>Orientation
            <select className="orientation-select" value={orientation} onChange={(event) => setOrientation(event.target.value as "landscape" | "portrait")}>
              <option value="landscape">Landscape (Recommended)</option>
              <option value="portrait">Portrait</option>
            </select>
          </label>
        </div>

        <div className="stream-form-section scheduling-section">
          <label className="check-row">
            <input type="checkbox" checked={scheduleForLater} onChange={(event) => setScheduleForLater(event.target.checked)} />
            Schedule for later
          </label>
          {scheduleForLater && (
            <>
              <div className="schedule-grid">
                <label>Scheduled start<input type="date" value={scheduleDate} min={localDateInputValue(new Date())} onChange={(event) => setScheduleDate(event.target.value)} /></label>
                <label>Time<input type="time" value={scheduleTime} onChange={(event) => setScheduleTime(event.target.value)} /></label>
              </div>
              <p className="settings-note schedule-note">Timezone: {localTimeZone()}. Scheduled live streams do not go live automatically; enter the Studio and press Go Live at the scheduled time. The broadcast continues until you end it.</p>
              {scheduleError && <div className="stage-error inline-error">{scheduleError}</div>}
            </>
          )}
        </div>
      </div>

      <div className="modal-actions create-live-stream-actions">
        <button className="ghost-button" onClick={onClose}>Cancel</button>
        <button className="wide-action" disabled={!title.trim() || (source === "prerecorded" && (!preRecordedVideo || preRecordedVideo.hasAudio === false || preRecordedBusy))} onClick={submit}>
          {isWebinar ? "Create webinar" : "Create live stream"}
        </button>
      </div>
    </Modal>
  );
}

function EditBroadcastModal({
  broadcast,
  onAddDestination,
  onClose,
  onReplaceVideo,
  savedDestinations,
  onSave,
  tpiMode,
  tpiCanPublish,
  onTpiAction
}: {
  broadcast: Broadcast;
  onAddDestination: () => void;
  onClose: () => void;
  onReplaceVideo: (selection: PreRecordedVideoSelection) => Promise<void>;
  savedDestinations: DestinationConfig[];
  onSave: (changes: BroadcastEditChanges) => Promise<void> | void;
  tpiMode: TpiMode;
  tpiCanPublish: boolean;
  onTpiAction: (action: TpiSyncAction) => void;
}) {
  const [title, setTitle] = useState(broadcast.title);
  const [description, setDescription] = useState(broadcast.description ?? "");
  const [selectedDestinationIds, setSelectedDestinationIds] = useState<Set<string>>(
    new Set((broadcast.destinations ?? []).map((destination) => destination.id))
  );
  const existingDate = broadcast.scheduledAt ? new Date(broadcast.scheduledAt) : null;
  const [scheduled, setScheduled] = useState(Boolean(existingDate && !Number.isNaN(existingDate.getTime())));
  const [scheduleDate, setScheduleDate] = useState(() => existingDate && !Number.isNaN(existingDate.getTime()) ? localDateInputValue(existingDate) : localDateInputValue(new Date(Date.now() + 60 * 60_000)));
  const [scheduleTime, setScheduleTime] = useState(() => existingDate && !Number.isNaN(existingDate.getTime()) ? localTimeInputValue(existingDate) : localTimeInputValue(new Date(Date.now() + 60 * 60_000)));
  const [error, setError] = useState("");
  const [replacement, setReplacement] = useState<PreRecordedVideoSelection | null>(null);
  const [replacementBusy, setReplacementBusy] = useState(false);
  const replacementInputRef = useRef<HTMLInputElement | null>(null);
  const [thumbnail, setThumbnail] = useState<{ blob: Blob; url: string } | null>(null);
  const thumbnailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => () => {
    if (thumbnail?.url) URL.revokeObjectURL(thumbnail.url);
    if (replacement?.previewUrl) URL.revokeObjectURL(replacement.previewUrl);
  }, [thumbnail, replacement]);

  function toggleDestination(id: string) {
    setSelectedDestinationIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function chooseReplacement(file?: File) {
    if (!file) return;
    setReplacementBusy(true);
    setError("");
    try {
      const inspected = await inspectPreRecordedVideo(file);
      if (inspected.hasAudio === false) throw new Error("Choose a video with an audio track for a pre-recorded broadcast.");
      setReplacement({ ...inspected, previewUrl: URL.createObjectURL(file) });
    } catch (replacementError) {
      setReplacement(null);
      setError(replacementError instanceof Error ? replacementError.message : "The replacement video could not be read.");
    } finally {
      setReplacementBusy(false);
    }
  }

  return (
    <Modal>
      <div className="modal-head">
        <h1>Edit {broadcast.kind === "recording" ? "recording" : "live stream"}</h1>
        <button className="icon-button" onClick={onClose}>x</button>
      </div>
      <button className="outline-button" onClick={onAddDestination}><Plus size={16} /> Add a destination</button>
      <label>Recording title<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label>Description<textarea value={description} maxLength={5000} rows={3} onChange={(event) => setDescription(event.target.value)} /></label>
      <div className="edit-destinations-card">
        <strong>Destinations</strong>
        {savedDestinations.length === 0 ? <small>No saved destinations yet.</small> : savedDestinations.map((destination) => (
          <label className="check-row" key={destination.id}>
            <input type="checkbox" checked={selectedDestinationIds.has(destination.id)} onChange={() => toggleDestination(destination.id)} />
            {destination.destinationName} · {destination.platform}
          </label>
        ))}
      </div>
      <div className="edit-source-card">
        <strong>Thumbnail</strong>
        <button className="outline-button" type="button" onClick={() => thumbnailInputRef.current?.click()}>
          {thumbnail ? "Change thumbnail" : broadcast.thumbnailKey ? "Replace thumbnail" : "Choose thumbnail"}
        </button>
        {thumbnail && <img className="edit-thumbnail-preview" src={thumbnail.url} alt="New thumbnail preview" />}
        <input ref={thumbnailInputRef} type="file" accept="image/*" hidden onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          if (thumbnail?.url) URL.revokeObjectURL(thumbnail.url);
          setThumbnail({ blob: file, url: URL.createObjectURL(file) });
        }} />
      </div>
      {broadcast.source === "prerecorded" && (
        <div className="edit-source-card">
          <strong>Pre-recorded source</strong>
          <span>{replacement?.fileName ?? broadcast.sourceMediaFileName ?? "Local video selected"}</span>
          <button className="outline-button" type="button" onClick={() => replacementInputRef.current?.click()} disabled={replacementBusy}>
            {replacementBusy ? "Checking video…" : "Replace video"}
          </button>
          <input ref={replacementInputRef} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" hidden onChange={(event) => { void chooseReplacement(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
          {replacement && <small>{formatVideoFileSize(replacement.size)} · {Math.round(replacement.duration)} sec · {replacement.width}×{replacement.height}</small>}
        </div>
      )}
      {broadcast.kind !== "recording" && (
        <>
          <label className="check-row"><input type="checkbox" checked={scheduled} onChange={(event) => setScheduled(event.target.checked)} /> Scheduled broadcast</label>
          {scheduled && (
            <div className="schedule-grid">
              <label>Start date<input type="date" value={scheduleDate} min={localDateInputValue(new Date())} onChange={(event) => setScheduleDate(event.target.value)} /></label>
              <label>Start time<input type="time" value={scheduleTime} onChange={(event) => setScheduleTime(event.target.value)} /></label>
            </div>
          )}
          <p className="settings-note">Timezone: {localTimeZone()}. Platform and calendar integrations are not silently synchronized. Scheduled streams continue until you end them.</p>
        </>
      )}
      {tpiMode && broadcast.kind !== "recording" && (
        <div className="edit-source-card">
          <strong>TPI Videos bridge</strong>
          <span>StudioFlow keeps this schedule locally until you explicitly sync it.</span>
          <TpiBroadcastControls broadcast={broadcast} canPublish={tpiCanPublish} onAction={onTpiAction} />
        </div>
      )}
      {error && <div className="stage-error inline-error">{error}</div>}
      <button className="wide-action" disabled={replacementBusy} onClick={async () => {
        const nextScheduledAt = scheduled ? new Date(`${scheduleDate}T${scheduleTime}`) : null;
        if (scheduled && (!nextScheduledAt || Number.isNaN(nextScheduledAt.getTime()) || nextScheduledAt.getTime() <= Date.now())) {
          setError("Choose a future date and time for the scheduled broadcast.");
          return;
        }
        if (replacement) {
          setReplacementBusy(true);
          try {
            await onReplaceVideo(replacement);
          } catch {
            setError("StudioFlow could not save the replacement video locally.");
            setReplacementBusy(false);
            return;
          }
          setReplacementBusy(false);
        }
        await onSave({
          title: title.trim() || broadcast.title,
          description: description.trim() || undefined,
          destinations: savedDestinations.filter((destination) => selectedDestinationIds.has(destination.id)),
          thumbnail: thumbnail?.blob ?? null,
          scheduledAt: scheduled && nextScheduledAt ? nextScheduledAt.toISOString() : undefined
        });
      }}>Save changes</button>
    </Modal>
  );
}

function ConfirmDeleteModal({
  title = "Delete broadcast?",
  message = "Are you sure you want to permanently delete this?",
  confirmLabel = "Delete",
  onCancel,
  onDelete
}: {
  title?: string;
  message?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onDelete: () => void;
}) {
  return (
    <Modal narrow>
      <div className="modal-head">
        <h1>{title}</h1>
        <button className="icon-button" onClick={onCancel}>x</button>
      </div>
      <p>{message}</p>
      <div className="modal-actions">
        <button className="ghost-button" onClick={onCancel}>Cancel</button>
        <button className="delete-button" onClick={onDelete}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

function RecoverableRecordingModal({
  recordings,
  error,
  status,
  onRecover,
  onDiscard,
  onClose
}: {
  recordings: RecordingCheckpoint[];
  error: string;
  status: string;
  onRecover: (recording: RecordingCheckpoint) => Promise<void>;
  onDiscard: (recording: RecordingCheckpoint) => Promise<void>;
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const current = recordings[0];
  if (!current) return null;

  async function run(action: (recording: RecordingCheckpoint) => Promise<void>) {
    setBusyId(current.sessionId);
    try {
      await action(current);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Modal narrow>
      <div className="modal-head">
        <h1>Recover recording?</h1>
        <button className="icon-button" onClick={onClose} disabled={busyId !== null}>x</button>
      </div>
      <p>
        StudioFlow found {recordings.length > 1 ? `${recordings.length} incomplete local recordings` : "an incomplete local recording"}.
        Recover the saved chunks into Library or discard them.
      </p>
      <div className="recoverable-recording-card">
        <strong>{current.title}</strong>
        <span>{current.source} · {current.chunkCount} saved chunk{current.chunkCount === 1 ? "" : "s"}</span>
      </div>
      {error && <div className="recording-alert"><p>{error}</p></div>}
      {status && <div className="recording-status" role="status"><p>{status}</p></div>}
      <div className="modal-actions">
        <button className="ghost-button" onClick={onClose} disabled={busyId !== null}>Later</button>
        <button className="outline-button danger-button" onClick={() => void run(onDiscard)} disabled={busyId !== null}>Discard</button>
        <button className="wide-action" onClick={() => void run(onRecover)} disabled={busyId !== null}>{busyId ? "Recovering…" : "Recover to Library"}</button>
      </div>
    </Modal>
  );
}

function ConfirmMultiDeleteModal({
  count,
  onCancel,
  onDelete
}: {
  count: number;
  onCancel: () => void;
  onDelete: () => void;
}) {
  return (
    <Modal narrow>
      <div className="modal-head">
        <h1>Delete {count} broadcast{count !== 1 ? "s" : ""}?</h1>
        <button className="icon-button" onClick={onCancel}>x</button>
      </div>
      <p>Are you sure you want to permanently delete {count} selected stream{count !== 1 ? "s" : ""}?</p>
      <div className="modal-actions">
        <button className="ghost-button" onClick={onCancel}>Cancel</button>
        <button className="delete-button" onClick={onDelete}>Delete</button>
      </div>
    </Modal>
  );
}

function RenameSceneModal({
  onClose,
  onSave,
  scene
}: {
  onClose: () => void;
  onSave: (title: string) => void;
  scene: StudioScene;
}) {
  const [title, setTitle] = useState(scene.title);
  const canSave = title.trim().length > 0;

  return (
    <Modal narrow>
      <div className="modal-head">
        <h1>Rename scene</h1>
        <button className="icon-button" onClick={onClose}>x</button>
      </div>
      <label>
        Scene title
        <input
          aria-label="Scene title"
          autoFocus
          maxLength={120}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && canSave) {
              event.preventDefault();
              onSave(title);
            } else if (event.key === "Escape") {
              event.preventDefault();
              onClose();
            }
          }}
          value={title}
        />
      </label>
      <button className="wide-action" disabled={!canSave} onClick={() => onSave(title)}>Save</button>
    </Modal>
  );
}

function VideoClipModal({
  clip,
  kind,
  onClose,
  onSave
}: {
  clip: VideoClipAsset | null;
  kind: "intro" | "outro";
  onClose: () => void;
  onSave: (file: File) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const title = kind === "intro" ? "Intro video" : "Outro video";
  const maxFileSize = 200 * 1024 * 1024;

  function chooseFile(selectedFile?: File) {
    if (!selectedFile) return;
    if (selectedFile.type !== "video/mp4" && !selectedFile.name.toLowerCase().endsWith(".mp4")) {
      setError("Use an MP4 file for Intro and Outro clips.");
      setFile(null);
      return;
    }
    if (selectedFile.size > maxFileSize) {
      setError("This clip is over 200 MB. Choose a smaller MP4.");
      setFile(null);
      return;
    }
    setError("");
    setFile(selectedFile);
  }

  async function saveSelectedFile() {
    if (!file) return;
    setSaving(true);
    try {
      await onSave(file);
    } catch {
      setError("The browser could not save this clip locally.");
      setSaving(false);
    }
  }

  return (
    <Modal>
      <div className="modal-head">
        <h1>{title}</h1>
        <button className="icon-button" onClick={onClose}>x</button>
      </div>
      <div className="video-upload-card">
        <FileVideo size={32} />
        <strong>Upload short video clips</strong>
        <span>Perfect for intros and outros.</span>
        <label className="outline-button upload-button">
          <input type="file" accept="video/mp4" onChange={(event) => chooseFile(event.currentTarget.files?.[0])} />
          Upload MP4
        </label>
      </div>
      {clip && (
        <div className="asset-current-file">
          <strong>{clip.fileName}</strong>
          <span>{formatFileSize(clip.size)} · Uploaded {clip.uploadedAt}</span>
        </div>
      )}
      {file && (
        <div className="asset-current-file selected">
          <strong>{file.name}</strong>
          <span>{formatFileSize(file.size)} ready to save</span>
        </div>
      )}
      {error && <div className="stage-error inline-error">{error}</div>}
      <ul className="upload-rules">
        <li>Recommended size: 1280 x 720.</li>
        <li>Max file size: 200 MB.</li>
        <li>Max video length: 10 minutes.</li>
        <li>File type: mp4.</li>
      </ul>
      <button className="wide-action" disabled={!file || saving} onClick={saveSelectedFile}>
        {saving ? "Saving..." : "Save clip"}
      </button>
    </Modal>
  );
}

function RtmpDestinationModal({
  initialConfig,
  onClose,
  onSave,
  streamingState
}: {
  initialConfig: RtmpDestinationConfig;
  onClose: () => void;
  onSave: (config: RtmpDestinationConfig) => void;
  streamingState: StreamingState;
}) {
  const [destinationName, setDestinationName] = useState(initialConfig.destinationName);
  const [rtmpUrl, setRtmpUrl] = useState(initialConfig.rtmpUrl);
  const [streamKey, setStreamKey] = useState(initialConfig.streamKey);
  const [error, setError] = useState("");
  const isStreaming = streamingState === "streaming" || streamingState === "starting" || streamingState === "stopping";
  const presets = [
    { name: "YouTube RTMPS", url: "rtmps://a.rtmps.youtube.com/live2" },
    { name: "Facebook RTMPS", url: "rtmps://live-api-s.facebook.com:443/rtmp/" },
    { name: "Rumble", url: "" }
  ];

  function saveConfig() {
    const cleanUrl = rtmpUrl.trim();
    const cleanKey = streamKey.trim();
    if (!cleanUrl || !cleanKey) {
      setError("Enter the RTMP server URL and stream key before going live.");
      return;
    }
    if (!/^rtmps?:\/\//i.test(cleanUrl)) {
      setError("The server URL should start with rtmp:// or rtmps://.");
      return;
    }
    setError("");
    onSave({
      destinationName: destinationName.trim() || "Custom RTMP",
      rtmpUrl: cleanUrl,
      streamKey: cleanKey
    });
  }

  return (
    <Modal>
      <div className="modal-head">
        <h1>Custom RTMP destination</h1>
        <button className="icon-button" onClick={onClose}>x</button>
      </div>
      <div className="rtmp-modal-body">
        <p>
          Add the RTMP server and stream key from YouTube, Facebook, Rumble, or another platform. StudioFlow will send
          the program output through the local bridge.
        </p>
        <div className="rtmp-presets">
          {presets.map((preset) => (
            <button
              className="outline-button"
              disabled={isStreaming}
              key={preset.name}
              onClick={() => {
                setDestinationName(preset.name);
                if (preset.url) setRtmpUrl(preset.url);
                setError("");
              }}
            >
              {preset.name}
            </button>
          ))}
        </div>
        <label>
          Destination name
          <input
            disabled={isStreaming}
            value={destinationName}
            onChange={(event) => setDestinationName(event.target.value)}
          />
        </label>
        <label>
          RTMP server URL
          <input
            disabled={isStreaming}
            placeholder="rtmps://live-api-s.facebook.com:443/rtmp/"
            value={rtmpUrl}
            onChange={(event) => setRtmpUrl(event.target.value)}
          />
        </label>
        <label>
          Stream key
          <input
            disabled={isStreaming}
            placeholder="Paste stream key"
            type="password"
            value={streamKey}
            onChange={(event) => setStreamKey(event.target.value)}
          />
        </label>
        {destinationName.toLowerCase().includes("rumble") && (
          <p className="settings-note">Rumble provides the exact Stream URL and Stream Key after you create the live stream in Rumble.</p>
        )}
        {error && <div className="stage-error inline-error">{error}</div>}
        {isStreaming && <p className="settings-note">Stop the live stream before editing this destination.</p>}
        <button className="wide-action" disabled={isStreaming} onClick={saveConfig}>Save destination</button>
      </div>
    </Modal>
  );
}

function SettingsModal({
  cameraMirrored,
  initialTab,
  media,
  voiceFx,
  setCameraMirrored,
  programOutput,
  setProgramOutput,
  visualEffects,
  setVisualEffects,
  generalSettings,
  setGeneralSettings,
  guestPermissions,
  setGuestPermissions,
  onOpenRecordingStorage,
  studioRouteActive,
  onClose
}: {
  cameraMirrored: boolean;
  initialTab: SettingsTab;
  media: StudioMedia;
  voiceFx: VoiceFxController;
  setCameraMirrored: React.Dispatch<React.SetStateAction<boolean>>;
  programOutput: ProgramOutputSettings;
  setProgramOutput: React.Dispatch<React.SetStateAction<ProgramOutputSettings>>;
  visualEffects: VisualEffectsSettings;
  setVisualEffects: React.Dispatch<React.SetStateAction<VisualEffectsSettings>>;
  generalSettings: StudioGeneralSettings;
  setGeneralSettings: React.Dispatch<React.SetStateAction<StudioGeneralSettings>>;
  guestPermissions: GuestPermissionSettings;
  setGuestPermissions: React.Dispatch<React.SetStateAction<GuestPermissionSettings>>;
  onOpenRecordingStorage: () => void;
  studioRouteActive: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const [layoutPreferences, setLayoutPreferences] = useState<LayoutPreferences>(() =>
    normalizeLayoutPreferences(readStoredValue(storageKeys.layoutPreferences, defaultLayoutPreferences))
  );
  const layoutCustomLayouts = customLayoutsFromStorage(readStoredValue(storageKeys.studioScenes, defaultStudioScenes));
  const settingsLayoutOptions = [...layoutOptions, ...layoutCustomLayouts.map(customLayoutLabel)];

  useEffect(() => {
    const refresh = () => setLayoutRevision((value) => value + 1);
    window.addEventListener("studioflow:configuration-changed", refresh);
    return () => window.removeEventListener("studioflow:configuration-changed", refresh);
  }, []);

  useEffect(() => {
    const normalized = normalizeLayoutPreferences(layoutPreferences, settingsLayoutOptions);
    const serialized = JSON.stringify(normalized);
    if (window.localStorage.getItem(storageKeys.layoutPreferences) !== serialized) {
      window.localStorage.setItem(storageKeys.layoutPreferences, serialized);
      window.dispatchEvent(new CustomEvent("studioflow:configuration-changed", { detail: { source: "layout-preferences" } }));
    }
  }, [layoutPreferences, layoutRevision]);

  const requestLayoutEditor = (newLayout = false, label?: string) => {
    window.dispatchEvent(new CustomEvent("studioflow:open-layout-editor", { detail: { newLayout, label } }));
    onClose();
  };

  useEffect(() => {
    if ((tab === "camera" || tab === "audio" || tab === "visual") && (media.state === "idle" || media.state === "error")) {
      media.requestMedia().catch(() => undefined);
    }
  }, [media, tab]);

  return (
    <div className="modal-backdrop settings-backdrop">
      <div className="settings-dialog">
        <div className="settings-titlebar">
          <h1>Settings</h1>
          <button className="icon-button" onClick={onClose}>x</button>
        </div>
        <aside className="settings-tabs">
          <SettingsTabButton icon={<Settings size={17} />} label="General" active={tab === "general"} onClick={() => setTab("general")} />
          <SettingsTabButton icon={<Video size={17} />} label="Camera" active={tab === "camera"} onClick={() => setTab("camera")} />
          <SettingsTabButton icon={<Mic size={17} />} label="Audio" active={tab === "audio"} onClick={() => setTab("audio")} />
          <SettingsTabButton icon={<Mic2 size={17} />} label="Voice FX" active={tab === "voice-fx"} onClick={() => setTab("voice-fx")} />
          <SettingsTabButton icon={<Sparkles size={17} />} label="Visual effects" active={tab === "visual"} onClick={() => setTab("visual")} />
          <SettingsTabButton icon={<Radio size={17} />} label="Recording" active={tab === "recording"} onClick={() => setTab("recording")} />
          <SettingsTabButton icon={<HardDrive size={17} />} label="Recording & Storage" active={tab === "storage"} onClick={() => setTab("storage")} />
          <SettingsTabButton icon={<KeyboardIcon />} label="Hotkeys" active={tab === "hotkeys"} onClick={() => setTab("hotkeys")} />
          <SettingsTabButton icon={<Users size={17} />} label="Guests" active={tab === "guests"} onClick={() => setTab("guests")} />
          <SettingsTabButton icon={<LayoutGrid size={17} />} label="Layouts" active={tab === "layouts"} onClick={() => setTab("layouts")} />
        </aside>
        <section className="settings-content">
          {tab === "general" && (
            <GeneralSettings
              generalSettings={generalSettings}
              programOutput={programOutput}
              setGeneralSettings={setGeneralSettings}
              setProgramOutput={setProgramOutput}
            />
          )}
          {tab === "camera" && <CameraSettings cameraMirrored={cameraMirrored} media={media} setCameraMirrored={setCameraMirrored} />}
          {tab === "audio" && <AudioSettings media={media} />}
          {tab === "voice-fx" && <VoiceFxSettingsPanel controller={voiceFx} />}
          {tab === "visual" && <VisualSettings media={media} visualEffects={visualEffects} setVisualEffects={setVisualEffects} />}
          {tab === "recording" && (
            <RecordingStorageMovedNotice
              heading="Recording settings have moved to Recording & Storage"
              movedNote="Backstage recording preferences and every other recording setting are now managed in the right-side Recording & Storage section, alongside save destinations and save status."
              onOpenRecordingStorage={onOpenRecordingStorage}
              studioRouteActive={studioRouteActive}
            />
          )}
          {tab === "storage" && (
            <RecordingStorageMovedNotice
              heading="Recording & Storage now lives in the right-side navigation"
              movedNote="Save destination, local and external storage, cloud storage status, save status, and recovery are now managed in the right-side Recording & Storage section. Saved destination values were preserved."
              onOpenRecordingStorage={onOpenRecordingStorage}
              studioRouteActive={studioRouteActive}
            />
          )}
          {tab === "hotkeys" && <HotkeySettings />}
          {tab === "guests" && <GuestSettings guestPermissions={guestPermissions} setGuestPermissions={setGuestPermissions} />}
          {tab === "layouts" && (
            <LayoutSettings
              layoutOptions={settingsLayoutOptions}
              customLayouts={layoutCustomLayouts}
              layoutPreferences={layoutPreferences}
              setLayoutPreferences={setLayoutPreferences}
              onEditLayout={(label) => requestLayoutEditor(false, label)}
              onNewLayout={() => requestLayoutEditor(true)}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function SettingsTabButton({
  active,
  icon,
  label,
  onClick
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return <button className={active ? "active" : ""} onClick={onClick}>{icon}{label}</button>;
}

function LayoutSettings({
  layoutOptions,
  customLayouts,
  layoutPreferences,
  setLayoutPreferences,
  onEditLayout,
  onNewLayout
}: {
  layoutOptions: string[];
  customLayouts: StudioCustomLayout[];
  layoutPreferences: LayoutPreferences;
  setLayoutPreferences: React.Dispatch<React.SetStateAction<LayoutPreferences>>;
  onEditLayout: (label?: string) => void;
  onNewLayout: () => void;
}) {
  const ordered = normalizeLayoutPreferences(layoutPreferences, layoutOptions).order;
  const customLabels = new Set(customLayouts.map(customLayoutLabel));
  const updatePreferences = (next: LayoutPreferences) => setLayoutPreferences(normalizeLayoutPreferences(next, layoutOptions));
  const move = (label: string, direction: -1 | 1) => {
    const index = ordered.indexOf(label);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    const nextOrder = [...ordered];
    [nextOrder[index], nextOrder[target]] = [nextOrder[target], nextOrder[index]];
    updatePreferences({ ...layoutPreferences, order: nextOrder });
  };

  return (
    <div className="settings-panel layout-settings-panel">
      <div className="settings-panel-heading">
        <strong>Layouts</strong>
        <span>Choose the layouts shown in the stage tray and manage your custom slot designs.</span>
      </div>
      <button className="wide-action" type="button" onClick={onNewLayout}><Plus size={16} /> New custom layout</button>
      <div className="layout-management-list" aria-label="Manage layouts">
        {ordered.map((label, index) => {
          const hidden = layoutPreferences.hidden.includes(label);
          const custom = customLabels.has(label);
          return (
            <div className={`layout-management-row${hidden ? " disabled" : ""}`} key={label}>
              <span className="layout-management-grip" aria-hidden="true">⋮⋮</span>
              <span className={`layout-management-preview ${custom ? "custom" : getLayoutKey(label)}`} aria-hidden="true"><span /><span /><span /><span /></span>
              <label className="layout-management-toggle">
                <input
                  type="checkbox"
                  checked={!hidden}
                  onChange={() => updatePreferences({ ...layoutPreferences, hidden: hidden ? layoutPreferences.hidden.filter((item) => item !== label) : [...layoutPreferences.hidden, label] })}
                  aria-label={`Use ${label}`}
                />
                <span><strong>{label}</strong><small>{custom ? "Custom layout" : "Built-in layout"}</small></span>
              </label>
              <div className="layout-management-actions">
                <button type="button" onClick={() => move(label, -1)} disabled={index === 0} aria-label={`Move ${label} up`}>↑</button>
                <button type="button" onClick={() => move(label, 1)} disabled={index === ordered.length - 1} aria-label={`Move ${label} down`}>↓</button>
                {custom && <button type="button" onClick={() => onEditLayout(label)}>Edit</button>}
              </div>
            </div>
          );
        })}
      </div>
      <p className="settings-note">Use Edit layout to move and resize camera, guest-grid, and media slots directly on the program frame. Disabled layouts stay saved and can be restored here.</p>
    </div>
  );
}

function GeneralSettings({
  generalSettings,
  programOutput,
  setGeneralSettings,
  setProgramOutput
}: {
  generalSettings: StudioGeneralSettings;
  programOutput: ProgramOutputSettings;
  setGeneralSettings: React.Dispatch<React.SetStateAction<StudioGeneralSettings>>;
  setProgramOutput: React.Dispatch<React.SetStateAction<ProgramOutputSettings>>;
}) {
  const [showBadge, setShowBadge] = useState(() => readStoredValue("studioflow.showResolutionBadge", true));
  useEffect(() => {
    window.localStorage.setItem("studioflow.showResolutionBadge", JSON.stringify(showBadge));
    window.dispatchEvent(new CustomEvent("studioflow:showResolutionBadge", { detail: showBadge }));
  }, [showBadge]);
  return (
    <div className="settings-panel">
      <label>Resolution
        <select
          value={programOutput.resolution}
          onChange={(event) => setProgramOutput((current) => ({ ...current, resolution: event.target.value as ProgramOutputSettings["resolution"] }))}
        >
          <option value="720p">High Definition (720p)</option>
          <option value="1080p">High Definition (1080p)</option>
          <option value="2160p">4K (2160p) — beta</option>
        </select>
      </label>
      <CheckboxRow checked={showBadge} label="Show resolution badge on stage" onChange={setShowBadge} />
      <div className="settings-group">
        <strong>Orientation</strong>
        <div className="radio-row">
          <label><input type="radio" name="orientation" checked={programOutput.orientation === "landscape"} onChange={() => setProgramOutput((current) => ({ ...current, orientation: "landscape" }))} /> Landscape</label>
          <label><input type="radio" name="orientation" checked={programOutput.orientation === "portrait"} onChange={() => setProgramOutput((current) => ({ ...current, orientation: "portrait" }))} /> Portrait</label>
        </div>
        <p className="settings-note">Portrait records and streams a vertical 9:16 program — the stage preview reshapes to match.</p>
      </div>
      <CheckboxRow
        checked={generalSettings.showInformativeMessages}
        label="Display informative messages on stage"
        onChange={(checked) => setGeneralSettings((current) => ({ ...current, showInformativeMessages: checked }))}
      />
      <CheckboxRow
        checked={generalSettings.shiftVideosForOverlays}
        label="Shift videos up for comments/banners"
        onChange={(checked) => setGeneralSettings((current) => ({ ...current, shiftVideosForOverlays: checked }))}
      />
      <CheckboxRow
        checked={generalSettings.showAudioAvatars}
        label="Audio avatars"
        onChange={(checked) => setGeneralSettings((current) => ({ ...current, showAudioAvatars: checked }))}
      />
      <CheckboxRow
        checked={generalSettings.autoAddPresentedMedia}
        label="Automatically add presented media to stage"
        onChange={(checked) => setGeneralSettings((current) => ({ ...current, autoAddPresentedMedia: checked }))}
      />
      <div className="appearance-toggle">
        <span>Auto</span><span>Light</span><strong>Dark</strong>
      </div>
    </div>
  );
}

function CameraSettings({
  cameraMirrored,
  media,
  setCameraMirrored
}: {
  cameraMirrored: boolean;
  media: StudioMedia;
  setCameraMirrored: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <div className="settings-panel camera-settings">
      <div className="settings-preview">
        <StreamVideo stream={media.cameraEnabled ? media.userStream : null} className={`settings-preview-video ${cameraMirrored ? "mirrored" : ""}`} />
        {!media.cameraEnabled && <VideoOff size={38} />}
      </div>
      <div className="two-column camera-field-row">
        <div className="settings-field">
          <span>Camera</span>
          <DeviceSelect icon={<Video size={16} />} label="Camera" options={media.cameraDevices} value={media.cameraDeviceId} onChange={media.setCameraDeviceId} />
        </div>
        <label className="settings-field">Camera resolution
        <select value={media.cameraResolution} onChange={(event) => media.setCameraResolution(event.target.value as CameraResolution)}>
          <option value="1080p">High Definition (1080p)</option>
          <option value="720p">High Definition (720p)</option>
        </select>
      </label>
      </div>
      <label className="checkbox-row">
        <input type="checkbox" checked={cameraMirrored} onChange={(event) => setCameraMirrored(event.target.checked)} />
        Mirror my camera
        <Info size={14} />
      </label>
      <p className="settings-note">Heads up, if you have an overlay that covers a lot of the screen, you might cover yourself.</p>
      <label className="checkbox-row firewall-row">
        <input type="checkbox" disabled title="Takes effect when production guest rooms are connected." />
        Restrictive firewall mode (in development)
      </label>
      <p className="settings-note">This setting cannot be changed while in the studio. Please leave and re-join to change it.</p>
    </div>
  );
}

function AudioSettings({ media }: { media: StudioMedia }) {
  const [testTonePlaying, setTestTonePlaying] = useState(false);
  const microphoneConnected = Boolean(media.userStream?.getAudioTracks().some((track) => track.readyState === "live"));
  const capturedMicrophoneLabel = media.userStream?.getAudioTracks()[0]?.label?.trim() || "the selected microphone";
  const meterSuspended = microphoneConnected && media.audioMeterState === "suspended";
  const programMicMuted = media.micEnabled && media.micVolume === 0;
  async function runSpeakerTest() {
    if (testTonePlaying) return;
    setTestTonePlaying(true);
    try {
      await media.playSpeakerTestTone();
    } finally {
      window.setTimeout(() => setTestTonePlaying(false), 1400);
    }
  }
  return (
    <div className="settings-panel" onPointerDown={() => media.resumeAudioMeter()}>
      <div className="two-column audio-select-row">
        <DeviceSelect icon={<Mic size={16} />} label="Mic" options={media.microphoneDevices} value={media.microphoneDeviceId} onChange={media.setMicrophoneDeviceId} />
        <div className="inline-meter"><Mic size={17} /><MicMeter level={media.programMicLevel} /></div>
      </div>
      <div className={`audio-status ${microphoneConnected ? "connected" : "disconnected"}`} role="status" data-audio-meter-state={media.audioMeterState}>
        <span>{!microphoneConnected ? "Microphone not connected" : meterSuspended ? `Connected: ${capturedMicrophoneLabel} — meter paused` : programMicMuted ? `Connected: ${capturedMicrophoneLabel} — program muted` : `Connected: ${capturedMicrophoneLabel}`}</span>
        {!microphoneConnected && <button className="outline-button" onClick={() => { void media.requestMedia(); }}>Reconnect microphone</button>}
        {meterSuspended && <button className="outline-button" onClick={media.resumeAudioMeter}>Activate meter</button>}
      </div>
      {microphoneConnected && media.microphoneSignalMissing && <div className="meter-resume-notice" role="status">{microphoneNoSignalMessage(capturedMicrophoneLabel)}</div>}
      <div className="two-column audio-select-row">
        <DeviceSelect icon={<Volume2 size={16} />} label="Speaker" options={media.speakerDevices} value={media.speakerDeviceId} onChange={media.setSpeakerDeviceId} />
        <button className="ghost-button" onClick={runSpeakerTest} disabled={testTonePlaying}>{testTonePlaying ? "Playing…" : "Test"}</button>
      </div>
      <CheckboxRow
        checked={media.audioProcessing.echoCancellation}
        label="Echo cancellation"
        onChange={(checked) => media.setAudioProcessing({ ...media.audioProcessing, echoCancellation: checked })}
      />
      <CheckboxRow
        checked={media.audioProcessing.noiseSuppression}
        label="Reduce mic background noise"
        onChange={(checked) => media.setAudioProcessing({ ...media.audioProcessing, noiseSuppression: checked })}
      />
      <CheckboxRow disabled label="Stereo audio (in development)" />
      <CheckboxRow
        checked={media.audioProcessing.autoGainControl}
        label="Automatically adjust mic volume"
        onChange={(checked) => media.setAudioProcessing({ ...media.audioProcessing, autoGainControl: checked })}
      />
      <label>Mic volume
        <input
          type="range"
          min={0}
          max={200}
          value={Math.round(media.micVolume * 100)}
          onChange={(event) => media.setMicVolume(Number(event.target.value) / 100)}
        />
      </label>
      <p className="settings-note">The meter and program mix follow this level. Device diagnostics, guest microphones, and private Voice FX monitoring are unaffected.</p>
    </div>
  );
}

function VisualSettings({ media, visualEffects, setVisualEffects }: { media: StudioMedia; visualEffects: VisualEffectsSettings; setVisualEffects: React.Dispatch<React.SetStateAction<VisualEffectsSettings>> }) {
  const backgrounds = [
    { id: "none", label: "None" },
    { id: "blur", label: "Blur camera" },
    { id: "blue-waves", label: "Blue waves" },
    { id: "black-mountains", label: "Black mountains" },
    { id: "black-waves", label: "Black waves" },
    { id: "cyan-sky", label: "Cyan sky" },
    { id: "cyan-waves", label: "Cyan waves" },
    { id: "nebula", label: "Nebula" },
    { id: "planets", label: "Planets" }
  ];
  const filters: Array<{ id: VisualEffectsSettings["filter"]; label: string }> = [
    { id: "none", label: "None" }, { id: "pop", label: "Pop" }, { id: "bw", label: "B&W" },
    { id: "vintage", label: "Vintage" }, { id: "cinematic", label: "Cinematic" }, { id: "studioflow", label: "StudioFlow" },
    { id: "warm", label: "Warm" }, { id: "cool", label: "Cool" }, { id: "soft", label: "Soft" }, { id: "bright", label: "Bright" }
  ];
  const adjustmentRows: Array<{ key: keyof VisualEffectsSettings; label: string; min: number; max: number; defaultValue: number }> = [
    { key: "brightness", label: "Brightness", min: 0, max: 200, defaultValue: 100 },
    { key: "contrast", label: "Contrast", min: 0, max: 200, defaultValue: 100 },
    { key: "saturation", label: "Saturation", min: 0, max: 200, defaultValue: 100 },
    { key: "temperature", label: "Temperature", min: -100, max: 100, defaultValue: 0 },
    { key: "tint", label: "Tint", min: -100, max: 100, defaultValue: 0 },
    { key: "exposure", label: "Exposure", min: -100, max: 100, defaultValue: 0 },
    { key: "highlights", label: "Highlights", min: -100, max: 100, defaultValue: 0 },
    { key: "shadows", label: "Shadows", min: -100, max: 100, defaultValue: 0 },
    { key: "vibrance", label: "Vibrance", min: -100, max: 100, defaultValue: 0 },
    { key: "sharpness", label: "Sharpness", min: 0, max: 100, defaultValue: 0 }
  ];
  const update = (patch: Partial<VisualEffectsSettings>) => setVisualEffects((current) => normalizeVisualEffectsSettings({ ...current, ...patch }));
  return (
    <div className="settings-panel visual-settings">
      <div className="settings-preview">
        {visualEffects.backgroundId !== "none" ? (
          <VirtualBackgroundCanvas stream={media.cameraEnabled ? media.userStream : null} backgroundId={visualEffects.backgroundId} className="settings-preview-video" />
        ) : (
          <StreamVideo stream={media.cameraEnabled ? media.userStream : null} className="settings-preview-video" style={{ filter: visualEffectsFilter(visualEffects) }} />
        )}
        {!media.cameraEnabled && <VideoOff size={38} />}
      </div>
      <CheckboxRow checked={visualEffects.enhanceSkin} label="Enhance skin appearance" onChange={(checked) => update({ enhanceSkin: checked })} />
      <p className="settings-note">These controls affect the camera preview and the StudioFlow program output. Stage backgrounds replace the backdrop behind you; Blur camera softens the room while keeping you in focus.</p>
      <strong>Stage backgrounds</strong>
      <div className="visual-options option-grid">
        {backgrounds.map((item, index) => <VisualOption key={item.id} label={item.label} tone={index} selected={visualEffects.backgroundId === item.id} onClick={() => update({ backgroundId: item.id })} />)}
      </div>
      <strong>Color filters</strong>
      <div className="filter-options option-grid">
        {filters.map((item, index) => <VisualOption key={item.id} label={item.label} tone={index + 3} compact selected={visualEffects.filter === item.id} onClick={() => update({ filter: item.id })} />)}
      </div>
      {adjustmentRows.map((item) => (
        <label className="adjust-row" key={item.key}>{item.label}<input type="range" min={item.min} max={item.max} value={Number(visualEffects[item.key])} onChange={(event) => update({ [item.key]: Number(event.currentTarget.value) } as Partial<VisualEffectsSettings>)} /><output>{Number(visualEffects[item.key])}</output><button className="outline-button" type="button" onClick={() => update({ [item.key]: item.defaultValue } as Partial<VisualEffectsSettings>)}>Reset</button></label>
      ))}
    </div>
  );
}

function VisualOption({ compact, label, tone, selected, onClick }: { compact?: boolean; label: string; tone: number; selected?: boolean; onClick?: () => void }) {
  return (
    <button type="button" className={`visual-option ${compact ? "compact" : ""}${selected ? " selected" : ""}`} aria-pressed={selected} onClick={onClick}>
      <span className={`visual-swatch tone-${tone % 8}`}>{label === "Upload" ? <Plus size={18} /> : null}</span>
      <strong>{label}</strong>
    </button>
  );
}

// TPI-STUDIOFLOW-035: the authoritative Recording & Storage management surface.
// It consolidates the recording configuration, destination management, storage
// capability reporting, truthful save status, and recovery guidance that were
// previously spread across Settings > Recording and Settings > Recording &
// Storage. Settings now link here instead of keeping duplicate controls.
function RecordingStorageRailPanel({
  recordingPreferences,
  recordingStorage,
  saveStatus,
  setRecordingPreferences,
  setRecordingStorage,
  storageDirectoryHandle,
  errorText,
  onOpenLibrary,
  onRestoreDefaultLibraryLocation,
  onSelectRecordingFolder
}: {
  recordingPreferences: RecordingPreferences;
  recordingStorage: RecordingStorageSettings;
  saveStatus: RecordingSaveStatus | null;
  setRecordingPreferences: React.Dispatch<React.SetStateAction<RecordingPreferences>>;
  setRecordingStorage: React.Dispatch<React.SetStateAction<RecordingStorageSettings>>;
  storageDirectoryHandle: StudioDirectoryHandle | null;
  errorText: string;
  onOpenLibrary: () => void;
  onRestoreDefaultLibraryLocation: () => void;
  onSelectRecordingFolder: () => Promise<void>;
}) {
  const [folderError, setFolderError] = useState("");
  const capabilities = detectDeviceStorageCapabilities();
  const folderSupported = supportsDirectoryStorage();
  const folderConnected = Boolean(storageDirectoryHandle);
  const destinationLabel = recordingStorage.recordingDestination === "folder" && folderConnected
    ? `Computer Folder / External Drive — ${recordingStorage.folderName ?? storageDirectoryHandle?.name ?? "Selected folder"}`
    : recordingStorage.recordingDestination === "folder"
      ? "Computer Folder / External Drive — not connected (recordings save to Local Browser Storage)"
      : `${capabilities.deviceLabel} — Local Browser Storage`;
  const platformNote = capabilities.platform === "iphone" || capabilities.platform === "ipad"
    ? `${capabilities.deviceLabel} uses browser-managed storage. Direct folder recording is not claimed on iOS; exports use the browser's Save to Files/share workflow.`
    : capabilities.platform === "android"
      ? "Android recording remains in browser-managed storage unless the browser exposes a supported system picker."
      : folderSupported
        ? "This browser can write recordings directly into a selected computer folder or mounted external drive through the File System Access API."
        : "This browser does not expose direct folder recording. Recordings stay in browser-managed storage and are exported as completed files.";

  async function chooseFolder() {
    setFolderError("");
    try {
      await onSelectRecordingFolder();
    } catch (error) {
      setFolderError(error instanceof Error ? error.message : "The folder could not be connected.");
    }
  }

  return (
    <div className="recording-storage-rail-panel">
      <AssetSection title="Recording Configuration" items={[]}>
        <CheckboxRow
          checked={recordingPreferences.recordBackstageAutomatically}
          label="Record backstage automatically"
          onChange={(checked) => setRecordingPreferences((current) => ({ ...current, recordBackstageAutomatically: checked }))}
        />
        <CheckboxRow
          checked={recordingPreferences.resumeBackstageAfterShow}
          label="Resume backstage recording after show ends"
          onChange={(checked) => setRecordingPreferences((current) => ({ ...current, resumeBackstageAfterShow: checked }))}
        />
        <CheckboxRow
          checked={recordingStorage.saveAutomatically}
          label="Save automatically after recording"
          onChange={(checked) => setRecordingStorage((current) => ({ ...current, saveAutomatically: checked }))}
        />
        <CheckboxRow
          checked={recordingStorage.keepLocalBackup}
          label="Keep a local browser backup"
          onChange={(checked) => setRecordingStorage((current) => ({ ...current, keepLocalBackup: checked }))}
        />
        <p className="settings-note">Backstage recordings always finalize as their own file. The Browser Library always finalizes a recording to protect your work; when a folder destination is connected, "Save automatically" governs the automatic folder copy.</p>
      </AssetSection>
      <AssetSection title="Save Destination" items={[]}>
        <label>
          Default recording destination
          <select
            value={recordingStorage.recordingDestination}
            onChange={(event) => setRecordingStorage((current) => ({
              ...current,
              recordingDestination: event.target.value as RecordingStorageSettings["recordingDestination"]
            }))}
          >
            <option value="browser">{capabilities.deviceLabel} — Local Browser Storage</option>
            <option value="folder" disabled={!folderSupported || !folderConnected}>Computer Folder / External Drive</option>
          </select>
        </label>
        <p className="settings-note">Current destination: {destinationLabel}</p>
        <p className="settings-note">{platformNote}</p>
        {saveStatus && saveStatus.phase === "recording" && (
          <p className="settings-note">Recording now: {saveStatus.title} · planned destination {saveStatus.plannedDestination}</p>
        )}
      </AssetSection>
      <AssetSection title="Local & External Storage" items={[]}>
        <div className="storage-action-row">
          <button className="outline-button" onClick={chooseFolder} disabled={!folderSupported}>
            {folderConnected ? "Change Folder Location" : "Choose Folder"}
          </button>
          <button className="outline-button" onClick={onRestoreDefaultLibraryLocation} disabled={recordingStorage.libraryLocation === "browser" && !folderConnected}>
            Restore Default Location
          </button>
          <button className="outline-button" onClick={onOpenLibrary} title="Open a completed recording in the Library, then use Download to save it through the device or system share workflow.">
            Save to Files / Device
          </button>
        </div>
        <p className="settings-note">
          {folderSupported
            ? folderConnected
              ? "Permission is checked when recording starts. If the folder becomes unavailable, StudioFlow asks before falling back to Local Browser Storage — it never switches silently."
              : "Choose a folder or mounted external drive to enable direct recording there. The Browser Library checkpoint remains the recovery fallback."
            : "Browser-managed device storage is not an ordinary filesystem folder. Completed recordings remain recoverable in the Browser Library until you export them."}
        </p>
        {folderError && <div className="stage-error inline-error">{folderError}</div>}
      </AssetSection>
      <AssetSection title="Cloud Storage" items={[]}>
        {storageProviderCatalog.filter((provider) => provider.kind !== "browser" && provider.kind !== "folder").map((provider) => (
          <div className="storage-provider-row" key={provider.kind}>
            <span><strong>{provider.label}</strong> — {provider.kind === "icloud-folder" ? "Available via a user-selected folder" : "Not connected"}</span>
            <small>{provider.kind === "icloud-folder"
              ? provider.detail
              : "Requires verified provider authorization (OAuth) and resumable upload handling. Not available yet — this destination is not presented as functional."}</small>
          </div>
        ))}
        <p className="settings-note">StudioFlow never asks for or stores a cloud account password, and never uploads a recording without explicit creator authorization.</p>
      </AssetSection>
      <AssetSection title="Save Status" items={[]}>
        {!saveStatus ? (
          <p className="empty-panel-note">No recording activity yet. The confirmed save outcome appears here the moment a recording stops — success is only reported after the save operation completes.</p>
        ) : (
          <article className={`save-status-card ${saveStatus.phase}`} data-recording-save-status={saveStatus.phase}>
            <strong>{saveStatusLabel(saveStatus.phase)}</strong>
            <span>Recording: {saveStatus.title}</span>
            <span>Source: {saveStatus.source}</span>
            <span>{saveStatus.phase === "recording" ? "Planned destination" : "Destination"}: {saveStatus.phase === "recording" ? saveStatus.plannedDestination : saveStatus.destination}</span>
            {saveStatus.fileName && <span>File: {saveStatus.fileName}</span>}
            {!saveStatus.fileName && saveStatus.phase === "saved" && <span>File: saved in the Browser Library under its title (the file name is assigned when you export it)</span>}
            {saveStatus.fileSize != null && <span>Size: {formatFileSize(saveStatus.fileSize)}</span>}
            {saveStatus.durationLabel && <span>Duration: {saveStatus.durationLabel}</span>}
            {saveStatus.reason && <span>Reason: {saveStatus.reason}</span>}
            <small>Status: {saveStatusLabel(saveStatus.phase)}{saveStatus.savedAt ? ` · ${new Date(saveStatus.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}</small>
          </article>
        )}
      </AssetSection>
      <AssetSection title="Recording Information" items={[]}>
        {saveStatus && (saveStatus.phase === "saved" || saveStatus.phase === "failed") ? (
          <>
            <p className="settings-note">
              {saveStatus.source} recording “{saveStatus.title}”
              {saveStatus.durationLabel ? ` · ${saveStatus.durationLabel}` : ""}
              {saveStatus.savedAt ? ` · completed ${new Date(saveStatus.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}
            </p>
            <button className="wide-action" onClick={onOpenLibrary}>Open Library</button>
            <p className="settings-note">All completed recordings live in the Library, including recoverable copies when a destination failed.</p>
          </>
        ) : (
          <p className="empty-panel-note">Information about the most recently completed recording appears here.</p>
        )}
      </AssetSection>
      <AssetSection title="Errors & Recovery" items={[]}>
        {errorText && <div className="recording-alert"><p>{errorText}</p></div>}
        {saveStatus?.phase === "failed" && saveStatus.reason && <div className="recording-alert"><p>{saveStatus.reason}</p></div>}
        <p className="settings-note">Every recording is checkpointed while it runs. If a save fails, the saved chunks stay recoverable: reopen the studio to see the recovery prompt, or export from the Library. Temporary copies are only removed after a save is verified.</p>
        <button className="outline-button" onClick={onOpenLibrary}>Open Library</button>
      </AssetSection>
    </div>
  );
}

function saveStatusLabel(phase: RecordingSavePhase): string {
  switch (phase) {
    case "recording": return "Recording in progress";
    case "preparing": return "Recording stopped — being prepared";
    case "saving": return "Save in progress";
    case "saved": return "Recording Saved Successfully";
    case "failed": return "Recording Could Not Be Saved";
    case "awaiting-action": return "Recording Awaiting User Action";
  }
}

// TPI-STUDIOFLOW-035: Settings keeps clear links to the authoritative section
// instead of a second set of recording/storage controls.
function RecordingStorageMovedNotice({
  heading,
  movedNote,
  onOpenRecordingStorage,
  studioRouteActive
}: {
  heading: string;
  movedNote: string;
  onOpenRecordingStorage: () => void;
  studioRouteActive: boolean;
}) {
  return (
    <div className="settings-panel">
      <strong>{heading}</strong>
      <p className="settings-note">{movedNote}</p>
      {studioRouteActive ? (
        <button className="outline-button" onClick={onOpenRecordingStorage}>Open Recording &amp; Storage</button>
      ) : (
        <p className="settings-note">Open the Studio to manage recording and storage from the right-side Recording &amp; Storage section.</p>
      )}
      <p className="settings-note">
        That section is the single management location: recording configuration, save destination, local and external storage, cloud storage status, save status, recording information, and errors &amp; recovery. Saved values are preserved.
      </p>
    </div>
  );
}

function HotkeySettings() {
  return (
    <div className="settings-panel hotkey-settings">
      <p className="settings-note">Hotkeys are active in the studio. Default bindings shown — editable rebinding is in development.</p>
      <HotkeyList />
    </div>
  );
}

const defaultHotkeyBindings: Record<string, string> = {
  "Mute/unmute mic": "COMMAND+D",
  "Camera on/off": "COMMAND+E",
  "Share screen": "SHIFT+S",
  "Start stream/recording": "COMMAND+SHIFT+R",
  "End stream/recording": "COMMAND+SHIFT+X",
  "Solo layout": "SHIFT+1",
  "Group layout": "SHIFT+3",
  "Next layout": "L"
};

function HotkeyList() {
  return (
    <>
      {Object.entries(defaultHotkeyBindings).map(([label, value]) => (
        <label className="hotkey-row" key={label}>{label}<input value={value} readOnly /></label>
      ))}
    </>
  );
}

function GuestSettings({
  guestPermissions,
  setGuestPermissions
}: {
  guestPermissions: GuestPermissionSettings;
  setGuestPermissions: React.Dispatch<React.SetStateAction<GuestPermissionSettings>>;
}) {
  return (
    <div className="settings-panel">
      <CheckboxRow
        checked={guestPermissions.canStreamToOwnDestination}
        label="Guests can stream this to their own destinations"
        onChange={(checked) => setGuestPermissions((current) => ({ ...current, canStreamToOwnDestination: checked }))}
      />
      <CheckboxRow
        checked={guestPermissions.canSeeViewerComments}
        label="Guests see viewer comments and post"
        onChange={(checked) => setGuestPermissions((current) => ({ ...current, canSeeViewerComments: checked }))}
      />
      <CheckboxRow
        checked={guestPermissions.playEntrySound}
        label="Play a sound when guests enter"
        onChange={(checked) => setGuestPermissions((current) => ({ ...current, playEntrySound: checked }))}
      />
      <CheckboxRow
        checked={guestPermissions.mustAuthenticate}
        label="Guests must authenticate"
        onChange={(checked) => setGuestPermissions((current) => ({ ...current, mustAuthenticate: checked }))}
      />
      <CheckboxRow
        checked={guestPermissions.canControlSlides}
        label="Allow guests to control slides by default"
        onChange={(checked) => setGuestPermissions((current) => ({ ...current, canControlSlides: checked }))}
      />
      <p className="settings-note">These permissions are saved and will be enforced when production guest rooms are connected.</p>
      <div className="banned-box"><strong>Banned guests</strong><span>No banned guests</span></div>
    </div>
  );
}

function CheckboxRow({
  checked,
  disabled,
  label,
  onChange
}: {
  checked?: boolean;
  disabled?: boolean;
  label: string;
  onChange?: (checked: boolean) => void;
}) {
  return (
    <label className="checkbox-row">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange?.(event.currentTarget.checked)}
        readOnly={!onChange}
      />
      {label}
      <Info size={14} />
    </label>
  );
}

function KeyboardIcon() {
  return <Gauge size={17} />;
}

function Modal({ children, narrow = false, className = "", ariaLabelledBy }: { children: React.ReactNode; narrow?: boolean; className?: string; ariaLabelledBy?: string }) {
  return (
    <div className="modal-backdrop">
      <div
        className={`modal ${narrow ? "narrow" : ""} ${className}`.trim()}
        role={ariaLabelledBy ? "dialog" : undefined}
        aria-modal={ariaLabelledBy ? "true" : undefined}
        aria-labelledby={ariaLabelledBy}
      >
        {children}
      </div>
    </div>
  );
}

function AvatarEditorModal({
  currentUrl,
  onSave,
  onRemove,
  onClose
}: {
  currentUrl: string | null;
  onSave: (blob: Blob) => Promise<void> | void;
  onRemove: () => Promise<void> | void;
  onClose: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(currentUrl);
  const [pendingBlob, setPendingBlob] = useState<Blob | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => () => {
    if (previewUrl && previewUrl !== currentUrl) URL.revokeObjectURL(previewUrl);
  }, [currentUrl, previewUrl]);

  function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const blob = new Blob([file], { type: file.type });
    setPendingBlob(blob);
    setPendingRemoval(false);
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
  }

  async function handleSave() {
    if (!pendingBlob && !pendingRemoval) return;
    setSaving(true);
    setSaveError("");
    try {
      if (pendingBlob) await onSave(pendingBlob);
      else await onRemove();
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "The avatar could not be saved.");
      setSaving(false);
    }
  }

  async function handleRemove() {
    setPreviewUrl(null);
    setPendingBlob(null);
    setPendingRemoval(false);
    setSaving(true);
    setSaveError("");
    try {
      await onRemove();
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "The avatar could not be removed.");
      setSaving(false);
    }
  }

  return (
    <Modal narrow>
      <div className="modal-head">
        <h1>Edit Avatar</h1>
        <button className="icon-button" onClick={onClose} aria-label="Close avatar editor" disabled={saving}>x</button>
      </div>
      <div className="avatar-editor-body">
        <p className="avatar-editor-description">This avatar will be used when your camera is off. Your microphone and Voice FX continue to work while the avatar is shown.</p>
        <div className="avatar-editor-choices" role="group" aria-label="Avatar choices">
          <button className={`avatar-editor-choice ${!previewUrl ? "selected" : ""}`} type="button" onClick={() => { setPreviewUrl(null); setPendingBlob(null); setPendingRemoval(Boolean(currentUrl)); }} aria-label="Use default avatar">
            <Users size={30} />
          </button>
          {previewUrl && (
            <button className="avatar-editor-choice selected" type="button" aria-label="Current uploaded avatar">
              <img src={previewUrl} alt="Current uploaded avatar" />
            </button>
          )}
          <button className="avatar-editor-choice upload" type="button" onClick={() => fileInputRef.current?.click()} aria-label="Upload avatar image">
            <span aria-hidden="true">+</span>
          </button>
        </div>
        <div className="avatar-editor-preview">
          <div className="avatar-editor-circle">
            {previewUrl ? (
              <img src={previewUrl} alt="Avatar preview" />
            ) : (
              <Users size={54} />
            )}
          </div>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          style={{ display: "none" }}
          onChange={handleFileSelect}
        />
        <div className="avatar-editor-actions">
          <button className="wide-action" onClick={() => fileInputRef.current?.click()} disabled={saving}>Upload or replace image</button>
          {previewUrl && (
            <button className="outline-button" onClick={handleRemove} disabled={saving}>Remove image</button>
          )}
          <div className="avatar-editor-buttons">
            <button className="ghost-button" onClick={onClose} disabled={saving}>Cancel</button>
            <button className="wide-action" onClick={handleSave} disabled={(!pendingBlob && !pendingRemoval) || saving}>{saving ? "Saving…" : "Save"}</button>
          </div>
          {saveError && <div className="stage-error" role="alert">{saveError}</div>}
        </div>
      </div>
    </Modal>
  );
}

function AssetSection({
  children,
  items,
  leadingItems = [],
  title,
  trailing
}: {
  children?: React.ReactNode;
  items: string[];
  leadingItems?: Array<{ detail?: string; key?: string; label: string; onClick: () => void; onDelete?: () => void; onRename?: () => void }>;
  title: string;
  trailing?: React.ReactNode;
}) {
  return (
    <section className="asset-section">
      <h3>{title}</h3>
      {title === "Overlay" && (
        <label className="asset-checkbox">
          <input type="checkbox" defaultChecked />
          Fade overlays on show/hide
        </label>
      )}
      {children}
      <div className="asset-grid">
        {leadingItems.map((item) => item.onDelete ? (
          <div className="asset-grid-entry" key={item.key ?? item.label}>
            <button className="asset-grid-button detailed" onClick={item.onClick}>
              <strong>{item.label}</strong>
              {item.detail && <span>{item.detail}</span>}
            </button>
            {item.onRename && (
              <button className="asset-grid-rename" onClick={item.onRename}>Rename</button>
            )}
            <button aria-label={`Delete ${item.label}`} className="asset-grid-delete" onClick={item.onDelete} title={`Delete ${item.label}`}>
              <Trash2 size={14} />
            </button>
          </div>
        ) : (
          <button className="asset-grid-button detailed" key={item.key ?? item.label} onClick={item.onClick}>
            <strong>{item.label}</strong>
            {item.detail && <span>{item.detail}</span>}
          </button>
        ))}
        {items.map((item) => <button key={item}>{item}</button>)}
      </div>
      {trailing}
    </section>
  );
}

function StageLayoutPreview({ layout, title }: { layout?: string; title: string }) {
  const layoutKey = getLayoutKey(layout);
  const labelsByLayout: Record<StageLayoutKey, string[]> = {
    speaker: ["Host"],
    split: ["Host", "Guest"],
    grid: ["Host", "Guest 1", "Guest 2", "Guest 3"],
    spotlight: ["Guest", "Spotlight", "Guest"],
    screen: ["Screen share", "Host"],
    pip: ["Main", "Host"],
    news: ["Host", "Media"],
    cinema: ["Cinema"]
  };

  return (
    <div className="stage-scene-placeholder">
      <div className={`stage-layout-preview ${layoutKey}`}>
        {labelsByLayout[layoutKey].map((label, index) => (
          <span className={`preview-slot slot-${index + 1}`} key={`${layoutKey}-${label}`}>
            {label}
          </span>
        ))}
      </div>
      <strong>{title}</strong>
      <span>{layout ?? "Speaker view"}</span>
    </div>
  );
}

function NovaPresentationCanvas({ presentation, slideIndex, className }: { presentation: StudioNovaPresentation; slideIndex: number; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const paint = () => drawNovaPresentationSlide(context, presentation, slideIndex, canvas.width, canvas.height);
    paint();
    const retry = window.setInterval(paint, 250);
    return () => window.clearInterval(retry);
  }, [presentation, slideIndex]);
  return <canvas ref={canvasRef} className={className} width={960} height={540} aria-label={`${presentation.title}, slide ${slideIndex + 1}`} />;
}

function ScenePanelCard({
  available,
  dragging,
  item,
  menuOpen,
  onContextMenu,
  onDragEnd,
  onDragStart,
  onEditLayout,
  onMenu,
  onOpenNovaEdit,
  onRemove,
  onRename,
  onSelect,
  onSkip,
  selected
}: {
  available?: boolean;
  dragging?: boolean;
  item: ScenePanelItem;
  menuOpen?: boolean;
  onContextMenu: () => void;
  onDragEnd: () => void;
  onDragStart: () => void;
  onEditLayout?: () => void;
  onMenu: () => void;
  onOpenNovaEdit?: () => void;
  onRemove: () => void;
  onRename: () => void;
  onSelect: () => void;
  onSkip: () => void;
  selected?: boolean;
}) {
  const isScene = item.kind === "scene" || item.kind === "intro" || item.kind === "outro";
  const isMusic = item.kind === "music";
  // TPI-STUDIOFLOW-037 Addendum C: the four production surfaces keep their
  // canonical primary labels; creator scene and clip names stay visible.
  const displayTitle = item.kind === "timer" ? "Countdown Timer" : item.kind === "intro" ? "Intro Video" : item.kind === "outro" ? "Outro Video" : item.title;
  const icon = item.kind === "timer" ? <Gauge size={15} /> : item.kind === "video-clip" ? <FileVideo size={15} /> : item.kind === "intro" || item.kind === "outro" ? <Video size={15} /> : item.kind === "teleprompter-script" ? <FileText size={15} /> : item.kind === "nova-presentation" ? <Sparkles size={15} /> : <Users size={15} />;
  const role = item.kind === "intro" ? "Opening" : item.kind === "outro" ? "Closing" : item.kind === "timer" ? "Timer" : item.kind === "video-clip" ? "Video Clip" : item.kind === "teleprompter-script" ? "Teleprompter" : item.kind === "nova-presentation" ? "Nova Presentation" : "Scene";
  const state = item.skipped ? "Skipped" : available === false ? "Script unavailable" : selected ? (item.kind === "timer" ? "Running" : "Selected") : "Ready";
  const status = isMusic ? (item.sceneId && item.sceneId !== "after-intro" ? "Scene Music" : "After Intro") : `${role} · ${state}`;
  const tooltip = (item.kind === "intro" || item.kind === "outro" || item.kind === "timer") && item.title && item.title !== displayTitle ? `${displayTitle} — ${item.title}` : item.title || displayTitle;
  const musicBinding = item.sceneId || "after-intro";
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({ visibility: "hidden" });
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const updateMenuPosition = () => {
      const trigger = menuTriggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      const triggerRect = trigger.getBoundingClientRect();
      const margin = 8;
      const menuWidth = Math.max(196, menu.offsetWidth || 196);
      const menuHeight = menu.offsetHeight || 240;
      let left = triggerRect.right - menuWidth;
      if (left < margin) left = triggerRect.left;
      let top = triggerRect.bottom + 6;
      if (top + menuHeight > window.innerHeight - margin) top = triggerRect.top - menuHeight - 6;
      left = Math.max(margin, Math.min(left, window.innerWidth - menuWidth - margin));
      top = Math.max(margin, Math.min(top, window.innerHeight - menuHeight - margin));
      setMenuStyle({ position: "fixed", left: Math.round(left), top: Math.round(top), zIndex: 1000, visibility: "visible" });
    };
    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [menuOpen]);
  const startDrag = (event: ReactDragEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    event.dataTransfer.effectAllowed = "move";
    // Firefox refuses to start a drag unless data is set during dragstart.
    event.dataTransfer.setData("text/plain", item.id);
    const row = event.currentTarget.closest<HTMLElement>(".scene-panel-item");
    if (row && typeof event.dataTransfer.setDragImage === "function") event.dataTransfer.setDragImage(row, 24, 28);
    onDragStart();
  };
  const stopRowControl = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
  };

  if (isMusic) {
    // Static shell only: the maintained audio bridge decorates this row with
    // the assigned track, its SmartPad color, and playback state.
    const musicTitle = `Background Music: no track assigned. ${status}. Right-click to choose one.`;
    const musicAria = `Background Music, no track assigned, ${status}. Right-click to choose one.`;
    return (
      <div
        data-tpi-scene-panel-item={item.id}
        data-production-kind="music"
        data-tpi-scene-music-button="true"
        data-tpi-scene-music-for={musicBinding}
        className={`scene-panel-item tpi-scene-music-button${selected ? " selected" : ""}${dragging ? " dragging" : ""}`}
        title={musicTitle}
        aria-label={musicAria}
        draggable={false}
        onDragEnd={onDragEnd}
        onClick={(event) => { event.stopPropagation(); onSelect(); }}
        onContextMenu={(event) => { event.preventDefault(); onContextMenu(); }}
      >
        <button type="button" className="scene-panel-item-button" data-tpi-music-role="play" aria-label={musicAria} onClick={(event) => { event.stopPropagation(); onSelect(); }}>
          <span className="scene-panel-item-copy tpi-scene-music-copy">
            <strong className="tpi-scene-music-primary">Background Music</strong>
            <small><span className="scene-panel-item-icon tpi-scene-music-icon" aria-hidden="true">♫</span><span className="tpi-scene-music-secondary">{status}</span></small>
          </span>
        </button>
        <button type="button" className="scene-drag-handle" aria-label={`Drag Background Music`} title="Drag to reorder" draggable onDragStart={startDrag} onDragEnd={onDragEnd} onClick={stopRowControl}><span>⋮⋮</span></button>
        <button ref={menuTriggerRef} type="button" className="scene-item-menu-trigger" aria-label="Open actions for Background Music" onClick={(event) => { event.stopPropagation(); onMenu(); }}><MoreVertical size={15} /></button>
      </div>
    );
  }
  return (
    <div
      data-tpi-scene-id={isScene ? item.sceneId : undefined}
      data-tpi-scene-panel-item={item.id}
      data-production-kind={item.kind}
      className={`scene-panel-item ${selected ? "selected" : ""} ${item.skipped ? "skipped" : ""} ${dragging ? "dragging" : ""}`}
      draggable={false}
      onDragEnd={onDragEnd}
      onContextMenu={(event) => { event.preventDefault(); onContextMenu(); }}
    >
      <button type="button" className="scene-panel-item-button" onClick={onSelect} aria-label={`Preview ${displayTitle}`} title={tooltip} aria-pressed={selected} disabled={item.skipped || available === false}>
        <span className="scene-panel-item-copy">
          <strong>{displayTitle}</strong>
          <small><span className="scene-panel-item-icon" aria-hidden="true">{icon}</span><span className="scene-panel-item-status">{status}</span></small>
        </span>
      </button>
      <button type="button" className="scene-drag-handle" aria-label={`Drag ${displayTitle}`} title="Drag to reorder" draggable onDragStart={startDrag} onDragEnd={onDragEnd} onClick={stopRowControl}><span>⋮⋮</span></button>
      <button ref={menuTriggerRef} type="button" className="scene-item-menu-trigger" aria-label={`Open actions for ${displayTitle}`} aria-expanded={menuOpen} onClick={(event) => { event.stopPropagation(); onMenu(); }}><MoreVertical size={15} /></button>
      {menuOpen && (
        <div ref={menuRef} className="scene-item-context-menu" role="menu" style={menuStyle} onClick={(event) => event.stopPropagation()}>
          <button onClick={onSelect}><Play size={15} /> Preview</button>
          {item.kind === "intro" && <button onClick={onSelect}><Settings size={15} /> Configure Opening</button>}
          {item.kind === "outro" && <button onClick={onSelect}><Settings size={15} /> Configure Closing</button>}
          {item.kind === "timer" && <button onClick={onSelect}><Settings size={15} /> Configure Timer</button>}
          {item.kind === "video-clip" && <button onClick={onSelect}><Settings size={15} /> Configure Playback</button>}
          {(item.kind === "scene" || item.kind === "video-clip") && <button onClick={onEditLayout ?? onSelect}><Settings size={15} /> Edit Video Layout</button>}
          {item.kind === "nova-presentation" && <button onClick={onOpenNovaEdit ?? onSelect}><Sparkles size={15} /> Open in Nova Edit</button>}
          {(item.kind === "intro" || item.kind === "outro" || item.kind === "timer") && <button onClick={onSkip}>{item.skipped ? "Include in sequence" : `Skip ${item.kind === "timer" ? "Timer" : item.kind === "intro" ? "Opening" : "Closing"}`}</button>}
          <button onClick={onRename}><Pencil size={15} /> {item.kind === "scene" ? "Rename Scene" : "Rename"}</button>
          <button className="danger" onClick={onRemove}><Trash2 size={15} /> Remove from Scenes</button>
        </div>
      )}
    </div>
  );
}

function SceneCard({
  addBelowOpen,
  menuOpen,
  onAddBelow,
  onChooseBelowScene,
  onDelete,
  onDuplicate,
  onMenu,
  onRename,
  onSelect,
  scene,
  sceneNumber,
  selected
}: {
  addBelowOpen?: boolean;
  menuOpen?: boolean;
  onAddBelow?: () => void;
  onChooseBelowScene?: (layout: string) => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  onMenu?: () => void;
  onRename: () => void;
  onSelect: () => void;
  scene: StudioScene;
  sceneNumber?: number;
  selected?: boolean;
}) {
  const isVideoClip = scene.kind === "intro" || scene.kind === "outro";

  if (isVideoClip) {
    return (
      <button data-tpi-scene-id={scene.id} className={`scene-card compact dashed ${selected ? "selected" : ""}`} onClick={onSelect}>
        <FileVideo size={15} />
        <span>{scene.title}</span>
      </button>
    );
  }

  return (
    <div
      data-tpi-scene-id={scene.id}
      className={`scene-card scene-preview-card ${selected ? "selected" : ""}`}
      onClick={onSelect}
      onDoubleClick={onRename}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") onSelect();
      }}
    >
      <div className="scene-thumb">
        <Users size={20} />
        <span>{sceneNumber}</span>
      </div>
      <div className="scene-label">
        <span>{scene.title}</span>
        <button
          aria-label={`Open actions for ${scene.title}`}
          className="scene-menu-trigger"
          onClick={(event) => {
            event.stopPropagation();
            onMenu?.();
          }}
        >
          <MoreVertical size={15} />
        </button>
      </div>
      {menuOpen && (
        <div className="scene-action-menu" onClick={(event) => event.stopPropagation()}>
          <button onClick={onRename}><Pencil size={16} /> Rename</button>
          <button onClick={onDuplicate}><Copy size={16} /> Duplicate</button>
          <button onClick={onAddBelow}><Plus size={16} /> Add scene below</button>
          <button className="danger" onClick={onDelete}><Trash2 size={16} /> Delete scene</button>
        </div>
      )}
      {addBelowOpen && (
        <div className="scene-layout-menu" onClick={(event) => event.stopPropagation()}>
          <button onClick={() => onChooseBelowScene?.("Speaker view")}><UserRound size={16} /> Speaker view</button>
          <button onClick={() => onChooseBelowScene?.("Group discussion")}><Users size={16} /> Group discussion</button>
          <button onClick={() => onChooseBelowScene?.("Media presentation")}><ScreenShare size={16} /> Media presentation</button>
        </div>
      )}
    </div>
  );
}

function CreateCard({ icon, title, sub, onClick }: { icon: React.ReactNode; title: string; sub: string; onClick: () => void }) {
  return <button className="create-card" onClick={onClick}><span>{icon}</span><strong>{title}</strong><small>{sub}</small></button>;
}

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "SF";
}

function formatDuration(durationMs: number) {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

function getCountdownRemainingMs(settings: StudioWidgetSettings, now: number) {
  if (!settings.countdownStartedAt) return settings.countdownMinutes * 60 * 1000;
  return Math.max(0, settings.countdownMinutes * 60 * 1000 - (now - settings.countdownStartedAt));
}

function getWidgetRows(settings: StudioWidgetSettings, now: number, showStartedAt: number) {
  const rows: Array<{ label: string; value: string }> = [];
  if (settings.showClock) {
    rows.push({ label: "Clock", value: new Date(now).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) });
  }
  if (settings.showElapsed) {
    rows.push({ label: "Elapsed", value: formatDuration(now - showStartedAt) });
  }
  if (settings.showCountdown) {
    rows.push({ label: "Countdown", value: formatDuration(getCountdownRemainingMs(settings, now)) });
  }
  return rows;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDataSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function LogoLockup({ compact = false }: { compact?: boolean }) {
  return <div className={`logo-lockup ${compact ? "compact" : ""}`}>SF<span>StudioFlow</span></div>;
}

function TopUtilityBar() {
  return (
    <div className="top-utility">
      <button className="icon-button"><Calendar size={18} /></button>
      <div className="theme-toggle">Dark</div>
    </div>
  );
}
