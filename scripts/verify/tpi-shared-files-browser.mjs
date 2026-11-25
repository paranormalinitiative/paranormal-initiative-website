#!/usr/bin/env node

// Local-only browser acceptance for the Shared Files repository. It uses the
// disposable Firefox profile and synthetic local member account only.
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Builder, By } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

const root = resolve(import.meta.dirname, "../..");
const base = (process.env.TPI_SHARED_FILES_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const firefoxBinary = process.env.TPI_FIREFOX_BINARY || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox";
const geckodriver = process.env.TPI_GECKODRIVER || "/opt/homebrew/bin/geckodriver";
const credentialsFile = resolve(root, ".local-dev/local-auth-credentials.json");
const credentials = existsSync(credentialsFile) ? JSON.parse(readFileSync(credentialsFile, "utf8")) : null;
const account = credentials?.accounts?.local_member;
if (!/^http:\/\/(127\.0\.0\.1|localhost):8787$/.test(base)) throw new Error("Shared Files browser verification is local-only.");
for (const file of [firefoxBinary, geckodriver, credentialsFile]) if (!existsSync(file)) throw new Error(`Required verification input is unavailable: ${file}`);
if (!account?.username || !account?.password) throw new Error("Synthetic local member credentials are unavailable.");

const checks = [];
const check = (name, passed, detail = "") => { checks.push({ name, passed: Boolean(passed), detail }); console.log(`${passed ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`); };
const sleep = ms => new Promise(resolvePromise => setTimeout(resolvePromise, ms));
let driver;

try {
  const profile = mkdtempSync(join(tmpdir(), "tpi-shared-files-firefox-"));
  const options = new firefox.Options().setBinary(firefoxBinary).addArguments("-profile", profile, "-no-remote", "-new-instance");
  driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(new firefox.ServiceBuilder(geckodriver)).build();
  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 30_000, script: 30_000 });
  await driver.get(`${base}/member-login.html`);
  const login = await driver.executeAsyncScript(`var done=arguments[arguments.length-1], username=arguments[0], password=arguments[1]; fetch('/api/auth/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:username,password:password})}).then(function(r){return r.json().then(function(b){done({status:r.status,user:b.user||null});});}).catch(function(e){done({status:0,error:String(e)});});`, account.username, account.password);
  check("Firefox authenticates the synthetic member", login?.status === 200 && Boolean(login?.user), JSON.stringify({ status: login?.status }));

  await driver.get(`${base}/shared-files.html`);
  const started = Date.now();
  while (Date.now() - started < 20_000) {
    const ready = await driver.executeScript("return Boolean(document.querySelector('[data-shared-files]') && document.querySelector('[data-shared-files-grid]'));" );
    if (ready) break;
    await sleep(200);
  }
  const pageState = await driver.executeScript(`var root=document.querySelector('[data-shared-files]'); var controls=root&&root.querySelectorAll('select'); var status=root&&root.querySelector('[data-shared-files-status]'); return {root:!!root, heading:(root&&root.querySelector('h2')||{}).textContent||'', controls:controls?controls.length:0, status:(status||{}).textContent||''};`);
  check("Shared Files page renders its repository controls", pageState.root && pageState.heading === "Shared Files" && pageState.controls === 2, JSON.stringify(pageState));
  const endpoint = await driver.executeAsyncScript(`var done=arguments[arguments.length-1]; fetch('/api/community/shared-files?limit=1&kind=pdf&sort=oldest',{credentials:'same-origin',cache:'no-store'}).then(function(r){return r.json().then(function(b){done({status:r.status,items:Array.isArray(b.items),total:typeof b.total==='number'});});}).catch(function(e){done({status:0,error:String(e)});});`);
  check("Shared Files endpoint returns authenticated filtered data", endpoint?.status === 200 && endpoint.items && endpoint.total, JSON.stringify(endpoint));

  await driver.get(`${base}/member-home?member=1`);
  const navStarted = Date.now();
  while (Date.now() - navStarted < 20_000) {
    const ready = await driver.executeScript("return Boolean(document.querySelector('.member-sidebar [data-nav=\\\"shared-files\\\"]') && document.querySelector('[data-member-discovery-panel]'));" );
    if (ready) break;
    await sleep(200);
  }
  const navState = await driver.executeScript(`var menu=document.querySelector('[data-member-discovery-panel]'); var shared=menu&&menu.querySelector('a[href="shared-files.html"]'); var side=document.querySelector('.member-sidebar [data-nav="shared-files"]'); return {menu:!!shared, menuHref:shared&&shared.getAttribute('href'), sidebar:!!side, sidebarHref:side&&side.getAttribute('href')};`);
  check("Member Home exposes Shared Files in More and the sidebar", navState.menu && navState.sidebar && navState.menuHref === "shared-files.html" && navState.sidebarHref === "shared-files.html", JSON.stringify(navState));
} catch (error) {
  check("Shared Files browser acceptance completes", false, error instanceof Error ? error.message : String(error));
} finally {
  if (driver) await driver.quit().catch(() => {});
}

const failed = checks.filter(item => !item.passed);
console.log(JSON.stringify({ suite: "TPI-SHARED-FILES", status: failed.length ? "FAIL" : "PASS", browser: "Firefox Developer Edition", environment: base, passed: checks.length - failed.length, total: checks.length, failed }, null, 2));
if (failed.length) process.exit(1);
