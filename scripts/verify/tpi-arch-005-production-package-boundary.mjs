#!/usr/bin/env node

// TPI-ARCH-005 — production website package contains no duplicate application
// assets, while the separately deployed service packages remain complete.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isProductionApplicationAsset } from "../production-asset-boundary.mjs";

const candidate = resolve(process.argv[process.argv.indexOf("--candidate") + 1] || ".local-dev/release-candidate");
const repoRoot = resolve(".");
const assets = join(candidate, "assets");
const services = join(candidate, "application-services");
const mainConfig = readFileSync(join(candidate, "source", "wrangler.toml"), "utf8");
const localConfig = readFileSync("wrangler.local.toml", "utf8");
const developmentConfig = readFileSync("wrangler.dev.toml", "utf8");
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

check("production configuration requires independent application services", () => {
  assert.match(mainConfig, /TPI_APPLICATION_SERVICES_REQUIRED\s*=\s*"1"/);
  assert.match(mainConfig, /binding\s*=\s*"STUDIOFLOW_SERVICE"/);
  assert.match(mainConfig, /binding\s*=\s*"NOVA_SERVICE"/);
});

check("local and development configurations remain single-Worker", () => {
  assert.doesNotMatch(localConfig, /TPI_APPLICATION_SERVICES_REQUIRED|STUDIOFLOW_SERVICE|NOVA_SERVICE/);
  assert.doesNotMatch(developmentConfig, /TPI_APPLICATION_SERVICES_REQUIRED|STUDIOFLOW_SERVICE|NOVA_SERVICE/);
});

check("website asset package excludes protected application paths", () => {
  const forbidden = [
    "studio/index.html",
    "studio/theme-adapter.js",
    "nova/index.html",
    "content-editor-nova/content-editor.html",
    "paper-editor.html",
    "paper-editor.js",
    "content-editor-nova-convert.js",
    "worker-studioflow.js",
    "worker-nova.js",
  ];
  for (const path of forbidden) assert.equal(existsSync(join(assets, path)), false, path);
});

check("asset boundary rejects protected paths by contract", () => {
  for (const path of ["studio/index.html", "nova/index.html", "content-editor-nova/content-editor.html", "paper-editor.html", "worker-nova.js"]) {
    assert.equal(isProductionApplicationAsset(path), true, path);
  }
  assert.equal(isProductionApplicationAsset("member-home.html"), false);
});

check("StudioFlow service package remains complete", () => {
  assert.equal(existsSync(join(services, "studioflow", "worker-studioflow.js")), true);
  // The service Worker strips /studio before asking its own asset binding for
  // the document, so the staged application package intentionally has the
  // StudioFlow entry at its package root.
  assert.equal(existsSync(join(services, "studioflow", "index.html")), true);
  assert.equal(existsSync(join(services, "studioflow", "assets", "index-m1zxhdyf.js")), true);
  assert.equal(existsSync(join(services, "studioflow", "wrangler.toml")), true);
});

check("Nova service package remains complete", () => {
  assert.equal(existsSync(join(services, "nova", "worker-nova.js")), true);
  assert.equal(existsSync(join(services, "nova", "content-editor-nova", "content-editor.html")), true);
  assert.equal(existsSync(join(services, "nova", "content-editor-nova", "paper-editor.css")), true);
  assert.equal(existsSync(join(services, "nova", "paper-editor.html")), true);
  assert.equal(existsSync(join(services, "nova", "paper-editor.js")), true);
  assert.equal(existsSync(join(services, "nova", "api-client.js")), true);
  assert.equal(existsSync(join(services, "nova", "legacy-contributions.js")), true);
  assert.equal(existsSync(join(services, "nova", "education-subjects.js")), true);
  assert.equal(existsSync(join(services, "nova", "wrangler.toml")), true);
});

check("Nova paper editor keeps its application-owned bootstrap", () => {
  const html = readFileSync(join(services, "nova", "paper-editor.html"), "utf8");
  const worker = readFileSync(join(services, "nova", "worker-nova.js"), "utf8");
  const boundaries = readFileSync(join(repoRoot, "lib", "application-boundaries.js"), "utf8");
  assert.match(html, /\/content-editor-nova\/paper-editor\.css/);
  assert.doesNotMatch(html, /includes\.js/);
  assert.match(html, /api-client\.js/);
  assert.match(html, /legacy-contributions\.js/);
  assert.match(html, /education-subjects\.js/);
  assert.match(worker, /NOVA_ROOT_ASSETS/);
  assert.match(worker, /api-client\.js/);
  assert.match(worker, /!isNovaPath\(routePath\) && !NOVA_ROOT_ASSETS\.has\(routePath\)/);
  assert.match(boundaries, /isExactOrChild\(path, "\/api\/admin\/articles"\)/);
  assert.match(boundaries, /isExactOrChild\(path, "\/api\/uploads\/article-media"\)/);
});

check("website front door fails closed when a required service is absent", () => {
  const worker = readFileSync("worker.js", "utf8");
  assert.match(worker, /TPI_APPLICATION_SERVICES_REQUIRED/);
  assert.match(worker, /status:\s*503/);
  assert.match(worker, /Retry-After/);
});

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI-ARCH-005 production package boundary: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
