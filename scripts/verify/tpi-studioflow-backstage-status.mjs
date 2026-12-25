#!/usr/bin/env node
// Real host-stage regression against the official local Worker. This creates
// one uniquely named synthetic workspace; it never opens an existing Studio.
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';

const base = 'http://127.0.0.1:8787';
const account = JSON.parse(readFileSync(resolve('.local-dev/local-auth-credentials.json'), 'utf8')).accounts?.test_admin;
if (account?.username !== 'tpi_test_admin' || !account.password) throw new Error('Synthetic local test_admin account unavailable');
const temp = mkdtempSync(join(tmpdir(), 'tpi-backstage-'));
const profile = join(temp, 'profile'); mkdirSync(profile);
const name = `Synthetic backstage regression ${randomUUID()}`;
const id = `synthetic-backstage-${randomUUID()}`;
const checks = [];
const check = (name, passed, detail = '') => checks.push({ name, passed: !!passed, detail });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let driver;
async function js(code, ...args) { return driver.executeScript(code, ...args); }
async function wait(label, predicate, timeout = 30000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) { try { const value = await predicate(); if (value) return value; } catch {} await sleep(150); }
  throw new Error(`${label} timed out`);
}
async function clickText(text) {
  const buttons = await driver.findElements(By.xpath(`//button[normalize-space(.)='${text}']`));
  if (!buttons.length) throw new Error(`${text} button missing`);
  await buttons[0].click();
}
try {
  const options = new firefox.Options().setBinary('/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox').setProfile(profile)
    .addArguments('-headless', '-no-remote', '-new-instance')
    .setPreference('media.navigator.streams.fake', true).setPreference('media.navigator.audio.fake', true)
    .setPreference('media.navigator.permission.disabled', true).setPreference('media.autoplay.default', 0);
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(options)
    .setFirefoxService(new firefox.ServiceBuilder('/opt/homebrew/bin/geckodriver')).build();
  await driver.manage().window().setRect({ width: 1280, height: 1000 });
  await driver.manage().setTimeouts({ pageLoad: 30000, script: 30000 });
  await driver.get(`${base}/member-login.html`);
  const result = await driver.executeAsyncScript(`const a=arguments[0],done=arguments[arguments.length-1];fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(a)}).then(r=>done(r.status)).catch(e=>done(String(e)));`, account);
  if (result !== 200) throw new Error(`Synthetic login: ${result}`);
  const created = await driver.executeAsyncScript(`const id=arguments[0],name=arguments[1],done=arguments[arguments.length-1];fetch('/api/studio/workspaces',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:name,localBroadcastId:id,state:{broadcast:{id,title:name,status:'draft',visibility:'private'},settings:{programOrientation:'landscape',recordingDestination:'browser',keepLocalBackup:true,saveAutomatically:false,recordBackstageAutomatically:false},configuration:{studioScenes:[{id:'scene-1',kind:'demo',title:'Scene 1',layout:'Speaker view'}]}}})}).then(async r=>done({status:r.status,body:await r.json()})).catch(e=>done({error:String(e)}));`, id, name);
  const workspaceId = created.body?.workspace?.id;
  if (created.status !== 201 || !workspaceId) throw new Error(`Synthetic Studio creation failed: ${created.status}`);
  // Initialize only this disposable profile on a same-origin document that
  // cannot mount a Studio. The app may then open the selected Studio directly
  // or show its Home card, depending on hydration timing.
  await driver.get(`${base}/robots.txt`);
  await js(`localStorage.clear();localStorage.setItem('studioflow.tpiActiveStudioId.v1',arguments[0]);localStorage.setItem('studioflow.route',JSON.stringify('studio'));`, workspaceId);
  await driver.get(`${base}/studio/`);
  const surface = await wait('synthetic Studio or Home card', async () => {
    const active = await js(`return {studio:localStorage.getItem('studioflow.tpiActiveStudioId.v1'),broadcast:JSON.parse(localStorage.getItem('studioflow.activeBroadcastId')||'null'),mounted:!!document.querySelector('.production-bar')};`);
    if (active.mounted) {
      if (active.studio !== workspaceId || active.broadcast !== id) throw new Error('A different Studio is active; refusing to interact.');
      return 'studio';
    }
    const cards = await driver.findElements(By.xpath(`//article[contains(@class,'studio-card')][.//strong[text()='${name}']]//button[normalize-space(.)='Enter Studio']`));
    return cards.length === 1 ? 'home' : false;
  });
  if (surface === 'home') {
    // Only the exact unique synthetic card is eligible for interaction.
    await (await driver.findElement(By.xpath(`//article[contains(@class,'studio-card')][.//strong[text()='${name}']]//button[normalize-space(.)='Enter Studio']`))).click();
  }
  await wait('synthetic Studio', () => js(`return localStorage.getItem('studioflow.tpiActiveStudioId.v1')===arguments[0] && JSON.parse(localStorage.getItem('studioflow.activeBroadcastId')||'null')===arguments[1] && !!document.querySelector('.production-bar .exit-button') && !!document.querySelector('.owner-participant-card');`, workspaceId, id));
  check('unique synthetic Studio active', await js(`return localStorage.getItem('studioflow.tpiActiveStudioId.v1')===arguments[0] && JSON.parse(localStorage.getItem('studioflow.activeBroadcastId')||'null')===arguments[1]`, workspaceId, id));
  // Capture the real fetch result without changing request or response behavior.
  await js(`window.__backstageRequests=[];window.__backstageSignals=[];window.__backstageChannel=new BroadcastChannel('studioflow-room-studio');window.__backstageChannel.onmessage=e=>window.__backstageSignals.push(e.data);const f=window.fetch.bind(window);window.fetch=function(input,init){const url=typeof input==='string'?input:input.url,method=String(init?.method||input?.method||'GET').toUpperCase();if(!url.includes('/api/rooms/')||method!=='POST')return f(input,init);const entry={url,method,payload:init?.body||null,status:null,response:null,error:null};window.__backstageRequests.push(entry);return f(input,init).then(async r=>{entry.status=r.status;entry.response=await r.clone().text();return r},e=>{entry.error=String(e);throw e});};`);
  const card = await driver.findElement(By.css('.owner-participant-card'));
  if (await card.getAttribute('class').then(x => x.includes('on-stage'))) await card.click();
  await wait('host off stage', async () => !(await (await driver.findElement(By.css('.owner-participant-card'))).getAttribute('class')).includes('on-stage'));
  // Use the recording panel control to enable real automatic recording.
  await driver.findElement(By.css('[data-studio-panel-tab="Recording"]')).click();
  await clickText('Recording & Storage');
  const label = await driver.findElement(By.xpath("//label[contains(.,'Record backstage automatically')]"));
  const checkbox = await label.findElement(By.css('input[type=checkbox]'));
  if (await checkbox.isSelected()) await checkbox.click();
  await driver.findElement(By.css('.owner-participant-card')).click();
  await wait('host admission notice', () => js(`return document.body.innerText.includes('Backstage is recorded')`));
  await sleep(600);
  const offState = await js(`return {notice:document.body.innerText.includes('Backstage is recorded'),badge:!!document.querySelector('.backstage-badge'),signals:window.__backstageRequests.filter(e=>e.payload?.includes('"mode":"backstage"'))};`);
  check('host admission shows local backstage notice with automatic recording off', offState.notice);
  check('the notice does not mean backstage recording has started', !offState.badge && offState.signals.length===0);
  await driver.findElement(By.css('.owner-participant-card')).click();
  await wait('host removed', async () => !(await (await driver.findElement(By.css('.owner-participant-card'))).getAttribute('class')).includes('on-stage'));
  await checkbox.click();
  await driver.findElement(By.css('.owner-participant-card')).click();
  await wait('host on stage', async () => (await (await driver.findElement(By.css('.owner-participant-card'))).getAttribute('class')).includes('on-stage'));
  const notice = await wait('backstage recording or error', async () => js(`return {text:document.body.innerText,events:window.__backstageRequests};`).then(x => x.events.some(e => e.payload?.includes('"mode":"backstage"')) ? x : null), 30000).catch(async () => ({text:await js(`return document.body.innerText`)}));
  await sleep(1000);
  const evidence = await js(`return {recording:!!document.querySelector('.backstage-badge'),events:window.__backstageRequests,signals:window.__backstageSignals};`);
  const signal = evidence.events.find(e => { try { const x=JSON.parse(e.payload); return x.type==='show-mode' && x.mode==='backstage'; } catch { return false; } });
  check('host automatic backstage recording badge becomes visible', evidence.recording);
  const matchingSignal = evidence.signals.find(x => x.type === 'show-mode' && x.mode === 'backstage' && x.signalId === (signal && JSON.parse(signal.payload).signalId));
  check('same-browser receiver gets the backstage event', !!matchingSignal);
  check('backstage room signal is posted', !!signal, signal ? JSON.stringify(signal) : `No backstage show-mode POST observed; ${notice.text.slice(-1200)}`);
  check('backstage room signal receives successful API response', !!signal && signal.status >= 200 && signal.status < 300, signal ? JSON.stringify(signal) : `No backstage show-mode POST observed; ${notice.text.slice(-1200)}`);
} catch (error) { check('regression completed', false, error.message); }
finally { if (driver) await driver.quit().catch(() => {}); rmSync(temp, { recursive: true, force: true }); }
console.log(JSON.stringify({ suite:'TPI-STUDIOFLOW-BACKSTAGE-STATUS', checks, passed:checks.filter(x=>x.passed).length, failed:checks.filter(x=>!x.passed).length }, null, 2));
process.exitCode = checks.some(x=>!x.passed) ? 1 : 0;
