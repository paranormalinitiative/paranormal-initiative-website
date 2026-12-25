#!/usr/bin/env node
// TPI-STUDIOFLOW: account-backed Intro/Outro media hydration.
// This deliberately uses a disposable local account, Studio, Firefox profile,
// and media records. It proves that browser-local clip bytes are promoted to
// workspace media on first open and remain playable after a hard refresh.
import { existsSync, mkdtempSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Builder, By } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

const repoRoot = resolve(import.meta.dirname, "../..");
const base = (process.env.TPI_INTRO_OUTRO_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const credentialsFile = process.env.TPI_FIREFOX_CREDENTIALS_FILE || resolve(repoRoot, ".local-dev/local-auth-credentials.json");
const videoFile = process.env.TPI_INTRO_OUTRO_VIDEO || "/private/tmp/tpi-022-video.mp4";
const firefoxBinary = process.env.TPI_FIREFOX_BINARY || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox";
const geckodriver = process.env.TPI_GECKODRIVER || "/opt/homebrew/bin/geckodriver";
const credentials = JSON.parse(readFileSync(credentialsFile, "utf8"));
const account = credentials.accounts?.test_admin;
const evidenceRoot = mkdtempSync(join(tmpdir(), "tpi-intro-outro-"));
const profile = join(evidenceRoot, "profile");
mkdirSync(profile, { recursive: true });
const runId = Date.now().toString(36);
const checks = [];
const check = (name, passed, detail = "") => checks.push({ name, passed: Boolean(passed), detail: passed ? "" : String(detail || "") });
const sleep = ms => new Promise(resolvePromise => setTimeout(resolvePromise, ms));
const safe = error => error instanceof Error ? error.message : String(error);
let driver;
let workspaceId = "";
let cookie = "";

for (const file of [credentialsFile, videoFile, firefoxBinary, geckodriver]) {
  if (!existsSync(file)) {
    console.log(JSON.stringify({ suite: "TPI-STUDIOFLOW-INTRO-OUTRO-PERSISTENCE", status: "BLOCKED", reason: `Required verification input is unavailable: ${file}` }));
    process.exit(1);
  }
}

async function js(script, ...args) { return driver.executeScript(script, ...args); }
async function asyncJs(script, ...args) { return driver.executeAsyncScript(script, ...args); }
async function waitFor(description, predicate, timeout = 30_000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try { const value = await predicate(); if (value) return value; } catch {}
    await sleep(200);
  }
  throw new Error(`${description} timed out`);
}
async function request(path, options = {}) {
  return asyncJs("var done=arguments[arguments.length-1],path=arguments[0],options=arguments[1]||{};fetch(path,Object.assign({credentials:'same-origin'},options,{headers:Object.assign({'content-type':'application/json'},options.headers||{})})).then(function(r){return r.text().then(function(text){var body=null;try{body=text?JSON.parse(text):null}catch(e){body=text}done({status:r.status,body:body})})}).catch(function(error){done({status:0,error:String(error)})});", path, options);
}
async function seedBlob(key, base64) {
  return js(`
    var key=arguments[0], encoded=arguments[1], binary=atob(encoded), bytes=new Uint8Array(binary.length);
    for(var i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
    return new Promise(function(resolve,reject){
      var open=indexedDB.open('studioflow-recordings',3);
      open.onupgradeneeded=function(){if(!open.result.objectStoreNames.contains('recordingBlobs'))open.result.createObjectStore('recordingBlobs');};
      open.onerror=function(){reject(open.error)};
      open.onsuccess=function(){var db=open.result,tx=db.transaction('recordingBlobs','readwrite');tx.objectStore('recordingBlobs').put(new Blob([bytes],{type:'video/mp4'}),key);tx.oncomplete=function(){db.close();resolve(true)};tx.onerror=function(){db.close();reject(tx.error)}};
    });
  `, key, base64);
}
async function workspaceState(id, title) {
  return {
    broadcast: { id, title, description: "Disposable Intro/Outro persistence test", status: "draft", visibility: "private" },
    settings: { programOrientation: "landscape", recordingDestination: "browser", keepLocalBackup: true, saveAutomatically: false },
    recording: { localLibraryCount: 0, incompleteSessionCount: 0, storageMode: "browser" },
    configuration: {
      activeSceneId: "scene-1",
      studioScenes: [
        { id: "intro", kind: "intro", title: "Intro Video", layout: "Speaker view" },
        { id: "scene-1", kind: "demo", title: "Scene 1", layout: "Speaker view" },
        { id: "outro", kind: "outro", title: "Outro Video", layout: "Speaker view" }
      ],
      scenePanelItems: [
        { id: "intro", kind: "intro", title: "Intro Video", sceneId: "intro", opening: true },
        { id: "scene:scene-1", kind: "scene", title: "Scene 1", sceneId: "scene-1" },
        { id: "outro", kind: "outro", title: "Outro Video", sceneId: "outro", closing: true }
      ],
      videoClips: {
        intro: { id: "intro-clip", blobKey: "tpi-intro-" + runId, fileName: "intro.mp4", mediaType: "video/mp4", size: 4096, title: "Intro" },
        outro: { id: "outro-clip", blobKey: "tpi-outro-" + runId, fileName: "outro.mp4", mediaType: "video/mp4", size: 4096, title: "Outro" }
      },
      videoClipSlots: []
    }
  };
}

try {
  const options = new firefox.Options().setBinary(firefoxBinary).setProfile(profile).addArguments("-headless", "-no-remote", "-new-instance");
  driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(new firefox.ServiceBuilder(geckodriver)).build();
  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 30_000, script: 60_000 });
  await driver.manage().window().setRect({ width: 1280, height: 1200 });
  await driver.get(`${base}/member-login.html`);
  const login = await asyncJs("var done=arguments[arguments.length-1],account=arguments[0];fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(account)}).then(function(r){done(r.status)}).catch(function(){done(0)});", account);
  check("disposable account login succeeds", login === 200, login);
  if (login !== 200) throw new Error(`login returned HTTP ${login}`);
  const me = await request("/api/auth/me");
  check("authenticated session is active", me.status === 200 && Boolean(me.body?.user), JSON.stringify(me));
  const videoBase64 = readFileSync(videoFile).toString("base64");
  await driver.get(`${base}/robots.txt`);
  await seedBlob("tpi-intro-" + runId, videoBase64);
  await seedBlob("tpi-outro-" + runId, videoBase64);
  const id = `tpi-intro-outro-${runId}`;
  const title = `TPI Intro Outro ${runId}`;
  const created = await request("/api/studio/workspaces", { method: "POST", body: JSON.stringify({ title, localBroadcastId: id, state: await workspaceState(id, title) }) });
  check("disposable Studio is created", created.status === 201 && Boolean(created.body?.workspace?.id), JSON.stringify(created));
  workspaceId = created.body?.workspace?.id || "";
  if (!workspaceId) throw new Error("workspace was not created");
  await js("localStorage.clear();localStorage.setItem('studioflow.tpiActiveStudioId.v1',arguments[0]);localStorage.setItem('studioflow.route',JSON.stringify('studio'));", workspaceId);
  await driver.get(`${base}/studio/`);
  const enterStudio = await waitFor("Studio home card", async () => {
    const buttons = await driver.findElements(By.xpath("//button[normalize-space()='Enter Studio']"));
    return buttons[0] || null;
  });
  await enterStudio.click();
  try {
    await waitFor("StudioFlow media panels", async () => Boolean(await driver.findElements(By.css("[data-tpi-video-organization]")).then(items => items.length)));
  } catch (error) {
    const diagnostic = await js("return {url:location.href,ready:document.readyState,root:document.querySelector('#root')?.innerText?.slice(0,1200)||'',body:document.body?.innerText?.slice(0,1600)||'',scripts:Array.from(document.scripts).map(function(node){return node.src}).filter(Boolean)};");
    throw new Error(`${error.message}; diagnostic=${JSON.stringify(diagnostic)}`);
  }
  await waitFor("Intro/Outro account media migration", async () => {
    const state = await request(`/api/studio/workspaces/${encodeURIComponent(workspaceId)}`);
    const clips = state.body?.workspace?.state?.configuration?.videoClips || {};
    return Boolean(clips.intro?.serverAssetId && clips.intro?.serverUrl && clips.outro?.serverAssetId && clips.outro?.serverUrl);
  }, 45_000);
  const migrated = await request(`/api/studio/workspaces/${encodeURIComponent(workspaceId)}`);
  const clips = migrated.body?.workspace?.state?.configuration?.videoClips || {};
  check("Intro media is promoted to account storage", Boolean(clips.intro?.serverAssetId && clips.intro?.serverUrl), JSON.stringify(clips.intro));
  check("Outro media is promoted to account storage", Boolean(clips.outro?.serverAssetId && clips.outro?.serverUrl), JSON.stringify(clips.outro));
  const localClips = await js("var raw=localStorage.getItem('studioflow.videoClips');try{return raw?JSON.parse(raw):null}catch(e){return null}");
  check("browser configuration receives server-backed Intro/Outro URLs", Boolean(localClips?.intro?.serverUrl && localClips?.outro?.serverUrl), JSON.stringify(localClips));
  await js("document.querySelector('[data-tpi-scene-panel-item=\"intro\"] .scene-panel-item-button')?.click();");
  try {
    await waitFor("Intro stage video after migration", async () => Boolean(await driver.findElements(By.css(".program-stage video.stage-video")).then(items => items.length)), 20_000);
  } catch (error) {
    const diagnostic = await js("return {body:document.body?.innerText?.slice(-1400)||'',scene:document.querySelector('[data-tpi-scene-panel-item=\"intro\"]')?.outerHTML?.slice(0,900)||'',videos:Array.from(document.querySelectorAll('video')).map(function(node){return {className:node.className,src:node.src,readyState:node.readyState}})};");
    throw new Error(`${error.message}; stage=${JSON.stringify(diagnostic)}`);
  }
  const stage = await js("var node=document.querySelector('.program-stage video.stage-video');return node?{src:node.src,readyState:node.readyState,networkState:node.networkState}:null;");
  check("Intro stage receives the account media URL", Boolean(stage?.src && stage.src.includes(`/api/studio/workspaces/${workspaceId}/media/`)), JSON.stringify(stage));
  const mediaProbe = stage?.src ? await asyncJs("var done=arguments[arguments.length-1];fetch(arguments[0],{credentials:'same-origin'}).then(function(r){done(r.status)}).catch(function(){done(0)});", stage.src) : 0;
  check("Intro account media URL returns playable bytes", mediaProbe === 200, mediaProbe);
  await driver.navigate().refresh();
  await waitFor("Intro/Outro assignments after hard refresh", async () => {
    const refreshed = await js("var raw=localStorage.getItem('studioflow.videoClips');try{return raw?JSON.parse(raw):null}catch(e){return null}");
    return Boolean(refreshed?.intro?.serverUrl && refreshed?.outro?.serverUrl);
  }, 45_000);
  const afterRefresh = await js("var raw=localStorage.getItem('studioflow.videoClips');try{return raw?JSON.parse(raw):null}catch(e){return null}");
  check("hard refresh preserves Intro and Outro assignments", Boolean(afterRefresh?.intro?.serverUrl && afterRefresh?.outro?.serverUrl), JSON.stringify(afterRefresh));
} catch (error) {
  check("suite completed without a fatal error", false, safe(error));
} finally {
  if (workspaceId) {
    try {
      const current = await request(`/api/studio/workspaces/${encodeURIComponent(workspaceId)}`);
      if (current.body?.workspace?.version) await request(`/api/studio/workspaces/${encodeURIComponent(workspaceId)}/archive`, { method: "POST", body: JSON.stringify({ expectedVersion: current.body.workspace.version }) });
    } catch {}
  }
  if (driver) await driver.quit().catch(() => {});
}

const passed = checks.filter(item => item.passed).length;
console.log(JSON.stringify({ suite: "TPI-STUDIOFLOW-INTRO-OUTRO-PERSISTENCE", status: passed === checks.length ? "PASS" : "FAIL", passed, total: checks.length, evidenceRoot }, null, 2));
for (const result of checks) console.log(`${result.passed ? "PASS" : "FAIL"}: ${result.name}${result.detail ? ` — ${result.detail}` : ""}`);
process.exitCode = passed === checks.length ? 0 : 1;
