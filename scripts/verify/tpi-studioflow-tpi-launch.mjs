#!/usr/bin/env node

// TPI StudioFlow Live Video / Podcast launch and destination-return contract.
// This is intentionally source-level: the production browser suite exercises
// the staged bundle, while this check protects the cross-repository behavior
// that cannot be inferred from the website HTML alone.

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { creatorStudioRoot } from "./creator-studio-source.mjs";

const root = process.cwd();
const sourceRoot = process.env.TPI_STUDIOFLOW_SOURCE || creatorStudioRoot;
const read = path => readFileSync(join(root, path), "utf8");
const app = readFileSync(resolve(sourceRoot, "src/App.tsx"), "utf8");
const api = read("functions/api/[[path]].js");
const destinations = read("lib/social-destinations.js");
const boundaries = read("lib/application-boundaries.js");
const shell = read("member-shell.js");
const live = read("live-video.html");
const podcast = read("podcast.html");

const checks = [
  ["Live Video launch is entitlement-gated", live.includes('href="/studio/?mode=live"') && live.includes('data-studio-only hidden')],
  ["Podcast launch is entitlement-gated", podcast.includes('href="/studio/?mode=podcast"') && podcast.includes('data-studio-only hidden')],
  ["Production member links rewrite to canonical StudioFlow", shell.includes('studioflow: "https://studio.paranormalinitiative.com"') && shell.includes('canonicalApplicationHref("studioflow", href)')],
  ["StudioFlow back controls return to the matching TPI page", app.includes("getTpiBackUrl") && app.includes('"/live-video.html?member=1"') && app.includes('"/podcast.html?member=1"')],
  ["Creator entitlement enables TPI publishing for base-role members", app.includes('setTpiStudioAccess(data.user.creatorStudioAccess === true)') && app.includes('tpiStudioAccess || ["owner", "admin", "contributor"].includes(tpiUserRole ?? "")')],
  ["Destination OAuth return preserves Live/Podcast mode", app.includes("getTpiDestinationsReturnPath(tpiMode)") && app.includes("const modeQuery = mode ?") && app.includes("encodeURIComponent(mode)")],
  ["Canonical StudioFlow destination return uses the root application path", app.includes('window.location.hostname.toLowerCase() === "studio.paranormalinitiative.com"') && app.includes('return `/${modeQuery}#destinations`')],
  ["Destination callback returns to the destinations route", app.includes('window.history.replaceState({}, "", getTpiDestinationsReturnPath(tpiMode))') && app.includes('setRoute("destinations")')],
  ["Server accepts only allow-listed StudioFlow destination returns", destinations.includes('"/studio/?mode=live#destinations"') && destinations.includes('"/?mode=podcast#destinations"') && destinations.includes('"/#destinations"')],
  ["OAuth callback resolves the stored return path safely", api.includes('safeReturnPath(stateRow.return_path)') && api.includes('expired_callback')],
  ["TPI broadcast mutations use the shared Contributor-or-Studio gate", api.includes('path === "/tpi-broadcasts"') && api.includes('requireContributorOrStudio(request, env')],
  ["Canonical StudioFlow owns the shared session and TPI flow API paths", boundaries.includes('"/api/auth"') && boundaries.includes('"/api/social"') && boundaries.includes('"/api/tpi-broadcasts"') && boundaries.includes('"/api/tpi-channels"')],
];

let failed = 0;
for (const [label, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} ${label}`);
  if (!passed) failed += 1;
}
if (failed) process.exit(1);
console.log(`TPI StudioFlow TPI launch verification passed: ${checks.length}/${checks.length} checks.`);
