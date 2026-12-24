import { Activity, Headphones, Mic2, RotateCcw, Settings2, SlidersHorizontal, Volume2 } from "lucide-react";
import type { VoiceFxController, VoiceFxEffectId } from "./voiceFx";
import { VOICE_FX_PRESETS } from "./voiceFx";

type VoiceFxPanelProps = { controller: VoiceFxController; compact?: boolean; onOpenSettings?: () => void };

export function VoiceFxPanel({ controller, compact = false, onOpenSettings }: VoiceFxPanelProps) {
  const { settings, status, error, monitorError, privacySensitive, levels } = controller;
  const statusLabel = status === "ready" ? "Ready in this browser" : status === "starting" ? "Starting processor…" : status === "error" ? "Needs attention" : "Connect a microphone";
  const effectActive = settings.enabled && status === "ready";
  return (
    <section className={`voice-fx-panel${compact ? " compact" : ""}`} aria-label="Voice FX live voice disguise" onPointerDown={controller.activate}>
      <div className="voice-fx-heading"><div><span className="voice-fx-eyebrow"><Mic2 size={14} /> Live audio</span><h2>Voice FX</h2><p>Choose a voice and start speaking. Your advanced controls stay available when you need them.</p></div><span className={`voice-fx-status ${status}`}>{statusLabel}</span></div>
      <div className="voice-fx-quick-status"><span><strong>Voice FX</strong><small>{status === "error" ? "Unavailable" : effectActive ? "Active" : "Off"}</small></span><label className="toggle-switch voice-fx-toggle"><input aria-label="Voice FX on" type="checkbox" checked={settings.enabled} disabled={status === "error" || status === "idle"} onChange={(event) => controller.setEnabled(event.currentTarget.checked)} /><span className="toggle-slider" /></label></div>
      <div className="voice-fx-section-label">Choose your voice</div>
      <div className="voice-fx-pad-grid">
        {VOICE_FX_PRESETS.map((preset) => { const selected = settings.effect === preset.id && (settings.enabled || preset.id === "natural"); return <button className={`voice-fx-pad${selected ? " active" : ""}`} key={preset.id} type="button" aria-pressed={selected} onClick={() => controller.setEffect(preset.id)} title={preset.description}><span className="voice-fx-pad-icon">{preset.id === "natural" ? "○" : "◈"}</span><strong>{preset.label}</strong><small>{preset.description}</small></button>; })}
      </div>
      <div className="voice-fx-monitor-card">
        <div><strong>Hear my voice</strong><span>Monitor the processed voice locally through headphones.</span></div>
        <label className="toggle-switch voice-fx-toggle"><input aria-label="Hear my voice" type="checkbox" checked={settings.monitoring} onChange={(event) => controller.setMonitoring(event.currentTarget.checked)} disabled={status !== "ready"} /><span className="toggle-slider" /></label>
        <label className="voice-fx-headphone-volume"><span><Headphones size={14} /> Headphone volume <output>{Math.round(settings.monitorVolume * 100)}%</output></span><input aria-label="Headphone volume" type="range" min="0" max="1" step="0.01" value={settings.monitorVolume} onChange={(event) => controller.updateSettings({ monitorVolume: Number(event.currentTarget.value) })} /></label>
      </div>
      <div className="voice-fx-toolbar"><button className="outline-button compact-action" type="button" onClick={controller.reset}><RotateCcw size={14} /> Reset</button>{status === "error" && <button className="outline-button compact-action" type="button" onClick={controller.retry}>Retry Voice FX</button>}{onOpenSettings && <button className="outline-button compact-action" type="button" onClick={onOpenSettings}><Settings2 size={14} /> Settings</button>}</div>
      <details className="voice-fx-advanced" open><summary><SlidersHorizontal size={14} /> Advanced Settings</summary><VoiceFxFineTune controller={controller} /></details>
      <div className="voice-fx-monitor-card">
        <div><strong>Audio status</strong><span>Microphone: {status === "idle" ? "Not connected" : "Connected"} · Voice FX: {settings.enabled ? "Active" : "Off"} · Monitoring: {settings.monitoring ? "Active" : "Off"}</span></div>
      </div>
      <div className="voice-fx-levels" aria-label="Live audio calibration meters">
        <VoiceLevelMeter label="Input level" rms={levels.inputRms} peak={levels.inputPeak} clipping={levels.inputClipping} />
        <VoiceLevelMeter label="Processed level" rms={levels.processedRms} peak={levels.processedPeak} clipping={levels.processedClipping} />
      </div>
      <p className="voice-fx-note"><Headphones size={14} /> Headphones recommended. Live microphone monitoring may cause feedback when using speakers.</p>
      {privacySensitive && settings.enabled && <p className="voice-fx-warning">Voice disguise reduces recognizable characteristics but cannot guarantee anonymity. If processing stops, Creator Studio will not silently send your natural microphone.</p>}
      {error && <p className="voice-fx-error" role="alert">{error}</p>}{monitorError && <p className="voice-fx-error" role="alert">{monitorError}</p>}
    </section>
  );
}

function VoiceLevelMeter({ label, rms, peak, clipping }: { label: string; rms: number; peak: number; clipping: boolean }) {
  const db = rms > 0.0001 ? 20 * Math.log10(rms) : -80;
  return <div className={`voice-fx-level-meter${clipping ? " clipping" : ""}`}>
    <div><span><Activity size={13} /> {label}</span><output>{db <= -79 ? "−∞" : `${Math.round(db)} dBFS`}</output></div>
    <div className="voice-fx-level-track"><i style={{ width: `${Math.min(100, Math.round(peak * 100))}%` }} /></div>
    <small>{clipping ? "Clipping — reduce gain" : `Peak ${Math.round(peak * 100)}%`}</small>
  </div>;
}

export function VoiceFxSettingsPanel({ controller }: { controller: VoiceFxController }) { return <div className="voice-fx-settings-panel"><div className="settings-panel-heading"><strong>Voice disguise and monitoring</strong><span>Fine-tune the same active Voice FX configuration used by the studio, WebRTC, and recording.</span></div><VoiceFxPanel controller={controller} /></div>; }

function VoiceFxFineTune({ controller }: { controller: VoiceFxController }) {
  const { settings, engine } = controller;
  return <div className="voice-fx-advanced-content">
    <section className="voice-fx-setting-group"><h3>Microphone &amp; levels</h3><div className="voice-fx-sliders">
      <label><span><Mic2 size={14} /> Microphone Gain <output>{settings.inputGain.toFixed(2)}× ({Math.round(20 * Math.log10(settings.inputGain || 0.001))} dB)</output></span><input aria-label="Microphone Gain" type="range" min="0.5" max="3" step="0.01" value={settings.inputGain} onChange={(event) => controller.updateSettings({ inputGain: Number(event.currentTarget.value) })} /></label>
      <label><span><Volume2 size={14} /> Voice Output Volume <output>{Math.round(settings.outputGain * 100)}%</output></span><input aria-label="Voice Output Volume" type="range" min="0.25" max="2" step="0.01" value={settings.outputGain} onChange={(event) => controller.updateSettings({ outputGain: Number(event.currentTarget.value) })} /></label>
      <label><span><Headphones size={14} /> Monitor Volume <output>{Math.round(settings.monitorVolume * 100)}%</output></span><input aria-label="Monitor Volume" type="range" min="0" max="1" step="0.01" value={settings.monitorVolume} onChange={(event) => controller.updateSettings({ monitorVolume: Number(event.currentTarget.value) })} /></label>
    </div></section>
    <section className="voice-fx-setting-group"><h3>Voice character</h3><div className="voice-fx-sliders">
      <label><span>Pitch <output>{settings.pitchSemitones > 0 ? "+" : ""}{settings.pitchSemitones.toFixed(1)} st</output></span><input aria-label="Pitch" type="range" min="-12" max="12" step="0.5" value={settings.pitchSemitones} onChange={(event) => controller.updateSettings({ pitchSemitones: Number(event.currentTarget.value) })} /></label>
      <label><span>Formant resonance <output>{Math.round(settings.resonance * 100)}%</output></span><input aria-label="Formant resonance" type="range" min="-1" max="1" step="0.01" value={settings.resonance} onChange={(event) => controller.updateSettings({ resonance: Number(event.currentTarget.value) })} /></label>
      <label><span>Voice clarity <output>{Math.round(settings.clarity * 100)}%</output></span><input aria-label="Voice clarity" type="range" min="0" max="1" step="0.01" value={settings.clarity} onChange={(event) => controller.updateSettings({ clarity: Number(event.currentTarget.value) })} /></label>
    </div></section>
    <section className="voice-fx-setting-group"><h3>Effects</h3><div className="voice-fx-sliders">
      <label className="voice-fx-check-row"><span>Noise gate <output>{settings.gateEnabled ? `${Math.round(20 * Math.log10(settings.gateThreshold > 0 ? settings.gateThreshold : 0.001))} dB` : "Off"}</output></span><input aria-label="Noise gate enabled" type="checkbox" checked={settings.gateEnabled} onChange={(event) => controller.updateSettings({ gateEnabled: event.currentTarget.checked, gateThreshold: event.currentTarget.checked && settings.gateThreshold <= 0 ? 0.001 : settings.gateThreshold })} /></label>
      <label><span>Noise gate threshold <output>{settings.gateThreshold > 0 ? `${Math.round(20 * Math.log10(settings.gateThreshold))} dB` : "-60 dB"}</output></span><input aria-label="Noise gate threshold" type="range" min="0.0001" max="0.08" step="0.001" value={settings.gateThreshold} disabled={!settings.gateEnabled} onChange={(event) => controller.updateSettings({ gateThreshold: Number(event.currentTarget.value) })} /></label>
      {engine === "openvoicechanger" && <label className="voice-fx-check-row"><span>Auto Level <output>{settings.autoLevel ? "ON" : "OFF"}</output></span><input type="checkbox" checked={settings.autoLevel} onChange={(event) => controller.updateSettings({ autoLevel: event.currentTarget.checked })} /></label>}
      <label><span>Echo delay <output>{Math.round(settings.echoDelay * 1000)} ms</output></span><input aria-label="Echo delay" type="range" min="0.08" max="0.8" step="0.01" value={settings.echoDelay} onChange={(event) => controller.updateSettings({ echoDelay: Number(event.currentTarget.value) })} /></label>
      <label><span>Echo feedback <output>{Math.round(settings.echoFeedback * 100)}%</output></span><input aria-label="Echo feedback" type="range" min="0" max="0.8" step="0.01" value={settings.echoFeedback} onChange={(event) => controller.updateSettings({ echoFeedback: Number(event.currentTarget.value) })} /></label>
      <label><span>Reverb mix <output>{Math.round(settings.reverbMix * 100)}%</output></span><input aria-label="Reverb mix" type="range" min="0" max="1" step="0.01" value={settings.reverbMix} onChange={(event) => controller.updateSettings({ reverbMix: Number(event.currentTarget.value) })} /></label>
    </div></section>
    <p className="voice-fx-note">Advanced levels are separate: microphone gain feeds the processor, Voice Output Volume affects WebRTC and recording, and Monitor Volume affects headphones only. Noise gate is off by default because an aggressive gate can cut into speech. The input and output limiters protect against excessive level. Formant resonance is currently tonal spectral coloring, not independent formant shifting.</p>
  </div>;
}

export function voiceFxEffectLabel(effect: VoiceFxEffectId) { return VOICE_FX_PRESETS.find((preset) => preset.id === effect)?.label ?? "Natural Voice"; }
