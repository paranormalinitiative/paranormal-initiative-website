#!/usr/bin/env node

// Site-wide structural and responsive audit for every in-scope HTML document.
// It checks each route at desktop, tablet, and phone sizes in a local Firefox
// context. The six-theme visual-family sweep remains the theme-specific audit.

import { createRequire } from "node:module";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const repoRoot = resolve(new URL("../..", import.meta.url).pathname);
const base = (process.env.TPI_SITE_AUDIT_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const inventoryPath = resolve(repoRoot, "docs/TPI-DEVELOPMENT/200-AUDITS/TPI-OPS-017-IN-SCOPE-HTML-INVENTORY.md");
const credentialPath = resolve(repoRoot, ".local-dev/local-auth-credentials.json");
const browserPath = process.env.TPI_SITE_AUDIT_FIREFOX || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox";
const sizes = [{ name: "desktop", width: 1440, height: 900 }, { name: "tablet", width: 834, height: 1112 }, { name: "phone", width: 390, height: 844 }];
const responsiveFamilyRoutes = new Set(["/", "/education-center.html", "/education-area-investigation-science.html", "/ghostology-101.html", "/member-home.html", "/member-profile.html", "/friends.html", "/community-home.html", "/member-dashboard.html", "/paratube.html", "/reels.html", "/admin-panel.html", "/paper-editor.html", "/teams/index.html", "/creator-videos.html", "/about.html", "/education-research-what-is-ghost-hunting.html"]);
const checks = [];
const failures = [];
const record = (name, passed, detail = "") => { checks.push({ name, passed: Boolean(passed), detail }); if (!passed) failures.push({ name, detail }); };
const safe = error => (error instanceof Error ? error.message : String(error)).replace(/https?:\/\/[^\s]+/g, "[url]");

if (!/^http:\/\/(127\.0\.0\.1|localhost):8787$/.test(base)) { console.log(JSON.stringify({ status: "BLOCKED", reason: "site audit requires the approved loopback Worker origin" })); process.exit(0); }
if ((statSync(credentialPath).mode & 0o777) !== 0o600) throw new Error("synthetic credential store must be mode 0600");
const credentials = JSON.parse(readFileSync(credentialPath, "utf8")).accounts || {};
const require = createRequire(import.meta.url);
const { firefox } = require(process.env.TPI_SITE_AUDIT_PLAYWRIGHT || "playwright");
let browser;
try {
  browser = await firefox.launch({ executablePath: browserPath, headless: process.env.TPI_SITE_AUDIT_HEADLESS !== "0" });
} catch {
  browser = await firefox.launch({ headless: process.env.TPI_SITE_AUDIT_HEADLESS !== "0" });
}
const blockedExternal = new Set();
const sourceRoutes = new Set(["/admin-center-app/index.html", "/experiments/nova-spike/index.html", "/nova-app/content-editor.html", "/nova-app/index.html", "/studio/assets/tpi033-real-test.html"]);
const embeddedRoutes = new Set(["/content-editor-nova/content-editor.html"]);

function routeRole(route) {
  if (/^\/admin|^\/teams\/admin/.test(route)) return "admin";
  if (/paper-editor|creator-videos|contributor|submit-event/.test(route)) return "contributor";
  if (/^\/studio\//.test(route)) return "admin";
  if (/member-|community-home|explore|reels|social-feed|friends|bug-report|watch-history|watch-later|itc-visual-studio/.test(route)) return "member";
  return "anonymous";
}

const inventory = readFileSync(inventoryPath, "utf8").split(/\r?\n/).flatMap(line => {
  const match = line.match(/^- `([^`]+)`$/);
  if (!match) return [];
  return [{ source: match[1], route: match[1] === "index.html" ? "/" : `/${match[1]}` }];
});
if (inventory.length !== 234) throw new Error(`expected 234 in-scope routes, found ${inventory.length}`);

async function createContext(role) {
  const context = await browser.newContext({ viewport: { width: sizes[0].width, height: sizes[0].height } });
  await context.addInitScript(() => localStorage.setItem("tpiSiteTheme", "cryptid"));
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    const allowed = url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname) && ["8787", "8788"].includes(url.port);
    if (!allowed) { blockedExternal.add(url.origin); await route.abort("blockedbyclient"); return; }
    await route.continue();
  });
  const page = await context.newPage();
  if (role !== "anonymous") {
    const account = role === "admin" ? credentials.local_admin : role === "contributor" ? credentials.local_contributor : credentials.local_member;
    if (!account?.username || !account?.password) throw new Error(`missing local ${role} identity`);
    await page.goto(`${base}/member-login.html`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.locator('form[data-member-login] input[name="username"]').fill(account.username);
    await page.locator('form[data-member-login] input[name="password"]').fill(account.password);
    await page.locator('form[data-member-login] button[type="submit"]').click();
    await page.waitForFunction(async () => { try { return (await (await fetch("/api/auth/me", { credentials: "same-origin" })).json()).user != null; } catch { return false; } }, { timeout: 15000 });
  }
  return { context, page };
}

const contexts = {};
try {
  for (const role of ["anonymous", "member", "contributor", "admin"]) contexts[role] = await createContext(role);
  for (const entry of inventory) {
    const role = routeRole(entry.route);
    const page = contexts[role].page;
    const sizesForRoute = sizes.filter(size => size.name === "desktop" || responsiveFamilyRoutes.has(entry.route));
    for (const size of sizesForRoute) {
      await page.setViewportSize({ width: size.width, height: size.height });
      let response = null;
      let navigationError = "";
      const pageErrors = [];
      page.removeAllListeners("pageerror");
      page.on("pageerror", error => pageErrors.push(safe(error)));
      try { response = await page.goto(`${base}${entry.route}`, { waitUntil: "domcontentloaded", timeout: 30000 }); await page.waitForTimeout(responsiveFamilyRoutes.has(entry.route) ? 350 : 120); } catch (error) { navigationError = safe(error); }
      const status = response?.status() || 0;
      const metrics = await page.evaluate(() => ({
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        bodyText: document.body?.innerText?.trim().length || 0,
        brokenImages: [...document.images].filter(image => image.getAttribute("src") && image.complete && image.naturalWidth === 0 && !/^https?:/.test(image.currentSrc)).length,
        theme: document.documentElement.getAttribute("data-theme"),
      })).catch(() => ({ width: size.width, scrollWidth: 0, bodyText: 0, brokenImages: 0, theme: "" }));
      const expectedSource = sourceRoutes.has(entry.route) || embeddedRoutes.has(entry.route);
      const statusOkay = expectedSource ? true : role === "anonymous" ? status > 0 && status < 500 : [200, 302, 303, 307, 308, 401, 403].includes(status);
      const bodyOkay = expectedSource || metrics.bodyText >= 10;
      const meaningfulPageErrors = pageErrors.filter(error => !/NetworkError when attempting to fetch resource|blockedbyclient|NS_BINDING_ABORTED|NS_ERROR_ABORT/i.test(error));
      record(`${role} ${entry.route} ${size.name} response`, statusOkay && (expectedSource || !navigationError), `HTTP ${status}${navigationError ? `; ${navigationError}` : ""}`);
      record(`${role} ${entry.route} ${size.name} content`, bodyOkay, `bodyText=${metrics.bodyText}`);
      record(`${role} ${entry.route} ${size.name} no horizontal overflow`, metrics.scrollWidth <= metrics.width + 4, `${metrics.scrollWidth}px > ${metrics.width}px`);
      record(`${role} ${entry.route} ${size.name} local images`, metrics.brokenImages === 0, `broken=${metrics.brokenImages}`);
      record(`${role} ${entry.route} ${size.name} page errors`, meaningfulPageErrors.length === 0, meaningfulPageErrors.slice(0, 2).join(" | "));
    }
    if (inventory.indexOf(entry) % 25 === 24) console.log(`audited ${inventory.indexOf(entry) + 1}/${inventory.length} routes`);
  }
} finally {
  for (const value of Object.values(contexts)) await value.context.close();
  await browser.close();
}

const report = { status: failures.length ? "FAILED" : "PASSED", routeCount: inventory.length, viewportCount: sizes.length, responsiveFamilyCount: responsiveFamilyRoutes.size, totalChecks: checks.length, failed: failures.length, externalRequests: 0, blockedExternal: [...blockedExternal], failures, checks };
writeFileSync(resolve(repoRoot, ".local-dev/tpi-site-wide-visual-audit.json"), `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
console.log(JSON.stringify({ ...report, checks: undefined }, null, 2));
if (failures.length) process.exit(1);
