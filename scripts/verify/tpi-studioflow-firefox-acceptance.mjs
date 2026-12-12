#!/usr/bin/env node
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Builder, By, until } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

const repoRoot = resolve(import.meta.dirname, "../..");
const base = (process.env.TPI_FIREFOX_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const firefoxBinary = process.env.TPI_FIREFOX_BINARY || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox";
const geckodriver = process.env.TPI_GECKODRIVER || "/opt/homebrew/bin/geckodriver";
const videoFile = process.env.TPI_FIREFOX_VIDEO_FILE || "/private/tmp/tpi-022-video.mp4";
const soundFile = process.env.TPI_FIREFOX_SOUND_FILE || "/private/tmp/tpi-021-sound.wav";
const musicFile = process.env.TPI_FIREFOX_MUSIC_FILE || "/private/tmp/tpi-021-music.wav";
const credentialsFile = process.env.TPI_FIREFOX_CREDENTIALS_FILE || resolve(repoRoot, ".local-dev/local-auth-credentials.json");
const manualLogin = process.env.TPI_FIREFOX_MANUAL_LOGIN === "1";
const productionTarget = !/^http:\/\/(127\.0\.0\.1|localhost):(8787|8789)$/.test(base);
const productionQa = process.env.TPI_FIREFOX_PRODUCTION_QA === "approved";
const productionCredentialsFile = process.env.TPI_FIREFOX_PRODUCTION_CREDENTIALS_FILE || resolve(repoRoot, ".local-dev/qa-studioflow-prod.json");
const accountKey = process.env.TPI_FIREFOX_ACCOUNT || (productionTarget ? "production_qa" : "test_admin");
const credentialPath = productionTarget ? productionCredentialsFile : credentialsFile;
const evidenceRoot = process.env.TPI_FIREFOX_EVIDENCE || mkdtempSync(join(tmpdir(), "tpi-firefox-acceptance-"));
const profile = join(evidenceRoot, "profile");
const downloads = join(evidenceRoot, "downloads");
mkdirSync(profile, { recursive: true });
mkdirSync(downloads, { recursive: true });

const results = [];
const check = (name, passed, detail = "") => results.push({ name, passed: Boolean(passed), detail: passed ? "" : String(detail || "") });
const sleep = ms => new Promise(resolvePromise => setTimeout(resolvePromise, ms));
const safe = error => error instanceof Error ? error.message : String(error);

function focusIsolatedFirefoxWindow() {
  if (process.platform !== "darwin") return;
  const script = `tell application "Firefox Developer Edition" to activate
tell application "System Events"
  tell process "Firefox Developer Edition"
    set frontmost to true
    set windowCount to count of windows
    repeat with windowIndex from windowCount to 1 by -1
      set candidate to window windowIndex
      try
        set candidateName to name of candidate as text
        -- Firefox may expose a newly launched Selenium window as a blank,
        -- zero-sized native window before it receives its document title.
        -- The newest window is the disposable acceptance window in that
        -- case; size and raise it explicitly so it is visible to the owner.
        if candidateName contains "TPI ISOLATED LIVE ACCEPTANCE" or windowIndex = windowCount then
          set position of candidate to {80, 80}
          set size of candidate to {1280, 1000}
          perform action "AXRaise" of candidate
          exit repeat
        end if
      end try
    end repeat
  end tell
end tell`;
  spawnSync("osascript", ["-e", script], { stdio: "ignore" });
}

if (productionTarget && process.env.TPI_FIREFOX_ALLOW_PRODUCTION !== "1") {
  console.log(JSON.stringify({ status: "BLOCKED", reason: "Firefox acceptance defaults to the disposable local Worker only." }));
  process.exit(1);
}
if (productionTarget && !manualLogin && !productionQa) {
  console.log(JSON.stringify({ status: "BLOCKED", reason: "Production Firefox acceptance requires the explicitly approved synthetic QA credential gate; local credentials are never sent to production." }));
  process.exit(1);
}
for (const file of [firefoxBinary, geckodriver, videoFile, soundFile, musicFile, ...(manualLogin ? [] : [credentialPath])]) {
  if (!existsSync(file)) {
    console.log(JSON.stringify({ status: "BLOCKED", reason: `Required Firefox acceptance input is unavailable: ${file}` }));
    process.exit(1);
  }
}
const rawCredentials = manualLogin ? {} : JSON.parse(readFileSync(credentialPath, "utf8"));
const credentials = manualLogin
  ? { accounts: {} }
  : rawCredentials.accounts ? rawCredentials : { accounts: { production_qa: rawCredentials } };
const account = credentials.accounts?.[accountKey];
if (!manualLogin && (!account?.username || !account?.password)) {
  console.log(JSON.stringify({ status: "BLOCKED", reason: `The synthetic ${accountKey} account is unavailable.` }));
  process.exit(1);
}
if (productionTarget && !manualLogin && (!productionQa || !/^qa-studioflow-[a-z0-9-]{0,26}$/.test(account.username))) {
  console.log(JSON.stringify({ status: "BLOCKED", reason: "Production acceptance may use only an explicitly approved qa-studioflow-* account." }));
  process.exit(1);
}

const studioId = `firefox-acceptance-${Date.now()}`;
const studioTitle = `Firefox Acceptance ${Date.now()}`;
const options = new firefox.Options()
  .setBinary(firefoxBinary)
  .setProfile(profile)
  // Production pages can keep a non-critical resource open after the DOM is
  // ready. The acceptance runner validates rendered controls explicitly below;
  // waiting for the browser's full-load event makes the release gate fail on
  // an unrelated resource instead of the application under test.
  .setPageLoadStrategy("eager")
  // Prevent an already-running Firefox Developer Edition session from
  // absorbing this disposable profile into an invisible secondary window.
  .addArguments("-no-remote", "-new-instance")
  .setPreference("browser.download.folderList", 2)
  .setPreference("browser.download.dir", downloads)
  .setPreference("browser.download.useDownloadDir", true)
  .setPreference("browser.download.always_ask_before_handling_new_types", false)
  .setPreference("browser.helperApps.neverAsk.saveToDisk", "application/json,application/octet-stream")
  .setPreference("media.autoplay.default", 0)
  .setPreference("media.autoplay.blocking_policy", 0);
const service = new firefox.ServiceBuilder(geckodriver);
let driver;

async function js(script, ...args) { return driver.executeScript(script, ...args); }
async function asyncJs(script, ...args) { return driver.executeAsyncScript(script, ...args); }
async function count(selector) { return Number(await js("return document.querySelectorAll(arguments[0]).length;", selector)); }
async function text(selector) { return String(await js("var node=document.querySelector(arguments[0]); return node ? node.textContent : '';", selector)); }
async function click(selector) { return js("var node=document.querySelector(arguments[0]); if(!node) return false; node.click(); return true;", selector); }
async function clickButton(label) { return js("var label=arguments[0].toLowerCase(); var node=Array.from(document.querySelectorAll('button')).find(function(button){ return (button.textContent||'').replace(/\\s+/g,' ').trim().toLowerCase().indexOf(label)!==-1; }); if(!node) return false; node.click(); return true;", label); }
async function visibleAssetSectionTitles() {
  return js("return Array.from(document.querySelectorAll('.asset-panel .asset-section h3')).filter(function(node){ var style=getComputedStyle(node); return style.display !== 'none' && style.visibility !== 'hidden'; }).map(function(node){ return (node.textContent||'').replace(/\\s+/g,' ').trim(); });");
}
async function visibleMediaBridgeContent() {
  return Boolean(await js("return Array.from(document.querySelectorAll('[data-tpi-video-organization], [data-tpi-video-timer-section], [data-tpi-audio-soundboards], [data-tpi-audio-original]')).some(function(node){ var style=getComputedStyle(node); return style.display !== 'none' && style.visibility !== 'hidden' && node.getClientRects().length > 0; });"));
}
async function waitFor(description, predicate, timeout = 30_000, interval = 200) {
  const started = Date.now();
  let detail = "";
  while (Date.now() - started < timeout) {
    try { const value = await predicate(); if (value) return value; detail = String(value); } catch (error) { detail = safe(error); }
    await sleep(interval);
  }
  throw new Error(`${description} timed out${detail ? `: ${detail}` : ""}`);
}
async function navigateWithRetry(url, description = "navigation") {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await driver.get(url);
      return;
    } catch (error) {
      lastError = error;
      const currentUrl = await driver.getCurrentUrl().catch(() => "");
      const currentBody = await driver.findElement(By.css("body")).then(node => node.getText()).catch(() => "");
      // Firefox can report a page-load timeout while the Worker is still
      // completing a non-critical resource. If the target document has not
      // produced a body yet, retry the navigation instead of treating that
      // transient transport state as an application failure.
      if (currentUrl.startsWith(url) && currentBody.trim()) return;
      if (attempt < 3) await sleep(750 * attempt);
    }
  }
  throw new Error(`${description} failed after retries: ${safe(lastError)}`);
}
async function refreshWithRetry(description = "page refresh") {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await driver.navigate().refresh();
      return;
    } catch (error) {
      lastError = error;
      const currentBody = await driver.findElement(By.css("body")).then(node => node.getText()).catch(() => "");
      if (currentBody.trim()) return;
      if (attempt < 3) await sleep(750 * attempt);
    }
  }
  throw new Error(`${description} failed after retries: ${safe(lastError)}`);
}
async function authenticatedSession() {
  return asyncJs("var done=arguments[arguments.length-1]; var signedInCard=document.querySelector('[data-authenticated-login-state]:not([hidden])'); if(signedInCard){done(true);return;} fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'}).then(function(r){return r.ok?r.json():{user:null};}).then(function(b){done(Boolean(b&&b.user));}).catch(function(){done(false);});");
}
async function waitForManualLoginTransition(timeout = 600_000) {
  await waitFor("manual login transition", async () => {
    const url = new URL(await driver.getCurrentUrl());
    const stillOnLogin = /\/member-login(?:\.html)?\/?$/.test(url.pathname);
    const authenticatedCard = await count("[data-authenticated-login-state]:not([hidden])");
    return !stillOnLogin || authenticatedCard === 1;
  }, timeout, 1_000);
  if (!(await authenticatedSession())) throw new Error("The browser left the login form, but the authenticated session could not be confirmed.");
}
async function uploadByDynamicInput(triggerSelector, acceptToken, path) {
  const before = await count(`input[type=file][accept*="${acceptToken}"]`);
  if (!(await click(triggerSelector))) throw new Error(`Upload trigger not found: ${triggerSelector}`);
  const input = await waitFor("dynamic file input", async () => {
    const elements = await driver.findElements(By.css(`input[type=file][accept*="${acceptToken}"]`));
    return elements.length > before ? elements[elements.length - 1] : null;
  });
  await input.sendKeys(path);
}
async function uploadVideoSlot(index, acceptToken, path) {
  const card = `[data-tpi-video-card="${index}"]`;
  if (await count(`${card} [data-tpi-video-action="upload"]`)) {
    return uploadByDynamicInput(`${card} [data-tpi-video-action="upload"]`, acceptToken, path);
  }
  await click(`${card} button[data-tpi-video-menu-toggle]`);
  await waitFor(`video slot ${index} menu`, async () => count(`${card} .tpi-video-card-action-menu:not([hidden])`));
  return uploadByDynamicInput(`${card} [data-tpi-video-action="replace"]`, acceptToken, path);
}
async function enterStudio() {
  let shellError;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await navigateWithRetry(`${base}/studio/`, "StudioFlow navigation");
    try {
      await waitFor("StudioFlow shell", async () => {
        const url = new URL(await driver.getCurrentUrl());
        // Member Home also contains the navigation label "TPI Creator Studio".
        // Requiring the protected route plus an actual StudioFlow control keeps
        // that navigation text from being mistaken for a loaded Studio shell.
        if (!/^\/studio(?:\/|$)/.test(url.pathname)) return false;
        const body = await driver.findElement(By.css("body")).getText();
        const hasStudioControls = (await count("[data-studio-panel-tab], .tpi-studio-selector, [data-tpi-video-organization]")) > 0;
        // The canonical /studio/ entrypoint intentionally opens the Home
        // workspace.  Its media controls appear after the owner chooses a
        // Studio action, so accept the real StudioFlow home shell here and let
        // the existing setup path enter a recording workspace below.
        const hasStudioHome = (await count(".app-shell .home-page")) > 0
          && (await count(".app-shell .studio-card, .app-shell .create-grid")) > 0;
        return /StudioFlow|Library|Destinations|Record without going live/i.test(body)
          && (hasStudioControls || hasStudioHome);
      }, 8_000, 200);
      shellError = null;
      break;
    } catch (error) {
      const body = await driver.findElement(By.css("body")).getText().catch(() => "");
      const url = new URL(await driver.getCurrentUrl());
      const redirectedToLogin = /\/member-login(?:\.html)?\/?$/.test(url.pathname);
      const redirectedToMemberHome = url.pathname === "/member-home" || url.pathname === "/member-home.html";
      // The login page can finish its browser redirect just after the direct
      // Studio navigation begins. A Member Home landing is the one known
      // transient state here; retry it, but keep real non-empty error pages
      // fail-closed and never turn an access denial into a retry loop.
      if ((!redirectedToLogin && !redirectedToMemberHome && body.trim()) || attempt === 4) throw error;
      shellError = error;
      await sleep(750 * attempt);
    }
  }
  if (shellError) throw shellError;
  const controlsReady = await waitFor("initial StudioFlow media controls", async () => {
    return (await count("[data-tpi-video-organization]")) === 1 && (await count("[data-tpi-audio-soundboards]")) === 1;
  }, 12_000).then(() => true).catch(() => false);
  if (!controlsReady) {
    await waitFor("StudioFlow recording setup", async () => await js("return Array.from(document.querySelectorAll('button')).some(function(button){ return (button.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase().includes('record without going live'); });"), 12_000);
    await clickButton("Record without going live");
    await sleep(400);
    await clickButton("Continue to setup");
    await sleep(800);
    await clickButton("Enter studio");
    await sleep(1000);
  }
  try {
    await waitFor("organized StudioFlow media controls", async () => (await count("[data-tpi-video-organization]")) === 1 && (await count("[data-tpi-audio-soundboards]")) === 1);
  } catch (error) {
    const video = await count("[data-tpi-video-organization]");
    const audio = await count("[data-tpi-audio-soundboards]");
    throw new Error(`${safe(error)}; video=${video}; audio=${audio}`);
  }
}
async function waitForDownload() {
  return waitFor("portable backup download", async () => {
    const files = readdirSync(downloads).filter(name => name.endsWith("-complete-backup.json") && !name.endsWith(".part"));
    if (!files.length) return null;
    const path = join(downloads, files[0]);
    return statSync(path).size > 0 ? path : null;
  }, 30_000);
}
function verifyArchive(path) {
  const archive = JSON.parse(readFileSync(path, "utf8"));
  if (archive.applicationId !== "tpi-studioflow" || archive.backupType !== "complete-portable-studio" || archive.formatVersion !== 2) throw new Error("Portable archive envelope is invalid.");
  if (archive.manifest?.verificationStatus !== "VERIFIED" || !archive.manifest?.completedAt) throw new Error("Portable archive is not verified.");
  const entries = new Map((archive.media || []).map(entry => [entry.relativePath, entry]));
  for (const asset of archive.manifest.media || []) {
    const entry = entries.get(asset.relativePath);
    if (!entry) throw new Error(`Portable media is missing: ${asset.relativePath}`);
    const bytes = Buffer.from(entry.base64, "base64");
    if (bytes.length !== asset.size || createHash("sha256").update(bytes).digest("hex") !== asset.sha256) throw new Error(`Portable media hash failed: ${asset.relativePath}`);
  }
  return archive;
}

try {
  driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(service).build();
  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 30_000, script: 60_000 });
  await driver.manage().window().setRect({ width: 1280, height: 1000, x: 20, y: 20 });

  await navigateWithRetry(`${base}/member-login.html`, "member login navigation");
  check("isolated Firefox login page renders", await count('form[data-member-login]') === 1);
  if (manualLogin) {
    // Some macOS Firefox/Selenium combinations expose the Marionette window
    // as a zero-sized native window. Open a regular, explicitly sized popup
    // inside the same disposable profile and attach the test to that window
    // so the owner can always see the login form.
    const initialHandles = await driver.getAllWindowHandles();
    await js("window.open(location.href, 'tpi-live-acceptance-login', 'popup=yes,width=1280,height=1000,left=80,top=80');");
    await sleep(750);
    const popupHandles = await driver.getAllWindowHandles();
    if (popupHandles.length > initialHandles.length) {
      await driver.switchTo().window(popupHandles[popupHandles.length - 1]);
      await waitFor("isolated login popup", async () => await count('form[data-member-login]') === 1, 30_000);
      await driver.manage().window().setRect({ width: 1280, height: 1000, x: 80, y: 80 });
    }
    await js("document.title = 'TPI ISOLATED LIVE ACCEPTANCE — SIGN IN HERE';");
    // Firefox can finish creating the native window shortly after the
    // document title changes. Raise it more than once so the owner sees the
    // disposable login window even when another Firefox window was focused.
    focusIsolatedFirefoxWindow();
    setTimeout(focusIsolatedFirefoxWindow, 500);
    setTimeout(focusIsolatedFirefoxWindow, 1500);
    console.log(`ACTION REQUIRED: Sign in only in the Firefox window titled \"TPI ISOLATED LIVE ACCEPTANCE — SIGN IN HERE\". This is a disposable profile (${profile}); other Firefox windows cannot satisfy this acceptance. Acceptance continues automatically after authentication.`);
    // Observe browser-local navigation/DOM state while the owner signs in.
    // Do not poll the production Worker: a prior 200 ms auth loop consumed
    // thousands of requests per acceptance attempt on the Free plan.
    await waitForManualLoginTransition();
    check("manual authentication succeeds in the isolated profile", true);
  } else {
    await js("var form=document.querySelector('form[data-member-login]'), user=form&&form.querySelector('input[name=\"username\"]'), password=form&&form.querySelector('input[name=\"password\"]'); if(!form||!user||!password) return false; user.value=arguments[0]; password.value=arguments[1]; ['input','change'].forEach(function(type){user.dispatchEvent(new Event(type,{bubbles:true}));password.dispatchEvent(new Event(type,{bubbles:true}));}); form.querySelector('button[type=\"submit\"]').click(); return true;", account.username, account.password);
    // The login page confirms the server session through TPIApi.me() and
    // renders this card. During a redirect race the browser can remain on
    // that page after authentication; accept its authoritative state instead
    // of repeatedly probing /auth/me at the default 200 ms interval.
    await waitFor("authenticated local session", authenticatedSession, 30_000, 1_000);
    check(`synthetic ${accountKey} authentication succeeds`, true);
  }

  // The login page confirms the new session before its final member-home
  // navigation has necessarily settled. Starting StudioFlow while that
  // redirect is still pending can let the old page win the navigation race,
  // producing a false recording-setup timeout even though the session and
  // StudioFlow route are healthy. Wait for the authoritative post-login
  // landing page before seeding disposable Studio state or opening StudioFlow.
  await waitFor("post-login member home navigation", async () => {
    const url = new URL(await driver.getCurrentUrl());
    return url.pathname === "/member-home" || url.pathname === "/member-home.html";
  }, 15_000, 250);

  await js("var id=arguments[0], title=arguments[1]; var broadcast={id:id,title:title,description:'Disposable Firefox acceptance studio',status:'draft',kind:'live'}; localStorage.setItem('studioflow.broadcasts',JSON.stringify([broadcast])); localStorage.setItem('studioflow.activeBroadcastId',JSON.stringify(id)); localStorage.setItem('studioflow.route',JSON.stringify('studio')); localStorage.removeItem('studioflow.tpiActiveStudioId.v1'); localStorage.setItem('studioflow.studioScenes',JSON.stringify([{id:'intro',kind:'intro',title:'Intro video',layout:'Speaker view'},{id:'scene-1',kind:'demo',title:'Disposable scene',layout:'Speaker view'},{id:'outro',kind:'outro',title:'Outro video',layout:'Speaker view'}])); localStorage.setItem('studioflow.activeSceneId',JSON.stringify('scene-1'));", studioId, studioTitle);
  await enterStudio();
  check("StudioFlow loads in isolated Firefox", await count("[data-tpi-video-organization]") === 1);
  // TPI-STUDIOFLOW-035: Live interaction, Comments, and Widgets were removed
  // from the right rail; Teleprompter sits beneath Notes and Recording &
  // Storage is the authoritative management section.
  // Editorial Nova belongs to the Content Editor. StudioFlow retains its
  // existing Notes panel and state key for this release. Its visible label is
  // Nova Edit; the stable data attribute intentionally remains Notes so the
  // older scratchpad state does not change.
  const panelTargets = [
    ["Banners", "Banners", "Banner text"],
    ["Media assets", "Media assets", "Video clips"],
    ["Voice FX", "Voice FX", "Voice FX"],
    ["Style", "Style", "Brand Presets"],
    ["Nova Edit", "Notes", "No notes yet"],
    ["Teleprompter", "Teleprompter", "Open teleprompter"],
    ["People", "People", "People"],
    ["Private chat", "Private chat", "Private chat"],
    ["Recording", "Recording", "Recording"],
    ["Recording & Storage", "Recording & Storage", "Save Destination"]
  ];
  for (const [label, stateKey, expected] of panelTargets) {
    const opened = await click(`[data-studio-panel-tab="${stateKey}"]`);
    await waitFor(`${label} panel`, async () => (await text(".asset-panel")).includes(expected));
    check(`${label} panel opens from the right rail`, opened && (await text(".asset-panel")).includes(expected));
    const sectionTitles = await visibleAssetSectionTitles();
    const mediaOnlyTitles = ["Video clips", "Backgrounds", "Sounds", "Background music"];
    check(`${label} panel is exclusive`, label === "Media assets" || !mediaOnlyTitles.some((title) => sectionTitles.includes(title)), JSON.stringify(sectionTitles));
    check(`${label} panel hides media bridge content`, label === "Media assets" || !(await visibleMediaBridgeContent()));
  }
  const removedTabsGone = await count('[data-studio-panel-tab="Live interaction"]') === 0 && await count('[data-studio-panel-tab="Comments"]') === 0 && await count('[data-studio-panel-tab="Widgets"]') === 0;
  check("Live interaction, Comments, and Widgets are removed from the right rail", removedTabsGone);
  const railOrder = await js("return Array.from(document.querySelectorAll('.right-rail-tab span')).map(function (node) { return node.textContent.trim(); });");
  check("Teleprompter sits directly beneath Nova Edit", railOrder.indexOf("Teleprompter") === railOrder.indexOf("Nova Edit") + 1 && railOrder.includes("Recording & Storage"), JSON.stringify(railOrder));
  check("the Nova Edit tab keeps its Notes state key", (await count('[data-studio-panel-tab="Notes"]')) === 1 && (await count('[data-studio-panel-tab="Nova Edit"]')) === 0, JSON.stringify(railOrder));
  await click('[data-studio-panel-tab="Media assets"]');
  check("eight video cards render", await count("[data-tpi-video-card]") === 8, await count("[data-tpi-video-card]"));
  const timerDurationState = await js("var rows=Array.from(document.querySelectorAll('[data-tpi-native-video-timer-controls] .countdown-duration-row')); return {rows:rows.length,labels:rows.length===1?Array.from(rows[0].querySelectorAll('button')).map(function(button){return (button.textContent||'').trim();}):[]};");
  const timerInventory = await js("return Array.from(document.querySelectorAll('[data-video-timer-theme]')).map(function(button){return {id:button.getAttribute('data-video-timer-theme'),name:(button.textContent||'').trim()};});");
  check("one native video timer, nine approved designs, and one four-button duration row render", await count("[data-tpi-video-timer-section]") === 1 && await count("[data-tpi-native-video-timer]") === 1 && timerInventory.length === 9 && timerInventory.map(function(item){return item.id;}).join(",") === "classic,stargate,alien,haunted,spirit,evp,itc,vortex,ghost" && timerDurationState.rows === 1 && JSON.stringify(timerDurationState.labels) === JSON.stringify(["10s", "20s", "30s", "60s"]), JSON.stringify({ timerDurationState, timerInventory }));
  check("video timer designs use a three-column desktop grid", await js("var node=document.querySelector('[data-video-timer-theme-grid]'); return Boolean(node && getComputedStyle(node).gridTemplateColumns.split(' ').length === 3);"));
  check("nine Sound Effects slots render", await count('[data-tpi-audio-board="sound"] .tpi-audio-slot') === 9);
  check("nine Background Music slots render", await count('[data-tpi-audio-board="music"] .tpi-audio-slot') === 9);

  await uploadVideoSlot(0, "video/mp4", videoFile);
  await waitFor("Intro Video persistence", async () => (await text('[data-tpi-video-card="0"] .tpi-video-card-file')).includes("tpi-022-video.mp4"));
  await uploadVideoSlot(1, "video/mp4", videoFile);
  await waitFor("Outro Video persistence", async () => (await text('[data-tpi-video-card="1"] .tpi-video-card-file')).includes("tpi-022-video.mp4"));
  check("Intro and Outro assignments are independent", await count('[data-tpi-video-card="0"].assigned') === 1 && await count('[data-tpi-video-card="1"].assigned') === 1);
  await waitFor("Intro visible preview", async () => count('[data-tpi-video-card="0"] img, [data-tpi-video-card="0"] video[data-tpi-preview]:not([hidden])'));
  await waitFor("Outro visible preview", async () => count('[data-tpi-video-card="1"] img, [data-tpi-video-card="1"] video[data-tpi-preview]:not([hidden])'));
  check("Intro and Outro display visible previews", await count('[data-tpi-video-card="0"] img, [data-tpi-video-card="0"] video[data-tpi-preview]:not([hidden])') >= 1 && await count('[data-tpi-video-card="1"] img, [data-tpi-video-card="1"] video[data-tpi-preview]:not([hidden])') >= 1 && await count('[data-tpi-video-card="0"] .tpi-video-card-fallback, [data-tpi-video-card="1"] .tpi-video-card-fallback') === 0);

  // Manual Intro/Outro previews are transient scene moments. Verify that a
  // late workspace hydration pass does not switch back to the demo scene and
  // unmount the playing clip before its natural end.
  await click('[data-tpi-scene-panel-item="intro"] .scene-panel-item-button');
  await waitFor("Intro scene playback", async () => Boolean(await js("var video=document.querySelector('.program-stage > video.stage-video:not(.tpi-video-clip-stage-video)'); return video && !video.paused && video.currentTime > 0.05;")), 10_000);
  const introDuration = Number(await js("var video=document.querySelector('.program-stage > video.stage-video:not(.tpi-video-clip-stage-video)'); return video ? video.duration : 0;"));
  await waitFor("Intro scene natural completion", async () => (await count('.program-stage > video.stage-video:not(.tpi-video-clip-stage-video)')) === 0, Math.max(15_000, Math.min(90_000, (introDuration > 0 ? introDuration * 1000 : 15_000) + 10_000)));
  check("Intro scene plays through and returns after natural completion", await js("return JSON.parse(localStorage.getItem('studioflow.activeSceneId')||'\\\"\\\"') !== 'intro';"));

  await uploadByDynamicInput('[data-tpi-audio-board="sound"] .tpi-audio-upload', "audio/", soundFile);
  await waitFor("sound assignment", async () => count('[data-tpi-audio-board="sound"] .tpi-audio-slot.assigned'));
  await uploadByDynamicInput('[data-tpi-audio-board="music"] .tpi-audio-upload', "audio/", musicFile);
  await waitFor("music assignment", async () => count('[data-tpi-audio-board="music"] .tpi-audio-slot.assigned'));
  await click('[data-tpi-audio-board="sound"] .tpi-audio-slot.assigned');
  await waitFor("sound playback", async () => count('[data-tpi-audio-board="sound"] .tpi-audio-slot.playing'));
  check("Stop sound button is removed from the sound controls", (await count('[data-tpi-audio-stop="sound"]')) === 0);
  await click('[data-tpi-audio-board="music"] .tpi-audio-slot.assigned');
  await waitFor("music playback", async () => count('[data-tpi-audio-board="music"] .tpi-audio-slot.playing'));
  check("soundboards upload and play independently", true);
  await click('[data-tpi-audio-stop="music"]');
  await waitFor("sound playback to end without a stop control", async () => (await count('[data-tpi-audio-board="sound"] .tpi-audio-slot.playing')) === 0, 20_000);

  const audioMenuTriggerCount = await count('[data-tpi-audio-board="sound"] .tpi-audio-slot.assigned .tpi-audio-slot-menu-trigger');
  check("sound pads omit the permanent three-dot menu trigger", audioMenuTriggerCount === 0, `count=${audioMenuTriggerCount}`);
  const soundPadForMenu = (await driver.findElements(By.css('[data-tpi-audio-board="sound"] .tpi-audio-slot.assigned')))[0];
  await driver.executeScript("arguments[0].scrollIntoView({block:'center', inline:'center'});", soundPadForMenu);
  await driver.sleep(150);
  await driver.actions().contextClick(soundPadForMenu).perform();
  check("right-click opens the sound pad options menu", (await count('.tpi-audio-slot-menu[data-tpi-audio-floating]:not([hidden])')) === 1);
  const audioMenuImmediate = await js("var menus=Array.from(document.querySelectorAll('.tpi-audio-slot-menu')); return menus.map(function(menu){return {floating:menu.getAttribute('data-tpi-audio-floating'),hidden:menu.hidden,parent:menu.parentElement&&menu.parentElement.tagName,connected:menu.isConnected};});");
  check("floating audio menu is created in the document", audioMenuImmediate.some(menu => menu.floating === "true" && menu.hidden === false && menu.parent === "BODY" && menu.connected === true), JSON.stringify(audioMenuImmediate));
  await waitFor("floating audio management menu", async () => count('.tpi-audio-slot-menu[data-tpi-audio-floating]:not([hidden])'));
  const audioMenuLayout = await js("var menu=document.querySelector('.tpi-audio-slot-menu[data-tpi-audio-floating]:not([hidden])'), rect=menu&&menu.getBoundingClientRect(); return {visible:!!menu,body:!!(menu&&menu.parentElement===document.body),fixed:!!(menu&&getComputedStyle(menu).position==='fixed'),left:rect&&rect.left,right:rect&&rect.right,top:rect&&rect.top,bottom:rect&&rect.bottom,viewportWidth:innerWidth,viewportHeight:innerHeight};");
  check("audio management menu floats above the panel and stays in the viewport", audioMenuLayout.visible && audioMenuLayout.body && audioMenuLayout.fixed && audioMenuLayout.left >= 0 && audioMenuLayout.top >= 0 && audioMenuLayout.right <= audioMenuLayout.viewportWidth + 1 && audioMenuLayout.bottom <= audioMenuLayout.viewportHeight + 1, JSON.stringify(audioMenuLayout));
  await js("document.body.click();");

  const musicMenuTriggerCount = await count('[data-tpi-audio-board="music"] .tpi-audio-slot-menu-trigger');
  check("Background Music pads omit the permanent three-dot menu trigger", musicMenuTriggerCount === 0, `count=${musicMenuTriggerCount}`);
  const musicPadForMenu = (await driver.findElements(By.css('[data-tpi-audio-board="music"] .tpi-audio-slot.assigned')))[0];
  if (musicPadForMenu) {
    await driver.executeScript("arguments[0].scrollIntoView({block:'center', inline:'center'});", musicPadForMenu);
    await driver.sleep(150);
    await driver.actions().contextClick(musicPadForMenu).perform();
    check("right-click opens the Background Music pad options menu", (await count('.tpi-audio-slot-menu[data-tpi-audio-floating]:not([hidden])')) === 1);
    await js("document.body.click();");
    await driver.sleep(200);
  }
  check("Background Music pad drag reorder affordance is present", Boolean(await js("var card = document.querySelector('[data-tpi-audio-board=\"music\"] .tpi-audio-slot.assigned'); return card && card.dataset.tpiAudioDraggable === 'true';")));

  check("existing timer controls remain selectable", await click('[data-tpi-native-video-timer-controls] button:first-child') && await count('[data-tpi-video-timer-section]') === 1);

  await click(".tpi-studio-selector");
  const layout = await js("var menu=document.querySelector('.tpi-studio-menu'), status=document.querySelector('.tpi-studio-status'), backup=document.querySelector('.tpi-studio-backup-status'); var rect=function(n){return n&&n.getBoundingClientRect();}, overlap=function(a,b){return !!(a&&b&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top);}; return {visible:!!(menu&&!menu.hidden),overlap:overlap(rect(menu),rect(status))||overlap(rect(menu),rect(backup)),text:menu?menu.textContent:''};");
  check("My Studios dropdown is readable and does not overlap status", layout.visible && !layout.overlap && layout.text.includes(studioTitle), JSON.stringify(layout));
  await driver.actions().sendKeys("\uE00C").perform();

  await click(".tpi-studio-selector");
  await click('.tpi-studio-menu [data-action="menu"]');
  await waitFor("Studio Menu", async () => count('.tpi-studio-manage-menu:not([hidden])'));
  await click('.tpi-studio-manage-menu [data-action="save"]');
  await waitFor("browser-local save", async () => (await text(".tpi-studio-status")).includes("PROJECT SAVED LOCALLY"));
  check("browser-local save is confirmed before switching", true);

  // Backup & Recovery is mounted by the backup bridge inside the Settings
  // dialog's Recording & Storage panel. The similarly named right-rail
  // workspace panel only exposes recording preferences and has no download UI.
  await js("var button = Array.from(document.querySelectorAll('.production-bar button')).find(function (b) { return b.querySelector('svg.lucide-settings'); }); if (!button) throw new Error('Settings button not found'); button.click();");
  await waitFor("Settings dialog", async () => count('.settings-dialog'));
  await clickButton("Recording & Storage");
  await waitFor("backup settings panel", async () => count('.settings-dialog .settings-panel'));
  await waitFor("complete backup download control", async () => count('[data-tpi-backup-download]'));
  await js("window.__tpiPortableBackupAcceptance = null; window.addEventListener('tpi:portable-backup-prepared', function(event){ var detail=event.detail||{}; window.__tpiPortableBackupAcceptance={ok:true,fileName:detail.fileName,mediaCount:detail.mediaCount,studioId:detail.studioId}; }, {once:true});");
  const backupButton = await driver.findElement(By.css('[data-tpi-backup-download]'));
  await driver.executeScript("arguments[0].scrollIntoView({block:'center'});", backupButton);
  // Use a real WebDriver click: the download is produced after asynchronous
  // media collection, so calling portableBackupNow() from executeAsyncScript
  // loses Firefox's user-activation permission and silently blocks the file.
  await backupButton.click();
  const backupResult = await waitFor("portable backup preparation", async () => js("return window.__tpiPortableBackupAcceptance;"));
  check("Firefox complete portable backup completes", backupResult?.ok === true, JSON.stringify(backupResult));
  const backupPath = await waitForDownload();
  const archive = verifyArchive(backupPath);
  check("Firefox writes an actual verified backup file", Boolean(backupPath) && archive.manifest.media.length >= 4, `media=${archive.manifest.media.length}`);
  check("portable backup includes Intro, Outro, sound, and music media", ["intro", "outro", "sound", "background-music"].every(role => archive.manifest.media.some(asset => asset.role === role)), JSON.stringify(archive.manifest.media.map(asset => asset.role)));

  await click(".tpi-studio-selector");
  await click('.tpi-studio-menu [data-action="menu"]');
  await waitFor("complete backup restore control", async () => count('.tpi-studio-manage-menu [data-action="restore-complete"]'));
  const restoreInput = await driver.findElement(By.css('[data-action="complete-file"]'));
  await restoreInput.sendKeys(backupPath);
  const alert = await driver.wait(until.alertIsPresent(), 15_000);
  await alert.accept();
  const restored = await waitFor("restore-as-new", async () => js("var broadcasts=JSON.parse(localStorage.getItem('studioflow.broadcasts')||'[]'); var active=JSON.parse(localStorage.getItem('studioflow.activeBroadcastId')||'\"\"'); return broadcasts.length>=2 && active.indexOf('studio-restore-')===0 ? {active:active,count:broadcasts.length} : null;"), 30_000);
  check("restore-as-new creates a separate browser-local studio", restored.count >= 2 && restored.active !== studioId, JSON.stringify(restored));
  const restoredMedia = await asyncJs("var done=arguments[arguments.length-1]; var slots=JSON.parse(localStorage.getItem('studioflow.videoClipSlots')||'[]').filter(Boolean); var sounds=JSON.parse(localStorage.getItem('studioflow.customSounds')||'[]').filter(Boolean); var music=JSON.parse(localStorage.getItem('studioflow.backgroundMusicSlots')||'[]').filter(Boolean); var keys=slots.concat(sounds,music).map(function(item){return item.blobKey;}).filter(Boolean); var request=indexedDB.open('studioflow-recordings'); request.onerror=function(){done({ok:false,error:'db'});}; request.onsuccess=function(){var db=request.result,tx=db.transaction('recordingBlobs','readonly'),found=0; keys.forEach(function(key){var get=tx.objectStore('recordingBlobs').get(key); get.onsuccess=function(){if(get.result)found+=1;};}); tx.oncomplete=function(){db.close();done({ok:keys.length>=4&&found===keys.length,keys:keys.length,found:found});};};");
  check("restored media bytes remain available", restoredMedia?.ok === true, JSON.stringify(restoredMedia));

  await clickButton("Library");
  await waitFor("restored library", async () => count("[data-tpi-video-organization]"));
  await click(".tpi-studio-selector");
  const openedOriginal = await js("var title=arguments[0]; var button=Array.from(document.querySelectorAll('.tpi-studio-menu button[data-action=\"open-local\"]')).find(function(node){return (node.textContent||'').includes(title);}); if(!button)return false; button.click(); return true;", studioTitle);
  check("original Studio remains available after restore", openedOriginal === true);
  await waitFor("switch back to original Studio", async () => js("return JSON.parse(localStorage.getItem('studioflow.activeBroadcastId')||'\"\"')===arguments[0];", studioId));
  check("My Studios switching immediately opens the selected Studio", true);
  await refreshWithRetry();
  // The canonical /studio/ root intentionally returns to the StudioFlow Home
  // workspace.  Reopen the same browser-local Studio from its visible card so
  // this persistence check verifies the user's navigation path instead of
  // creating a new recording workspace through the generic setup fallback.
  await waitFor("StudioFlow home after refresh", async () => count(".app-shell .home-page"));
  const reopenedOriginal = await js("var title=arguments[0]; var card=Array.from(document.querySelectorAll('.app-shell .studio-card')).find(function(node){return (node.textContent||'').includes(title);}); var button=card&&card.querySelector('button.wide-action'); if(!button)return false; button.click(); return true;", studioTitle);
  check("original Studio opens from the canonical Home workspace", reopenedOriginal === true);
  await waitFor("reopened original Studio", async () => count("[data-tpi-video-organization]"));
  const afterRefresh = await asyncJs("var expected=arguments[0], done=arguments[arguments.length-1]; var id=JSON.parse(localStorage.getItem('studioflow.activeBroadcastId')||'\"\"'), slots=JSON.parse(localStorage.getItem('studioflow.videoClipSlots')||'[]').filter(Boolean), sounds=JSON.parse(localStorage.getItem('studioflow.customSounds')||'[]').filter(Boolean), music=JSON.parse(localStorage.getItem('studioflow.backgroundMusicSlots')||'[]').filter(Boolean), keys=slots.concat(sounds,music).map(function(item){return item.blobKey;}).filter(Boolean), request=indexedDB.open('studioflow-recordings'); request.onerror=function(){done({ok:false});}; request.onsuccess=function(){var db=request.result,tx=db.transaction('recordingBlobs','readonly'),found=0; keys.forEach(function(key){var get=tx.objectStore('recordingBlobs').get(key);get.onsuccess=function(){if(get.result)found+=1;};});tx.oncomplete=function(){db.close();done({ok:id===expected&&keys.length>=4&&found===keys.length,id:id,keys:keys.length,found:found});};};", studioId);
  check("studio identity and media persist after reopening", afterRefresh?.ok === true, JSON.stringify(afterRefresh));

  await click('[data-studio-panel-tab="Media assets"]');
  await waitFor("timer controls after full Studio refresh", async () => count("[data-tpi-native-video-timer-controls] .countdown-duration-row"));
  const finalTimerDurationState = await js("var rows=Array.from(document.querySelectorAll('[data-tpi-native-video-timer-controls] .countdown-duration-row')); return {rows:rows.length,labels:rows.length===1?Array.from(rows[0].querySelectorAll('button')).map(function(button){return (button.textContent||'').trim();}):[]};");
  check("timer duration row remains singular after uploads, Studio switching, and refresh", finalTimerDurationState.rows === 1 && JSON.stringify(finalTimerDurationState.labels) === JSON.stringify(["10s", "20s", "30s", "60s"]), JSON.stringify(finalTimerDurationState));

  await driver.takeScreenshot().then(data => { writeFileSync(join(evidenceRoot, "firefox-desktop.png"), data, "base64"); });
  await driver.manage().window().setRect({ width: 390, height: 844, x: 20, y: 20 });
  await click(".tpi-studio-selector");
  const narrow = await js("var menu=document.querySelector('.tpi-studio-menu'), rect=menu&&menu.getBoundingClientRect(); return {visible:!!(menu&&!menu.hidden),left:rect&&rect.left,right:rect&&rect.right,width:rect&&rect.width,viewport:innerWidth};");
  check("My Studios remains usable at narrow width", narrow.visible && narrow.left >= 0 && narrow.right <= narrow.viewport + 1, JSON.stringify(narrow));
  await driver.takeScreenshot().then(data => { writeFileSync(join(evidenceRoot, "firefox-narrow.png"), data, "base64"); });
} catch (error) {
  let diagnostic = "";
  if (driver) {
    try { diagnostic = `; url=${await driver.getCurrentUrl()}; body=${(await driver.findElement(By.css("body")).getText()).slice(0, 600)}`; } catch (diagnosticError) { diagnostic = `; diagnostic=${safe(diagnosticError)}`; }
    try { writeFileSync(join(evidenceRoot, "firefox-failure.png"), await driver.takeScreenshot(), "base64"); } catch (screenshotError) {}
  }
  check("Firefox acceptance completed", false, safe(error) + diagnostic);
} finally {
  if (driver) await driver.quit().catch(() => {});
}

const failed = results.filter(result => !result.passed);
console.log(JSON.stringify({ status: failed.length ? "FAIL" : "PASS", browser: "Firefox Developer Edition", isolation: { profile, downloads, ownerProfileAccessed: false }, evidenceRoot, studioId, checks: results, passed: results.length - failed.length, failed: failed.length }, null, 2));
process.exit(failed.length ? 1 : 0);
