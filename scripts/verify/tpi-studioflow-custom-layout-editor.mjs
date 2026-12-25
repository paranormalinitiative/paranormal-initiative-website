#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const repoRoot = resolve(new URL("../..", import.meta.url).pathname);
const app = readFileSync(resolve(repoRoot, "creator-studio/src/App.tsx"), "utf8");
const editor = readFileSync(resolve(repoRoot, "creator-studio/src/LayoutEditor.tsx"), "utf8");
const styles = readFileSync(resolve(repoRoot, "creator-studio/src/styles.css"), "utf8");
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

check("StudioFlow exposes an Edit layout button beside the preset tray", () => {
  assert.match(app, /aria-label="Edit custom video layout"/);
  assert.match(app, /onClick=\{openLayoutEditor\}/);
  assert.match(app, /aria-label=\{`Edit \$\{layout\}`\}/);
  assert.match(app, /openCustomLayoutEditor\(customLayout\)/);
});
check("layout editor enters a visible edit mode and supports save actions", () => {
  assert.match(app, /<LayoutEditor/);
  assert.match(editor, /role="dialog" aria-label="Custom video layout editor"/);
  assert.match(editor, /onSaveAsNew/);
  assert.match(editor, /onCancel/);
  assert.match(editor, /onReset/);
});
check("layout editor provides camera, dynamic grid, and media slots", () => {
  for (const kind of ["camera", "guest-grid", "media"]) assert.match(editor, new RegExp(`addSlot\\("${kind}"\\)`));
  assert.match(editor, /Dynamic camera grid/);
  assert.match(editor, /Media slot/);
});
check("layout editor supports drag, resize handles, snapping, and keyboard nudging", () => {
  assert.match(editor, /mode: "move" \| "resize"/);
  assert.match(editor, /layout-editor-handle/);
  assert.match(editor, /SNAP_DISTANCE/);
  assert.match(editor, /ArrowLeft/);
});
check("custom geometry is shared with the compositor", () => {
  assert.match(app, /customLayout: activeCustomLayout/);
  assert.match(app, /getProgramParticipantRects\(participants\.length, width, height, layout, compositeStateRef\.current\.customLayout\)/);
  assert.match(app, /className=\{`program-live-grid layout-\$\{getLayoutKey\(activeScene\?\.layout\)\} count-/);
  assert.match(styles, /\.program-live-grid\.custom-layout/);
});
check("saved custom layouts are cataloged beside the built-in layouts", () => {
  assert.match(app, /customLayouts: "studioflow\.customLayouts"/);
  assert.match(app, /const allLayoutOptions = \[\.\.\.layoutOptions, \.\.\.customLayoutOptions\]/);
  assert.match(app, /customLayouts: nextCustomLayouts/);
  assert.match(app, /setCustomLayouts\(customLayoutsFromStorage\(restoredScenes\)\)/);
  assert.match(app, /visibleLayoutOptions\.map\(\(layout\)/);
  assert.match(app, /const availableCustomLayouts = customLayoutsFromStorage\(scenes\)/);
});
check("saved custom layouts expose a quick edit affordance", () => {
  assert.match(app, /className="layout-custom-edit-button"/);
  assert.match(app, /title=\{`Edit \$\{layout\}`\}/);
  assert.match(styles, /\.layout-option\s*\{/);
  assert.match(styles, /\.layout-custom-edit-button\s*\{/);
});
check("workspace hydration restores saved custom layouts into the tray", () => {
  assert.match(app, /const restoredScenes = readStoredValue<StudioScene\[\]>\(storageKeys\.studioScenes/);
  assert.match(app, /setCustomLayouts\(\(current\) => \{/);
  assert.match(app, /customLayoutsFromStorage\(restoredScenes\)/);
});
check("saving a custom layout persists both layout slices before closing", () => {
  assert.match(app, /workspaceBridge\.saveLayout\(\{ sceneId: activeSceneId, scenes: nextScenes, customLayouts: nextCustomLayouts, layout: nextLayout \}\)/);
  assert.match(app, /layoutEditorGuardRef\.current = false;/);
  assert.match(app, /setLayoutEditorSaving\(true\)/);
  assert.match(app, /The layout could not be saved/);
});
check("Cinema opens as an editable preset and keeps failed saves open", () => {
  assert.match(app, /function createEditablePresetLayout\(layout\?: string\)/);
  assert.match(app, /scene\.customLayout \?\? createEditablePresetLayout\(scene\.layout\)/);
  assert.match(app, /if \(?!\(await save\)\)/);
  assert.match(app, /setLayoutEditorSaveError\(error instanceof Error \? error\.message : String\(error\)\)/);
});
check("editor geometry uses the full program frame", () => {
  assert.match(styles, /\.layout-editor-canvas\s*\{[\s\S]*?position: absolute;[\s\S]*?inset: 0;/);
  assert.match(styles, /\.layout-editor-toolbar\s*\{[\s\S]*?position: relative;[\s\S]*?z-index: 3;/);
  assert.match(styles, /\.layout-editor-help\s*\{[\s\S]*?position: absolute;/);
});
check("layout settings manage visibility, order, and custom editor entry", () => {
  assert.match(app, /label="Layouts"/);
  assert.match(app, /function LayoutSettings/);
  assert.match(app, /New custom layout/);
  assert.match(app, /aria-label=\{`Use \$\{label\}`\}/);
  assert.match(app, /Move \$\{label\} up/);
  assert.match(app, /studioflow:open-layout-editor/);
});
check("Cinema layout leaves the real stage background visible", () => {
  assert.match(styles, /\.program-live-grid\.layout-cinema[\s\S]*?background: transparent;/);
  assert.match(styles, /\.program-live-grid\.count-1\.layout-cinema[\s\S]*?background: transparent;/);
  assert.doesNotMatch(styles, /rgba\(0, 0, 0, 0\.78\)/);
});

const failed = checks.filter((item) => !item.passed);
console.log(JSON.stringify({ suite: "TPI-STUDIOFLOW-CUSTOM-LAYOUT-EDITOR", status: failed.length ? "FAIL" : "PASS", passed: checks.length - failed.length, total: checks.length, failed: failed.length }, null, 2));
if (failed.length) process.exit(1);
