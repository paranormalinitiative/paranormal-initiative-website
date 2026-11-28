#!/usr/bin/env node

// TPI-ARCH-002 Phase 0/1 — Paranormal Teams (Groups) isolation.
//
// This is a disposable SQLite/source-contract test. It does not contact a
// configured D1, write R2, call production, or change the Teams product.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("../..", import.meta.url).pathname;
const apiSource = readFileSync(join(root, "functions/api/[[path]].js"), "utf8");
const migration = ["migrations/0025_paranormal_teams.sql", "migrations/0036_paranormal_teams_extensions.sql", "migrations/0040_paranormal_teams_management_audit.sql"]
  .map(file => readFileSync(join(root, file), "utf8")).join("\n");
// The Teams dispatch block, resolved once so cross-boundary checks below do not
// depend on another check's closure.
const teamsDispatchSource = (() => {
  const start = apiSource.indexOf("// ============================================================\n    // PARANORMAL TEAMS API");
  const end = apiSource.indexOf('return json({ error: "Not found." }, 404);', start);
  return start >= 0 && end > start ? apiSource.slice(start, end) : "";
})();
const fixtureDir = mkdtempSync(join(tmpdir(), "tpi-arch-001-teams-"));
const dbPath = join(fixtureDir, "teams.sqlite");
const checks = [];

function sql(query) {
  return execFileSync("sqlite3", [dbPath, query], { encoding: "utf8" }).trim();
}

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

try {
  sql(`
    CREATE TABLE paranormal_teams (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      claimed_by TEXT,
      verification_status TEXT,
      record_type TEXT NOT NULL DEFAULT 'REGISTERED_TEAM',
      name TEXT NOT NULL
    );
    CREATE TABLE team_members (id TEXT PRIMARY KEY, team_id TEXT NOT NULL, contributor_id TEXT NOT NULL, role TEXT NOT NULL);
    CREATE TABLE team_claims (id TEXT PRIMARY KEY, team_id TEXT NOT NULL, claimant_id TEXT NOT NULL, status TEXT NOT NULL);
    CREATE TABLE organization_links (id TEXT PRIMARY KEY, team_id TEXT NOT NULL, url TEXT NOT NULL);
    CREATE TABLE team_verification_events (id TEXT PRIMARY KEY, team_id TEXT NOT NULL);
    CREATE TABLE team_imports (id TEXT PRIMARY KEY, team_id TEXT NOT NULL);
    CREATE TABLE team_edit_events (id TEXT PRIMARY KEY, team_id TEXT NOT NULL, editor_id TEXT NOT NULL);
    INSERT INTO paranormal_teams VALUES
      ('team-a', 'pending', NULL, NULL, 'REGISTERED_TEAM', 'Pending A'),
      ('team-b', 'approved', NULL, 'ACTIVE', 'REGISTERED_TEAM', 'Approved B'),
      ('team-c', 'pending', 'owner-a', NULL, 'REGISTERED_TEAM', 'Claimed C'),
      ('imported-a', 'pending', NULL, NULL, 'IMPORTED_DIRECTORY_LISTING', 'Imported A');
    INSERT INTO team_members VALUES ('tm-owner-a', 'team-a', 'owner-a', 'owner');
    INSERT INTO team_members VALUES ('tm-admin-a', 'team-a', 'admin-a', 'admin');
    INSERT INTO team_members VALUES ('tm-member-a', 'team-a', 'member-a', 'member');
    INSERT INTO team_claims VALUES ('claim-a', 'team-a', 'claimant-a', 'pending');
  `);

  check("team owner satisfies only the owning team's edit predicate", () => {
    assert.equal(sql("SELECT COUNT(*) FROM team_members WHERE team_id='team-a' AND contributor_id='owner-a' AND role IN ('owner','admin')"), "1");
    assert.equal(sql("SELECT COUNT(*) FROM team_members WHERE team_id='team-b' AND contributor_id='owner-a' AND role IN ('owner','admin')"), "0");
  });

  check("team administrator is recognized by the existing predicate", () => {
    assert.equal(sql("SELECT COUNT(*) FROM team_members WHERE team_id='team-a' AND contributor_id='admin-a' AND role IN ('owner','admin')"), "1");
  });

  check("schema-only team member role remains denied edit access", () => {
    assert.equal(sql("SELECT COUNT(*) FROM team_members WHERE team_id='team-a' AND contributor_id='member-a' AND role IN ('owner','admin')"), "0");
  });

  check("cross-team edit is denied by team_id plus contributor_id scoping", () => {
    assert.equal(sql("SELECT COUNT(*) FROM team_members WHERE team_id='team-b' AND contributor_id='owner-a' AND role IN ('owner','admin')"), "0");
  });

  check("public Team reads remain approved-only", () => {
    assert.match(apiSource, /WHERE id = \? AND status = 'approved'/);
    assert.match(apiSource, /let where = "status = 'approved'"/);
    assert.match(apiSource, /SELECT id FROM paranormal_teams WHERE id = \? AND status = 'approved'/);
  });

  check("public submissions remain pending registered records", () => {
    assert.match(apiSource, /VALUES \(\?, 'pending',/);
    assert.match(apiSource, /'REGISTERED_TEAM'\)/);
  });

  check("Team PUT cannot mutate status, claim, verification, or record type", () => {
    const updateStart = apiSource.indexOf("async function handleUpdateTeam");
    const updateEnd = apiSource.indexOf("async function handleGetTeamLinks", updateStart);
    assert.ok(updateStart >= 0 && updateEnd > updateStart);
    const updateHandler = apiSource.slice(updateStart, updateEnd);
    const nextBlock = updateHandler.slice(updateHandler.indexOf("const next = {"), updateHandler.indexOf("const changes = {"));
    for (const protectedField of ["status", "claimed_by", "verification_status", "record_type", "claimed_at", "claimed_by"]) {
      assert.doesNotMatch(nextBlock, new RegExp(`\\b${protectedField}\\s*:`), `protected field ${protectedField} entered the Team PUT update set`);
    }
    assert.match(updateHandler, /team_edit_events/);
  });

  check("team_members writes remain limited to claim approval and team deletion", () => {
    const writes = [...apiSource.matchAll(/(?:INSERT(?: OR IGNORE)? INTO|UPDATE|DELETE FROM) team_members/gi)].map(match => match[0].toUpperCase());
    assert.deepEqual(writes.sort(), ["DELETE FROM TEAM_MEMBERS", "INSERT OR IGNORE INTO TEAM_MEMBERS"].sort());
    assert.match(apiSource, /INSERT OR IGNORE INTO team_members[\s\S]{0,220}role\) VALUES[\s\S]{0,100}'owner'/);
    assert.doesNotMatch(apiSource, /UPDATE team_members SET role/);
  });

  check("claim rejects already-claimed and duplicate-pending requests", () => {
    assert.match(apiSource, /if \(team\.claimed_by\) return json\(\{ error: "This team is already claimed\."/);
    assert.match(apiSource, /SELECT 1 FROM team_claims WHERE team_id = \? AND claimant_id = \? AND status = 'pending'/);
    assert.match(apiSource, /You already have a pending claim/);
    assert.equal(sql("SELECT COUNT(*) FROM team_claims WHERE team_id='team-a' AND claimant_id='claimant-a' AND status='pending'"), "1");
  });

  check("approved, claimed, and imported records remain protected from queue deletion", () => {
    assert.match(apiSource, /team\.status === "approved" \|\| team\.claimed_by \|\| team\.record_type !== "REGISTERED_TEAM"/);
    assert.equal(sql("SELECT COUNT(*) FROM paranormal_teams WHERE id='team-b' AND status='approved'"), "1");
    assert.equal(sql("SELECT COUNT(*) FROM paranormal_teams WHERE id='team-c' AND claimed_by IS NOT NULL"), "1");
    assert.equal(sql("SELECT COUNT(*) FROM paranormal_teams WHERE id='imported-a' AND record_type <> 'REGISTERED_TEAM'"), "1");
  });

  check("schema-only Group roles are documented rather than fabricated", () => {
    assert.match(migration, /role TEXT NOT NULL DEFAULT 'member'/);
    const insertsOwner = (apiSource.match(/INSERT OR IGNORE INTO team_members[\s\S]{0,260}role\) VALUES[\s\S]{0,120}'owner'/g) || []).length;
    assert.equal(insertsOwner, 1);
    console.log("KNOWN RISK: role='admin' and role='member' exist in schema but no product membership-management API creates them.");
  });

  check("Groups remain isolated from StudioFlow, Nova, and R2 media ownership", () => {
    const teamStart = apiSource.indexOf("// ============================================================\n    // PARANORMAL TEAMS API");
    const teamEnd = apiSource.indexOf('return json({ error: "Not found." }, 404);', teamStart);
    const teamDispatch = apiSource.slice(teamStart, teamEnd);
    assert.doesNotMatch(teamDispatch, /studio-media|studio_notes|nova-document/);
    assert.doesNotMatch(apiSource, /team[-_/]media|group[-_/]media/i);
  });

  // ---------------------------------------------------------------------
  // Track 3 cross-boundary contract. These assertions document the current
  // Teams authorization model; they do not introduce a role API.
  // ---------------------------------------------------------------------

  check("Teams tables cannot grant StudioFlow or Nova authority", () => {
    // The authorization resolvers are the only source of Studio/Nova access.
    // None of them reads the Teams tables, so Team membership cannot imply an
    // application capability in either direction.
    for (const file of ["lib/auth.js", "lib/membership-entitlements.js", "lib/staff-roles.js", "lib/nova.js"]) {
      const source = readFileSync(join(root, file), "utf8");
      assert.doesNotMatch(source, /paranormal_teams|team_members|team_claims/, `${file} reads a Teams table`);
    }
    assert.doesNotMatch(readFileSync(join(root, "worker.js"), "utf8"), /paranormal_teams|team_members|team_claims/);
  });

  check("StudioFlow/Nova authority cannot grant Teams administration", () => {
    // StudioFlow ownership, Nova editor access and editorial capabilities are
    // never consulted by the Teams routes; Teams administration is decided by
    // the staff/admin guard alone.
    assert.ok(teamsDispatchSource.length > 0, "Teams dispatch block is resolvable");
    assert.match(teamsDispatchSource, /path === "\/admin\/teams"\) return requireAdmin/);
    assert.doesNotMatch(teamsDispatchSource, /hasCreatorStudioAccess|requireStudioAccess|requireEditorial/);
    assert.doesNotMatch(teamsDispatchSource, /hasCreatorStudioAccess|hasNovaEditorialWorkspaceAccess|CAPABILITY\.(CREATOR|CONTRIBUTOR|EDITORIAL_)/);
  });

  check("unauthorized accounts cannot update, claim-review, or delete Teams", () => {
    assert.match(apiSource, /path\.match\(\/\^\\\/teams\\\/\[\^\/\]\+\$\/\)\) return requireMember\(request, env, user => handleUpdateTeam/);
    assert.match(apiSource, /path\.match\(\/\^\\\/teams\\\/\[\^\/\]\+\\\/claim\$\/\)\) return requireMember/);
    const deleteDispatch = apiSource.slice(apiSource.indexOf("/admin/teams"), apiSource.indexOf("/admin/teams") + 2200);
    assert.match(deleteDispatch, /requireAdmin/);
    // The Team edit handler keeps its existing ownership predicate and its
    // documented legacy leadership bypass; nothing else in the Teams surface
    // consults the legacy role column.
    const updateStart = apiSource.indexOf("async function handleUpdateTeam");
    const updateEnd = apiSource.indexOf("async function handleSubmitTeam", updateStart);
    const updateHandler = apiSource.slice(updateStart, updateEnd);
    assert.match(updateHandler, /role IN \('owner', 'admin'\)/);
    assert.match(updateHandler, /\["owner", "admin"\]\.includes\(user\.role\)/);
    assert.doesNotMatch(teamsDispatchSource, /user\.role/);
    console.log("KNOWN BEHAVIOR: Teams edit authorization = team_members(owner|admin) OR legacy user.role in owner|admin; no other Teams route reads user.role.");
  });

  check("no unapproved Team role escalation path exists", () => {
    assert.doesNotMatch(apiSource, /UPDATE team_members SET role/);
    assert.doesNotMatch(apiSource, /INSERT OR IGNORE INTO team_members[\s\S]{0,220}'(?:admin|member)'/);
    assert.doesNotMatch(apiSource, /DELETE FROM team_members[\s\S]{0,120}contributor_id = \? AND role/);
    console.log("KNOWN BEHAVIOR: team_members roles 'admin' and 'member' are schema-reachable only; no product route creates or edits them.");
  });

  check("release staging for StudioFlow/Nova cannot write Teams routes or tables", () => {
    const releaseSource = readFileSync(join(root, "scripts/tpi-release.mjs"), "utf8");
    const prefixStart = releaseSource.indexOf("function allowedProtectedApplicationPrefixes");
    const prefixEnd = releaseSource.indexOf("function protectedApplicationVerificationRequired", prefixStart);
    const prefixBody = releaseSource.slice(prefixStart, prefixEnd);
    assert.ok(prefixStart > 0 && prefixEnd > prefixStart, "protected application prefix guard is present");
    assert.doesNotMatch(prefixBody, /allowed\.push\("(?:functions|migrations|teams)\//, "release prefix guard must never allow Worker, schema, or Teams bytes");
    assert.match(prefixBody, /"content-editor-nova\/"/);
  });
} finally {
  rmSync(fixtureDir, { recursive: true, force: true });
}

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI-ARCH-001 Groups isolation: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
