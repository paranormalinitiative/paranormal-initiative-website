#!/usr/bin/env node

// Deploy the certified application Workers before the website front door. The
// caller must already have passed the normal production guard; this helper only
// accepts the exact certified source commit and never applies migrations.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { verifyCertification } from "./release-certification.mjs";

const repoRoot = resolve(new URL("..", import.meta.url).pathname);
const candidateRoot = process.env.TPI_RELEASE_CANDIDATE || join(repoRoot, ".local-dev", "release-candidate");
const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim();
const certification = verifyCertification({ repoRoot, candidateRoot });
if (certification.manifest.source.websiteCommit !== sourceCommit) throw new Error("application deployment source does not match the certified website commit");
const stagingRoot = join(candidateRoot, "application-services");
if (!existsSync(stagingRoot)) throw new Error("application candidates are missing; run the application staging gate first");

const wrangler = process.env.TPI_WRANGLER_BIN || "/opt/homebrew/bin/wrangler";
const workerFor = application => application === "studioflow" ? "tpi-studioflow" : "tpi-nova";
function activeVersion(worker) {
  const deployments = execFileSync(wrangler, ["deployments", "list", "--name", worker], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 8 * 1024 * 1024,
  });
  const versions = [...deployments.matchAll(/Version\(s\):\s+\(100%\)\s+([0-9a-f-]{36})/g)].map(match => match[1]);
  return versions.at(-1) || null;
}
function rollback(application) {
  if (!application.previousVersion) return;
  execFileSync(wrangler, ["rollback", application.previousVersion, "--name", application.worker, "--yes", "--message", `Restore ${application.worker} after coordinated release failure`], { cwd: repoRoot, stdio: "inherit" });
}

const deployed = [];
try {
  for (const application of ["studioflow", "nova"]) {
    const directory = join(stagingRoot, application);
    const config = join(directory, "wrangler.toml");
    const worker = workerFor(application);
    const previousVersion = activeVersion(worker);
    if (!previousVersion) throw new Error(`could not capture the active ${worker} version before deployment`);
    execFileSync(wrangler, ["deploy", "--config", config, "--message", `TPI application service ${application} ${sourceCommit}`], { cwd: repoRoot, stdio: "inherit" });
    const deployedVersion = activeVersion(worker);
    if (!deployedVersion) throw new Error(`could not confirm the active ${worker} version after deployment`);
    deployed.push({ application, worker, config, previousVersion, deployedVersion });
  }
} catch (error) {
  console.error(`Application service deployment failed: ${error instanceof Error ? error.message : error}`);
  for (const application of deployed.reverse()) {
    try {
      console.error(`Rolling back ${application.worker} to ${application.previousVersion}.`);
      rollback(application);
    } catch (rollbackError) {
      console.error(`Rollback failed for ${application.worker}: ${rollbackError instanceof Error ? rollbackError.message : rollbackError}`);
    }
  }
  throw error;
}
mkdirSync(join(repoRoot, ".local-dev"), { recursive: true });
const recordPath = join(repoRoot, ".local-dev", "application-service-deployments.json");
const record = { schemaVersion: 2, sourceCommit, deployedAt: new Date().toISOString(), applications: deployed };
writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
console.log(JSON.stringify({ ok: true, recordPath, applications: deployed }, null, 2));
