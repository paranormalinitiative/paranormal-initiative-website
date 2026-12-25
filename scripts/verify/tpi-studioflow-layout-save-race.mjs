#!/usr/bin/env node
// Real Firefox interactions against the official local Worker only.
// Creates one uniquely named server-backed Studio under the synthetic test_admin
// account. It never opens, modifies, or deletes an existing Studio. The profile
// is disposable; the synthetic Studio is intentionally left in local D1.
// Run after the candidate is staged: node scripts/verify/tpi-studioflow-layout-save-race.mjs
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Builder, By, Key } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';

const base = 'http://127.0.0.1:8787';
const root = resolve(import.meta.dirname, '../..');
const credentialsPath = resolve(root, '.local-dev/local-auth-credentials.json');
const binary = process.env.TPI_FIREFOX_BINARY || '/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox';
const gecko = process.env.TPI_GECKODRIVER || '/opt/homebrew/bin/geckodriver';
const checks = [];
const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const temp = mkdtempSync(join(tmpdir(), 'tpi-layout-race-'));
let driver;
let studioId = '';
let broadcastId = '';
let studioTitle = '';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function check(name, pass, detail = '') {
  checks.push({ name, passed: Boolean(pass), ...(pass || !detail ? {} : { detail: String(detail) }) });
  if (!pass) throw new Error(name + (detail ? ': ' + detail : ''));
}
async function wait(name, fn, timeout = 20000) {
  const end = Date.now() + timeout;
  let last = '';
  while (Date.now() < end) {
    try { const result = await fn(); if (result) return result; } catch (error) { last = error.message; }
    await sleep(100);
  }
  throw new Error(`${name} timed out${last ? ': ' + last : ''}`);
}
const js = (script, ...args) => driver.executeScript(script, ...args);
const asyncJs = (script, ...args) => driver.executeAsyncScript(script, ...args);
async function api(path, options = {}) {
  return asyncJs(`var done=arguments[arguments.length-1]; fetch(arguments[0],Object.assign({credentials:'same-origin'},arguments[1],{headers:Object.assign({'Content-Type':'application/json'},arguments[1].headers||{})})).then(async r=>done({status:r.status,body:await r.json()})).catch(e=>done({status:0,error:String(e)}));`, path, options);
}
async function serverWorkspace() {
  // Node fetch bypasses application fetch interceptors and cannot hydrate the UI.
  const cookies = await driver.manage().getCookies();
  const response = await fetch(`${base}/api/studio/workspaces/${encodeURIComponent(studioId)}?probe=${runId}`, {
    headers: { Cookie: cookies.map(c => `${c.name}=${c.value}`).join('; '), Accept: 'application/json' }, cache: 'no-store'
  });
  if (!response.ok) throw new Error(`Workspace GET returned HTTP ${response.status}`);
  return (await response.json()).workspace;
}
async function openWorkspace() {
  // Route from a same-origin non-app document so a mounted Studio cannot race
  // the routing change. This profile is disposable and names only our fixture.
  await driver.get(`${base}/robots.txt`);
  await js(`localStorage.setItem('studioflow.tpiActiveStudioId.v1', arguments[0]); localStorage.setItem('studioflow.route', JSON.stringify('home'));`, studioId);
  await driver.get(`${base}/studio/`);
  const cardButton = By.xpath(`//article[contains(@class,'studio-card')][.//strong[text()='${studioTitle}']]//button[normalize-space(.)='Enter Studio']`);
  await wait('unique synthetic Studio card', async () => (await driver.findElements(cardButton)).length === 1);
  await (await driver.findElement(cardButton)).click();
  await wait('synthetic Studio activation', () => js(`return localStorage.getItem('studioflow.tpiActiveStudioId.v1') === arguments[0] && !!document.querySelector('.production-bar') && !!document.querySelector('.layout-strip');`, studioId));
  await wait('initial workspace hydration', () => js(`return JSON.parse(localStorage.getItem('studioflow.activeBroadcastId') || '""') === arguments[0]`, broadcastId));
  check('synthetic server Studio can be opened', true);
  await sleep(2200);
}
async function button(label) {
  const nodes = await driver.findElements(By.xpath(`//div[contains(@class,'layout-editor-overlay')]//button[normalize-space(.)='${label}']`));
  if (!nodes.length) throw new Error(`Editor button ${label} missing`);
  await nodes[0].click();
}
async function editorOpen() { return Boolean(await js(`return document.querySelector('.layout-editor-overlay[role="dialog"]')`)); }
async function openEditor() {
  await driver.findElement(By.css('.layout-edit-button[aria-label="Edit custom video layout"]')).click();
  await wait('layout editor mounted', editorOpen);
}
async function camera() {
  return js(`var e=document.querySelector('.layout-editor-slot.kind-camera'); return e && {x:parseFloat(e.style.left),y:parseFloat(e.style.top),width:parseFloat(e.style.width),height:parseFloat(e.style.height),selected:e.classList.contains('selected')};`);
}
function sameGeometry(a, b) {
  return Boolean(a && b && ['x','y','width','height'].every(k => Math.abs(Number(a[k]) - Number(b[k])) < 0.001));
}
function cameraFromConfig(config, sceneId) {
  return config?.studioScenes?.find(s => s.id === sceneId)?.customLayout?.slots?.find(s => s.kind === 'camera') || null;
}
async function dragAndResize() {
  const before = await camera();
  const slot = await driver.findElement(By.css('.layout-editor-slot.kind-camera'));
  // Move from the left half, away from the overlapping guest-grid slot.
  await driver.actions({ async: true }).move({ origin: slot, x: -150, y: 0 }).press().move({ origin: slot, x: -105, y: -15, duration: 450 }).release().perform();
  const dragged = await camera();
  check('camera receives pointer input and can be dragged', dragged?.selected && !sameGeometry(before, dragged), JSON.stringify({ before, dragged }));
  const handle = await driver.findElement(By.css('.layout-editor-slot.kind-camera .layout-editor-handle.handle-w'));
  const hit = await js(`var e=arguments[0],r=e.getBoundingClientRect(),top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return top===e && getComputedStyle(e).pointerEvents!=='none';`, handle);
  check('resize handle receives pointer events', hit);
  await driver.actions({ async: true }).move({ origin: handle }).press().move({ origin: handle, x: 35, y: 0, duration: 450 }).release().perform();
  const after = await camera();
  check('camera can be resized with a pointer', Math.abs(after.width - dragged.width) > 0.1, JSON.stringify({ dragged, after }));
  return after;
}
async function installRace(mode, oldWorkspace) {
  // This wrapper sits above the application fetch bridge, not below it. Hold
  // the save's initial GET *before* it enters the bridge. A second GET through
  // that bridge hydrates the old server snapshot before the save may construct
  // its PATCH. This recreates the timing of the incident rather than merely
  // fetching after the PATCH was already constructed.
  await js(`
    const old=arguments[1], mode=arguments[0], original=window.fetch.bind(window);
    const keys=['studioflow.activeSceneId','studioflow.studioScenes','studioflow.customLayouts'];
    const storage=()=>Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)]));
    window.__layoutRace={mode,getEntered:false,releaseGet:null,patchEntered:false,releasePatch:null,request:null,response:null,actualResponse:null,storageAtSave:null};
    window.__layoutRaceOriginal=original;
    window.fetch=async function(input,init) {
      const url=typeof input==='string'?input:input.url;
      const method=String(init?.method||input?.method||'GET').toUpperCase();
      const target=new URL(url,location.href).pathname==='/api/studio/workspaces/'+encodeURIComponent(window.__layoutRaceWorkspaceId);
      const state=window.__layoutRace;
      if(target && method==='GET' && !state.getEntered) {
        state.getEntered=true;state.storageAtSave=storage();
        await new Promise(resolve=>state.releaseGet=resolve);
      }
      if(target && method==='PATCH' && !state.patchEntered) {
        state.patchEntered=true;state.request=JSON.parse(init.body);
        await new Promise(resolve=>state.releasePatch=resolve);
        const response=await original(input,init);
        const body=await response.clone().json();
        state.actualResponse={status:response.status,body};
        if(state.mode==='mismatch' && response.ok) {
          const bad=JSON.parse(JSON.stringify(old));
          bad.version=body.workspace.version;
          state.response={status:200,body:{workspace:bad}};
          return new Response(JSON.stringify(state.response.body),{status:200,headers:{'Content-Type':'application/json'}});
        }
        state.response={status:response.status,body};
        return response;
      }
      return original(input,init);
    };
  `, mode, oldWorkspace);
  await js('window.__layoutRaceWorkspaceId=arguments[0]', studioId);
}
async function triggerStaleHydration() {
  // Invoke the real application's hydration bridge, bypassing only this test's
  // outer hold. Capture the stored state on each side of the completed GET.
  return asyncJs(`var done=arguments[arguments.length-1],keys=['studioflow.activeSceneId','studioflow.studioScenes','studioflow.customLayouts'];var snapshot=()=>Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)]));var before=snapshot();window.__layoutRaceOriginal('/api/studio/workspaces/'+encodeURIComponent(window.__layoutRaceWorkspaceId),{credentials:'same-origin'}).then(async r=>{var body=await r.json();done({status:r.status,before,after:snapshot(),workspace:body.workspace})}).catch(e=>done({error:String(e)}));`);
}
async function restoreFetch() { await js('window.fetch=window.__layoutRaceOriginal'); }
async function saveWithRace(label, draft, sceneId, mode = 'normal', oldWorkspace = null) {
  const before = oldWorkspace || await serverWorkspace();
  await installRace(mode, before);
  if (label === 'Save as new') {
    await js('window.__layoutOriginalPrompt=window.prompt;window.prompt=()=>arguments[0]', `QA race ${runId}`);
    await button(label);
    await js('window.prompt=window.__layoutOriginalPrompt;delete window.__layoutOriginalPrompt');
  } else await button(label);
  await wait('save GET held before hydration', () => js('return window.__layoutRace.getEntered'));
  check(`${label}: editor remains open while persistence is pending`, await editorOpen());
  const competing = await triggerStaleHydration();
  check(`${label}: old server response hydrates before save constructs PATCH`, competing.status === 200 && !sameGeometry(cameraFromConfig(competing.workspace?.state?.configuration, sceneId), draft), JSON.stringify({status:competing.status,version:competing.workspace?.version}));
  const atSave = await js('return window.__layoutRace.storageAtSave');
  const changedKeys = Object.keys(atSave).filter(key => competing.before[key] !== atSave[key] || competing.after[key] !== atSave[key]);
  check(`${label}: hydration does not replace Scene or catalog in browser storage`, changedKeys.length === 0, `Changed keys: ${changedKeys.join(', ')}`);
  check(`${label}: draft remains visible after competing hydration`, sameGeometry(await camera(), draft));
  await js('window.__layoutRace.releaseGet()');
  await wait('save PATCH held', () => js('return window.__layoutRace.patchEntered'));
  check(`${label}: editor stays open while PATCH is pending`, await editorOpen());
  // The request below is seen before the bridge's own media transformation.
  // The independent server snapshot is the proof of what was persisted, not
  // a claim that this intercepted body is the final network payload.
  const captured = await js('return window.__layoutRace.request');
  check(`${label}: pre-bridge request identifies the active Scene`, captured?.state?.configuration?.activeSceneId === sceneId, JSON.stringify(captured?.state?.configuration?.activeSceneId));
  check(`${label}: pre-bridge request contains edited camera geometry`, sameGeometry(cameraFromConfig(captured?.state?.configuration, sceneId), draft), JSON.stringify(cameraFromConfig(captured?.state?.configuration, sceneId)));
  await js('window.__layoutRace.releasePatch()');
  await wait('save response captured', () => js('return window.__layoutRace.response'));
  const {response, actualResponse} = await js('return {response:window.__layoutRace.response,actualResponse:window.__layoutRace.actualResponse}');
  const actual = await serverWorkspace();
  check(`${label}: actual PATCH response contains edited geometry`, actualResponse.status === 200 && sameGeometry(cameraFromConfig(actualResponse.body?.workspace?.state?.configuration, sceneId), draft));
  check(`${label}: independent server snapshot contains edited geometry`, sameGeometry(cameraFromConfig(actual.state?.configuration, sceneId), draft));
  check(`${label}: actual server revision advanced`, Number(actual.version) > Number(before.version));
  if (mode === 'mismatch') {
    check('HTTP 200 mismatch is returned only after real PATCH advances the server', response.status === 200 && !sameGeometry(cameraFromConfig(response.body?.workspace?.state?.configuration, sceneId), draft) && Number(response.body.workspace.version) === Number(actual.version));
    await wait('retryable mismatch error', () => js('return document.querySelector(".layout-editor-help[role=alert]")?.textContent'));
    check('mismatched HTTP 200 keeps editor open', await editorOpen());
    check('mismatched HTTP 200 keeps edited geometry visible', sameGeometry(await camera(), draft));
    const message = await js('return document.querySelector(".layout-editor-help[role=alert]")?.textContent || ""');
    check('mismatched HTTP 200 displays a retryable error', /sav|persist|match|retry|again/i.test(message), message);
  } else {
    check(`${label}: response identifies the same Studio`, response.body?.workspace?.id === studioId);
    await wait(`${label}: editor closes after verified persistence`, async () => !(await editorOpen()));
    if (label === 'Save as new') check('Save as new persisted the custom layout catalog', actual.state.configuration.customLayouts?.some(l => l.name === `QA race ${runId}` && sameGeometry(l.slots?.find(s => s.kind === 'camera'), draft)));
  }
  await restoreFetch();
}
async function retryAfterMismatch(draft, sceneId) {
  // A valid retry may confirm the already committed version by GET instead of
  // issuing a second PATCH. In either case check the independent server state.
  await button('Save');
  await wait('retry closes only after confirmation', async () => !(await editorOpen()));
  const actual = await serverWorkspace();
  check('retry after real version advance preserves edited server geometry', sameGeometry(cameraFromConfig(actual.state?.configuration, sceneId), draft));
}
async function hardRefreshAndCheck(draft, sceneId, label) {
  const previousOrigin = await js('return performance.timeOrigin');
  // The disposable Firefox profile has disk and memory cache disabled. A
  // WebDriver navigation refresh is therefore the deterministic hard-refresh
  // equivalent across macOS/headless Firefox; synthetic Command+Shift+R key
  // chords are not delivered consistently by GeckoDriver.
  await driver.navigate().refresh();
  await wait('hard refresh completes', () => js(`return performance.timeOrigin > arguments[0] && document.readyState === 'complete' && performance.getEntriesByType('navigation')[0]?.type === 'reload'`, previousOrigin));
  check(`${label}: Firefox reloads with cache disabled`, true);
  await openWorkspace();
  const actual = await serverWorkspace();
  const browserScene = await js(`var id=arguments[0],s=JSON.parse(localStorage.getItem('studioflow.studioScenes')||'[]');return s.find(x=>x.id===id)||null`, sceneId);
  check(`${label}: reopen retains geometry in browser and server`, sameGeometry(browserScene?.customLayout?.slots?.find(s=>s.kind==='camera'), draft) && sameGeometry(cameraFromConfig(actual.state.configuration, sceneId), draft));
  await openEditor();
  check(`${label}: reopened editor renders the saved camera geometry`, sameGeometry(await camera(), draft), JSON.stringify(await camera()));
  await button('Cancel');
  await wait('close reopened editor', async () => !(await editorOpen()));
}

try {
  if (![binary, gecko, credentialsPath].every(existsSync)) throw new Error('Firefox Developer Edition, geckodriver, or synthetic credentials are unavailable.');
  const credentials = JSON.parse(readFileSync(credentialsPath, 'utf8'));
  const account = credentials.accounts?.test_admin;
  if (account?.username !== 'tpi_test_admin' || !account.password) throw new Error('The required synthetic test_admin identity is unavailable.');
  mkdirSync(join(temp, 'profile'));
  const options = new firefox.Options().setBinary(binary).setProfile(join(temp, 'profile')).addArguments('-headless', '-no-remote', '-new-instance')
    .setPreference('media.navigator.streams.fake', true).setPreference('media.navigator.permission.disabled', true)
    .setPreference('browser.cache.disk.enable', false).setPreference('browser.cache.memory.enable', false);
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(options).setFirefoxService(new firefox.ServiceBuilder(gecko)).build();
  await driver.manage().setTimeouts({ pageLoad: 30000, script: 30000 });
  await driver.manage().window().setRect({ width: 1440, height: 1000 });
  await driver.get(`${base}/member-login.html`);
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(account) });
  check('synthetic test_admin login succeeds', login.status === 200, `HTTP ${login.status}`);
  broadcastId = `tpi-layout-race-${runId}`;
  const title = `QA layout race ${runId}`;
  studioTitle = title;
  const fixture = {
    broadcast: { id: broadcastId, title, description: 'Disposable layout persistence regression', status: 'draft', visibility: 'private' },
    settings: { programOrientation: 'landscape', recordingDestination: 'browser', keepLocalBackup: true, saveAutomatically: true },
    configuration: { activeSceneId: 'scene-1', studioScenes: [
      { id: 'intro', kind: 'intro', title: 'Intro Video', layout: 'Speaker view' },
      { id: 'scene-1', kind: 'demo', title: 'Scene 1', layout: 'Speaker view' },
      { id: 'scene-2', kind: 'demo', title: 'Scene 2', layout: 'Group discussion' },
      { id: 'outro', kind: 'outro', title: 'Outro Video', layout: 'Speaker view' }
    ], customLayouts: [] }
  };
  const created = await api('/api/studio/workspaces', { method: 'POST', body: JSON.stringify({ title, localBroadcastId: broadcastId, state: fixture }) });
  studioId = created.body?.workspace?.id || '';
  check('unique synthetic server Studio created', created.status === 201 && Boolean(studioId), `HTTP ${created.status}`);
  await openWorkspace();
  const host = await driver.findElement(By.css('.owner-participant-card'));
  if (!(await host.getAttribute('class')).includes('on-stage')) {
    await driver.findElement(By.css('.owner-participant-card .participant-stage-action')).click();
    await wait('synthetic host on stage', () => js(`return !!document.querySelector('.owner-participant-card.on-stage')`));
  }
  const cinema = await driver.findElement(By.css('.layout-strip .layout-button[aria-label="Cinema layout"]'));
  await cinema.click();
  await wait('Cinema selection', () => js(`return document.querySelector('.layout-strip .layout-button[aria-label="Cinema layout"]')?.getAttribute('aria-pressed') === 'true'`));
  const cinemaState = await js(`var b=document.querySelector('.layout-strip .layout-button[aria-label="Cinema layout"]'), id=JSON.parse(localStorage.getItem('studioflow.activeSceneId')||'""'), scenes=JSON.parse(localStorage.getItem('studioflow.studioScenes')||'[]');return {selected:b.classList.contains('selected'),pressed:b.getAttribute('aria-pressed'),sceneId:id,layout:scenes.find(s=>s.id===id)?.layout,stage:document.querySelector('.program-live-grid')?.className};`);
  const sceneId = cinemaState.sceneId;
  check('Cinema click visibly selects and applies the active Scene layout', cinemaState.selected && cinemaState.pressed === 'true' && cinemaState.layout === 'Cinema layout' && cinemaState.stage?.includes('layout-cinema'), JSON.stringify(cinemaState));
  await openEditor();
  check('Edit layout opens from the tray', await editorOpen());
  await button('Cancel');
  await wait('Cancel closes editor', async () => !(await editorOpen()));
  check('Cancel closes the editor', !(await editorOpen()));
  await openEditor();
  await driver.actions({ async: true }).sendKeys(Key.ESCAPE).perform();
  const escapeClosed = await wait('Escape closes editor', async () => !(await editorOpen()), 2500).catch(() => false);
  checks.push({ name: 'Escape closes the editor', passed: Boolean(escapeClosed), ...(escapeClosed ? {} : { detail: 'Editor remained open after Escape' }) });
  // Continue to diagnose persistence after recording an Escape failure.
  if (!escapeClosed) { await button('Cancel'); await wait('Cancel after Escape', async () => !(await editorOpen())); }
  await openEditor();
  const draft = await dragAndResize();
  await sleep(1800); // Allow unrelated autosaves to settle before capturing the prior revision.
  await saveWithRace('Save', draft, sceneId);

  await hardRefreshAndCheck(draft, sceneId, 'Save');
  await openEditor();
  const mismatchDraft = await dragAndResize();
  const old = await serverWorkspace();
  await saveWithRace('Save', mismatchDraft, sceneId, 'mismatch', old);
  await retryAfterMismatch(mismatchDraft, sceneId);
  await openEditor();
  const newDraft = await dragAndResize();
  await saveWithRace('Save as new', newDraft, sceneId);
  await hardRefreshAndCheck(newDraft, sceneId, 'Save as new');
} catch (error) {
  checks.push({ name: 'workflow completed', passed: false, detail: error.message });
} finally {
  if (driver) await driver.quit().catch(() => {});
  rmSync(temp, { recursive: true, force: true });
}
const failed = checks.filter(item => !item.passed);
console.log(JSON.stringify({ suite: 'TPI-STUDIOFLOW-LAYOUT-SAVE-RACE', base, syntheticStudio: studioId || null, passed: checks.length - failed.length, failed: failed.length, checks }, null, 2));
process.exitCode = failed.length ? 1 : 0;
