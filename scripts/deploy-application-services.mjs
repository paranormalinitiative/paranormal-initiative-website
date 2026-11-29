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
const deployed = [];
for (const application of ["studioflow", "nova"]) {
  const directory = join(stagingRoot, application);
  const config = join(directory, "wrangler.toml");
  execFileSync(wrangler, ["deploy", "--config", config, "--message", `TPI application service ${application} ${sourceCommit}`], { cwd: repoRoot, stdio: "inherit" });
  deployed.push({ application, worker: application === "studioflow" ? "tpi-studioflow" : "tpi-nova", config });
}
mkdirSync(join(repoRoot, ".local-dev"), { recursive: true });
const recordPath = join(repoRoot, ".local-dev", "application-service-deployments.json");
const record = { schemaVersion: 1, sourceCommit, deployedAt: new Date().toISOString(), applications: deployed };
writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
console.log(JSON.stringify({ ok: true, recordPath, applications: deployed }, null, 2));
