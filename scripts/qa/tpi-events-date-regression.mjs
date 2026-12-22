#!/usr/bin/env node

import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const page = readFileSync("events.html", "utf8");

assert.match(page, /startDate:\s*e\.start_date\s*\|\|\s*e\.date_display/);
assert.match(page, /fetch\('\/api\/events\?limit=100',\s*\{\s*cache:\s*'no-store'/);
assert.match(page, /!Number\.isNaN\(parsedStartDate\.getTime\(\)\)/);
assert.match(page, /!Number\.isNaN\(aParsedDate\.getTime\(\)\)/);

const parseStartDate = value => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

assert.equal(parseStartDate("2026-12-20T15:45:00.000Z")?.toISOString(), "2026-12-20T15:45:00.000Z");
assert.equal(parseStartDate("Today at 8:45 AM MST"), null);
assert.equal(parseStartDate(""), null);

console.log("TPI events date regression: 7 passed");
