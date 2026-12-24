#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const repoRoot = resolve(new URL("../..", import.meta.url).pathname);
const source = readFileSync(resolve(repoRoot, "creator-studio/src/voiceFx.ts"), "utf8");
const panel = readFileSync(resolve(repoRoot, "creator-studio/src/VoiceFxPanel.tsx"), "utf8");
const checks = [];
function check(name, run) {
  try {
    run();
    checks.push({ name, passed: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    checks.push({ name, passed: false, detail: error instanceof Error ? error.message : String(error) });
    console.log(`FAIL ${name}: ${checks.at(-1).detail}`);
  }
}

check("custom Studio host is recognized by the Voice FX asset resolver", () => {
  assert.match(source, /hostname\.toLowerCase\(\)/);
  assert.match(source, /hostname === "studio\.paranormalinitiative\.com"/);
});
check("custom Studio host resolves Voice FX worklets through /studio/", () => {
  assert.ok(source.includes('const prefix = mountedStudioPath || customStudioHost ? "/studio/" : "/";'));
});
check("Voice FX cannot display Active while the processor is unavailable", () => {
  assert.match(panel, /const effectActive = settings\.enabled && status === "ready"/);
  assert.match(panel, /status === "error" \? "Unavailable" : effectActive \? "Active" : "Off"/);
});
check("failed Voice FX disables the misleading toggle", () => {
  assert.match(panel, /disabled=\{status === "error" \|\| status === "idle"\}/);
});

const failed = checks.filter((item) => !item.passed);
console.log(JSON.stringify({ suite: "TPI-STUDIOFLOW-CUSTOM-HOST-VOICEFX", status: failed.length ? "FAIL" : "PASS", passed: checks.length - failed.length, total: checks.length, failed: failed.length }, null, 2));
if (failed.length) process.exit(1);
