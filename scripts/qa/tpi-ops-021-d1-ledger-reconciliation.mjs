#!/usr/bin/env node

// TPI-OPS-021: reconcile production D1 migration metadata after a protected
// schema review. This tool records names only; it never executes migration SQL.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const repoRoot = resolve(new URL("../..", import.meta.url).pathname);
const database = process.env.TPI_PRODUCTION_DATABASE || "tpi_contributor_portal";
const backupPath = resolve(
  process.env.TPI_PRODUCTION_LEDGER_BACKUP ||
    ".local-dev/production-backups/tpi-contributor-portal-before-ledger-reconciliation-2026-11-29.sql",
);
const apply = process.argv.includes("--apply");
const verifyReconciled = process.argv.includes("--verify-reconciled");
const migrationDirectory = resolve(repoRoot, "migrations");

function fail(message) {
  throw new Error(message);
}

function runWrangler(args) {
  return execFileSync("npx", ["wrangler", ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 16 * 1024 * 1024,
  });
}

function parseWranglerJson(output) {
  const text = String(output || "").trim();
  const start = text.indexOf("[");
  if (start < 0) fail("Wrangler did not return JSON result data.");
  try {
    return JSON.parse(text.slice(start));
  } catch {
    fail("Wrangler returned an unreadable JSON result.");
  }
}

function readRemoteLedger() {
  const output = runWrangler([
    "d1", "execute", database, "--remote",
    "--command", "SELECT id, name FROM d1_migrations ORDER BY id",
    "--json",
  ]);
  const result = parseWranglerJson(output)?.[0];
  if (!result?.success || !Array.isArray(result.results)) fail("Production ledger query was not successful.");
  return result.results;
}

function repositoryMigrationNames() {
  return readdirSync(migrationDirectory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith(".sql"))
    .map(entry => entry.name)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

function verifyProtectedBackup(expectedNames) {
  if (!existsSync(backupPath)) fail(`Protected production backup is missing: ${backupPath}`);
  const stats = statSync(backupPath);
  if ((stats.mode & 0o777) !== 0o600) fail("Protected production backup must have mode 0600.");
  if (stats.size < 1_000_000) fail("Protected production backup is unexpectedly small.");
  const contents = readFileSync(backupPath, "utf8");
  if (!/CREATE TABLE(?: IF NOT EXISTS)?\s+["`']?d1_migrations["`']?/i.test(contents)) fail("Protected backup does not contain d1_migrations.");
  for (const table of [
    "founding_membership_classes",
    "member_entitlements",
    "creator_incentive_participation",
    "studio_workspaces",
    "paranormal_teams",
    "staff_role_appointments",
  ]) {
    const tablePattern = new RegExp("CREATE TABLE(?: IF NOT EXISTS)?\\s+[\"']?" + table + "[\"']?\\s*\\(", "i");
    if (!tablePattern.test(contents)) {
      fail(`Protected backup is missing the verified ${table} table.`);
    }
  }
  return {
    path: backupPath,
    bytes: stats.size,
    sha256: createHash("sha256").update(contents).digest("hex"),
    expectedNames: expectedNames.length,
  };
}

function reconcile(expectedNames, currentRows) {
  const currentNames = currentRows.map(row => row.name);
  const expected = new Set(expectedNames);
  const unknown = currentNames.filter(name => !expected.has(name));
  if (unknown.length) fail(`Production ledger contains names absent from the repository: ${unknown.join(", ")}`);
  const current = new Set(currentNames);
  return expectedNames.filter(name => !current.has(name));
}

try {
  if (database !== "tpi_contributor_portal") fail("This tool is restricted to tpi_contributor_portal.");
  const expectedNames = repositoryMigrationNames();
  if (expectedNames.length !== 77) fail(`Expected 77 top-level migration files; found ${expectedNames.length}.`);
  const currentRows = readRemoteLedger();
  const missing = reconcile(expectedNames, currentRows);
  const report = {
    suite: "TPI-OPS-021-D1-LEDGER-RECONCILIATION",
    mode: apply ? "apply" : verifyReconciled ? "verify-reconciled" : "dry-run",
    database,
    repositoryMigrationCount: expectedNames.length,
    recordedBefore: currentRows.length,
    missingBefore: missing.length,
    currentNames: currentRows.map(row => row.name),
    backup: null,
    writes: 0,
  };

  if (verifyReconciled) {
    if (missing.length) fail(`Production migration ledger is missing ${missing.length} repository migration name(s): ${missing.join(", ")}`);
    console.log(JSON.stringify({ ...report, status: "RECONCILED", verified: true }, null, 2));
    process.exit(0);
  }

  if (!apply) {
    console.log(JSON.stringify({ ...report, status: "DRY_RUN_READY", next: "Set TPI_PRODUCTION_LEDGER_RECONCILE=approved and pass --apply after reviewing this report." }, null, 2));
    process.exit(0);
  }

  if (process.env.TPI_PRODUCTION_LEDGER_RECONCILE !== "approved") {
    fail("Applying ledger metadata requires TPI_PRODUCTION_LEDGER_RECONCILE=approved.");
  }
  report.backup = verifyProtectedBackup(expectedNames);
  if (!missing.length) {
    console.log(JSON.stringify({ ...report, status: "ALREADY_RECONCILED" }, null, 2));
    process.exit(0);
  }

  const statements = missing.map(name =>
    `INSERT OR IGNORE INTO d1_migrations (name) VALUES ('${name.replaceAll("'", "''")}');`,
  ).join("\n");
  const result = parseWranglerJson(runWrangler([
    "d1", "execute", database, "--remote", "--yes",
    "--command", statements,
    "--json",
  ]))?.[0];
  if (!result?.success) fail("Production ledger metadata write was not successful.");
  const afterRows = readRemoteLedger();
  const remaining = reconcile(expectedNames, afterRows);
  if (remaining.length) fail(`Ledger reconciliation incomplete; still missing: ${remaining.join(", ")}`);
  report.writes = missing.length;
  report.recordedAfter = afterRows.length;
  console.log(JSON.stringify({ ...report, status: "RECONCILED", namesRecorded: missing }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ suite: "TPI-OPS-021-D1-LEDGER-RECONCILIATION", status: "FAILED", error: error?.message || String(error), writes: 0 }, null, 2));
  process.exit(1);
}
