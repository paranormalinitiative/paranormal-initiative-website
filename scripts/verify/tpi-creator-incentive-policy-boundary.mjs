#!/usr/bin/env node

// Creator Incentive remains an eligibility and participation feature only.
// Until the owner approves a financial policy, every payout capability is
// explicitly disabled and this suite prevents accidental monetization logic.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const entitlement = read("lib/membership-entitlements.js");
const api = read("functions/api/[[path]].js");
const registry = read("lib/founding-memberships.js");
const admin = read("admin-center-app/src/app.tsx");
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

check("financial policy is unresolved and requires an owner decision", () => {
  assert.match(entitlement, /CREATOR_INCENTIVE_POLICY_STATUS = "UNRESOLVED — OWNER DECISION REQUIRED"/);
  assert.match(entitlement, /CREATOR_INCENTIVE_PAYOUTS_ENABLED = false/);
  assert.match(entitlement, /CREATOR_INCENTIVE_POLICY_REQUIRES_OWNER_DECISION = true/);
});

check("eligibility reports payouts disabled", () => {
  assert.match(entitlement, /payoutsEnabled: CREATOR_INCENTIVE_PAYOUTS_ENABLED/);
  assert.match(entitlement, /policyRequiresOwnerDecision: CREATOR_INCENTIVE_POLICY_REQUIRES_OWNER_DECISION/);
});

check("API exposes eligibility and participation only", () => {
  assert.match(api, /Only eligibility and participation tracking are implemented/);
  assert.doesNotMatch(api, /(?:create|issue|send|queue|approve)[A-Za-z]*Payout/i);
  assert.doesNotMatch(api, /payout(?:Amount|Value|Cents|Percentage|Schedule)\s*:/i);
});

check("participation changes cannot create money or a payout ledger", () => {
  assert.match(registry, /setIncentiveParticipation/);
  assert.doesNotMatch(registry, /payout|payment|amount|percentage|revenue|balance/i);
});

check("Administration Center labels the policy as unresolved", () => {
  assert.match(admin, /Financial incentive policy remains/);
  assert.match(admin, /Only eligibility and participation are tracked here/);
});

const failed = checks.filter(checkResult => !checkResult.pass);
console.log(`\nTPI Creator Incentive policy boundary: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
