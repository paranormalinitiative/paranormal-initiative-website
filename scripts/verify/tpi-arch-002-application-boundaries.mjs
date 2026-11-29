#!/usr/bin/env node

// TPI-ARCH-003 — durable application document boundaries.
//
// Website theme and HTML transforms remain available for website documents,
// while StudioFlow and Nova own their application bootstrap. This prevents a
// website-only Worker change from silently rewriting a protected application
// at request time.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../worker.js", import.meta.url), "utf8");
const novaIndex = readFileSync(new URL("../../nova-app/index.html", import.meta.url), "utf8");
const contentEditorIndex = readFileSync(new URL("../../nova-app/content-editor.html", import.meta.url), "utf8");
const studioIndex = readFileSync(new URL("../../studio/index.html", import.meta.url), "utf8");
const studioThemeAdapter = readFileSync(new URL("../../studio/theme-adapter.js", import.meta.url), "utf8");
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

check("Worker has one explicit application-boundary classifier", () => {
  assert.match(worker, /function assetBoundaryForPath\(pathname\)/);
  assert.match(worker, /pathname === "\/studio" \|\| pathname\.startsWith\("\/studio\/"\)/);
  assert.match(worker, /pathname === "\/nova" \|\| pathname\.startsWith\("\/nova\/"\)/);
  assert.match(worker, /pathname === "\/content-editor-nova" \|\| pathname\.startsWith\("\/content-editor-nova\/"\)/);
});

check("website theme bootstrap is limited to website-bound documents", () => {
  assert.match(worker, /if \(!isProtectedApplicationDocument && !html\.includes\("data-tpi-theme-bootstrap"\)\)/);
  assert.match(worker, /const isProtectedApplicationDocument = applicationBoundary !== "website"/);
});

check("StudioFlow retains its own theme adapter", () => {
  assert.match(studioIndex, /\/studio\/theme-adapter\.js/);
  assert.match(studioThemeAdapter, /localStorage\.getItem\("tpiSiteTheme"\)/);
  assert.match(studioThemeAdapter, /--tpi-signal-active/);
});

for (const [name, html] of [["Nova", novaIndex], ["Nova Content Editor", contentEditorIndex]]) {
  check(`${name} owns its theme bootstrap`, () => {
    assert.match(html, /Nova owns its theme bootstrap/);
    assert.match(html, /localStorage\.getItem\("tpiSiteTheme"\)/);
    assert.match(html, /document\.documentElement\.setAttribute\("data-theme", theme\)/);
  });
}

check("application boundary keeps the similarly named public converter outside Nova", () => {
  assert.match(worker, /similarly named public assets such as/);
  assert.match(worker, /content-editor-nova-convert\.js/);
});

check("protected application HTML remains no-store while website HTML keeps its theme path", () => {
  assert.match(worker, /isDevelopmentAsset \|\| isProtectedApplicationDocument \|\| isStudioEntryDocument \|\| isMemberLoginDocument/);
  assert.match(worker, /!isProtectedApplicationDocument && !html\.includes\("data-tpi-theme-bootstrap"\)/);
});

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI-ARCH-003 application boundaries: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
