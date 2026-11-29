#!/usr/bin/env node

// Build disposable, application-only Worker packages. This is a staging
// helper, not a deployment command. It writes only to the requested output
// directory and never reads or changes production data.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const repoRoot = resolve(new URL("..", import.meta.url).pathname);
const outIndex = process.argv.indexOf("--out");
const out = outIndex >= 0 ? process.argv[outIndex + 1] : null;
if (!out) throw new Error("stage-application-services.mjs requires --out <directory>");

const destination = resolve(out);
rmSync(destination, { recursive: true, force: true });
mkdirSync(destination, { recursive: true });

function copyFile(source, target) {
  mkdirSync(resolve(target, ".."), { recursive: true });
  cpSync(source, target);
}

function copyDirectoryContents(source, target) {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (entry.name === ".DS_Store") continue;
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    cpSync(from, to, { recursive: entry.isDirectory() });
  }
}

function copyRuntime(target) {
  copyDirectoryContents(join(repoRoot, "lib"), join(target, "lib"));
  copyDirectoryContents(join(repoRoot, "functions"), join(target, "functions"));
}

const studioRoot = join(destination, "studioflow");
mkdirSync(studioRoot, { recursive: true });
copyFile(join(repoRoot, "worker-studioflow.js"), join(studioRoot, "worker-studioflow.js"));
copyRuntime(studioRoot);
copyDirectoryContents(join(repoRoot, "studio"), studioRoot);
copyFile(join(repoRoot, "wrangler.studioflow.toml"), join(studioRoot, "wrangler.toml"));

const novaRoot = join(destination, "nova");
mkdirSync(novaRoot, { recursive: true });
copyFile(join(repoRoot, "worker-nova.js"), join(novaRoot, "worker-nova.js"));
copyRuntime(novaRoot);
copyDirectoryContents(join(repoRoot, "nova"), join(novaRoot, "nova"));
copyDirectoryContents(join(repoRoot, "content-editor-nova"), join(novaRoot, "content-editor-nova"));
for (const file of [
  "paper-editor.html",
  "paper-editor.js",
  "api-client.js",
  "legacy-contributions.js",
  "education-subjects.js",
  "content-editor-nova-convert.js",
]) {
  copyFile(join(repoRoot, file), join(novaRoot, file));
}
copyFile(join(repoRoot, "wrangler.nova.toml"), join(novaRoot, "wrangler.toml"));

const summary = {
  schemaVersion: 1,
  sourceCommit: process.env.TPI_SOURCE_COMMIT || null,
  generatedAt: new Date().toISOString(),
  applications: {
    studioflow: { worker: "tpi-studioflow", directory: "studioflow", entry: "worker-studioflow.js" },
    nova: { worker: "tpi-nova", directory: "nova", entry: "worker-nova.js" },
  },
};
writeFileSync(join(destination, "application-services.json"), `${JSON.stringify(summary, null, 2)}\n`);
for (const name of ["studioflow", "nova"]) {
  const root = join(destination, name);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`application candidate missing: ${name}`);
}
console.log(JSON.stringify({ ok: true, destination, applications: summary.applications }, null, 2));
