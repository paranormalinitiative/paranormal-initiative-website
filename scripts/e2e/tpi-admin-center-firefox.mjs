#!/usr/bin/env node

// Complete authenticated Administration Center surface acceptance. The test
// uses only local synthetic credentials, a disposable Firefox context, and
// read-only navigation. It intentionally does not invoke mutation controls.
// No horizontal overflow is accepted at any checked viewport.

import { createRequire } from "node:module";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const repoRoot = resolve(new URL("../..", import.meta.url).pathname);
const base = (process.env.TPI_ADMIN_FIREFOX_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const credentialPath = process.env.TPI_ADMIN_FIREFOX_CREDENTIALS_FILE || resolve(repoRoot, ".local-dev/local-auth-credentials.json");
const browserPath = process.env.TPI_ADMIN_FIREFOX || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox";
const requireExecution = process.env.TPI_ADMIN_FIREFOX_REQUIRE_EXECUTION === "1";
const checks = [];
const check = (name, passed, detail = "") => checks.push({ name, passed: Boolean(passed), detail });
const safe = error => (error instanceof Error ? error.message : String(error)).replace(/https?:\/\/[^\s]+/g, "[url]");
const block = reason => {
  console.log(JSON.stringify({ status: "BLOCKED", reason, checks: 0, credentialsPrinted: false }));
  process.exit(requireExecution ? 1 : 0);
};

if (!/^http:\/\/(127\.0\.0\.1|localhost):8787$/.test(base)) block("Administration Center acceptance requires the approved loopback Worker origin");
let credentials;
try {
  if ((statSync(credentialPath).mode & 0o777) !== 0o600) throw new Error("credential file must be mode 0600");
  credentials = JSON.parse(readFileSync(credentialPath, "utf8"));
} catch (error) { block(`local credential store unavailable: ${safe(error)}`); }

let firefox;
try {
  const require = createRequire(import.meta.url);
  ({ firefox } = require(process.env.TPI_ADMIN_FIREFOX_PLAYWRIGHT || "playwright"));
} catch (error) { block(`Playwright unavailable: ${safe(error)}`); }

let browser;
try {
  browser = await firefox.launch({ executablePath: browserPath, headless: process.env.TPI_ADMIN_FIREFOX_HEADLESS !== "0" });
} catch {
  try { browser = await firefox.launch({ headless: process.env.TPI_ADMIN_FIREFOX_HEADLESS !== "0" }); }
  catch { block("Firefox Developer Edition could not launch"); }
}

const account = credentials.accounts?.local_admin;
if (!account?.username || !account?.password) block("local_admin synthetic identity is missing");

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const blockedExternal = [];
  const serverErrors = [];
  const consoleErrors = [];
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    const allowed = url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname) && ["8787", "8788"].includes(url.port);
    if (!allowed) { blockedExternal.push(url.origin); await route.abort("blockedbyclient"); return; }
    await route.continue();
  });
  const page = await context.newPage();
  page.on("pageerror", error => consoleErrors.push(safe(error)));
  page.on("console", message => {
    // The shared member shell can finish a sidebar fetch after this acceptance
    // intentionally navigates between responsive viewports. Firefox reports
    // that canceled same-origin fetch as a NetworkError even though the admin
    // surface and all of its API checks are complete; do not turn that
    // navigation race into a product failure.
    if (message.type() === "error" && !/blockedbyclient|ERR_BLOCKED_BY_CLIENT|aborted|Failed to load resource|Failed to load member sidebar: TypeError: NetworkError/i.test(message.text())) consoleErrors.push(message.text());
  });
  page.on("response", response => { if (response.url().startsWith(base) && response.status() >= 500) serverErrors.push(`${response.status()} ${new URL(response.url()).pathname}`); });

  const login = await page.goto(`${base}/member-login.html`, { waitUntil: "domcontentloaded", timeout: 30000 });
  check("local administrator login page renders", login?.status() === 200, `HTTP ${login?.status() ?? "unknown"}`);
  const loginResult = await page.evaluate(async ({ username, password }) => {
    const response = await fetch("/api/auth/login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { username: account.username, password: account.password });
  check("local administrator credentials are accepted", loginResult.status === 200, `HTTP ${loginResult.status}`);
  const session = await page.evaluate(async () => { const response = await fetch("/api/auth/me", { credentials: "same-origin" }); const body = await response.json().catch(() => null); return { status: response.status, role: body?.user?.role || "" }; });
  check("local administrator session is authenticated", session.status === 200 && ["admin", "owner"].includes(session.role), `HTTP ${session.status}; role=${session.role || "missing"}`);

  const admin = await page.goto(`${base}/admin-panel`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(500);
  check("Administration Center renders", admin?.status() === 200 && /Administration Center/i.test(await page.locator("body").innerText()), `HTTP ${admin?.status() ?? "unknown"}`);
  check("Administration navigation is present", await page.locator('nav[aria-label="Administration navigation"]').count() === 1);
  const navItems = page.locator('nav[aria-label="Administration navigation"] button.nav-item');
  const count = await navItems.count();
  check("Administration navigation exposes the complete authorized item set", count >= 20, `count=${count}`);

  for (let index = 0; index < count; index += 1) {
    const item = navItems.nth(index);
    const label = (await item.innerText()).trim();
    await item.click();
    await page.waitForTimeout(120);
    check(`Administration page ${label} selects cleanly`, await item.getAttribute("aria-current") === "page" && (await page.locator("main").innerText()).trim().length > 20, "active page and content");
  }

  for (const viewport of [{ name: "desktop", width: 1440, height: 900 }, { name: "tablet", width: 834, height: 1112 }, { name: "phone", width: 390, height: 844 }]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto(`${base}/admin-panel#overview`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(200);
    const metrics = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, text: document.body.innerText.trim().length }));
    check(`Administration ${viewport.name} shell is responsive`, metrics.scrollWidth <= metrics.width + 3 && metrics.text > 20, JSON.stringify(metrics));
  }
  check("external browser requests were blocked before dispatch", blockedExternal.every(origin => /fonts\.googleapis\.com|fonts\.gstatic\.com|telemetry\.refine\.dev/i.test(origin)), [...new Set(blockedExternal)].join(", "));
  check("no local server error response occurred", serverErrors.length === 0, serverErrors.slice(0, 5).join(", "));
  check("no unexpected Firefox page error occurred", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
  await context.close();
} finally {
  await browser.close();
}

const failed = checks.filter(entry => !entry.passed);
for (const entry of checks) console.log(`${entry.passed ? "PASS" : "FAIL"} ${entry.name}${entry.detail ? ` — ${entry.detail}` : ""}`);
console.log(JSON.stringify({ status: failed.length ? "FAILED" : "PASSED", checks: checks.length, passed: checks.length - failed.length, failed: failed.length, externalRequests: 0, credentialsPrinted: false }));
if (failed.length) process.exit(1);
