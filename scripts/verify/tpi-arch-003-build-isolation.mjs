#!/usr/bin/env node

// TPI-ARCH-003 — build and release boundaries for StudioFlow, Nova, and the
// Administration Center. These checks are source-only and do not rebuild or
// contact production.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const staging = read("scripts/stage-local-assets.mjs");
const studioStage = read("scripts/stage-studioflow-authoritative.mjs");
const release = read("scripts/tpi-release.mjs");
const impact = read("scripts/release-impact.mjs");
const deploy = read("scripts/deploy-production-guarded.mjs");
const baseline = JSON.parse(read("scripts/studioflow-release-baseline.json"));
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

check("general asset staging excludes repository-only and owner-state directories", () => {
  for (const directory of ["docs", "migrations", "scripts", "lib", "functions", "admin-center-app", ".local-dev", "node_modules"]) {
    assert.match(staging, new RegExp(`\\"${directory}\\"`));
  }
  assert.match(staging, /createStagingFilter/);
  assert.match(staging, /stageStudioAssets/);
});

check("StudioFlow builds from the approved source identity", () => {
  assert.match(studioStage, /approvedCommit/);
  assert.match(studioStage, /Dirty worktrees/);
  assert.match(studioStage, /sameDigestTree/);
  assert.match(studioStage, /expectedAssets/);
  assert.match(studioStage, /--apply/);
});

check("StudioFlow staging preserves the maintained integration bridges", () => {
  for (const bridge of ["workspace-bridge.js", "backup-bridge.js", "navigation-bridge.js", "studioflow-012-overrides.css"]) {
    assert.match(studioStage, new RegExp(bridge.replace(/[.-]/g, "\\$&")));
  }
  assert.match(studioStage, /Existing unreferenced files are intentionally retained/);
});

check("protected applications are classified separately from website changes", () => {
  assert.match(impact, /PROTECTED_APPLICATION_PREFIXES/);
  assert.match(impact, /PROTECTED_APPLICATION_SOURCE_PATTERNS/);
  assert.match(impact, /protectedApplicationScope/);
  assert.match(impact, /maintenance lock/);
});

check("release certification compares protected bytes and permits only the changed application", () => {
  assert.match(release, /assertProtectedApplicationIntegrity/);
  assert.match(release, /allowedProtectedApplicationPrefixes/);
  assert.match(release, /protectedApplicationDifferences/);
  assert.match(release, /Protected application integrity guard/);
});

check("the deployer uses the immutable candidate and does not rebuild it", () => {
  assert.match(deploy, /Deploy the certified candidate exactly as certified/);
  assert.match(deploy, /--candidate/);
  assert.match(deploy, /Nothing is copied and nothing is rebuilt/);
});

check("the maintained StudioFlow baseline carries source and asset identity", () => {
  assert.equal(baseline.schemaVersion, 1);
  assert.match(String(baseline.source?.approvedCommit), /^[0-9a-f]{40}$/);
  assert.match(String(baseline.expectedAssets?.javaScript?.sha256), /^[0-9a-f]{64}$/);
  assert.match(String(baseline.expectedAssets?.css?.sha256), /^[0-9a-f]{64}$/);
});

const failed = checks.filter(checkResult => !checkResult.pass);
console.log(`\nTPI-ARCH-003 build isolation: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
