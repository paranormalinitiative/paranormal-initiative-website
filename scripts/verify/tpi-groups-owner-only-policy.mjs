#!/usr/bin/env node

// Current Groups policy: the person who claims a Team owns its product edits.
// This policy is deliberate and independent from StudioFlow, Nova, and member
// capability resolution. This suite protects that decision from accidental
// expansion during unrelated application work.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const api = read("functions/api/[[path]].js");
const auth = read("lib/auth.js");
const entitlements = read("lib/membership-entitlements.js");
const nova = read("lib/nova.js");
const staff = read("lib/staff-roles.js");
const worker = read("worker.js");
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

check("Team membership writes remain claim-approval owner rows only", () => {
  const writes = [...api.matchAll(/(?:INSERT(?: OR IGNORE)? INTO|UPDATE|DELETE FROM) team_members/gi)].map(match => match[0].toUpperCase()).sort();
  assert.deepEqual(writes, ["DELETE FROM TEAM_MEMBERS", "INSERT OR IGNORE INTO TEAM_MEMBERS"].sort());
  assert.match(api, /INSERT OR IGNORE INTO team_members[\s\S]{0,260}role\) VALUES[\s\S]{0,120}'owner'/);
  assert.doesNotMatch(api, /UPDATE team_members SET role/);
});

check("there is no product API that promotes a Team member", () => {
  assert.doesNotMatch(api, /(?:POST|PUT|PATCH)[^\n]{0,120}(?:team_members|group).*role/i);
  assert.doesNotMatch(api, /(?:admin|member)\s*role[^\n]{0,100}(?:team_members|group)/i);
});

check("Team edit authorization stays scoped to the same Team", () => {
  assert.match(api, /team_members[\s\S]{0,180}team_id = \? AND contributor_id = \?/);
  assert.match(api, /role IN \('owner', 'admin'\)/);
});

check("Team membership cannot grant StudioFlow or Nova access", () => {
  for (const [label, source] of [["auth", auth], ["entitlements", entitlements], ["Nova", nova], ["staff", staff], ["Worker", worker]]) {
    assert.doesNotMatch(source, /paranormal_teams|team_members|team_claims/, `${label} reads Teams tables`);
  }
});

check("Groups do not share StudioFlow or Nova media ownership", () => {
  const dispatchStart = api.indexOf("// PARANORMAL TEAMS API");
  const dispatchEnd = api.indexOf('return json({ error: "Not found." }, 404);', dispatchStart);
  const dispatch = dispatchStart >= 0 && dispatchEnd > dispatchStart ? api.slice(dispatchStart, dispatchEnd) : "";
  assert.doesNotMatch(dispatch, /studio-media|studioflow-project-snapshots|studio_notes|nova-document/);
});

check("Groups remain separate from member capability definitions", () => {
  assert.doesNotMatch(entitlements, /team_members|paranormal_teams/);
  assert.doesNotMatch(nova, /team_members|paranormal_teams/);
});

check("owner-only policy is explicit and has no financial or access side effects", () => {
  assert.match(api, /team_members[\s\S]{0,220}role\) VALUES[\s\S]{0,120}'owner'/);
  assert.doesNotMatch(api, /role\) VALUES[\s\S]{0,120}'(?:creator|contributor|studio|nova)'/i);
});

const failed = checks.filter(checkResult => !checkResult.pass);
console.log(`\nTPI Groups owner-only policy: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
