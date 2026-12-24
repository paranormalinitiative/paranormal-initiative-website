import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [processor, bridgeWorklet, controller, panel, app] = await Promise.all([
  readFile(new URL("../public/voice-fx-worklet.js", import.meta.url), "utf8"),
  readFile(new URL("../public/openvoicechanger-bridge-worklet.js", import.meta.url), "utf8"),
  readFile(new URL("../src/voiceFx.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/VoiceFxPanel.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/App.tsx", import.meta.url), "utf8")
]);

assert.match(processor, /registerProcessor\("studioflow-voice-fx"/);
assert.match(processor, /effect === "robot"/);
assert.match(processor, /effect === "telephone"/);
assert.match(processor, /effect === "megaphone"/);
assert.match(processor, /processEcho/);
assert.match(processor, /processReverb/);
assert.match(processor, /pitchShift/);
assert.match(processor, /pitchSemitones/);
assert.match(processor, /gateGain/);
assert.match(processor, /gateRate/);
assert.match(bridgeWorklet, /registerProcessor\("openvoicechanger-capture"/);
assert.match(bridgeWorklet, /registerProcessor\("openvoicechanger-playback"/);
assert.match(bridgeWorklet, /prebufferFrames/);
assert.match(bridgeWorklet, /maxFrames/);
assert.match(bridgeWorklet, /sequence-gap/);
assert.match(bridgeWorklet, /rampSamples/);
assert.match(controller, /createMediaStreamDestination/);
assert.match(controller, /AudioWorkletNode/);
assert.match(controller, /Natural Voice was not substituted automatically/);
assert.match(panel, /cannot guarantee anonymity/);
assert.match(panel, /Hear my voice/);
assert.match(panel, /Headphones recommended/);
assert.doesNotMatch(panel, /Record test/);
assert.doesNotMatch(panel, /MediaRecorder/);
assert.match(controller, /setMonitoring/);
assert.match(controller, /monitorGain/);
assert.match(controller, /context\.destination/);
assert.match(controller, /monitorElement/);
assert.match(controller, /VoiceFxMode/);
assert.match(controller, /setMode/);
assert.match(controller, /OPENVOICECHANGER_BRIDGE_URL/);
assert.match(controller, /openVoiceChangerSettings/);
assert.match(controller, /OpenVoiceChangerGraph/);
assert.match(controller, /id: "feminine"/);
assert.match(controller, /Feminine Voice/);
assert.doesNotMatch(controller, /label: "Megaphone"/);
assert.match(controller, /studioflow_voicefx_engine/);
assert.match(controller, /studioflow_voicefx_test/);
assert.match(controller, /arrayBuffer\(\)/);
assert.match(controller, /context\.sampleRate/);
assert.match(controller, /OPENVOICECHANGER_CHUNK_SIZE = 1024/);
assert.match(controller, /type: "frame"/);
assert.doesNotMatch(controller, /mix: 0\.6/);
assert.match(controller, /inputGain/);
assert.match(controller, /monitorVolume/);
assert.match(controller, /readGraphLevels/);
assert.match(controller, /waitForVoiceFxWorklet/);
assert.match(controller, /readyState === "live"/);
assert.match(controller, /inputLimiter/);
assert.match(controller, /outputLimiter/);
assert.match(controller, /autoLevel/);
assert.match(controller, /gateEnabled/);
assert.match(controller, /mix: 0\.12/);
assert.match(controller, /size: 0\.75, mix: 0\.42/);
assert.match(controller, /time: 0\.48, feedback: 0\.34, mix: 0\.2/);
assert.match(controller, /effect === "ghost" \? -2/);
assert.match(panel, /Microphone Gain/);
assert.match(panel, /Voice Output Volume/);
assert.match(panel, /Monitor Volume/);
assert.match(panel, /Choose your voice/);
assert.match(panel, /Headphone volume/);
assert.match(panel, /Advanced Settings/);
assert.match(panel, /Formant resonance/);
assert.match(panel, /Noise gate enabled/);
assert.doesNotMatch(panel, /Megaphone/);
assert.doesNotMatch(panel, /voice-fx-mode-row/);
assert.match(panel, /Input level/);
assert.match(panel, /Processed level/);
assert.match(app, /voiceFx\.processedTrack/);
assert.match(app, /sender\.replaceTrack\(nextTrack\)/);
assert.match(app, /function StreamAudio/);
assert.match(app, /Object\.entries\(remoteGuestStreams\)/);
assert.doesNotMatch(app, /muted=\{false\}/);
assert.match(app, /Voice FX/);
assert.match(app, /tab === "voice-fx"/);

console.log("Voice FX architecture checks passed.");
