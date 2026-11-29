#!/usr/bin/env node

// TPI-ARCH-002 Phase 0/1 — route inventory and collision safety.
//
// The current monolithic router is intentionally inspected without starting a
// Worker. The final assertion calls the real router with a disposable D1
// stand-in to prove unknown API paths remain JSON 404s.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onRequest } from "../../functions/api/[[path]].js";

const apiSource = readFileSync(new URL("../../functions/api/[[path]].js", import.meta.url), "utf8");
const workerSource = readFileSync(new URL("../../worker.js", import.meta.url), "utf8");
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

const dispatchStart = apiSource.indexOf('if (request.method === "OPTIONS")');
const dispatchEnd = apiSource.indexOf('return json({ error: "Not found." }, 404);', dispatchStart);
assert.ok(dispatchStart >= 0 && dispatchEnd > dispatchStart, "API dispatch block is present");
const dispatch = apiSource.slice(dispatchStart, dispatchEnd);
const clauses = dispatch.split("\n").filter(line => /^\s*if \(/.test(line));

check("route inventory snapshot covers the current dispatch clause count", () => {
  // This is the Phase 0 snapshot. A route addition/removal must deliberately
  // update the inventory rather than silently changing the security surface.
  assert.equal(clauses.length, 322);
  assert.ok(clauses.every(line => /request\.method|path\s*(?:===|\.match|\.startsWith)/.test(line)), "every dispatch clause is path/method based");
});

const routeMarkers = [
  ["StudioFlow API family", 'path === "/studio/rooms"', "requireStudioAccess"],
  ["Nova API family", 'path === "/nova" || path.startsWith("/nova/")', "requireStudioAccess"],
  ["Nova editorial review", 'path === "/editorial/queue"', "requireEditorial"],
  ["Teams public listing", 'path === "/teams"', "handleListTeams"],
  ["Teams edit", 'path.match(/^\\/teams\\/[^/]+$/)', "handleUpdateTeam"],
  ["Teams claim", 'path.match(/^\\/teams\\/[^/]+\\/claim$/)', "handleSubmitClaim"],
  ["Teams admin", 'path === "/admin/teams"', "handleAdminListTeams"],
  ["Protected media family", 'path.startsWith("/media/")', "handleMediaRequest"],
];
for (const [name, marker, gate] of routeMarkers) {
  check(`${name} is present with its intended handler`, () => {
    assert.ok(apiSource.includes(marker), `missing marker ${marker}`);
    assert.ok(apiSource.includes(gate), `missing handler/guard ${gate}`);
  });
}

function assertBefore(earlier, later, label) {
  const a = apiSource.indexOf(earlier, dispatchStart);
  const b = apiSource.indexOf(later, dispatchStart);
  assert.ok(a >= 0, `missing earlier route marker: ${earlier}`);
  assert.ok(b >= 0, `missing later route marker: ${later}`);
  assert.ok(a < b, `${label}: specific route must precede broad route`);
}

check("public Nova ask does not get shadowed by protected Nova API", () => {
  const ask = apiSource.indexOf('path === "/nova/ask"');
  const broad = apiSource.indexOf('path === "/nova" || path.startsWith("/nova/")');
  assert.ok(ask >= 0 && broad > ask, "Nova ask must precede the protected Nova API family");
});
check("event refresh does not get shadowed by event-id lookup", () => {
  assertBefore('path === "/events/refresh"', 'path.match(/^\\/events\\/[^/]+$/)', "Events refresh ordering");
});
check("team counts does not get shadowed by team-id lookup", () => {
  assertBefore('path === "/teams/counts"', 'path.match(/^\\/teams\\/[^/]+$/) && !path.includes("/counts")', "Teams counts ordering");
});
check("team links and claim routes remain before any generic team mutation", () => {
  assertBefore('path.match(/^\\/teams\\/[^/]+\\/links$/)', 'path.match(/^\\/teams\\/[^/]+\\/claim$/)', "Teams subroute ordering");
});

check("Worker document boundaries precede the generic asset fallback", () => {
  const fallback = workerSource.indexOf("// Default: serve normal website static assets");
  for (const route of ["/studio", "/nova", "/paper-editor.html", "/teams/admin"]) {
    assert.ok(workerSource.indexOf(route) >= 0, `missing Worker boundary ${route}`);
    assert.ok(workerSource.indexOf(route) < fallback, `${route} is not handled before the generic fallback`);
  }
});

const unknownApiResponse = await onRequest({
  request: new Request("https://example.test/api/arch-001-unknown-route"),
  env: { TPI_DB: { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }) }) }) } },
  params: { path: ["arch-001-unknown-route"] },
});
const unknownApiBody = await unknownApiResponse.clone().json();
check("unknown API paths remain JSON 404s", () => {
  const response = unknownApiResponse;
  assert.equal(response.status, 404);
  assert.match(response.headers.get("content-type") || "", /application\/json/);
  assert.deepEqual(unknownApiBody, { error: "Not found." });
});

check("both Nova entry points are explicit and the second one is now gated", () => {
  assert.ok(workerSource.includes("/nova"), "the primary Nova route remains explicit");
  // TPI-ARCH-001 Track 1: the Content Editor bundle is executable Nova code, so
  // it is no longer served as an unlisted public asset.
  assert.match(workerSource, /url\.pathname === "\/content-editor-nova" \|\| url\.pathname\.startsWith\("\/content-editor-nova\/"\)/);
  assert.match(workerSource, /hasNovaEditorialWorkspaceAccess\(env, user\)\)\s*\{\s*return new Response\(CONTRIBUTOR_GATE_HTML/);
  // The root markup converter is loaded by the gated Paper Editor page and is
  // not part of the bundle, so it must not be caught by the namespace gate.
  assert.doesNotMatch(workerSource, /pathname\.startsWith\("\/content-editor-nova\/convert/);
});

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI-ARCH-001 route inventory: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
