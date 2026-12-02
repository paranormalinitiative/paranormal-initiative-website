#!/usr/bin/env node

// TPI-ARCH-004 — independent application release boundaries.
// Source-only checks. They deliberately do not deploy, read production data,
// or change local owner state.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const boundaries = read("lib/application-boundaries.js");
const authz = read("lib/authz-contract.js");
const website = read("worker.js");
const studio = read("worker-studioflow.js");
const nova = read("worker-nova.js");
const production = read("wrangler.toml");
const development = read("wrangler.dev.toml");
const local = read("wrangler.local.toml");
const api = read("functions/api/[[path]].js");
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

check("one shared manifest owns route boundaries", () => {
  assert.match(boundaries, /APPLICATION_BOUNDARIES/);
  assert.match(boundaries, /tpi-studioflow/);
  assert.match(boundaries, /tpi-nova/);
  assert.match(boundaries, /function boundaryForPath/);
  assert.match(boundaries, /function isDelegatedApiPath/);
});

check("website delegates only when the explicit service binding exists", () => {
  assert.match(website, /delegateApplicationRequest/);
  assert.match(boundaries, /STUDIOFLOW_SERVICE/);
  assert.match(boundaries, /NOVA_SERVICE/);
  assert.match(website, /bindingName\]\) return null/);
});

check("StudioFlow service owns only StudioFlow paths and keeps server gates", () => {
  assert.match(studio, /isDelegatedApiPath\(url\.pathname, "studioflow"\)/);
  assert.match(studio, /hasCreatorStudioAccess/);
  assert.match(studio, /isStudioFlowPath/);
  assert.match(studio, /TPI StudioFlow application Worker/);
  assert.match(studio, /isApplicationHost\(request, "studioflow"\)/);
  assert.match(studio, /member-home/);
  assert.match(studio, /https:\/\/paranormalinitiative\.com\/member-home/);
});

check("Nova service owns only Nova paths and keeps editorial capability gates", () => {
  assert.match(nova, /isDelegatedApiPath\(url\.pathname, "nova"\)/);
  assert.match(nova, /CAPABILITY\.CONTRIBUTOR/);
  assert.match(nova, /hasAdministrationCenterRole/);
  assert.match(nova, /isNovaPath/);
});

check("production has separate service bindings", () => {
  assert.match(production, /binding = "STUDIOFLOW_SERVICE"[\s\S]*service = "tpi-studioflow"/);
  assert.match(production, /binding = "NOVA_SERVICE"[\s\S]*service = "tpi-nova"/);
});

check("local and development preserve the official single-Worker runtime", () => {
  assert.doesNotMatch(development, /STUDIOFLOW_SERVICE|NOVA_SERVICE/);
  assert.doesNotMatch(local, /STUDIOFLOW_SERVICE|NOVA_SERVICE/);
  assert.match(local, /dev_port = 8787|port = 8787/);
});

check("authorization context is versioned, server-derived, and no-store", () => {
  assert.match(authz, /AUTHZ_CONTRACT_VERSION = 1/);
  assert.match(authz, /resolveMemberEntitlements/);
  assert.match(authz, /effectiveStaffRole/);
  assert.match(authz, /groupRoles/);
  assert.match(authz, /Cache-Control.*private, no-store/);
  assert.match(api, /path === "\/authz\/context"/);
  assert.match(api, /authentication_required/);
});

check("application theme ownership is an app asset, not website injection", () => {
  const studioIndex = read("studio/index.html");
  const adapter = read("studio/theme-adapter.js");
  assert.match(studioIndex, /theme-adapter\.js/);
  assert.match(adapter, /--tpi-signal-active/);
  assert.match(website, /!isProtectedApplicationDocument/);
});

check("future application hosts normalize only their own root paths", () => {
  assert.match(boundaries, /studio\.paranormalinitiative\.com/);
  assert.match(boundaries, /nova\.paranormalinitiative\.com/);
  assert.match(boundaries, /applicationPathForRequest/);
  assert.match(studio, /applicationPathForRequest\(request, "studioflow"\)/);
  assert.match(nova, /applicationPathForRequest\(request, "nova"\)/);
});

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI-ARCH-004 application separation: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
