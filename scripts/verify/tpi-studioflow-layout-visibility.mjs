#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const repoRoot = resolve(new URL("../..", import.meta.url).pathname);
const styles = readFileSync(resolve(repoRoot, "creator-studio/src/styles.css"), "utf8");
const source = readFileSync(resolve(repoRoot, "creator-studio/src/App.tsx"), "utf8");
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

check("layout buttons write the selected scene layout", () => {
  assert.match(source, /onClick=\{\(\) => updateActiveSceneLayout\(layout\)\}/);
  assert.match(source, /aria-pressed=\{activeScene\?\.layout === layout\}/);
});
check("single-participant layout CSS follows the generic count-1 reset", () => {
  const reset = styles.indexOf(".program-live-grid.count-1 {");
  const cinema = styles.indexOf(".program-live-grid.count-1.layout-cinema {");
  assert.ok(reset >= 0 && cinema > reset, "layout-specific count-1 CSS must come after the generic reset");
});
check("single-participant split, grid, spotlight and news layouts retain distinct framing", () => {
  for (const layout of ["split", "grid", "spotlight", "news"]) {
    assert.match(styles, new RegExp(`\\.program-live-grid\\.count-1\\.layout-${layout}\\s*\\{`));
  }
});
check("single-participant Cinema layout retains letterbox framing", () => {
  assert.match(styles, /\.program-live-grid\.count-1\.layout-cinema\s*\{[\s\S]*?padding: 7% 9%;[\s\S]*?background: linear-gradient/);
});

const failed = checks.filter((item) => !item.passed);
console.log(JSON.stringify({ suite: "TPI-STUDIOFLOW-LAYOUT-VISIBILITY", status: failed.length ? "FAIL" : "PASS", passed: checks.length - failed.length, total: checks.length, failed: failed.length }, null, 2));
if (failed.length) process.exit(1);
