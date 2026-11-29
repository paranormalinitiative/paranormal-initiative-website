#!/usr/bin/env node

// TPI-ARCH-002 Phase 0/1 — theme and semantic-state invariants.
//
// Phase 2 will introduce the named shared token contract. Until then, this
// suite locks the current equivalent boundary: brand tokens may vary by site
// theme, while microphone/status colors in the delivered StudioFlow CSS stay
// fixed and do not consume --blue.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const studioShell = readFileSync(new URL("../../studio/index.html", import.meta.url), "utf8");
const studioAdapter = readFileSync(new URL("../../studio/theme-adapter.js", import.meta.url), "utf8");
const studioCss = readFileSync(new URL("../../studio/assets/index-CrQNatsz.css", import.meta.url), "utf8");
const studioOverrides = readFileSync(new URL("../../studio/studioflow-012-overrides.css", import.meta.url), "utf8");
const themes = ["cryptid", "seance", "cosmic", "asylum", "fieldops", "gothicnight"];
const checks = [];

function check(name, assertion) {
  try {
    assertion();
    checks.push({ name, pass: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    checks.push({ name, pass: false, detail: error instanceof Error ? error.message : String(error) });
    console.log(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

check("all six site themes are declared by the StudioFlow adapter", () => {
  for (const theme of themes) assert.match(studioAdapter, new RegExp(`${theme}\\s*:`), `missing ${theme} theme mapping`);
});

const blueValues = themes.map(theme => {
  const match = studioAdapter.match(new RegExp(`${theme}\\s*:\\s*\\{[^}]*blue:\\s*"(#[0-9a-fA-F]{6})"`));
  assert.ok(match, `missing --blue value for ${theme}`);
  return match[1].toLowerCase();
});

check("theme changes can alter the brand/control accent", () => {
  assert.ok(new Set(blueValues).size >= 4, `expected varied theme accents, received ${blueValues.join(", ")}`);
});

const meterStart = studioCss.indexOf(".mic-check-bar{");
const meterEnd = studioCss.indexOf(".leave-button", meterStart);
assert.ok(meterStart >= 0 && meterEnd > meterStart, "delivered mic meter CSS is present");
const meterCss = studioCss.slice(meterStart, meterEnd);

check("microphone active signal is fixed green and independent of --blue", () => {
  assert.match(meterCss, /#86efac/);
  assert.match(meterCss, /#22c55e/);
  assert.doesNotMatch(meterCss, /var\(--blue/);
});

check("microphone idle and disabled states remain distinguishable", () => {
  assert.match(meterCss, /\.mic-check-bar\s*\{/);
  assert.match(meterCss, /background:#ffffff29/);
  assert.match(meterCss, /\.mic-check-panel\.off \.mic-check-bar i\{background:#5b6476\}/);
});

check("semantic success, warning, error, recording, and disabled colors are not mapped from the site accent", () => {
  assert.match(studioCss, /\.library-upload-result\.success[^}]*#10b981/);
  assert.match(studioCss, /\.library-upload-result\.error[^}]*#ef4444/);
  assert.match(studioCss, /\.drive-config-notice[^}]*#eab308/);
  assert.match(studioCss, /\.record-button\.recording[^}]*#8b2a1e/);
  assert.match(studioCss, /button:disabled\{[^}]*opacity:\.55/);
  assert.match(studioOverrides, /\.tpi-studio-status\.error/);
});

check("StudioFlow adapter only maps themeable presentation tokens", () => {
  for (const token of ["--blue", "--blue-deep", "--bg", "--panel", "--panel-2", "--line", "--line-soft", "--text", "--muted"]) {
    assert.match(studioAdapter, /setProperty\("--"/);
    const key = { "--blue": "blue", "--blue-deep": "deep", "--bg": "bg", "--panel": "panel", "--panel-2": "panel2", "--line": "line", "--line-soft": "lineSoft", "--text": "text", "--muted": "muted" }[token];
    assert.ok(studioAdapter.includes(key) || studioAdapter.includes(token.slice(2)), `adapter no longer maps ${token}`);
  }
  assert.doesNotMatch(studioAdapter, /setProperty\("(?:--signal|--success|--error|--recording)/i);
});

check("current host meter uses program-level volume, not a second theme-dependent signal", () => {
  const javaScript = readFileSync(new URL("../../studio/assets/index-m1zxhdyf.js", import.meta.url), "utf8");
  assert.match(javaScript, /programMicLevel/);
  assert.match(javaScript, /Program mic muted/);
  assert.match(javaScript, /mic-check-bar/);
});

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI-ARCH-001 theme invariants: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
