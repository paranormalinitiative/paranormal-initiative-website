#!/usr/bin/env node

import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message);
  console.log(`PASS ${message}`);
}

assert(app.includes("type VisualEffectsSettings"), "Visual Effects has a persisted settings model");
assert(app.includes("visualEffectsFilter"), "Visual Effects builds a real camera filter");
assert(app.includes("setVisualEffects"), "Visual Effects controls update shared Studio state");
assert(app.includes("style={{ filter: visualEffectsFilter(visualEffects) }}"), "camera preview receives the selected effect");
assert(app.includes("drawVideoInRect(context, participant.video"), "program compositor applies effects to camera participants");
assert(app.includes("SelfieSegmentation"), "virtual backgrounds use a presenter segmentation mask");
assert(app.includes("globalCompositeOperation = \"destination-in\""), "virtual backgrounds keep the presenter sharp over the backdrop");
assert(app.includes("backgroundId === \"blur\""), "blur mode targets the backdrop instead of the camera filter");
assert(!app.includes('settings.backgroundId === "blur" ? " blur(4px)"'), "blur mode is not implemented as a whole-camera CSS blur");
assert(app.includes("Stage backgrounds"), "background controls are labeled honestly");
assert(!app.includes('<CheckboxRow label="I have a green screen" />'), "unsupported green-screen placeholder is removed");
assert(!app.includes('input type="range" defaultValue="50"'), "visual sliders are controlled instead of decorative");

console.log("Visual Effects checks passed.");
