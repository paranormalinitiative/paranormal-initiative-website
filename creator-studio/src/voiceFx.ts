import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type VoiceFxEffectId =
  | "natural"
  | "deep"
  | "feminine"
  | "robot"
  | "telephone"
  | "megaphone"
  | "ghost"
  | "echo"
  | "reverb";

export type VoiceFxStatus = "idle" | "starting" | "ready" | "error";
export type VoiceFxMode = "masculine" | "feminine" | "custom";

export type VoiceFxSettings = {
  effect: VoiceFxEffectId;
  mode: VoiceFxMode;
  enabled: boolean;
  monitoring: boolean;
  inputGain: number;
  pitchSemitones: number;
  resonance: number;
  clarity: number;
  outputGain: number;
  monitorVolume: number;
  gateEnabled: boolean;
  gateThreshold: number;
  autoLevel: boolean;
  echoDelay: number;
  echoFeedback: number;
  reverbMix: number;
};

export type VoiceFxPreset = {
  id: VoiceFxEffectId;
  label: string;
  description: string;
  privacySensitive?: boolean;
  settings: Partial<VoiceFxSettings>;
};

export const VOICE_FX_PRESETS: VoiceFxPreset[] = [
  { id: "natural", label: "Natural Voice", description: "Clean microphone audio.", settings: { effect: "natural", enabled: false } },
  { id: "deep", label: "Deep Voice", description: "Lower, warmer resonance.", privacySensitive: true, settings: { effect: "deep", enabled: true } },
  { id: "feminine", label: "Feminine Voice", description: "Higher, brighter voice.", privacySensitive: true, settings: { effect: "feminine", enabled: true } },
  { id: "robot", label: "Robot", description: "Ring-modulated robotic tone.", settings: { effect: "robot", enabled: true } },
  { id: "telephone", label: "Telephone", description: "Narrow telephone-band voice.", settings: { effect: "telephone", enabled: true } },
  { id: "ghost", label: "Ghost", description: "Airy modulation and reverb.", privacySensitive: true, settings: { effect: "ghost", enabled: true, pitchSemitones: -2, resonance: 0, echoDelay: 0.48, echoFeedback: 0.34, reverbMix: 0.42 } },
  { id: "echo", label: "Echo", description: "Adjustable delayed repetitions.", settings: { effect: "echo", enabled: true } },
  { id: "reverb", label: "Reverb", description: "Room and atmosphere effect.", settings: { effect: "reverb", enabled: true } }
];

export const DEFAULT_VOICE_FX_SETTINGS: VoiceFxSettings = {
  effect: "natural",
  mode: "custom",
  enabled: false,
  monitoring: false,
  inputGain: 1,
  pitchSemitones: 0,
  resonance: 0,
  clarity: 0,
  outputGain: 1,
  monitorVolume: 0.7,
  // Noise gating is off by default. The upstream gate runs before the voice
  // transformation and can suppress the start/end of normal speech when its
  // threshold is too high. Users can opt into it from Advanced Settings.
  gateEnabled: false,
  gateThreshold: 0.001,
  autoLevel: false,
  echoDelay: 0.24,
  echoFeedback: 0.28,
  reverbMix: 0.32
};

export type VoiceFxController = {
  settings: VoiceFxSettings;
  status: VoiceFxStatus;
  error: string;
  engine: "studioflow" | "openvoicechanger";
  levels: VoiceFxLevels;
  processedStream: MediaStream | null;
  processedTrack: MediaStreamTrack | null;
  outputReady: boolean;
  privacySensitive: boolean;
  monitorError: string;
  setMode: (mode: VoiceFxMode) => void;
  setEffect: (effect: VoiceFxEffectId) => void;
  setEnabled: (enabled: boolean) => void;
  setMonitoring: (monitoring: boolean) => void;
  activate: () => void;
  retry: () => void;
  updateSettings: (patch: Partial<VoiceFxSettings>) => void;
  reset: () => void;
};

type VoiceFxWorkletMessage =
  | { type: "settings"; settings: VoiceFxSettings }
  | { type: "reset" };

function studioFlowPublicAssetUrl(fileName: string): string {
  // The authoritative app runs at the Vite root during source development but
  // is mounted at /studio/ by the TPI Worker. The production custom Studio
  // host serves that same application at its root, so pathname-only detection
  // would request /voice-fx-worklet.js there even though the service owns the
  // asset at /studio/voice-fx-worklet.js. Keep both published entrypoints on
  // the application asset route while leaving the Vite root usable in local
  // source development.
  const hostname = typeof window !== "undefined" ? window.location.hostname.toLowerCase() : "";
  const mountedStudioPath = typeof window !== "undefined" && window.location.pathname.startsWith("/studio/");
  const customStudioHost = hostname === "studio.paranormalinitiative.com";
  const prefix = mountedStudioPath || customStudioHost ? "/studio/" : "/";
  return `${prefix}${fileName}`;
}

const OPENVOICECHANGER_BRIDGE_URL = "ws://127.0.0.1:8891";
const OPENVOICECHANGER_CHUNK_SIZE = 1024;

export type VoiceFxLevels = {
  inputRms: number;
  inputPeak: number;
  processedRms: number;
  processedPeak: number;
  inputClipping: boolean;
  processedClipping: boolean;
};

const EMPTY_LEVELS: VoiceFxLevels = {
  inputRms: 0,
  inputPeak: 0,
  processedRms: 0,
  processedPeak: 0,
  inputClipping: false,
  processedClipping: false
};

function clampGain(value: number) {
  return Math.min(4, Math.max(0, Number.isFinite(value) ? value : 1));
}

function createLevelAnalyser(context: AudioContext) {
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.25;
  return analyser;
}

function readAnalyserLevel(analyser: AnalyserNode) {
  const data = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(data);
  let sum = 0;
  let peak = 0;
  for (const sample of data) {
    sum += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  return { rms: Math.min(1, Math.sqrt(sum / data.length)), peak: Math.min(1, peak) };
}

function readGraphLevels(inputAnalyser: AnalyserNode, processedAnalyser: AnalyserNode): VoiceFxLevels {
  const input = readAnalyserLevel(inputAnalyser);
  const processed = readAnalyserLevel(processedAnalyser);
  return {
    inputRms: input.rms,
    inputPeak: input.peak,
    processedRms: processed.rms,
    processedPeak: processed.peak,
    inputClipping: input.peak >= 0.98,
    processedClipping: processed.peak >= 0.98
  };
}

function useOpenVoiceChangerBridge() {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  const explicitEngine = params.get("studioflow_voicefx_engine");
  if (explicitEngine === "studioflow") return false;
  if (explicitEngine === "openvoicechanger") return true;
  // The original bridge is intentionally local-only. Use it automatically in
  // the disposable local acceptance mode so the Voice FX panel matches the
  // proven prototype without changing production behavior.
  return params.get("studioflow_voicefx_test") === "1"
    && (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost");
}

function readSettings(storageKey: string): VoiceFxSettings {
  if (typeof window === "undefined") return DEFAULT_VOICE_FX_SETTINGS;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return DEFAULT_VOICE_FX_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VoiceFxSettings> & { preview?: boolean };
    const effect: VoiceFxEffectId = VOICE_FX_PRESETS.some((preset) => preset.id === parsed.effect) && parsed.effect
      ? parsed.effect
      : "natural";
    const mode: VoiceFxMode = parsed.mode === "masculine" || parsed.mode === "feminine" || parsed.mode === "custom"
      ? parsed.mode
      : "custom";
    const inputGain = clampGain(Number(parsed.inputGain ?? DEFAULT_VOICE_FX_SETTINGS.inputGain));
    const outputGain = Math.min(2, Math.max(0.25, Number(parsed.outputGain ?? DEFAULT_VOICE_FX_SETTINGS.outputGain)));
    const monitorVolume = Math.min(1, Math.max(0, Number(parsed.monitorVolume ?? DEFAULT_VOICE_FX_SETTINGS.monitorVolume)));
    const storedGateThreshold = Number(parsed.gateThreshold ?? DEFAULT_VOICE_FX_SETTINGS.gateThreshold);
    // Migrate the previous defaults so existing sessions do not retain a gate
    // that can suppress speech after this stabilization pass.
    const hasExplicitGateSetting = typeof parsed.gateEnabled === "boolean";
    const migratedGateOff = !hasExplicitGateSetting
      && (storedGateThreshold === 0.006 || storedGateThreshold === 0.012 || storedGateThreshold === 0.001);
    const gateThreshold = migratedGateOff ? DEFAULT_VOICE_FX_SETTINGS.gateThreshold : storedGateThreshold;
    const gateEnabled = typeof parsed.gateEnabled === "boolean"
      ? parsed.gateEnabled && !migratedGateOff
      : !migratedGateOff && gateThreshold > 0;
    return {
      ...DEFAULT_VOICE_FX_SETTINGS,
      ...parsed,
      effect,
      mode,
      enabled: Boolean(parsed.enabled),
      inputGain: Number.isFinite(inputGain) ? inputGain : DEFAULT_VOICE_FX_SETTINGS.inputGain,
      outputGain: Number.isFinite(outputGain) ? outputGain : DEFAULT_VOICE_FX_SETTINGS.outputGain,
      monitorVolume: Number.isFinite(monitorVolume) ? monitorVolume : DEFAULT_VOICE_FX_SETTINGS.monitorVolume,
      gateEnabled,
      gateThreshold: Number.isFinite(gateThreshold) ? Math.min(0.08, Math.max(0, gateThreshold)) : DEFAULT_VOICE_FX_SETTINGS.gateThreshold,
      autoLevel: Boolean(parsed.autoLevel),
      // Monitoring is intentionally session-local: it must begin only after
      // the participant explicitly turns it on to avoid surprise playback.
      monitoring: false
    };
  } catch {
    return DEFAULT_VOICE_FX_SETTINGS;
  }
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext || null;
}

function waitForVoiceFxWorklet(processor: AudioWorkletNode, timeoutMs = 3000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      processor.port.removeEventListener("message", onMessage);
      reject(new Error("Voice FX processor did not become ready."));
    }, timeoutMs);
    const onMessage = (event: MessageEvent<{ type?: string; message?: string }>) => {
      if (event.data?.type === "ready") {
        window.clearTimeout(timer);
        processor.port.removeEventListener("message", onMessage);
        resolve();
      } else if (event.data?.type === "error") {
        window.clearTimeout(timer);
        processor.port.removeEventListener("message", onMessage);
        reject(new Error(event.data.message || "Voice FX processor failed."));
      }
    };
    processor.port.addEventListener("message", onMessage);
    processor.port.start();
  });
}

class VoiceFxGraph {
  readonly context: AudioContext;
  readonly inputStream: MediaStream;
  readonly outputStream: MediaStream;
  readonly inputSource: MediaStreamAudioSourceNode;
  readonly inputGain: GainNode;
  readonly inputLimiter: DynamicsCompressorNode;
  readonly inputAnalyser: AnalyserNode;
  readonly processor: AudioWorkletNode;
  readonly outputGain: GainNode;
  readonly outputLimiter: DynamicsCompressorNode;
  readonly processedAnalyser: AnalyserNode;
  readonly destination: MediaStreamAudioDestinationNode;
  readonly monitorGain: GainNode;
  readonly monitorElement: HTMLAudioElement;

  constructor(context: AudioContext, inputStream: MediaStream, processor: AudioWorkletNode) {
    this.context = context;
    this.inputStream = inputStream;
    this.processor = processor;
    this.inputSource = context.createMediaStreamSource(inputStream);
    this.inputGain = context.createGain();
    this.inputLimiter = context.createDynamicsCompressor();
    this.inputLimiter.threshold.value = -3;
    this.inputLimiter.knee.value = 12;
    this.inputLimiter.ratio.value = 12;
    this.inputLimiter.attack.value = 0.003;
    this.inputLimiter.release.value = 0.1;
    this.inputAnalyser = createLevelAnalyser(context);
    this.outputGain = context.createGain();
    this.outputLimiter = context.createDynamicsCompressor();
    this.outputLimiter.threshold.value = -1;
    this.outputLimiter.knee.value = 6;
    this.outputLimiter.ratio.value = 12;
    this.outputLimiter.attack.value = 0.003;
    this.outputLimiter.release.value = 0.1;
    this.processedAnalyser = createLevelAnalyser(context);
    this.destination = context.createMediaStreamDestination();
    this.monitorGain = context.createGain();
    this.monitorGain.gain.value = 0;
    this.inputSource.connect(this.inputGain).connect(this.inputAnalyser).connect(this.inputLimiter).connect(processor);
    processor.connect(this.outputGain).connect(this.outputLimiter).connect(this.processedAnalyser);
    this.processedAnalyser.connect(this.destination);
    this.processedAnalyser.connect(this.monitorGain).connect(context.destination);
    this.monitorElement = document.createElement("audio");
    this.monitorElement.autoplay = false;
    this.monitorElement.setAttribute("aria-hidden", "true");
    this.monitorElement.srcObject = this.destination.stream;
    this.monitorElement.volume = DEFAULT_VOICE_FX_SETTINGS.monitorVolume;
    this.outputStream = this.destination.stream;
  }

  async setMonitoring(monitoring: boolean, outputDeviceId?: string) {
    if (outputDeviceId && typeof this.monitorElement.setSinkId === "function") {
      await this.monitorElement.setSinkId(outputDeviceId);
    }
    if (this.context.state === "suspended") await this.context.resume();
    this.monitorGain.gain.setTargetAtTime(
      monitoring ? this.monitorElement.volume : 0,
      this.context.currentTime,
      0.015
    );
    // Keep the legacy media element paused. The direct Web Audio branch above
    // is the authoritative monitor path and avoids hidden-element playback
    // failures while preserving the selected output-device bookkeeping.
    this.monitorElement.pause();
    this.monitorElement.currentTime = 0;
  }

  async resume() {
    if (this.context.state === "suspended") await this.context.resume();
    if (this.context.state !== "running") throw new Error("Firefox has not activated the Voice FX audio processor yet.");
  }

  setMonitorVolume(volume: number) {
    const nextVolume = Math.min(1, Math.max(0, volume));
    this.monitorElement.volume = nextVolume;
    this.monitorGain.gain.setTargetAtTime(
      nextVolume,
      this.context.currentTime,
      0.015
    );
  }

  async setOutputDevice(outputDeviceId?: string) {
    if (outputDeviceId && typeof this.monitorElement.setSinkId === "function") {
      await this.monitorElement.setSinkId(outputDeviceId);
    }
  }

  sendSettings(settings: VoiceFxSettings) {
    const now = this.context.currentTime;
    this.inputGain.gain.setTargetAtTime(clampGain(settings.inputGain), now, 0.015);
    this.outputGain.gain.setTargetAtTime(clampGain(settings.outputGain), now, 0.015);
    this.processor.port.postMessage({ type: "settings", settings } satisfies VoiceFxWorkletMessage);
  }

  readLevels() {
    return readGraphLevels(this.inputAnalyser, this.processedAnalyser);
  }

  reset() {
    this.processor.port.postMessage({ type: "reset" } satisfies VoiceFxWorkletMessage);
  }

  dispose() {
    this.monitorElement.pause();
    this.monitorElement.srcObject = null;
    try { this.inputSource.disconnect(); } catch { /* already disconnected */ }
    try { this.inputGain.disconnect(); } catch { /* already disconnected */ }
    try { this.inputLimiter.disconnect(); } catch { /* already disconnected */ }
    try { this.inputAnalyser.disconnect(); } catch { /* already disconnected */ }
    try { this.processor.disconnect(); } catch { /* already disconnected */ }
    try { this.outputGain.disconnect(); } catch { /* already disconnected */ }
    try { this.outputLimiter.disconnect(); } catch { /* already disconnected */ }
    try { this.processedAnalyser.disconnect(); } catch { /* already disconnected */ }
    try { this.monitorGain.disconnect(); } catch { /* already disconnected */ }
    this.outputStream.getAudioTracks().forEach((track) => track.stop());
    this.context.close().catch(() => undefined);
  }
}

type VoiceFxGraphLike = {
  outputStream: MediaStream;
  resume: () => Promise<void>;
  setMonitoring: (monitoring: boolean, outputDeviceId?: string) => Promise<void>;
  setMonitorVolume: (volume: number) => void;
  setOutputDevice: (outputDeviceId?: string) => Promise<void>;
  sendSettings: (settings: VoiceFxSettings) => void;
  readLevels: () => VoiceFxLevels;
  reset: () => void;
  dispose: () => void;
};

type OpenVoiceChangerSettings = {
  pitch_shift: number;
  formant_shift: number;
  effects: Record<string, Record<string, number | boolean>>;
  sample_rate?: number;
  chunk_size?: number;
};

function openVoiceChangerSettings(settings: VoiceFxSettings): OpenVoiceChangerSettings {
  const hasTransform = settings.effect !== "natural"
    || Math.abs(settings.pitchSemitones) > 0.01
    || Math.abs(settings.resonance) > 0.01
    || settings.clarity > 0.01;
  if (!settings.enabled || !hasTransform) {
    return { pitch_shift: 0, formant_shift: 0, effects: {} };
  }

  const effects: OpenVoiceChangerSettings["effects"] = {};
  const enable = (name: string, values: Record<string, number | boolean> = {}) => {
    effects[name] = { enabled: true, ...values };
  };
  const resonance = Math.max(-1, Math.min(1, settings.resonance));
  const formantShift = resonance * 6;
  const clarity = Math.max(0, Math.min(1, settings.clarity));
  const gateThreshold = settings.gateThreshold > 0
    ? 20 * Math.log10(Math.max(0.00001, settings.gateThreshold))
    : -80;

  if (settings.gateEnabled && gateThreshold > -80) enable("gate", { threshold: gateThreshold });
  if (clarity > 0.01) enable("eq", { low: clarity * 2, high: clarity * 4 });
  if (settings.autoLevel) enable("compressor", { threshold: -24, ratio: 3 });

  // These are the same model-free DSP preset curves used by the working
  // localhost prototype. Keep the mode-specific EQ separate from the user's
  // live clarity control so pitch/formant presets retain their character.
  if (settings.mode === "masculine" && settings.effect === "deep") {
    enable("eq", { low: 4, high: -2 });
  } else if (settings.mode === "feminine" && settings.effect === "feminine") {
    enable("eq", { low: 1, high: 2 });
  }

  switch (settings.effect) {
    case "robot":
      enable("robot", { freq: 90 });
      enable("bitcrush", { bits: 10, down: 2 });
      break;
    case "telephone":
      enable("telephone");
      break;
    case "megaphone":
      enable("telephone");
      enable("distortion", { drive: 0.55 });
      break;
    case "ghost":
      // Use the quieter, intelligible mix validated against the localhost
      // prototype. The upstream .60 whisper blend overwhelms the dry voice
      // and is heard as noise by ordinary speakers and microphones.
      enable("whisper", { mix: 0.12 });
      enable("reverb", { size: 0.75, mix: 0.42 });
      enable("echo", { time: 0.48, feedback: 0.34, mix: 0.2 });
      break;
    case "feminine":
      break;
    case "echo":
      enable("echo", { time: settings.echoDelay, feedback: settings.echoFeedback, mix: 0.45 });
      break;
    case "reverb":
      enable("reverb", { size: 0.65, mix: settings.reverbMix });
      break;
    case "deep":
    default:
      break;
  }

  return { pitch_shift: settings.pitchSemitones, formant_shift: formantShift, effects };
}

class OpenVoiceChangerGraph {
  readonly context: AudioContext;
  readonly outputStream: MediaStream;
  readonly destination: MediaStreamAudioDestinationNode;
  readonly inputGain: GainNode;
  readonly inputLimiter: DynamicsCompressorNode;
  readonly inputAnalyser: AnalyserNode;
  readonly monitorElement: HTMLAudioElement;
  readonly capture: AudioWorkletNode;
  readonly playback: AudioWorkletNode;
  readonly outputGain: GainNode;
  readonly outputLimiter: DynamicsCompressorNode;
  readonly processedAnalyser: AnalyserNode;
  readonly monitorGain: GainNode;
  readonly socket: WebSocket;
  private sequence = 0;
  private configured = false;
  private disposed = false;

  private constructor(
    context: AudioContext,
    destination: MediaStreamAudioDestinationNode,
    inputGain: GainNode,
    inputLimiter: DynamicsCompressorNode,
    inputAnalyser: AnalyserNode,
    monitorElement: HTMLAudioElement,
    capture: AudioWorkletNode,
    playback: AudioWorkletNode,
    outputGain: GainNode,
    outputLimiter: DynamicsCompressorNode,
    processedAnalyser: AnalyserNode,
    monitorGain: GainNode,
    socket: WebSocket,
  ) {
    this.context = context;
    this.destination = destination;
    this.inputGain = inputGain;
    this.inputLimiter = inputLimiter;
    this.inputAnalyser = inputAnalyser;
    this.monitorElement = monitorElement;
    this.capture = capture;
    this.playback = playback;
    this.outputGain = outputGain;
    this.outputLimiter = outputLimiter;
    this.processedAnalyser = processedAnalyser;
    this.monitorGain = monitorGain;
    this.socket = socket;
    this.outputStream = destination.stream;
  }

  static async create(
    context: AudioContext,
    inputStream: MediaStream,
    settings: VoiceFxSettings,
    onError: (message: string) => void,
  ) {
    await context.audioWorklet.addModule(studioFlowPublicAssetUrl("openvoicechanger-bridge-worklet.js"));
    const socket = new WebSocket(OPENVOICECHANGER_BRIDGE_URL);
    socket.binaryType = "arraybuffer";
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(new Error("The local OpenVoiceChanger bridge is unavailable. Start bridge.py on 127.0.0.1:8891."));
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", fail, { once: true });
      window.setTimeout(fail, 5000);
    });

    const capture = new AudioWorkletNode(context, "openvoicechanger-capture", { processorOptions: { chunkSize: OPENVOICECHANGER_CHUNK_SIZE } });
    const playback = new AudioWorkletNode(context, "openvoicechanger-playback", { processorOptions: { chunkSize: OPENVOICECHANGER_CHUNK_SIZE } });
    const destination = context.createMediaStreamDestination();
    const inputGain = context.createGain();
    const inputLimiter = context.createDynamicsCompressor();
    inputLimiter.threshold.value = -3;
    inputLimiter.knee.value = 12;
    inputLimiter.ratio.value = 12;
    inputLimiter.attack.value = 0.003;
    inputLimiter.release.value = 0.1;
    const inputAnalyser = createLevelAnalyser(context);
    const outputGain = context.createGain();
    const outputLimiter = context.createDynamicsCompressor();
    outputLimiter.threshold.value = -1;
    outputLimiter.knee.value = 6;
    outputLimiter.ratio.value = 12;
    outputLimiter.attack.value = 0.003;
    outputLimiter.release.value = 0.1;
    const processedAnalyser = createLevelAnalyser(context);
    const monitorGain = context.createGain();
    monitorGain.gain.value = 0;
    const monitorElement = document.createElement("audio");
    monitorElement.autoplay = false;
    monitorElement.setAttribute("aria-hidden", "true");
    monitorElement.srcObject = destination.stream;
    monitorElement.volume = DEFAULT_VOICE_FX_SETTINGS.monitorVolume;
    const source = context.createMediaStreamSource(inputStream);
    const silentCaptureSink = context.createGain();
    silentCaptureSink.gain.value = 0;
    // Keep the capture path equivalent to the working prototype. The input
    // analyser observes the gain stage, while the capture worklet receives
    // that same signal without an extra compressor altering its frame flow.
    source.connect(inputGain);
    inputGain.connect(inputAnalyser);
    inputGain.connect(capture);
    capture.connect(silentCaptureSink).connect(context.destination);
    playback.connect(outputGain).connect(outputLimiter).connect(processedAnalyser);
    processedAnalyser.connect(destination);
    processedAnalyser.connect(monitorGain).connect(context.destination);

    const graph = new OpenVoiceChangerGraph(
      context,
      destination,
      inputGain,
      inputLimiter,
      inputAnalyser,
      monitorElement,
      capture,
      playback,
      outputGain,
      outputLimiter,
      processedAnalyser,
      monitorGain,
      socket
    );
    capture.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (graph.disposed || socket.readyState !== WebSocket.OPEN) return;
      const samples = event.data;
      const frame = new ArrayBuffer(8 + samples.byteLength);
      const view = new DataView(frame);
      const sequence = graph.sequence++;
      view.setUint32(0, sequence, true);
      view.setUint32(4, 0, true);
      new Float32Array(frame, 8).set(samples);
      socket.send(frame);
    };
    socket.addEventListener("message", (event: MessageEvent<string | ArrayBuffer | Blob>) => {
      if (typeof event.data === "string") return;
      void (async () => {
        // Firefox normally delivers ArrayBuffer here. Some browser wrappers
        // deliver binary WebSocket messages as Blob; accepting both keeps the
        // original engine's returned frames from silently becoming empty.
        const buffer = event.data instanceof ArrayBuffer
          ? event.data
          : event.data instanceof Blob
            ? await event.data.arrayBuffer()
            : null;
        if (!buffer) return;
        const bytes = new Uint8Array(buffer);
        if (bytes.byteLength <= 8) return;
        const samples = bytes.slice(8);
        const sequence = new DataView(buffer).getUint32(0, true);
        playback.port.postMessage({ type: "frame", sequence, samples: samples.buffer }, [samples.buffer]);
      })().catch(() => {
        onError("OpenVoiceChanger returned an unreadable audio frame. Natural Voice was not substituted automatically.");
      });
    });
    socket.addEventListener("error", () => onError("OpenVoiceChanger processing stopped. Natural Voice was not substituted automatically."));
    socket.addEventListener("close", () => {
      if (!graph.disposed) onError("OpenVoiceChanger processing stopped. Natural Voice was not substituted automatically.");
    });
    graph.sendSettings(settings);
    return graph;
  }

  async setMonitoring(monitoring: boolean, outputDeviceId?: string) {
    if (outputDeviceId && typeof this.monitorElement.setSinkId === "function") await this.monitorElement.setSinkId(outputDeviceId);
    if (this.context.state === "suspended") await this.context.resume();
    this.monitorGain.gain.setTargetAtTime(
      monitoring ? this.monitorElement.volume : 0,
      this.context.currentTime,
      0.015
    );
    this.monitorElement.pause();
    this.monitorElement.currentTime = 0;
  }

  async resume() {
    if (this.context.state === "suspended") await this.context.resume();
    if (this.context.state !== "running") throw new Error("Firefox has not activated the Voice FX audio processor yet.");
  }

  setMonitorVolume(volume: number) {
    const nextVolume = Math.min(1, Math.max(0, volume));
    this.monitorElement.volume = nextVolume;
    this.monitorGain.gain.setTargetAtTime(nextVolume, this.context.currentTime, 0.015);
  }

  async setOutputDevice(outputDeviceId?: string) {
    if (outputDeviceId && typeof this.monitorElement.setSinkId === "function") await this.monitorElement.setSinkId(outputDeviceId);
  }

  sendSettings(settings: VoiceFxSettings) {
    if (this.socket.readyState !== WebSocket.OPEN) return;
    const now = this.context.currentTime;
    this.inputGain.gain.setTargetAtTime(clampGain(settings.inputGain), now, 0.015);
    this.outputGain.gain.setTargetAtTime(clampGain(settings.outputGain), now, 0.015);
    const payload = openVoiceChangerSettings(settings);
    if (!this.configured) {
      Object.assign(payload, { sample_rate: this.context.sampleRate, chunk_size: OPENVOICECHANGER_CHUNK_SIZE });
      this.configured = true;
    }
    this.socket.send(JSON.stringify(payload));
  }

  readLevels() {
    return readGraphLevels(this.inputAnalyser, this.processedAnalyser);
  }

  reset() { /* The next settings update resets the upstream state when parameters change. */ }

  dispose() {
    this.disposed = true;
    this.socket.close();
    this.monitorElement.pause();
    this.monitorElement.srcObject = null;
    try { this.capture.disconnect(); } catch { /* already disconnected */ }
    try { this.playback.disconnect(); } catch { /* already disconnected */ }
    try { this.inputGain.disconnect(); } catch { /* already disconnected */ }
    try { this.inputLimiter.disconnect(); } catch { /* already disconnected */ }
    try { this.inputAnalyser.disconnect(); } catch { /* already disconnected */ }
    try { this.outputGain.disconnect(); } catch { /* already disconnected */ }
    try { this.outputLimiter.disconnect(); } catch { /* already disconnected */ }
    try { this.processedAnalyser.disconnect(); } catch { /* already disconnected */ }
    try { this.monitorGain.disconnect(); } catch { /* already disconnected */ }
    this.outputStream.getAudioTracks().forEach((track) => track.stop());
    this.context.close().catch(() => undefined);
  }
}

export function useVoiceFx(rawStream: MediaStream | null, storageKey = "studioflow.voiceFx.settings.v1", outputDeviceId?: string): VoiceFxController {
  const [settings, setSettings] = useState<VoiceFxSettings>(() => readSettings(storageKey));
  const [status, setStatus] = useState<VoiceFxStatus>("idle");
  const [error, setError] = useState("");
  const [monitorError, setMonitorError] = useState("");
  const [processedStream, setProcessedStream] = useState<MediaStream | null>(null);
  const [levels, setLevels] = useState<VoiceFxLevels>(EMPTY_LEVELS);
  const graphRef = useRef<VoiceFxGraphLike | null>(null);
  const generationRef = useRef(0);
  const [startNonce, setStartNonce] = useState(0);

  const privacySensitive = useMemo(
    () => Boolean(VOICE_FX_PRESETS.find((preset) => preset.id === settings.effect)?.privacySensitive),
    [settings.effect]
  );

  useEffect(() => {
    setSettings(readSettings(storageKey));
  }, [storageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(settings));
    } catch {
      // The processing path still works when local preference storage is unavailable.
    }
  }, [settings, storageKey]);

  useEffect(() => {
    const generation = ++generationRef.current;
    graphRef.current?.dispose();
    graphRef.current = null;
    setProcessedStream(null);
    setLevels(EMPTY_LEVELS);
    setError("");
    if (!rawStream || rawStream.getAudioTracks().length === 0) {
      setStatus("idle");
      return undefined;
    }

    let disposed = false;
    const start = async () => {
      const AudioContextClass = getAudioContextConstructor();
      if (!AudioContextClass || typeof AudioWorkletNode === "undefined") {
        setStatus("error");
        setError("This browser does not support StudioFlow Voice FX. Choose Natural Voice or use the browser's normal microphone path.");
        return;
      }
      setStatus("starting");
      try {
        const useOriginalEngine = useOpenVoiceChangerBridge();
        // Match the working prototype's 48 kHz contract when the original
        // bridge is selected. The fallback keeps the browser's normal rate.
        const context = useOriginalEngine
          ? new AudioContextClass({ sampleRate: 48000 })
          : new AudioContextClass();
        // Firefox may reject an automatic resume after getUserMedia completes
        // outside the transient user gesture. Keep the graph alive and let
        // the first Voice FX control interaction resume it explicitly.
        if (context.state === "suspended") await context.resume().catch(() => undefined);
        if (!useOriginalEngine) {
          await context.audioWorklet.addModule(studioFlowPublicAssetUrl("voice-fx-worklet.js"));
        }
        if (disposed || generation !== generationRef.current) {
          await context.close();
          return;
        }
        const graph = useOriginalEngine
          ? await OpenVoiceChangerGraph.create(context, rawStream, settings, (message) => {
            setStatus("error");
            setError(message);
            graphRef.current?.outputStream.getAudioTracks().forEach((track) => { track.enabled = false; });
          })
          : await (async () => {
            const processor = new AudioWorkletNode(context, "studioflow-voice-fx", {
              numberOfInputs: 1,
              numberOfOutputs: 1,
              outputChannelCount: [2]
            });
            const localGraph = new VoiceFxGraph(context, rawStream, processor);
            await waitForVoiceFxWorklet(processor);
            processor.port.onmessage = (event: MessageEvent<{ type?: string; message?: string }>) => {
              if (event.data?.type !== "error") return;
              setStatus("error");
              setError(event.data.message || "Voice FX processing stopped. Natural Voice was not substituted automatically.");
              localGraph.outputStream.getAudioTracks().forEach((track) => { track.enabled = false; });
            };
            return localGraph;
          })();
        graphRef.current = graph;
        setProcessedStream(graph.outputStream);
        setStatus("ready");
        graph.sendSettings(settings);
      } catch (cause) {
        setStatus("error");
        setError(cause instanceof Error ? `Voice FX could not start: ${cause.message}` : "Voice FX could not start. Natural Voice was not substituted automatically.");
      }
    };
    void start();
    return () => {
      disposed = true;
      if (generation === generationRef.current) {
        graphRef.current?.dispose();
        graphRef.current = null;
      }
    };
  }, [rawStream, startNonce]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph || !processedStream) {
      setLevels(EMPTY_LEVELS);
      return undefined;
    }
    const timer = window.setInterval(() => setLevels(graph.readLevels()), 80);
    return () => window.clearInterval(timer);
  }, [processedStream, status]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    graph.sendSettings(settings);
  }, [settings]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    void graph.setMonitoring(settings.monitoring, outputDeviceId).then(() => {
      setMonitorError("");
    }).catch(() => {
      setMonitorError("Firefox could not start microphone monitoring. Use headphones and confirm the selected output device is available.");
    });
  }, [settings.monitoring, outputDeviceId, processedStream]);

  useEffect(() => {
    graphRef.current?.setMonitorVolume(settings.monitorVolume);
  }, [settings.monitorVolume, processedStream]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    void graph.setOutputDevice(outputDeviceId).catch(() => {
      setMonitorError("The selected audio output is unavailable for microphone monitoring.");
    });
  }, [outputDeviceId]);

  const updateSettings = useCallback((patch: Partial<VoiceFxSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      return next;
    });
  }, []);

  const setEffect = useCallback((effect: VoiceFxEffectId) => {
    const preset = VOICE_FX_PRESETS.find((item) => item.id === effect);
    setSettings((current) => ({
      ...current,
      ...preset?.settings,
      effect,
      mode: effect === "deep" ? "masculine" : effect === "feminine" ? "feminine" : "custom",
      pitchSemitones: effect === "feminine" ? 5 : effect === "deep" ? -6 : effect === "ghost" ? -2 : effect === "natural" ? 0 : current.pitchSemitones,
      resonance: effect === "feminine" ? 4 / 6 : effect === "deep" ? -4 / 6 : effect === "natural" ? 0 : current.resonance,
      enabled: effect !== "natural"
    }));
  }, []);

  const setMode = useCallback((mode: VoiceFxMode) => {
    setSettings((current) => {
      if (mode === "masculine") {
        return { ...current, mode, effect: "deep", enabled: true, pitchSemitones: current.pitchSemitones < 0 ? current.pitchSemitones : -6, resonance: current.resonance < 0 ? current.resonance : -4 / 6 };
      }
      if (mode === "feminine") {
        return { ...current, mode, effect: "feminine", enabled: true, pitchSemitones: current.pitchSemitones > 0 ? current.pitchSemitones : 5, resonance: current.resonance > 0 ? current.resonance : 4 / 6 };
      }
      return { ...current, mode, enabled: current.enabled || current.effect !== "natural" };
    });
  }, []);

  const setEnabled = useCallback((enabled: boolean) => {
    setSettings((current) => ({ ...current, enabled }));
  }, []);

  const setMonitoring = useCallback((monitoring: boolean) => {
    setMonitorError("");
    setSettings((current) => ({ ...current, monitoring }));
  }, []);

  const activate = useCallback(() => {
    const graph = graphRef.current;
    if (!graph) {
      if (rawStream) {
        setError("");
        setStartNonce((current) => current + 1);
      }
      return;
    }
    void graph.resume().then(() => {
      setError("");
      setMonitorError("");
      setStatus("ready");
    }).catch((cause) => {
      setStatus("error");
      setError(cause instanceof Error ? `Voice FX could not activate: ${cause.message}` : "Voice FX could not activate in this browser.");
    });
  }, [rawStream]);

  const retry = useCallback(() => {
    setError("");
    setMonitorError("");
    setStatus("starting");
    setStartNonce((current) => current + 1);
  }, []);

  const reset = useCallback(() => {
    setSettings(DEFAULT_VOICE_FX_SETTINGS);
    graphRef.current?.reset();
  }, []);

  const processedTrack = processedStream?.getAudioTracks()[0] ?? null;
  const outputReady = status === "ready" && Boolean(processedTrack && processedTrack.readyState === "live");
  return {
    settings,
    status,
    error,
    engine: useOpenVoiceChangerBridge() ? "openvoicechanger" : "studioflow",
    levels,
    monitorError,
    processedStream,
    processedTrack,
    outputReady,
    privacySensitive,
    setMode,
    setEffect,
    setEnabled,
    setMonitoring,
    activate,
    retry,
    updateSettings,
    reset
  };
}

