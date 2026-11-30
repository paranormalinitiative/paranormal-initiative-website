#!/usr/bin/env node

// TPI-ARCH-001 Track 1 — Nova second entry-point boundary.
//
// Provenance (source, before any change):
//   - nova-app/vite.content-editor.config.ts sets base "/content-editor-nova/"
//     and outDir "../content-editor-nova".
//   - content-editor-nova/content-editor.html loads an executable module bundle
//     plus stylesheet from /content-editor-nova/assets/.
//   - paper-editor.js fetches that HTML and injects its module script, which is
//     only safe because /paper-editor.html is server-gated by
//     hasNovaEditorialWorkspaceAccess.
//   - Before this boundary the direct bundle had no Worker gate at all, so it
//     published as an ordinary public asset.
//
// This suite uses in-memory D1/session fixtures and a static-asset stand-in.
// It never contacts production, D1, R2, or an owner surface.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../../worker.js";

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

const contentEditorHtml = readFileSync(new URL("../../content-editor-nova/content-editor.html", import.meta.url), "utf8");

// The audience is resolved by the same helpers the gated page and the protected
// editorial APIs already use. Nothing here asserts a new frontend permission.
const ACTORS = {
  member: { id: "member-1", username: "member", display_name: "Member", role: "member", active: 1 },
  contributor: { id: "contributor-1", username: "contributor", display_name: "Contributor", role: "contributor", active: 1 },
  creator: { id: "creator-1", username: "creator", display_name: "Creator", role: "creator", active: 1 },
  administrator: { id: "administrator-1", username: "administrator", display_name: "Administrator", role: "member", active: 1 },
  owner: { id: "owner-1", username: "owner", display_name: "Owner", role: "owner", active: 1 }
};

const STAFF_ROLES = new Map([["administrator-1", "administrator"]]);
const MEMBERSHIPS = new Map([["contributor-1", "FCT"], ["creator-1", "FC"]]);

function workerEnv(actorName) {
  const actor = actorName ? ACTORS[actorName] : null;
  return {
    TPI_ENV: "production",
    TPI_DB: {
      prepare(sql) {
        return {
          bind() {
            return {
              async first() {
                if (sql.includes("FROM sessions s")) return actor ? { ...actor } : null;
                if (sql.includes("FROM staff_role_appointments")) {
                  const roleCode = actor ? STAFF_ROLES.get(actor.id) : null;
                  return roleCode ? { roleCode } : null;
                }
                return null;
              },
              async all() {
                const classCode = actor ? MEMBERSHIPS.get(actor.id) : null;
                if (sql.includes("FROM founding_memberships")) {
                  return { results: classCode ? [{ id: `membership-${actor.id}`, classCode, sequenceNumber: 1, membershipNumber: `${classCode}-001`, state: "active" }] : [] };
                }
                return { results: [] };
              },
              async run() { return { success: true }; }
            };
          }
        };
      }
    },
    ASSETS: {
      async fetch(request) {
        const pathname = new URL(request.url).pathname;
        if (pathname === "/content-editor-nova/content-editor.html") {
          return new Response(contentEditorHtml, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
        }
        if (pathname.startsWith("/content-editor-nova/assets/")) {
          // Deliberately distinct content so a 200 can only come from the gate
          // allowing the request, never from the gate page body.
          return new Response("/* studioflow-asset-fixture */", { status: 200, headers: { "Content-Type": pathname.endsWith(".css") ? "text/css" : "text/javascript" } });
        }
        return new Response(`<!doctype html><html><body>fixture:${pathname}</body></html>`, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
    }
  };
}

async function status(actorName, path) {
  const request = new Request(`https://example.test${path}`, {
    headers: actorName ? { Cookie: `tpi_session=${ACTORS[actorName].id}` } : {}
  });
  const response = await worker.fetch(request, workerEnv(actorName), {});
  return { status: response.status, contentType: response.headers.get("content-type") || "", body: await response.text() };
}

const ENTRY = "/content-editor-nova/content-editor.html";
const ASSET_JS = contentEditorHtml.match(/<script type="module"[^>]+src="([^"]+content-editor-[\w-]+\.js)"/)?.[1];
const ASSET_CSS = contentEditorHtml.match(/<link rel="stylesheet"[^>]+href="([^"]+content-editor-[\w-]+\.css)"/)?.[1];
assert.ok(ASSET_JS, "Nova content editor JavaScript asset reference is missing");
assert.ok(ASSET_CSS, "Nova content editor stylesheet asset reference is missing");

check("the second Nova entry really is executable application resources", () => {
  assert.match(contentEditorHtml, /<script type="module"[^>]+src="\/content-editor-nova\/assets\/content-editor-[\w-]+\.js"/);
  assert.match(contentEditorHtml, /rel="stylesheet"[^>]+href="\/content-editor-nova\/assets\/content-editor-[\w-]+\.css"/);
  assert.match(contentEditorHtml, /id="nova-content-editor"/);
});

const anonymousEntry = await status(null, ENTRY);
check("anonymous direct access to the Nova entry document is refused", () => {
  assert.equal(anonymousEntry.status, 403);
  assert.match(anonymousEntry.contentType, /text\/html/);
  assert.ok(!anonymousEntry.body.includes(ASSET_JS));
});

const anonymousJs = await status(null, ASSET_JS);
check("anonymous direct access to Nova JavaScript is refused", () => {
  assert.equal(anonymousJs.status, 403);
  assert.doesNotMatch(anonymousJs.body, /studioflow-asset-fixture/);
});

const anonymousCss = await status(null, ASSET_CSS);
check("anonymous direct access to Nova stylesheet is refused", () => {
  assert.equal(anonymousCss.status, 403);
});

const memberPaths = await Promise.all([status("member", ENTRY), status("member", ASSET_JS), status("member", "/content-editor-nova/")]);
check("a signed-in member without Nova/editorial capability is refused", () => {
  assert.deepEqual(memberPaths.map(row => row.status), [403, 403, 403]);
});

const creatorPaths = await Promise.all([status("creator", ENTRY), status("creator", ASSET_JS)]);
check("a creator without the Contributor capability is refused, matching today's Paper Editor audience", () => {
  // hasNovaEditorialWorkspaceAccess is the existing authoritative helper; it
  // admits editorial-management roles and the Contributor capability only.
  // /paper-editor.html already refuses this same account, so no access is lost.
  assert.deepEqual(creatorPaths.map(row => row.status), [403, 403]);
});

const contributorEntry = await status("contributor", ENTRY);
const contributorJs = await status("contributor", ASSET_JS);
check("an authorized contributor receives the Nova entry document and assets", () => {
  assert.equal(contributorEntry.status, 200);
  assert.ok(contributorEntry.body.includes(ASSET_JS));
  assert.equal(contributorJs.status, 200);
  assert.match(contributorJs.body, /studioflow-asset-fixture/);
});

const administratorRows = await Promise.all([status("administrator", ENTRY), status("administrator", ASSET_JS)]);
const ownerRows = await Promise.all([status("owner", ENTRY), status("owner", ASSET_JS)]);
check("an authorized administrator and the owner receive the same boundary result", () => {
  assert.deepEqual(administratorRows.map(row => row.status), [200, 200]);
  assert.deepEqual(ownerRows.map(row => row.status), [200, 200]);
});

const converter = await status(null, "/content-editor-nova-convert.js");
check("the root converter script loaded by the Paper Editor page stays public", () => {
  // paper-editor.html loads /content-editor-nova-convert.js directly; it is a
  // markup converter, not the Nova application bundle, and is unchanged.
  assert.equal(converter.status, 200);
});

const paperEditor = await Promise.all([status("contributor", "/paper-editor.html"), status("member", "/paper-editor.html"), status(null, "/paper-editor.html")]);
check("/paper-editor loading is unchanged after the protection is applied", () => {
  assert.deepEqual(paperEditor.map(row => row.status), [200, 403, 403]);
});

const novaApp = await Promise.all([status("creator", "/nova/"), status("member", "/nova/"), status(null, "/nova/")]);
check("/nova/ access is not broadened or narrowed by this repair", () => {
  assert.deepEqual(novaApp.map(row => row.status), [200, 403, 403]);
});

const teamsRoutes = await Promise.all([status(null, "/teams/"), status(null, "/teams/admin.html"), status("member", "/teams/admin.html")]);
check("regular Groups document routes are untouched by the Nova boundary", () => {
  // /teams/ remains a public directory page; its admin page keeps the existing
  // Administration Center gate.
  assert.deepEqual(teamsRoutes.map(row => row.status), [200, 403, 403]);
});

check("the Worker gate reuses the authoritative editorial helper and is not duplicated in the browser", () => {
  const workerSource = readFileSync(new URL("../../worker.js", import.meta.url), "utf8");
  assert.match(workerSource, /url\.pathname === "\/content-editor-nova" \|\| url\.pathname\.startsWith\("\/content-editor-nova\/"\)/);
  assert.match(workerSource, /hasNovaEditorialWorkspaceAccess\(env, user\)/);
  const paperEditorSource = readFileSync(new URL("../../paper-editor.js", import.meta.url), "utf8");
  // The host page still loads the bundle; it must not invent its own audience
  // check to compensate for a server gate.
  assert.match(paperEditorSource, /\/content-editor-nova\/content-editor\.html/);
  assert.doesNotMatch(paperEditorSource, /hasNovaEditorialWorkspaceAccess|content-editor-nova.*403/);
});

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI-ARCH-001 Nova entry boundary: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
