#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = readFileSync(resolve(import.meta.dirname, "../src/App.tsx"), "utf8");

assert.doesNotMatch(source, /setInterval\(\(\) => \{\s*void poll\(\);\s*\}, 900\)/);
assert.doesNotMatch(source, /setInterval\(updateGuests, 2000\)/);
assert.match(source, /document\.visibilityState === "hidden" \? 30_000 : 2_000/);
assert.match(source, /document\.visibilityState === "hidden" \? 60_000 : 10_000/);
assert.match(source, /document\.addEventListener\("visibilitychange", handleVisibility\)/);
assert.match(source, /await poll\(\);\s*schedule\(\);/);
assert.match(source, /await updateGuests\(\);\s*scheduleRoomState\(\);/);

console.log(JSON.stringify({
  status: "PASSED",
  checks: [
    "production signal polling is visibility-aware and non-overlapping",
    "room guest and status polling is visibility-aware and non-overlapping",
    "legacy 900 ms and 2 second fixed intervals are absent"
  ]
}, null, 2));
