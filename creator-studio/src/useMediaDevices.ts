import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type MediaDeviceOption = {
  deviceId: string;
  label: string;
};

export type AudioProcessingSettings = {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
};

export type CameraResolution = "720p" | "1080p";

type MediaState = "idle" | "requesting" | "ready" | "error";
export type AudioMeterState = "idle" | "suspended" | "running";

export type StudioMedia = {
  cameraDevices: MediaDeviceOption[];
  microphoneDevices: MediaDeviceOption[];
  speakerDevices: MediaDeviceOption[];
  cameraDeviceId: string;
  microphoneDeviceId: string;
  speakerDeviceId: string;
  audioProcessing: AudioProcessingSettings;
  cameraResolution: CameraResolution;
  micVolume: number;
  cameraEnabled: boolean;
  micEnabled: boolean;
  error: string | null;
  /** Raw captured input used for device diagnostics and guest capture. */
  micLevel: number;
  /** Host program level after the Mic volume control and mute state. */
  programMicLevel: number;
  microphoneSignalMissing: boolean;
  audioMeterState: AudioMeterState;
  screenStream: MediaStream | null;
  /** Dedicated secondary camera stream (Extra camera control); null = off. */
  extraCameraStream: MediaStream | null;
  /** deviceId of the active extra camera, if any. */
  extraCameraDeviceId: string;
  state: MediaState;
  userStream: MediaStream | null;
  requestMedia: () => Promise<void>;
  resumeAudioMeter: () => void;
  refreshDevices: () => Promise<void>;
  setCameraDeviceId: (deviceId: string) => void;
  setMicrophoneDeviceId: (deviceId: string) => void;
  setSpeakerDeviceId: (deviceId: string) => void;
  setAudioProcessing: (settings: AudioProcessingSettings) => void;
  setCameraResolution: (resolution: CameraResolution) => void;
  setMicVolume: (volume: number) => void;
  playSpeakerTestTone: () => Promise<void>;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => void;
  startExtraCamera: (deviceId: string) => Promise<void>;
  stopExtraCamera: () => void;
  stopMedia: () => void;
  toggleCamera: () => void;
  toggleMic: () => void;
};

const cameraResolutionConstraints: Record<CameraResolution, MediaTrackConstraints> = {
  "720p": { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  "1080p": { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }
};

const defaultAudioProcessing: AudioProcessingSettings = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: false
};

function readLocalJson<T extends object>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function readLocalNumber(key: string, fallback: number): number {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored === null || stored.trim() === "") return fallback;
    const parsed = Number(stored);
    return Number.isFinite(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function readLocalString(key: string): string {
  try {
    return window.localStorage.getItem(key)?.trim() || "";
  } catch {
    return "";
  }
}

const microphoneDevicePreferenceKey = "studioflow.microphoneDeviceId";

export function useMediaDevices(): StudioMedia {
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceOption[]>([]);
  const [microphoneDevices, setMicrophoneDevices] = useState<MediaDeviceOption[]>([]);
  const [speakerDevices, setSpeakerDevices] = useState<MediaDeviceOption[]>([]);
  const [cameraDeviceId, setCameraDeviceId] = useState("");
  const [microphoneDeviceId, setMicrophoneDeviceIdState] = useState(() => readLocalString(microphoneDevicePreferenceKey));
  const [speakerDeviceId, setSpeakerDeviceId] = useState("");
  const [audioProcessing, setAudioProcessingState] = useState<AudioProcessingSettings>(() =>
    readLocalJson("studioflow.audioProcessing", defaultAudioProcessing)
  );
  const [cameraResolution, setCameraResolutionState] = useState<CameraResolution>(() => {
    try {
      const stored = window.localStorage.getItem("studioflow.cameraResolution");
      return stored === "1080p" || stored === "720p" ? stored : "720p";
    } catch {
      return "720p";
    }
  });
  const [micVolume, setMicVolumeState] = useState(() => readLocalNumber("studioflow.micVolume", 1));
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [microphoneSignalMissing, setMicrophoneSignalMissing] = useState(false);
  const [audioMeterState, setAudioMeterState] = useState<AudioMeterState>("idle");
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [extraCameraDeviceId, setExtraCameraDeviceId] = useState("");
  const [extraCameraStream, setExtraCameraStream] = useState<MediaStream | null>(null);
  const [state, setState] = useState<MediaState>("idle");
  const [userStream, setUserStream] = useState<MediaStream | null>(null);
  const programMicLevel = micEnabled ? Math.min(1, micLevel * micVolume) : 0;

  const audioContextRef = useRef<AudioContext | null>(null);
  const animationRef = useRef<number | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const extraCameraStreamRef = useRef<MediaStream | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const suppressReacquireRef = useRef(false);
  const microphoneSelectionExplicitRef = useRef(Boolean(microphoneDeviceId));
  const mediaAccessGrantedRef = useRef(false);
  const mediaRequestGenerationRef = useRef(0);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;

    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices
      .filter((device) => device.kind === "videoinput")
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Camera ${index + 1} (connect to identify)`
      }));
    const microphones = devices
      .filter((device) => device.kind === "audioinput")
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Microphone ${index + 1} (connect to identify)`
      }));
    const speakers = devices
      .filter((device) => device.kind === "audiooutput")
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Speaker ${index + 1} (connect to identify)`
      }));

    setCameraDevices(cameras);
    setMicrophoneDevices(microphones);
    setSpeakerDevices(speakers);
    setCameraDeviceId((current) => current || cameras[0]?.deviceId || "");
    setMicrophoneDeviceIdState((current) => {
      if (!current || microphones.some((device) => device.deviceId === current)) return current;
      // Before permission is granted Firefox may expose only placeholder
      // device identities. Keep a stored choice until the post-grant refresh
      // can validate it against the complete list.
      if (!mediaAccessGrantedRef.current) return current;
      microphoneSelectionExplicitRef.current = false;
      try {
        window.localStorage.removeItem(microphoneDevicePreferenceKey);
      } catch {
        /* storage unavailable */
      }
      return "";
    });
    setSpeakerDeviceId((current) => current || speakers[0]?.deviceId || "");
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    if (audioContextRef.current) audioContextRef.current.onstatechange = null;
    audioContextRef.current?.close().catch(() => undefined);
    audioContextRef.current = null;
    setMicLevel(0);
    setMicrophoneSignalMissing(false);
    setAudioMeterState("idle");
  }, []);

  const startAudioMeter = useCallback(
    (stream: MediaStream) => {
      stopAudioMeter();
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) return;

      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      const audioContext = new AudioContextClass();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.4;
      const source = audioContext.createMediaStreamSource(new MediaStream([audioTrack]));
      // Byte samples round quiet microphone input to 128 (silence). Float
      // samples retain the low-level signal from physical microphones.
      const data = new Float32Array(analyser.fftSize);

      source.connect(analyser);
      // AnalyserNode graphs are not guaranteed to advance when the analyser
      // is left without an active downstream connection. Keep the graph alive
      // through a zero-gain sink so metering works without monitoring the mic
      // back through the speakers and creating feedback.
      const silentSink = audioContext.createGain();
      silentSink.gain.value = 0;
      analyser.connect(silentSink).connect(audioContext.destination);
      audioContextRef.current = audioContext;
      const reflectContextState = () => {
        if (audioContextRef.current !== audioContext) return;
        setAudioMeterState(audioContext.state === "running" ? "running" : "suspended");
      };
      audioContext.onstatechange = reflectContextState;
      reflectContextState();
      if (audioContext.state === "suspended") {
        // Setup auto-connects outside a user gesture. Firefox can therefore
        // create a live microphone track while keeping Web Audio suspended.
        // The global user-activation handlers below retry this resume as soon
        // as the creator interacts with the setup page.
        void audioContext.resume().then(reflectContextState, reflectContextState);
      }

      let smoothed = 0;
      const tick = () => {
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (const value of data) {
          sum += value * value;
        }
        const rms = Math.sqrt(sum / data.length);
        // A decibel scale keeps speech visible across built-in and quiet
        // external devices without changing the actual recording gain.
        const level = rms > 0 ? Math.max(0, Math.min(1, (20 * Math.log10(rms) + 96) / 78)) : 0;
        smoothed = smoothed * 0.6 + level * 0.4;
        if (smoothed < 0.01) smoothed = 0;
        setMicLevel(smoothed);
        animationRef.current = requestAnimationFrame(tick);
      };

      tick();
    },
    [stopAudioMeter]
  );

  const resumeAudioMeter = useCallback(() => {
    const context = audioContextRef.current;
    if (context && context.state === "suspended") {
      void context.resume().then(
        () => {
          if (audioContextRef.current === context) setAudioMeterState(context.state === "running" ? "running" : "suspended");
        },
        () => {
          if (audioContextRef.current === context) setAudioMeterState("suspended");
        }
      );
    } else if (context?.state === "running") {
      setAudioMeterState("running");
    }
  }, []);

  const requestMedia = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support camera and microphone capture.");
      setState("error");
      return;
    }

    const requestGeneration = ++mediaRequestGenerationRef.current;
    setState("requesting");
    setError(null);

    const acquire = (microphoneId: string, cameraId: string) => {
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: audioProcessing.echoCancellation,
        noiseSuppression: audioProcessing.noiseSuppression,
        autoGainControl: audioProcessing.autoGainControl
      };
      if (microphoneId) audioConstraints.deviceId = { exact: microphoneId };
      const videoConstraints: MediaTrackConstraints = { ...cameraResolutionConstraints[cameraResolution] };
      if (cameraId) videoConstraints.deviceId = { exact: cameraId };
      return navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: videoConstraints });
    };

    const acquireAudioOnly = (microphoneId: string) => {
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: audioProcessing.echoCancellation,
        noiseSuppression: audioProcessing.noiseSuppression,
        autoGainControl: audioProcessing.autoGainControl
      };
      if (microphoneId) audioConstraints.deviceId = { exact: microphoneId };
      return navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
    };

    const acquireVideoOnly = (cameraId: string) => {
      const videoConstraints: MediaTrackConstraints = { ...cameraResolutionConstraints[cameraResolution] };
      if (cameraId) videoConstraints.deviceId = { exact: cameraId };
      return navigator.mediaDevices.getUserMedia({ audio: false, video: videoConstraints });
    };

    const requestedMicrophoneId = microphoneSelectionExplicitRef.current ? microphoneDeviceId : "";

    try {
      let stream: MediaStream;
      try {
        // An empty microphone constraint intentionally follows the operating
        // system default. Enumeration order is not a user preference.
        stream = await acquire(requestedMicrophoneId, cameraDeviceId);
      } catch (constraintError) {
        // A selected device can disappear or be unavailable (unplugged, busy,
        // renamed by the OS). Fall back to the system defaults instead of
        // leaving the studio with no camera or microphone.
        const retriable =
          constraintError instanceof DOMException &&
          ["OverconstrainedError", "NotFoundError", "NotReadableError", "NotAllowedError"].includes(constraintError.name);
        if (!retriable) throw constraintError;
        if (requestedMicrophoneId) {
          // A persisted device can disappear or receive a new browser identity.
          // Clear that stale explicit choice before falling back to the current
          // operating system default.
          microphoneSelectionExplicitRef.current = false;
          try {
            window.localStorage.removeItem(microphoneDevicePreferenceKey);
          } catch {
            /* storage unavailable */
          }
          setMicrophoneDeviceIdState("");
          try {
            stream = await acquire("", cameraDeviceId);
          } catch {
            try {
              stream = await acquireAudioOnly("");
            } catch {
              stream = await acquireVideoOnly(cameraDeviceId || "");
            }
          }
        } else try {
          stream = await acquireAudioOnly("");
        } catch {
          try {
            stream = await acquireVideoOnly(cameraDeviceId);
          } catch {
            if (!cameraDeviceId) throw constraintError;
            try {
              stream = await acquireAudioOnly("");
            } catch {
              stream = await acquireVideoOnly("");
            }
          }
        }
      }

      // A slower earlier request must never replace a newer explicit device
      // selection when permission prompts or hardware startup overlap.
      if (requestGeneration !== mediaRequestGenerationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      stream.getAudioTracks().forEach((track) => {
        track.enabled = micEnabled;
      });
      stream.getVideoTracks().forEach((track) => {
        track.enabled = cameraEnabled;
      });
      if (stream.getAudioTracks().length === 0) setMicEnabled(false);
      if (stream.getVideoTracks().length === 0) setCameraEnabled(false);

      // Keep the previous stream alive until the new one has succeeded so a
      // failed re-acquisition never leaves the studio without media.
      const previousStream = streamRef.current;
      streamRef.current = stream;
      mediaAccessGrantedRef.current = true;
      setUserStream(stream);
      setState("ready");
      previousStream?.getTracks().forEach((track) => track.stop());

      // Adopt the devices that were actually granted so the selectors match
      // reality, and suppress the re-acquire effect this change would trigger.
      const grantedCameraId = stream.getVideoTracks()[0]?.getSettings().deviceId || "";
      const grantedMicrophoneId = stream.getAudioTracks()[0]?.getSettings().deviceId || "";
      if (!cameraDeviceId && grantedCameraId) {
        suppressReacquireRef.current = true;
        setCameraDeviceId(grantedCameraId);
      }
      if (grantedMicrophoneId && microphoneDeviceId !== grantedMicrophoneId) {
        suppressReacquireRef.current = true;
        setMicrophoneDeviceIdState(grantedMicrophoneId);
      }
      if (grantedMicrophoneId && microphoneSelectionExplicitRef.current) {
        try {
          window.localStorage.setItem(microphoneDevicePreferenceKey, grantedMicrophoneId);
        } catch {
          /* storage unavailable */
        }
      }

      startAudioMeter(stream);
      await refreshDevices();
    } catch (captureError) {
      if (requestGeneration !== mediaRequestGenerationRef.current) return;
      const message =
        captureError instanceof Error
          ? captureError.message
          : "Camera or microphone access was not granted.";
      setError(message);
      setState("error");
      setUserStream(null);
      stopAudioMeter();
    }
  }, [audioProcessing, cameraDeviceId, cameraEnabled, cameraResolution, micEnabled, microphoneDeviceId, refreshDevices, startAudioMeter, stopAudioMeter]);

  const setMicrophoneDeviceId = useCallback((deviceId: string) => {
    const next = deviceId.trim();
    // Invalidate an older capture immediately. Waiting for the next effect to
    // start would leave a window where the slower request could still win.
    mediaRequestGenerationRef.current += 1;
    microphoneSelectionExplicitRef.current = Boolean(next);
    try {
      if (next) window.localStorage.setItem(microphoneDevicePreferenceKey, next);
      else window.localStorage.removeItem(microphoneDevicePreferenceKey);
    } catch {
      /* storage unavailable */
    }
    setMicrophoneDeviceIdState(next);
  }, []);

  const setAudioProcessing = useCallback((settings: AudioProcessingSettings) => {
    setAudioProcessingState(settings);
    try {
      window.localStorage.setItem("studioflow.audioProcessing", JSON.stringify(settings));
    } catch {
      /* storage unavailable */
    }
  }, []);

  const setCameraResolution = useCallback((resolution: CameraResolution) => {
    setCameraResolutionState(resolution);
    try {
      window.localStorage.setItem("studioflow.cameraResolution", resolution);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const setMicVolume = useCallback((volume: number) => {
    const next = Math.min(2, Math.max(0, volume));
    setMicVolumeState(next);
    try {
      window.localStorage.setItem("studioflow.micVolume", String(next));
    } catch {
      /* storage unavailable */
    }
  }, []);

  const playSpeakerTestTone = useCallback(async () => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    await context.resume().catch(() => undefined);
    const destination = context.createMediaStreamDestination();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 440;
    gain.gain.value = 0.12;
    oscillator.connect(gain);
    gain.connect(destination);
    const element = document.createElement("audio");
    element.srcObject = destination.stream;
    const sinkElement = element as HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> };
    if (speakerDeviceId && sinkElement.setSinkId) {
      await sinkElement.setSinkId(speakerDeviceId).catch(() => undefined);
    }
    await element.play().catch(() => undefined);
    oscillator.start();
    oscillator.stop(context.currentTime + 1.2);
    window.setTimeout(() => {
      element.pause();
      element.srcObject = null;
      context.close().catch(() => undefined);
    }, 1500);
  }, [speakerDeviceId]);

  const startScreenShare = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError("This browser does not support screen sharing.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true
      });
      stream.getVideoTracks()[0]?.addEventListener("ended", () => setScreenStream(null));
      screenStreamRef.current = stream;
      setScreenStream(stream);
    } catch (screenError) {
      if (screenError instanceof DOMException && screenError.name === "NotAllowedError") return;
      setError(screenError instanceof Error ? screenError.message : "Screen sharing failed.");
    }
  }, []);

  const stopScreenShare = useCallback(() => {
    setScreenStream((current) => {
      current?.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
      return null;
    });
  }, []);

  const stopExtraCamera = useCallback(() => {
    extraCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    extraCameraStreamRef.current = null;
    setExtraCameraStream(null);
    setExtraCameraDeviceId("");
  }, []);

  const startExtraCamera = useCallback(async (deviceId: string) => {
    if (!deviceId) {
      stopExtraCamera();
      return;
    }
    if (deviceId === cameraDeviceId) {
      setError("Choose a different camera for Extra camera.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support additional camera capture.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { ...cameraResolutionConstraints[cameraResolution], deviceId: { exact: deviceId } }
      });
      const previous = extraCameraStreamRef.current;
      extraCameraStreamRef.current = stream;
      setExtraCameraStream(stream);
      setExtraCameraDeviceId(deviceId);
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (extraCameraStreamRef.current !== stream) return;
        extraCameraStreamRef.current = null;
        setExtraCameraStream(null);
        setExtraCameraDeviceId("");
        setError("The Extra camera was disconnected.");
      });
      previous?.getTracks().forEach((track) => track.stop());
      setError(null);
    } catch (captureError) {
      setError(captureError instanceof Error ? captureError.message : "Extra camera access failed.");
    }
  }, [cameraDeviceId, cameraResolution, stopExtraCamera]);

  // Full release: stops every capture track and returns to the idle state so
  // a guest who leaves the studio visibly turns their camera light off.
  const stopMedia = useCallback(() => {
    mediaRequestGenerationRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    mediaAccessGrantedRef.current = false;
    setUserStream(null);
    setState("idle");
    setError(null);
    stopAudioMeter();
    setScreenStream((current) => {
      current?.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
      return null;
    });
    extraCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    extraCameraStreamRef.current = null;
    setExtraCameraStream(null);
    setExtraCameraDeviceId("");
  }, [stopAudioMeter]);

  const toggleMic = useCallback(() => {
    setMicEnabled((enabled) => {
      const next = !enabled;
      streamRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = next;
      });
      return next;
    });
  }, []);

  const toggleCamera = useCallback(() => {
    setCameraEnabled((enabled) => {
      const next = !enabled;
      streamRef.current?.getVideoTracks().forEach((track) => {
        track.enabled = next;
      });
      return next;
    });
  }, []);

  useEffect(() => {
    // Firefox requires a user gesture to resume a Web Audio context created by
    // the setup screen's automatic microphone connection. Listen at document
    // capture level so selecting a device, opening Settings, or clicking any
    // setup control resumes the diagnostic meter without changing the captured
    // microphone track or routing it to the speakers.
    const resumeFromUserActivation = () => resumeAudioMeter();
    document.addEventListener("pointerdown", resumeFromUserActivation, true);
    document.addEventListener("keydown", resumeFromUserActivation, true);
    return () => {
      document.removeEventListener("pointerdown", resumeFromUserActivation, true);
      document.removeEventListener("keydown", resumeFromUserActivation, true);
    };
  }, [resumeAudioMeter]);

  useEffect(() => {
    if (state !== "ready" || !micEnabled || audioMeterState !== "running" || micLevel > 0.01) {
      setMicrophoneSignalMissing(false);
      return;
    }
    const timeout = window.setTimeout(() => setMicrophoneSignalMissing(true), 4000);
    return () => window.clearTimeout(timeout);
  }, [state, micEnabled, audioMeterState, micLevel]);

  useEffect(() => {
    refreshDevices().catch(() => undefined);
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.("devicechange", refreshDevices);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      screenStreamRef.current?.getTracks().forEach((track) => track.stop());
      extraCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      stopAudioMeter();
    };
  }, [refreshDevices, stopAudioMeter]);

  useEffect(() => {
    if (suppressReacquireRef.current) {
      // The dependency change came from adopting the granted device inside
      // requestMedia; re-acquiring again would needlessly restart the stream.
      suppressReacquireRef.current = false;
      return;
    }
    if (state === "ready") {
      requestMedia().catch(() => undefined);
    }
    // Re-acquire when capture preferences change so constraints take effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioProcessing, cameraDeviceId, cameraResolution, microphoneDeviceId]);

  return useMemo(
    () => ({
      cameraDevices,
      microphoneDevices,
      speakerDevices,
      cameraDeviceId,
      microphoneDeviceId,
      speakerDeviceId,
      audioProcessing,
      cameraResolution,
      micVolume,
      cameraEnabled,
      micEnabled,
      error,
      micLevel,
      programMicLevel,
      microphoneSignalMissing,
      audioMeterState,
      screenStream,
      extraCameraDeviceId,
      extraCameraStream,
      state,
      userStream,
      requestMedia,
      resumeAudioMeter,
      refreshDevices,
      setCameraDeviceId,
      setMicrophoneDeviceId,
      setSpeakerDeviceId,
      setAudioProcessing,
      setCameraResolution,
      setMicVolume,
      playSpeakerTestTone,
      startScreenShare,
      stopScreenShare,
      startExtraCamera,
      stopExtraCamera,
      stopMedia,
      toggleCamera,
      toggleMic
    }),
    [
      cameraDevices,
      cameraDeviceId,
      cameraEnabled,
      cameraResolution,
      error,
      audioMeterState,
      micEnabled,
      micLevel,
      programMicLevel,
      microphoneSignalMissing,
      microphoneDevices,
      microphoneDeviceId,
      audioProcessing,
      micVolume,
      refreshDevices,
      requestMedia,
      resumeAudioMeter,
      screenStream,
      extraCameraDeviceId,
      extraCameraStream,
      speakerDevices,
      speakerDeviceId,
      setAudioProcessing,
      setCameraResolution,
      setMicVolume,
      playSpeakerTestTone,
      startScreenShare,
      startExtraCamera,
      state,
      stopScreenShare,
      stopExtraCamera,
      stopMedia,
      toggleCamera,
      toggleMic,
      userStream
    ]
  );
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}
