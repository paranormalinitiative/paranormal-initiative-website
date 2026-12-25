#!/usr/bin/env node

// Disposable Firefox acceptance for the Member Home community composer.
// It exercises the real hidden file input, preview state, upload loop, post
// creation, feed rendering, and cleanup. Production mode is opt-in and uses
// only the synthetic qa-studioflow account.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Builder, By } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

const root = resolve(import.meta.dirname, "../..");
const production = process.env.TPI_FEED_MEDIA_PRODUCTION === "approved";
const base = (process.env.TPI_FEED_MEDIA_BASE_URL || (production ? "https://paranormalinitiative.com" : "http://127.0.0.1:8787")).replace(/\/$/, "");
const firefoxBinary = process.env.TPI_FIREFOX_BINARY || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox";
const geckodriver = process.env.TPI_GECKODRIVER || "/opt/homebrew/bin/geckodriver";
const credentialsPath = production ? resolve(root, ".local-dev/qa-studioflow-prod.json") : resolve(root, ".local-dev/local-auth-credentials.json");
const rawCredentials = JSON.parse(readFileSync(credentialsPath, "utf8"));
const account = production ? rawCredentials.accounts?.production_qa || rawCredentials : rawCredentials.accounts?.local_member;
if (!account?.username || !account?.password) throw new Error("Approved disposable feed account is unavailable.");
if (production && !/^qa-studioflow-[a-z0-9-]{0,26}$/.test(account.username)) throw new Error("Production feed acceptance requires the synthetic qa-studioflow account.");
if (!production && !/^http:\/\/(127\.0\.0\.1|localhost):8787$/.test(base)) throw new Error("Local feed acceptance must use the official Worker on port 8787.");
for (const file of [firefoxBinary, geckodriver, resolve(root, "standards-poster.png"), resolve(root, "package.json")]) {
  if (!existsSync(file)) throw new Error(`Required browser input is unavailable: ${file}`);
}

const sleep = ms => new Promise(resolvePromise => setTimeout(resolvePromise, ms));
const profile = mkdtempSync(join(tmpdir(), "tpi-community-media-firefox-"));
const options = new firefox.Options().setBinary(firefoxBinary).addArguments("-profile", profile, "-no-remote", "-new-instance", "-headless");
const driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(new firefox.ServiceBuilder(geckodriver)).build();
let postId = "";
try {
  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 30_000, script: 30_000 });
  await driver.manage().window().setRect({ width: 1280, height: 900 });
  await driver.get(`${base}/member-login.html`);
  const login = await driver.executeAsyncScript(`var done=arguments[arguments.length-1], username=arguments[0], password=arguments[1];
    fetch('/api/auth/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:username,password:password})})
      .then(function(response){return response.json().catch(function(){return {};}).then(function(body){done({status:response.status,user:body.user||null,error:body.error||''});});})
      .catch(function(error){done({status:0,error:String(error)});});`, account.username, account.password);
  assert.equal(login.status, 200, JSON.stringify(login));

  await driver.get(`${base}/member-home?member=1`);
  const started = Date.now();
  while (Date.now() - started < 20_000) {
    const ready = await driver.executeScript("var composer=document.querySelector('[data-member-composer]'), body=document.querySelector('[data-composer-body]'); return Boolean(composer && !composer.hidden && body && !body.disabled && body.getClientRects().length && document.querySelector('[data-composer-file-input]') && window.TPIApi?.uploadCommunityMedia);");
    if (ready) break;
    await sleep(200);
  }
  assert.equal(await driver.executeScript("var composer=document.querySelector('[data-member-composer]'), body=document.querySelector('[data-composer-body]'); return Boolean(composer && !composer.hidden && body && !body.disabled && body.getClientRects().length && document.querySelector('[data-composer-file-input]') && window.TPIApi?.uploadCommunityMedia);"), true, "Member Home composer did not initialize visibly");

  const body = await driver.findElement(By.css("[data-composer-body]"));
  await body.sendKeys("Disposable browser media upload regression.");
  const input = await driver.findElement(By.css("[data-composer-file-input]"));
  for (const control of [
    { selector: "[data-media-photo]", accept: "image/*" },
    { selector: "[data-media-video]", accept: "video/*" },
    { selector: "[data-media-file]", accept: ".pdf,.txt,.csv,.json,.rtf,.doc,.docx,.odt,.xls,.xlsx,.zip,application/pdf,text/plain,text/csv,application/json,application/rtf,application/msword,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.oasis.opendocument.text,application/zip,application/octet-stream" }
  ]) {
    await driver.executeScript("var input=document.querySelector('[data-composer-file-input]'); input.dataset.tpiPickerCalls='0'; input.click=function(){ this.dataset.tpiPickerCalls=String(Number(this.dataset.tpiPickerCalls||0)+1); };", control.selector);
    await driver.findElement(By.css(control.selector)).click();
    const pickerState = await driver.executeScript("var input=document.querySelector('[data-composer-file-input]'); return {accept:input.getAttribute('accept'), calls:Number(input.dataset.tpiPickerCalls||0)};");
    assert.equal(pickerState.accept, control.accept, JSON.stringify({ control, pickerState }));
    assert.equal(pickerState.calls, 1, JSON.stringify({ control, pickerState }));
  }
  await driver.executeScript("var input=document.querySelector('[data-composer-file-input]'); delete input.click;");
  await input.sendKeys([resolve(root, "standards-poster.png"), resolve(root, "package.json")].join("\n"));
  await driver.executeScript("document.querySelector('[data-composer-file-input]').dispatchEvent(new Event('change',{bubbles:true}));");
  await sleep(300);
  const previewState = await driver.executeScript("return {previews:document.querySelectorAll('.composer-preview-item').length, disabled:document.querySelector('[data-composer-post]').disabled, status:document.querySelector('[data-composer-status]').textContent.trim()};");
  assert.equal(previewState.previews, 2, JSON.stringify(previewState));
  assert.equal(previewState.disabled, false, JSON.stringify(previewState));

  await driver.findElement(By.css("[data-composer-post]")).click();
  const postStarted = Date.now();
  let postState = null;
  while (Date.now() - postStarted < 30_000) {
    postState = await driver.executeScript("return {status:document.querySelector('[data-composer-status]').textContent.trim(), cards:Array.from(document.querySelectorAll('.feed-card')).map(function(card){return {id:card.getAttribute('data-post-id')||'', title:card.querySelector('.feed-card-post-title')?.textContent.trim()||'', body:card.querySelector('.feed-card-body')?.textContent.trim()||'', images:card.querySelectorAll('.feed-card-attachments img').length, files:card.querySelectorAll('.feed-file-chip').length};})};");
    if (/could not|failed|error/i.test(postState.status)) break;
    if (postState.status === "Posted!" && (postState.cards || []).some(card => card.body === "Disposable browser media upload regression.")) break;
    await sleep(250);
  }
  const created = (postState?.cards || []).find(card => card.body === "Disposable browser media upload regression.");
  assert.equal(postState?.status, "Posted!", JSON.stringify(postState));
  assert.ok(created, JSON.stringify(postState));
  assert.equal(created.images, 1, JSON.stringify(created));
  assert.equal(created.files, 1, JSON.stringify(created));
  postId = created.id;
  assert.ok(postId);
  console.log(JSON.stringify({ status: "PASS", suite: "TPI-COMMUNITY-MEDIA-UPLOAD-BROWSER", base, checks: ["browser selected image and file", "composer rendered both previews", "browser uploaded both attachments", "feed rendered image and file", "disposable post was created"], postId }, null, 2));
} finally {
  if (postId) {
    try { await driver.executeAsyncScript(`var done=arguments[arguments.length-1], id=arguments[0]; fetch('/api/community/posts/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'}).then(function(response){done(response.status);}).catch(function(){done(0);});`, postId); } catch {}
  }
  await driver.quit();
}
