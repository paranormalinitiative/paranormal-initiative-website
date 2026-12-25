#!/usr/bin/env node

// TPI-ARCH-002 Phase 0/1 — executable permission matrix and direct API guards.
//
// This suite uses only in-memory Worker/D1 stand-ins. It never contacts a
// configured D1, R2, Cloudflare API, production route, or owner data.

import assert from "node:assert/strict";
import worker from "../../worker.js";
import { hasCreatorStudioAccess } from "../../lib/auth.js";
import { CAPABILITY, memberHasCapability } from "../../lib/membership-entitlements.js";
import { effectiveStaffRole, hasAdministrationCenterRole, mayUseAdminRoute } from "../../lib/staff-roles.js";
import { readFileSync } from "node:fs";

const apiSource = readFileSync(new URL("../../functions/api/[[path]].js", import.meta.url), "utf8");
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

const ACTORS = {
  anonymous: null,
  member: { id: "member-1", username: "member", display_name: "Member", role: "member", active: 1 },
  contributor: { id: "contributor-1", username: "contributor", display_name: "Contributor", role: "contributor", active: 1 },
  creator: { id: "creator-1", username: "creator", display_name: "Creator", role: "creator", active: 1 },
  groupMember: { id: "group-member-1", username: "group-member", display_name: "Group member", role: "member", active: 1 },
  groupAdmin: { id: "group-admin-1", username: "group-admin", display_name: "Group administrator", role: "member", active: 1 },
  groupOwner: { id: "group-owner-1", username: "group-owner", display_name: "Group owner", role: "member", active: 1 },
  moderator: { id: "moderator-1", username: "moderator", display_name: "Moderator", role: "member", active: 1 },
  administrator: { id: "administrator-1", username: "administrator", display_name: "Administrator", role: "member", active: 1 },
  fullAdministrator: { id: "full-administrator-1", username: "full-administrator", display_name: "Full Administrator", role: "member", active: 1 },
  executive: { id: "executive-1", username: "executive", display_name: "Executive", role: "member", active: 1 },
  owner: { id: "owner-1", username: "owner", display_name: "Owner", role: "owner", active: 1 },
};

const STAFF_ROLES = new Map([
  ["moderator-1", "moderator"],
  ["administrator-1", "administrator"],
  ["full-administrator-1", "full_administrator"],
  ["executive-1", "executive"],
]);

const MEMBERSHIPS = new Map([
  ["contributor-1", "FCT"],
  ["creator-1", "FC"],
]);

function fixtureDb() {
  return {
    prepare(sql) {
      return {
        bind(...values) {
          const id = values[0];
          return {
            async first() {
              if (sql.includes("FROM sessions s")) return id && ACTORS[id] ? ACTORS[id] : null;
              if (sql.includes("FROM staff_role_appointments")) {
                const actorId = values[0];
                const roleCode = STAFF_ROLES.get(actorId);
                return roleCode ? { roleCode } : null;
              }
              return null;
            },
            async all() {
              const actorId = values[0];
              if (sql.includes("FROM founding_memberships")) {
                const classCode = MEMBERSHIPS.get(actorId);
                return { results: classCode ? [{ id: `membership-${actorId}`, classCode, sequenceNumber: 1, membershipNumber: `${classCode}-001`, state: "active" }] : [] };
              }
              if (sql.includes("FROM member_entitlements")) return { results: [] };
              if (sql.includes("FROM creator_studio_entitlements")) return { results: [] };
              return { results: [] };
            },
            async run() { return { success: true }; },
          };
        },
      };
    },
  };
}

function authEnv() {
  return { TPI_DB: fixtureDb() };
}

function sessionEnv(actorName) {
  const actor = ACTORS[actorName];
  return { TPI_DB: fixtureDb(), actorToken: actor ? actor.id : null };
}

function workerEnv(actorName) {
  const actor = actorName ? ACTORS[actorName] : null;
  return {
    TPI_ENV: "production",
    TPI_DB: {
      prepare(sql) {
        return {
          bind(...values) {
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
                if (sql.includes("FROM member_entitlements")) return { results: [] };
                if (sql.includes("FROM creator_studio_entitlements")) return { results: [] };
                return { results: [] };
              },
            };
          },
        };
      },
    },
    ASSETS: { fetch: async () => new Response("<!doctype html><html><body>fixture application</body></html>", { status: 200, headers: { "Content-Type": "text/html" } }) },
  };
}

async function apiStatus(actorName, method, path) {
  const request = new Request(`https://example.test/api${path}`, {
    method,
    headers: actorName ? { Cookie: `tpi_session=${ACTORS[actorName].id}` } : {},
  });
  const response = await (await import("../../functions/api/[[path]].js")).onRequest({
    request,
    env: workerEnv(actorName),
    params: { path: path.replace(/^\//, "").split("/") },
  });
  return { status: response.status, body: await response.text() };
}

async function pageStatus(actorName, path) {
  const request = new Request(`https://example.test${path}`, {
    headers: actorName ? { Cookie: `tpi_session=${ACTORS[actorName].id}` } : {},
  });
  return worker.fetch(request, workerEnv(actorName), {});
}

// Resolve the server-side actor classes first. These assertions are the
// permission matrix's non-HTTP oracle and ensure roles/capabilities are not
// inferred from browser state.
for (const [name, actor] of Object.entries(ACTORS)) {
  if (!actor) continue;
  const expectedCreator = ["creator", "owner", "executive"].includes(name);
  const expectedContributor = ["contributor", "owner"].includes(name);
  const [creator, contributor] = await Promise.all([
    hasCreatorStudioAccess(authEnv(), actor),
    memberHasCapability(authEnv(), actor, CAPABILITY.CONTRIBUTOR),
  ]);
  check(`${name} capability result is server-derived`, () => {
    assert.equal(creator, expectedCreator);
    assert.equal(contributor, expectedContributor);
  });
}

for (const [name, expected] of Object.entries({
  anonymous: { studio: 403, nova: 403, paper: 403 },
  member: { studio: 403, nova: 403, paper: 403 },
  contributor: { studio: 403, nova: 403, paper: 200 },
  creator: { studio: 200, nova: 200, paper: 403 },
  owner: { studio: 200, nova: 200, paper: 200 },
  executive: { studio: 200, nova: 200, paper: 200 },
})) {
  const results = await Promise.all([
    pageStatus(name === "anonymous" ? null : name, "/studio/"),
    pageStatus(name === "anonymous" ? null : name, "/nova/"),
    pageStatus(name === "anonymous" ? null : name, "/paper-editor.html"),
  ]);
  check(`${name} document access matrix`, () => {
    assert.deepEqual(results.map(response => response.status), [expected.studio, expected.nova, expected.paper]);
  });
}

for (const [name, expected] of Object.entries({
  anonymous: [401, 401, 401, 401],
  member: [403, 403, 403, 403],
  contributor: [403, 403, 403, 403],
  creator: ["allowed", "allowed", 403, "allowed"],
})) {
  const actorName = name === "anonymous" ? null : name;
  const results = await Promise.all([
    apiStatus(actorName, "GET", "/studio/rooms"),
    apiStatus(actorName, "GET", "/nova/items"),
    apiStatus(actorName, "GET", "/editorial/queue"),
    apiStatus(actorName, "POST", "/rooms/fixture/guests"),
  ]);
  check(`${name} direct API authorization matrix`, () => {
    for (let index = 0; index < expected.length; index += 1) {
      if (expected[index] === "allowed") {
        assert.notEqual(results[index].status, 401);
        assert.notEqual(results[index].status, 403);
      } else {
        assert.equal(results[index].status, expected[index]);
      }
    }
    if (name === "anonymous") {
      assert.match(results[0].body, /auth_required|authenticated/i);
      assert.match(results[1].body, /auth_required|authenticated/i);
    }
  });
}

check("admin role allowlist remains server-side and scoped", () => {
  assert.equal(hasAdministrationCenterRole("moderator"), false);
  assert.equal(hasAdministrationCenterRole("administrator"), true);
  assert.equal(hasAdministrationCenterRole("full_administrator"), true);
  assert.equal(hasAdministrationCenterRole("executive"), true);
  assert.equal(mayUseAdminRoute("administrator", "/admin/community/posts", "GET"), true);
  assert.equal(mayUseAdminRoute("administrator", "/admin/settings", "GET"), false);
  assert.equal(mayUseAdminRoute("moderator", "/admin/community/posts", "GET"), false);
});

check("direct API route families retain authoritative guard wrappers", () => {
  for (const marker of [
    'path === "/studio/rooms"',
    'path === "/nova" || path.startsWith("/nova/")',
    'path === "/editorial/queue"',
    'path.match(/^\\/teams\\/[^/]+\\/claim$/)',
    'path === "/admin/teams"',
    'requireStudioAccess',
    'requireEditorial',
    'requireAdmin',
    'requireMember',
  ]) assert.ok(apiSource.includes(marker), `missing route authorization marker: ${marker}`);
});

check("foreign ownership is represented as an explicit server-side invariant", () => {
  assert.ok(apiSource.match(/owner_id\s*=\s*\?/g)?.length >= 10, "expected owner_id predicates across protected handlers");
  assert.match(apiSource, /WHERE id = \? AND owner_id = \?/);
});

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI-ARCH-001 permission matrix: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
