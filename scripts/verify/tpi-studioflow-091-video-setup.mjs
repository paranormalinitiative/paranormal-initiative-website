#!/usr/bin/env node
// TPI-STUDIOFLOW-091: isolated Firefox Developer Edition and synthetic capture.
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';

const base = process.env.TPI_091_BASE_URL || 'http://127.0.0.1:5175';
const authenticated = process.env.TPI_091_AUTHENTICATED === '1';
const appUrl = authenticated ? `${base}/studio/` : `${base}/`;
const quietInput = process.env.TPI_091_QUIET_INPUT === '1';
const silentInput = process.env.TPI_091_QUIET_INPUT === 'silent';
const profile = join(mkdtempSync(join(tmpdir(), 'tpi-091-')), 'profile');
mkdirSync(profile, { recursive: true });
const opts = new firefox.Options().setBinary(process.env.TPI_FIREFOX_BINARY || '/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox').setProfile(profile).addArguments('-headless', '-no-remote', '-new-instance')
  .setPreference('media.navigator.streams.fake', true).setPreference('media.navigator.audio.fake', true)
  .setPreference('media.navigator.permission.disabled', true)
  // Match the stricter Firefox policy that suspends a Web Audio context when
  // setup auto-connects after the transient click activation has expired.
  .setPreference('media.autoplay.default', 5).setPreference('media.autoplay.blocking_policy', 2);
const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(opts).setFirefoxService(new firefox.ServiceBuilder(process.env.TPI_GECKODRIVER || '/opt/homebrew/bin/geckodriver')).build();
const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, passed: Boolean(ok), detail: ok ? '' : String(detail) });
const js = (script, ...args) => driver.executeScript(script, ...args);
async function wait(description, predicate, ms = 30000) {
  const until = Date.now() + ms;
  while (Date.now() < until) { try { const value = await predicate(); if (value) return value; } catch {} await new Promise(r => setTimeout(r, 200)); }
  throw new Error(`${description} timed out`);
}
async function button(label) {
  return js("var b=Array.from(document.querySelectorAll('button')).find(x=>x.textContent.trim()===arguments[0]); if(!b)return false;b.click();return true;", label);
}
// StudioFlow Home isolation. A mounted Studio view persists studioflow.route and
// the active Studio identity, so writing "home" into localStorage from inside
// the running SPA races the application: the reload can boot straight back into
// the Studio workspace and Home never renders. Reset only this disposable
// profile's StudioFlow routing/capture keys from a same-origin document that
// runs no application code, then navigate to Home explicitly and wait for the
// rendered shell before looking for controls.
async function resetStudioFlowState(microphoneDeviceId) {
  await driver.get(`${base}/robots.txt`);
  await js(`
    ['studioflow.route','studioflow.microphoneDeviceId','studioflow.tpiActiveStudioId.v1',
     'studioflow.activeBroadcastId','studioflow.activeStudioId','studioflow.tpiWorkspaceCache.v2']
      .forEach(key => localStorage.removeItem(key));
    localStorage.setItem('studioflow.route', JSON.stringify('home'));
    if (arguments[0]) localStorage.setItem('studioflow.microphoneDeviceId', arguments[0]);
  `, microphoneDeviceId);
}
async function openCleanHome(label, microphoneDeviceId = null) {
  // A fresh document can still boot into a Studio workspace restored from the
  // server, which opens a capture stream before this suite installs its
  // getUserMedia recorder and makes the entry look like a reused stream. Land
  // on Home through repeated deliberate navigations, using the application's
  // own exit path when a workspace is restored, and refuse to continue from a
  // workspace that never clears.
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await resetStudioFlowState(microphoneDeviceId);
    await driver.get(appUrl);
    await wait(`${label} application shell`, async () => js("return document.readyState==='complete' && !!document.querySelector('#root') && document.querySelector('#root').childElementCount>0"), 20000);
    if (!(await js("return document.querySelectorAll('.production-bar').length"))) {
      await wait(label, async () => js("return !!Array.from(document.querySelectorAll('button')).find(function(button){return button.textContent.indexOf('Record without going live')!==-1 && button.getClientRects().length>0;})") && js("return document.querySelectorAll('.home-page').length===1 && document.querySelectorAll('.production-bar').length===0"));
      return;
    }
    await js("var exit=document.querySelector('.production-bar .exit-button');if(exit)exit.click();");
    await js("var home=Array.from(document.querySelectorAll('button')).find(function(button){return button.textContent.trim()==='Back to Home';});if(home)home.click();");
    await wait(`${label} studio exit`, async () => js("return !document.querySelector('.production-bar')"), 15000).catch(() => false);
  }
  throw new Error(`${label}: a Studio workspace kept being restored instead of Home`);
}
async function installGetUserMediaRecorder() {
  await js(`
    window.__tpiGetUserMediaCalls = [];
    const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      window.__tpiGetUserMediaCalls.push(JSON.parse(JSON.stringify(constraints)));
      if (constraints?.audio?.deviceId?.exact === 'stale-microphone-device') {
        throw new DOMException('The saved microphone is no longer available.', 'OverconstrainedError');
      }
      return originalGetUserMedia(constraints);
    };
  `);
}
try {
  await driver.manage().setTimeouts({ pageLoad: 30000, script: 30000 });
  await driver.manage().window().setRect({ width: 1280, height: 900 });
  if (authenticated) {
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw new Error('Authenticated fixture must use loopback');
    const credentials = JSON.parse(readFileSync(process.env.TPI_FIREFOX_CREDENTIALS_FILE || new URL('../../.local-dev/local-auth-credentials.json', import.meta.url), 'utf8'));
    await driver.get(base + '/member-login.html');
    const login = await driver.executeAsyncScript("var account=arguments[0],done=arguments[arguments.length-1];fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(account)}).then(r=>done(r.status)).catch(e=>done(String(e)));", credentials.accounts.test_admin);
    if (login !== 200) throw new Error('Disposable login failed: ' + login);
    await driver.get(base + '/studio/');
    await wait('application', async () => (await driver.findElements(By.css('.home-page, .production-bar'))).length);
    await js("document.body.click();var exit=document.querySelector('.production-bar .exit-button');if(exit)exit.click();");
    await button('Back to Home');
  } else await driver.get(base + '/');
  await wait('home', async () => (await driver.findElements(By.xpath("//button[contains(., 'Record without going live')]"))).length);
  // This suite verifies first-capture behavior. Earlier authenticated
  // acceptance can leave the SPA with an already-open media stream before
  // this test installs its getUserMedia recorder, so the run continues from a
  // deliberate, freshly navigated Home state with no saved microphone choice.
  await openCleanHome('clean home');
  // Negative control for the race: Home must be the rendered surface, not a
  // restored Studio workspace that merely happens to expose the setup entry.
  check('clean home is the rendered Home surface, not a restored Studio', await js("return document.querySelectorAll('.home-page').length===1 && document.querySelectorAll('.production-bar').length===0 && document.querySelectorAll('.right-rail').length===0"));
  await installGetUserMediaRecorder();
  if (quietInput || silentInput) {
    await js(`
      const originalEnumerateDevices = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
      window.__tpiOriginalEnumerateDevices = originalEnumerateDevices;
      navigator.mediaDevices.enumerateDevices = async () => {
        const devices = await originalEnumerateDevices();
        return [
          { kind: 'audioinput', deviceId: 'rode-connect-silent', groupId: 'rode-virtual', label: 'RØDE Connect System' },
          { kind: 'audioinput', deviceId: 'external-default', groupId: 'physical-default', label: 'External Microphone' },
          ...devices.filter(device => device.kind !== 'audioinput')
        ];
      };
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    `);
    await new Promise(resolve => setTimeout(resolve, 400));
    // Start a deliberately quiet microphone source in the next trusted click.
    // At this amplitude byte-domain samples round to silence, while float
    // samples preserve the waveform for the actual StudioFlow meter.
    await js(`
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      document.addEventListener('pointerdown', () => {
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const quietDestination = context.createMediaStreamDestination();
        const silentDestination = context.createMediaStreamDestination();
        oscillator.frequency.value = 220;
        gain.gain.value = 0.001;
        oscillator.connect(gain).connect(quietDestination);
        oscillator.start();
        void context.resume();
        window.__quietInputContext = context;
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const requestedId = constraints.audio?.deviceId?.exact || '';
          const browserConstraints = requestedId === 'rode-connect-silent' || requestedId === 'external-default'
            ? { ...constraints, audio: { ...constraints.audio, deviceId: undefined } }
            : constraints;
          if (requestedId === 'rode-connect-silent') await new Promise(resolve => setTimeout(resolve, 350));
          const stream = await originalGetUserMedia(browserConstraints);
          if (constraints.audio) {
            stream.getAudioTracks().forEach(track => { stream.removeTrack(track); track.stop(); });
            const useSilentRoute = requestedId === 'rode-connect-silent' || ${silentInput};
            const track = (useSilentRoute ? silentDestination : quietDestination).stream.getAudioTracks()[0].clone();
            const deviceId = useSilentRoute ? 'rode-connect-silent' : 'external-default';
            const label = useSilentRoute ? 'RØDE Connect System' : 'External Microphone';
            const originalSettings = track.getSettings.bind(track);
            Object.defineProperty(track, 'label', { configurable: true, value: label });
            track.getSettings = () => ({ ...originalSettings(), deviceId });
            stream.addTrack(track);
          }
          return stream;
        };
      }, { once: true, capture: true });
    `);
  }
  await driver.findElement(By.xpath("//button[contains(., 'Record without going live')]")).click();
  await wait('recording modal', async () => await button('Continue to setup'));
  await wait('setup', async () => (await driver.findElements(By.css('.setup-page .setup-form'))).length);
  await wait('microphone capture', async () => js("var v=document.querySelector('.setup-page video');return !!(v&&v.srcObject&&v.srcObject.getAudioTracks().length&&v.srcObject.getVideoTracks().length)"));
  const firstAudioRequest = await js("return window.__tpiGetUserMediaCalls.find(call => call && call.audio) || null");
  check('initial microphone capture follows the operating system default', Boolean(firstAudioRequest) && !firstAudioRequest.audio.deviceId, JSON.stringify(firstAudioRequest));
  const initial = await js("var s=document.querySelector('.setup-page'); var v=s.querySelector('video'); return {fx:s.querySelectorAll('.voice-fx-panel').length, text:s.innerText, audio:v.srcObject.getAudioTracks()[0].readyState,video:v.srcObject.getVideoTracks()[0].readyState, selects:Array.from(s.querySelectorAll('.device-strip select')).map(x=>x.getAttribute('aria-label'))}");
  check('setup has no Voice FX interface', initial.fx === 0 && !/Voice FX could not start/.test(initial.text));
  check('camera and microphone capture are live', initial.audio === 'live' && initial.video === 'live', JSON.stringify(initial));
  check('camera microphone and speaker selectors remain', ['Camera','Microphone','Speaker'].every(x => initial.selects.includes(x)), JSON.stringify(initial.selects));
  const blockedMeter = await js("var row=document.querySelector('.setup-form .meter-row');var activate=Array.from(document.querySelectorAll('.meter-resume-notice button')).find(x=>x.textContent.trim()==='Activate microphone meter');return {state:row?.dataset.audioMeterState||'',activate:Boolean(activate)};");
  check('auto-connected microphone reports the meter state', quietInput || silentInput ? blockedMeter.state === 'running' || blockedMeter.state === 'suspended' && blockedMeter.activate : blockedMeter.state === 'suspended' && blockedMeter.activate, JSON.stringify(blockedMeter));
  if (blockedMeter.activate) await driver.findElement(By.css('.meter-resume-notice button')).click();
  await wait('audio meter enters running state after user activation', async () => js("return document.querySelector('.setup-form .meter-row')?.dataset.audioMeterState==='running'"), 10000).catch(() => false);
  check('trusted setup interaction resumes the microphone meter', await js("return document.querySelector('.setup-form .meter-row')?.dataset.audioMeterState==='running'"));
  const grantedMicrophone = await js("var s=document.querySelector('select[aria-label=Microphone]');var t=document.querySelector('.setup-page video').srcObject.getAudioTracks()[0];return {selected:s.value,deviceId:t.getSettings().deviceId||'',label:t.label,status:document.querySelector('.setup-form .pill')?.textContent||''}");
  check('microphone selector matches the track Firefox granted', Boolean(grantedMicrophone.deviceId) && grantedMicrophone.selected === grantedMicrophone.deviceId, JSON.stringify(grantedMicrophone));
  check('connected status names the captured microphone track', Boolean(grantedMicrophone.label) && grantedMicrophone.status.includes(grantedMicrophone.label), JSON.stringify(grantedMicrophone));
  const meter = silentInput ? 0 : await wait('audio meter responds to synthetic microphone', async () => js("return parseInt(document.querySelector('.setup-form .meter').style.getPropertyValue('--level'),10)||0"), 20000).catch(() => 0);
  if (!silentInput) check(quietInput ? 'microphone meter responds to quiet input' : 'microphone meter responds to synthetic audio', meter > 0, meter);
  if (!quietInput && !silentInput) {
    await js("var s=document.querySelector('.setup-mic-level input[type=range]');var set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(s,'0');s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));");
    await wait('setup program microphone meter reaches zero', async () => js("var meter=parseInt(document.querySelector('.setup-form .meter').style.getPropertyValue('--level'),10)||0;var bar=parseInt(document.querySelector('.mic-check-bar i')?.style.height,10)||0;return meter===0&&bar===0"), 10000);
    const mutedSetup = await js("return {meter:parseInt(document.querySelector('.setup-form .meter').style.getPropertyValue('--level'),10)||0,bar:parseInt(document.querySelector('.mic-check-bar i')?.style.height,10)||0,status:document.querySelector('.setup-form .pill')?.textContent||'',rawSignalMissing:Array.from(document.querySelectorAll('.setup-page .meter-resume-notice')).some(function(node){return !node.querySelector('button')})}");
    check('zero Mic volume silences every creator setup meter', mutedSetup.meter === 0 && mutedSetup.bar === 0 && mutedSetup.status.includes('program muted') && !mutedSetup.rawSignalMissing, JSON.stringify(mutedSetup));
    await js("var s=document.querySelector('.setup-mic-level input[type=range]');var set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(s,'100');s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));");
    await wait('setup program microphone meter restores after volume raise', async () => js("return (parseInt(document.querySelector('.setup-form .meter').style.getPropertyValue('--level'),10)||0)>0"), 10000);
    check('raising Mic volume restores the creator setup meter', await js("return (parseInt(document.querySelector('.setup-form .meter').style.getPropertyValue('--level'),10)||0)>0"));
  }
  if (quietInput) check('quiet input does not trigger the no-signal warning', !(await js("return !!document.querySelector('.setup-page .meter-resume-notice')")));
  if (quietInput) {
    await js("var s=document.querySelector('select[aria-label=Microphone]');s.value='rode-connect-silent';s.dispatchEvent(new Event('change',{bubbles:true}));");
    await wait('explicit virtual microphone capture', async () => js("return document.querySelector('.setup-page video').srcObject.getAudioTracks()[0]?.getSettings().deviceId==='rode-connect-silent'"), 10000);
    const virtualWarning = await wait('RØDE virtual routing warning', async () => js("return Array.from(document.querySelectorAll('.setup-page .meter-resume-notice')).map(node=>node.textContent).find(text=>text.includes('RØDE Connect')&&text.includes('routing'))||''"), 10000).catch(() => '');
    check('explicit virtual microphone selection is persisted', await js("return localStorage.getItem('studioflow.microphoneDeviceId')==='rode-connect-silent'"));
    check('silent RØDE virtual device receives routing guidance', Boolean(virtualWarning), virtualWarning);
    await js("var s=document.querySelector('select[aria-label=Microphone]');s.value='external-default';s.dispatchEvent(new Event('change',{bubbles:true}));");
    await wait('working microphone restored', async () => js("var v=document.querySelector('.setup-page video');var m=parseInt(document.querySelector('.setup-form .meter').style.getPropertyValue('--level'),10)||0;return v.srcObject.getAudioTracks()[0]?.getSettings().deviceId==='external-default'&&m>0"), 10000);
    check('working microphone choice replaces the virtual preference', await js("return localStorage.getItem('studioflow.microphoneDeviceId')==='external-default'"));
    await js("navigator.mediaDevices.dispatchEvent(new Event('devicechange'));");
    await new Promise(resolve => setTimeout(resolve, 500));
    const afterRefresh = await js("var s=document.querySelector('select[aria-label=Microphone]');var t=document.querySelector('.setup-page video').srcObject.getAudioTracks()[0];return {selected:s.value,active:t.getSettings().deviceId,stored:localStorage.getItem('studioflow.microphoneDeviceId')}");
    check('device refresh preserves the explicit working microphone', afterRefresh.selected === 'external-default' && afterRefresh.active === 'external-default' && afterRefresh.stored === 'external-default', JSON.stringify(afterRefresh));
    await js("var s=document.querySelector('select[aria-label=Microphone]');s.value='rode-connect-silent';s.dispatchEvent(new Event('change',{bubbles:true}));");
    await new Promise(resolve => setTimeout(resolve, 75));
    await js("var s=document.querySelector('select[aria-label=Microphone]');s.value='external-default';s.dispatchEvent(new Event('change',{bubbles:true}));");
    await wait('latest microphone selection wins', async () => js("return document.querySelector('.setup-page video').srcObject.getAudioTracks()[0]?.getSettings().deviceId==='external-default'"), 10000);
    await new Promise(resolve => setTimeout(resolve, 500));
    const afterRace = await js("var s=document.querySelector('select[aria-label=Microphone]');var t=document.querySelector('.setup-page video').srcObject.getAudioTracks()[0];return {selected:s.value,active:t.getSettings().deviceId,stored:localStorage.getItem('studioflow.microphoneDeviceId')}");
    check('slower stale capture cannot replace the latest microphone choice', afterRace.selected === 'external-default' && afterRace.active === 'external-default' && afterRace.stored === 'external-default', JSON.stringify(afterRace));
  }
  if (silentInput) {
    const warning = await wait('silent microphone warning', async () => js("return Array.from(document.querySelectorAll('.setup-page .meter-resume-notice')).map(node => node.textContent).find(text => text.includes('No input level detected')) || ''"), 10000).catch(() => '');
    check('connected silent microphone is reported as no level detected', warning.includes('No input level detected'), warning);
  }
  if (!quietInput && !silentInput) {
    await openCleanHome('home after preference reload', grantedMicrophone.deviceId);
    await installGetUserMediaRecorder();
    await driver.findElement(By.xpath("//button[contains(., 'Record without going live')]")).click();
    await wait('recording modal after preference reload', async () => await button('Continue to setup'));
    await wait('setup after preference reload', async () => (await driver.findElements(By.css('.setup-page .setup-form'))).length);
    await wait('microphone capture after preference reload', async () => js("var v=document.querySelector('.setup-page video');return !!(v&&v.srcObject&&v.srcObject.getAudioTracks().length)"));
    const restoredPreference = await js("var call=window.__tpiGetUserMediaCalls.find(item=>item&&item.audio);var s=document.querySelector('select[aria-label=Microphone]');var t=document.querySelector('.setup-page video').srcObject.getAudioTracks()[0];return {requested:call?.audio?.deviceId?.exact||'',selected:s.value,active:t.getSettings().deviceId||'',stored:localStorage.getItem('studioflow.microphoneDeviceId')||''}");
    check('explicit microphone preference survives an application reload', restoredPreference.requested === grantedMicrophone.deviceId && restoredPreference.selected === grantedMicrophone.deviceId && restoredPreference.active === grantedMicrophone.deviceId && restoredPreference.stored === grantedMicrophone.deviceId, JSON.stringify(restoredPreference));
    await openCleanHome('home after stale preference reload', 'stale-microphone-device');
    await installGetUserMediaRecorder();
    await driver.findElement(By.xpath("//button[contains(., 'Record without going live')]")).click();
    await wait('recording modal after stale preference reload', async () => await button('Continue to setup'));
    await wait('setup after stale preference reload', async () => (await driver.findElements(By.css('.setup-page .setup-form'))).length);
    await wait('default microphone fallback after stale preference', async () => js("var v=document.querySelector('.setup-page video');return !!(v&&v.srcObject&&v.srcObject.getAudioTracks().length&&localStorage.getItem('studioflow.microphoneDeviceId')===null)"), 10000);
    const staleFallback = await js("var calls=window.__tpiGetUserMediaCalls.filter(item=>item&&item.audio);var s=document.querySelector('select[aria-label=Microphone]');var t=document.querySelector('.setup-page video').srcObject.getAudioTracks()[0];return {first:calls[0]?.audio?.deviceId?.exact||'',usedDefault:calls.slice(1).some(call=>!call.audio.deviceId),selected:s.value,active:t.getSettings().deviceId||'',stored:localStorage.getItem('studioflow.microphoneDeviceId')}");
    check('stale microphone preference falls back to the operating system default', staleFallback.first === 'stale-microphone-device' && staleFallback.usedDefault && staleFallback.selected === staleFallback.active && staleFallback.stored === null, JSON.stringify(staleFallback));
  }
  check('microphone level control exists', (await driver.findElements(By.css('.setup-mic-level input[type=range]'))).length === 1);
  const cameraBefore = await js("return document.querySelector('select[aria-label=Camera]').value");
  const microphoneBefore = await js("return document.querySelector('select[aria-label=Microphone]').value");
  const labels = await driver.findElements(By.css('.setup-form label input:not([type=range])'));
  await labels[0].clear(); await labels[0].sendKeys('QA setup host');
  await labels[1].clear(); await labels[1].sendKeys('QA headline');
  await button('Enter studio');
  await wait('studio environment', async () => (await driver.findElements(By.css('.right-rail'))).length);
  const profileData = await js("return JSON.parse(localStorage.getItem('studioflow.profile')||'{}')");
  check('display name and headline persist on entry', profileData.displayName === 'QA setup host' && profileData.headline === 'QA headline', JSON.stringify(profileData));
  const currentTracks = await js("var v=Array.from(document.querySelectorAll('video')).find(x=>x.srcObject&&x.srcObject.getAudioTracks().length);if(!v)return null;return {audio:v.srcObject.getAudioTracks()[0].getSettings().deviceId,video:v.srcObject.getVideoTracks()[0]?.getSettings().deviceId}");
  check('selected capture devices remain active on entry', Boolean(currentTracks) && (quietInput || silentInput || currentTracks.audio === microphoneBefore) && currentTracks.video === cameraBefore, JSON.stringify(currentTracks));
  await js("var settings=Array.from(document.querySelectorAll('.production-bar button')).find(function(b){return b.querySelector('svg.lucide-settings');});if(!settings)throw new Error('Settings button not found');settings.click();");
  await wait('settings dialog', async () => (await driver.findElements(By.css('.settings-dialog'))).length === 1);
  await js("var audioTab=Array.from(document.querySelectorAll('.settings-tabs button')).find(function(b){return b.textContent.trim()==='Audio';});if(!audioTab)throw new Error('Audio settings tab not found');audioTab.click();");
  await wait('audio settings panel', async () => (await driver.findElements(By.css('.settings-panel .inline-meter .meter'))).length === 1);
  if (silentInput) {
    const settingsWarning = await wait('settings silent microphone warning', async () => js("return Array.from(document.querySelectorAll('.settings-panel .meter-resume-notice')).map(node => node.textContent).find(text => text.includes('No input level detected')) || ''"), 10000).catch(() => '');
    check('Settings reports a connected microphone with no input level', settingsWarning.includes('No input level detected'), settingsWarning);
  } else {
    const settingsMeter = await wait('settings microphone meter responds to synthetic audio', async () => js("return parseInt(document.querySelector('.settings-panel .inline-meter .meter').style.getPropertyValue('--level'),10)||0"), 20000).catch(() => 0);
    check('settings microphone meter responds to synthetic audio', settingsMeter > 0, settingsMeter);
    if (!quietInput) {
      await js("var s=document.querySelector('.settings-panel input[type=range]');var set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(s,'0');s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));");
      await wait('Settings program microphone meter reaches zero', async () => js("return (parseInt(document.querySelector('.settings-panel .inline-meter .meter').style.getPropertyValue('--level'),10)||0)===0"), 10000);
      const mutedSettings = await js("return {meter:parseInt(document.querySelector('.settings-panel .inline-meter .meter').style.getPropertyValue('--level'),10)||0,status:document.querySelector('.settings-panel .audio-status')?.textContent||'',warning:document.querySelector('.settings-panel .meter-resume-notice')?.textContent||''}");
      check('zero Mic volume silences the Settings program meter', mutedSettings.meter === 0 && mutedSettings.status.includes('program muted') && !mutedSettings.warning, JSON.stringify(mutedSettings));
      await js("var s=document.querySelector('.settings-panel input[type=range]');var set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(s,'100');s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));");
      await wait('Settings program microphone meter restores after volume raise', async () => js("return (parseInt(document.querySelector('.settings-panel .inline-meter .meter').style.getPropertyValue('--level'),10)||0)>0"), 10000);
      check('raising Mic volume restores the Settings program meter', await js("return (parseInt(document.querySelector('.settings-panel .inline-meter .meter').style.getPropertyValue('--level'),10)||0)>0"));
    }
  }
  await js("var close=document.querySelector('.settings-titlebar .icon-button');if(close)close.click();");
  await wait('Voice FX navigation', async () => (await driver.findElements(By.css('[data-studio-panel-tab="Voice FX"]'))).length);
  await driver.findElement(By.css('[data-studio-panel-tab="Voice FX"]')).click();
  await wait('in-Studio Voice FX panel', async () => (await driver.findElements(By.css('.voice-fx-panel'))).length);
  check('Voice FX remains available inside Studio', (await driver.findElements(By.css('.voice-fx-panel'))).length > 0);
  const fxReady = await wait('Voice FX processor becomes ready', async () => js("return document.querySelector('.voice-fx-status.ready')?.textContent || ''"), 25000).catch(() => '');
  check('in-Studio Voice FX initializes with synthetic microphone', Boolean(fxReady), fxReady);
  const robot = await js("return Array.from(document.querySelectorAll('.voice-fx-pad')).find(button => button.textContent.includes('Robot')) || null");
  if (robot) {
    await js("Array.from(document.querySelectorAll('.voice-fx-pad')).find(button => button.textContent.includes('Robot'))?.click();");
    const fxActive = await wait('Voice FX effect activation', async () => js("var panel=document.querySelector('.voice-fx-panel');return panel && panel.querySelector('.voice-fx-quick-status small')?.textContent==='Active' && panel.querySelector('.voice-fx-status.ready')"), 10000).catch(() => false);
    check('Voice FX effect can be enabled after processor startup', Boolean(fxActive) && !(await js("return !!document.querySelector('.voice-fx-error')")), await js("return document.querySelector('.voice-fx-error')?.textContent || document.querySelector('.voice-fx-status')?.textContent || ''"));
  } else {
    check('Voice FX effect can be enabled after processor startup', false, 'Robot Voice FX preset missing');
  }
  const hostOptions = await driver.findElements(By.css('.owner-participant-card .scene-menu-trigger'));
  if (hostOptions.length) {
    await hostOptions[0].click();
    const hostMenu = await wait('host options menu', async () => js("var menu=document.querySelector('.host-participant-action-menu'); return menu && getComputedStyle(menu).display !== 'none' && getComputedStyle(menu).visibility !== 'hidden' ? menu : null"), 5000).catch(() => null);
    const hostMenuLayout = await js("var menu=document.querySelector('.host-participant-action-menu'), card=document.querySelector('.owner-participant-card'), mr=menu&&menu.getBoundingClientRect(), cr=card&&card.getBoundingClientRect(); return {visible:!!(menu&&mr&&mr.width&&mr.height),buttons:menu?menu.querySelectorAll('button').length:0,detached:!!(menu&&card&&!card.contains(menu)),belowCard:!!(mr&&cr&&mr.bottom>cr.bottom),withinViewport:!!(mr&&mr.left>=0&&mr.right<=innerWidth+1&&mr.bottom<=innerHeight+1)};");
    check('host three-dot menu floats above the card with all editing actions visible', Boolean(hostMenu) && hostMenuLayout.visible && hostMenuLayout.buttons >= 6 && hostMenuLayout.detached && hostMenuLayout.withinViewport, JSON.stringify(hostMenuLayout));
    await js("document.body.click();");
  } else {
    check('host three-dot menu opens with all editing actions visible', false, 'host menu trigger missing');
  }
  const ownerParticipant = await driver.findElements(By.css('.owner-participant-card'));
  if (ownerParticipant.length) {
    const ownerOnStage = await js("return document.querySelector('.owner-participant-card')?.classList.contains('on-stage') || false");
    if (!ownerOnStage) {
      await js("document.querySelector('.owner-participant-card .participant-stage-action')?.click();");
      await wait('host added to the program stage', async () => js("return document.querySelector('.owner-participant-card')?.classList.contains('on-stage') || false"), 5000).catch(() => null);
    }
  }
  const layoutButton = await driver.findElements(By.css('.layout-strip .layout-button[aria-label="Cinema layout"]'));
  if (layoutButton.length) {
    await layoutButton[0].click();
    const layoutState = await wait('layout selection', async () => js("var button=document.querySelector('.layout-strip .layout-button[aria-label=\"Cinema layout\"]'); return button && button.getAttribute('aria-pressed') === 'true' ? JSON.parse(localStorage.getItem('studioflow.studioScenes')||'[]').find(function(scene){return scene.id===JSON.parse(localStorage.getItem('studioflow.activeSceneId')||'\"\"');})?.layout : null"), 5000).catch(() => null);
    check('stage layout buttons update the active scene', layoutState === 'Cinema layout', String(layoutState));
    const layoutVisual = await wait('single-participant layout framing', async () => js("var grid=document.querySelector('.program-live-grid'); var button=document.querySelector('.layout-strip .layout-button[aria-label=\"Cinema layout\"]'); if(!grid || !button || button.getAttribute('aria-pressed') !== 'true') return null; var style=getComputedStyle(grid); return {className:grid.className,padding:style.padding,backgroundImage:style.backgroundImage,backgroundColor:style.backgroundColor,hostOnStage:!!document.querySelector('.owner-participant-card.on-stage'),activeScene:JSON.parse(localStorage.getItem('studioflow.studioScenes')||'[]').find(function(scene){return scene.id===JSON.parse(localStorage.getItem('studioflow.activeSceneId')||'\"\"');})?.layout||null};"), 5000).catch(() => null);
    const layoutDebug = layoutVisual ?? await js("var grid=document.querySelector('.program-live-grid');var button=document.querySelector('.layout-strip .layout-button[aria-label=\"Cinema layout\"]');return {gridClass:grid?.className||null,pressed:button?.getAttribute('aria-pressed')||null,hostOnStage:!!document.querySelector('.owner-participant-card.on-stage'),activeScene:JSON.parse(localStorage.getItem('studioflow.studioScenes')||'[]').find(function(scene){return scene.id===JSON.parse(localStorage.getItem('studioflow.activeSceneId')||'\"\"');})?.layout||null};");
    check('single-participant Cinema layout changes stage framing without a dark overlay', Boolean(layoutVisual) && layoutVisual.padding !== '0px' && layoutVisual.backgroundImage === 'none' && layoutVisual.backgroundColor === 'rgba(0, 0, 0, 0)', JSON.stringify(layoutDebug));
  } else {
    check('stage layout buttons update the active scene', false, 'layout button missing');
    check('single-participant Cinema layout changes stage framing without a dark overlay', false, 'layout button missing');
  }
  const editLayoutButton = await driver.findElements(By.css('.layout-edit-button[aria-label="Edit custom video layout"]'));
  if (editLayoutButton.length) {
    await editLayoutButton[0].click();
    await wait('custom layout editor', async () => (await driver.findElements(By.css('.layout-editor-overlay[role="dialog"]'))).length === 1, 5000);
    const editorControls = await js("var overlay=document.querySelector('.layout-editor-overlay[role=dialog]');var style=overlay&&getComputedStyle(overlay);var canvas=overlay&&overlay.querySelector('.layout-editor-canvas');var canvasStyle=canvas&&getComputedStyle(canvas);var overlayRect=overlay&&overlay.getBoundingClientRect();var canvasRect=canvas&&canvas.getBoundingClientRect();var fillsStage=!!(overlayRect&&canvasRect&&Math.abs(overlayRect.left-canvasRect.left)<=3&&Math.abs(overlayRect.top-canvasRect.top)<=3&&Math.abs(overlayRect.right-canvasRect.right)<=3&&Math.abs(overlayRect.bottom-canvasRect.bottom)<=3);return {slots:document.querySelectorAll('.layout-editor-slot').length,handles:document.querySelectorAll('.layout-editor-handle').length,save:!!Array.from(document.querySelectorAll('.layout-editor-button')).find(function(button){return button.textContent.trim()==='Save'}),saveAsNew:!!Array.from(document.querySelectorAll('.layout-editor-button')).find(function(button){return button.textContent.includes('Save as new')}),overlayBackground:style&&style.backgroundColor,canvasBackground:canvasStyle&&canvasStyle.backgroundColor,fillsStage:fillsStage,overlayRect:overlayRect&&{width:overlayRect.width,height:overlayRect.height},canvasRect:canvasRect&&{width:canvasRect.width,height:canvasRect.height}};");
    check('custom layout editor opens with drag and resize controls', editorControls.slots > 0 && editorControls.handles >= 8 && editorControls.save && editorControls.saveAsNew, JSON.stringify(editorControls));
    check('custom layout editor keeps the main program stage visible', editorControls.overlayBackground === 'rgba(0, 0, 0, 0)' && editorControls.canvasBackground === 'rgba(0, 0, 0, 0)', JSON.stringify(editorControls));
    check('custom layout editor geometry canvas matches the program stage', editorControls.fillsStage, JSON.stringify(editorControls));
    const cinemaPreset = await js("var slot=document.querySelector('.layout-editor-slot.kind-camera');return slot ? {left:slot.style.left,top:slot.style.top,width:slot.style.width,height:slot.style.height} : null;");
    check('Cinema layout opens with its letterboxed camera geometry', cinemaPreset?.left === '5.7%' && cinemaPreset?.top === '11.1%' && cinemaPreset?.width === '88.6%' && cinemaPreset?.height === '77.8%', JSON.stringify(cinemaPreset));
    await js("var slot=document.querySelector('.layout-editor-slot.kind-camera');if(slot){slot.focus();slot.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));}Array.from(document.querySelectorAll('.layout-editor-button')).find(function(button){return button.textContent.trim()==='Save';})?.click();");
    await wait('Cinema layout save', async () => (await driver.findElements(By.css('.layout-editor-overlay'))).length === 0, 15000);
    const cinemaSaveEvidence = await js("var scenes=JSON.parse(localStorage.getItem('studioflow.studioScenes')||'[]');var active=JSON.parse(localStorage.getItem('studioflow.activeSceneId')||'\"\"');var scene=scenes.find(function(item){return item.id===active;});var snapshots=JSON.parse(localStorage.getItem('studioflow.tpiLocalStudioSnapshots.v1')||'{}');var broadcast=JSON.parse(localStorage.getItem('studioflow.activeBroadcastId')||'\"\"');var entry=Object.values(snapshots).find(function(item){return item&&item.state&&item.state.broadcast&&item.state.broadcast.id===broadcast;});return {layout:scene?.layout||'',hasCustom:Boolean(scene?.customLayout),saved:!!entry?.state?.configuration?.studioScenes?.some(function(item){return item.id===active&&item.customLayout;})};");
    check('Cinema layout Save persists the editable camera geometry', cinemaSaveEvidence.layout === 'Custom: Cinema layout' && cinemaSaveEvidence.hasCustom && cinemaSaveEvidence.saved, JSON.stringify(cinemaSaveEvidence));
    await driver.findElement(By.css('.layout-edit-button[aria-label="Edit custom video layout"]')).click();
    await wait('custom layout editor after Cinema save', async () => (await driver.findElements(By.css('.layout-editor-overlay[role="dialog"]'))).length === 1, 5000);
    const editorPositionBefore = await js("return document.querySelector('.layout-editor-slot.kind-camera')?.style.left || ''");
    await js("var slot=document.querySelector('.layout-editor-slot.kind-camera');if(slot){slot.focus();slot.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));}");
    const editorPositionAfter = await wait('custom layout keyboard nudge', async () => js("return document.querySelector('.layout-editor-slot.kind-camera')?.style.left || ''"), 5000);
    check('custom layout editor nudges a camera slot with the keyboard', editorPositionAfter !== editorPositionBefore, JSON.stringify({before:editorPositionBefore,after:editorPositionAfter}));
    await js("document.querySelector('.layout-editor-add-wrap > button')?.click();");
    await wait('custom layout add menu', async () => (await driver.findElements(By.css('.layout-editor-add-menu.open'))).length === 1, 5000);
    await js("Array.from(document.querySelectorAll('.layout-editor-add-menu button')).find(function(button){return button.textContent.includes('Media slot')})?.click();");
    const editorWithMedia = await wait('custom layout media slot', async () => js("return document.querySelectorAll('.layout-editor-slot.kind-media').length"), 5000);
    check('custom layout editor adds a media slot', editorWithMedia > 0, String(editorWithMedia));
    await js("window.__tpiLayoutPrompt=window.prompt;window.prompt=function(){return 'TPI custom layout';};Array.from(document.querySelectorAll('.layout-editor-button')).find(function(button){return button.textContent.includes('Save as new')})?.click();");
    await wait('custom layout save', async () => (await driver.findElements(By.css('.layout-editor-overlay'))).length === 0, 5000);
    await js("window.prompt=window.__tpiLayoutPrompt;delete window.__tpiLayoutPrompt;return true;");
    const savedCustomLayout = await js("var scenes=JSON.parse(localStorage.getItem('studioflow.studioScenes')||'[]');var active=JSON.parse(localStorage.getItem('studioflow.activeSceneId')||'\"\"');return scenes.find(function(scene){return scene.id===active;})?.customLayout||null;");
    const customLayoutCatalog = await js("var layouts=JSON.parse(localStorage.getItem('studioflow.customLayouts')||'[]');var button=document.querySelector('.layout-strip .layout-button[aria-label=\"Custom: TPI custom layout\"]');return {saved:layouts.some(function(layout){return layout.name==='TPI custom layout'&&layout.slots.some(function(slot){return slot.kind==='media';});}),button:!!button,pressed:button?.getAttribute('aria-pressed')||null};");
    check('custom layout editor saves geometry into the active scene', Boolean(savedCustomLayout) && savedCustomLayout.slots.some((slot) => slot.kind === 'media'), JSON.stringify(savedCustomLayout));
    check('Save as new adds the custom layout to the layout tray', customLayoutCatalog.saved && customLayoutCatalog.button && customLayoutCatalog.pressed === 'true', JSON.stringify(customLayoutCatalog));
    const quickEditButton = await driver.findElements(By.css('.layout-custom-edit-button[aria-label="Edit Custom: TPI custom layout"]'));
    check('saved custom layout exposes a quick edit button', quickEditButton.length === 1, `found ${quickEditButton.length}`);
    if (quickEditButton.length) {
      await quickEditButton[0].click();
      await wait('quick custom layout editor', async () => (await driver.findElements(By.css('.layout-editor-overlay[role="dialog"]'))).length === 1, 5000);
      const quickEditState = await js("var title=document.querySelector('.layout-editor-title span')?.textContent||'';var camera=document.querySelector('.layout-editor-slot.kind-camera');return {title,camera:camera?{left:camera.style.left,top:camera.style.top,width:camera.style.width,height:camera.style.height}:null};");
      check('quick edit reopens the saved custom geometry', quickEditState.title === 'TPI custom layout' && quickEditState.camera?.left, JSON.stringify(quickEditState));
      await button('Cancel');
      await wait('quick custom layout editor closes', async () => (await driver.findElements(By.css('.layout-editor-overlay[role="dialog"]'))).length === 0, 5000);
    }
    const workspaceSaveEvidence = await wait('custom layout workspace save', async () => js("var snapshots=JSON.parse(localStorage.getItem('studioflow.tpiLocalStudioSnapshots.v1')||'{}');var active=JSON.parse(localStorage.getItem('studioflow.activeBroadcastId')||'\"\"');var entry=Object.values(snapshots).find(function(item){return item&&item.state&&item.state.broadcast&&item.state.broadcast.id===active;});var layouts=entry?.state?.configuration?.customLayouts||[];return layouts.some(function(layout){return layout.name==='TPI custom layout';}) ? {snapshot:true,status:document.querySelector('.tpi-studio-status')?.textContent||'',active:active} : null;"), 15000).catch(() => null);
    check('Save as new completes the Studio persistence save', Boolean(workspaceSaveEvidence), JSON.stringify(workspaceSaveEvidence || { status: await js("return document.querySelector('.tpi-studio-status')?.textContent || ''"), snapshots: await js("return Object.keys(JSON.parse(localStorage.getItem('studioflow.tpiLocalStudioSnapshots.v1')||'{}')).length") }));
    const persistedLayoutSlices = await js("var layouts=JSON.parse(localStorage.getItem('studioflow.customLayouts')||'[]');var scenes=JSON.parse(localStorage.getItem('studioflow.studioScenes')||'[]');return {catalog:layouts.some(function(layout){return layout.name==='TPI custom layout';}),scene:scenes.some(function(scene){return scene.customLayout?.name==='TPI custom layout';})};");
    check('saved custom layout remains in both browser configuration slices', persistedLayoutSlices.catalog && persistedLayoutSlices.scene, JSON.stringify(persistedLayoutSlices));
  } else {
    check('custom layout editor opens with drag and resize controls', false, 'Edit layout button missing');
    check('custom layout editor keeps the main program stage visible', false, 'Edit layout button missing');
    check('custom layout editor geometry canvas matches the program stage', false, 'Edit layout button missing');
    check('custom layout editor nudges a camera slot with the keyboard', false, 'Edit layout button missing');
    check('custom layout editor adds a media slot', false, 'Edit layout button missing');
    check('custom layout editor saves geometry into the active scene', false, 'Edit layout button missing');
    check('Save as new adds the custom layout to the layout tray', false, 'Edit layout button missing');
    check('saved custom layout exposes a quick edit button', false, 'Edit layout button missing');
    check('quick edit reopens the saved custom geometry', false, 'Edit layout button missing');
  }
  const sceneOptions = await driver.findElements(By.css('.my-scenes-row button[aria-label="Scene options"]'));
  if (sceneOptions.length) {
    await sceneOptions[0].click();
    await button('Video Clip');
    const videoClipRow = await wait('custom video scene row', async () => js("return document.querySelector('[data-production-kind=video-clip]')"), 5000).catch(() => null);
    if (videoClipRow) {
      await js("document.querySelector('[data-production-kind=video-clip] .scene-item-menu-trigger')?.click();");
      const editVideoLayout = await wait('custom video layout action', async () => js("return Array.from(document.querySelectorAll('.scene-item-context-menu button')).find(button => button.textContent.includes('Edit Video Layout')) || null"), 5000).catch(() => null);
      if (editVideoLayout) {
        await js("Array.from(document.querySelectorAll('.scene-item-context-menu button')).find(button => button.textContent.includes('Edit Video Layout'))?.click();");
        const customEditorOpen = await wait('custom video layout editor', async () => (await driver.findElements(By.css('.layout-editor-overlay[role="dialog"]'))).length === 1, 5000).catch(() => false);
        check('custom video menu opens the video layout editor', Boolean(customEditorOpen), 'custom layout editor did not open');
      } else {
        check('custom video menu opens the video layout editor', false, 'Edit Video Layout action missing');
      }
    } else {
      check('custom video menu opens the video layout editor', false, 'custom video row missing');
    }
  } else {
    check('custom video menu opens the video layout editor', false, 'Scene options button missing');
  }
  const bannersTab = await driver.findElements(By.css('[data-studio-panel-tab="Banners"]'));
  if (bannersTab.length) {
    await bannersTab[0].click();
    const widgetSection = await driver.findElements(By.xpath("//section[h3[normalize-space()='On-stage widgets']]") );
    if (widgetSection.length) {
      const topLeft = await widgetSection[0].findElements(By.xpath(".//button[normalize-space()='top left']"));
      if (topLeft.length) await topLeft[0].click();
      const widgetState = await js("return JSON.parse(localStorage.getItem('studioflow.widgetSettings')||'{}');");
      check('on-stage widget placement controls persist a selected position', widgetState.placement === 'top-left', JSON.stringify(widgetState));
    } else {
      check('on-stage widget placement controls persist a selected position', false, 'widget controls missing');
    }
  } else {
    check('on-stage widget placement controls persist a selected position', false, 'Banners tab missing');
  }
} catch (error) { check('suite completed', false, error.message); }
finally { await driver.quit(); }
console.log(JSON.stringify({ suite:'TPI-STUDIOFLOW-091-VIDEO-SETUP', base, checks, passed:checks.filter(x=>x.passed).length, failed:checks.filter(x=>!x.passed).length }, null, 2));
process.exitCode = checks.some(x=>!x.passed) ? 1 : 0;
