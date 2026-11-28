#!/usr/bin/env node
// TPI-STUDIOFLOW-091: isolated Firefox Developer Edition and synthetic capture.
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';

const base = process.env.TPI_091_BASE_URL || 'http://127.0.0.1:5175';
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
try {
  await driver.manage().setTimeouts({ pageLoad: 30000, script: 30000 });
  await driver.manage().window().setRect({ width: 1280, height: 900 });
  if (process.env.TPI_091_AUTHENTICATED === '1') {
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
  if (quietInput || silentInput) {
    // Start a deliberately quiet microphone source in the next trusted click.
    // At this amplitude byte-domain samples round to silence, while float
    // samples preserve the waveform for the actual StudioFlow meter.
    await js(`
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      document.addEventListener('pointerdown', () => {
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const destination = context.createMediaStreamDestination();
        oscillator.frequency.value = 220;
        gain.gain.value = ${silentInput ? 0 : 0.001};
        oscillator.connect(gain).connect(destination);
        oscillator.start();
        void context.resume();
        window.__quietInputContext = context;
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const stream = await originalGetUserMedia(constraints);
          if (constraints.audio) {
            stream.getAudioTracks().forEach(track => { stream.removeTrack(track); track.stop(); });
            stream.addTrack(destination.stream.getAudioTracks()[0].clone());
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
  const initial = await js("var s=document.querySelector('.setup-page'); var v=s.querySelector('video'); return {fx:s.querySelectorAll('.voice-fx-panel').length, text:s.innerText, audio:v.srcObject.getAudioTracks()[0].readyState,video:v.srcObject.getVideoTracks()[0].readyState, selects:Array.from(s.querySelectorAll('.device-strip select')).map(x=>x.getAttribute('aria-label'))}");
  check('setup has no Voice FX interface', initial.fx === 0 && !/Voice FX could not start/.test(initial.text));
  check('camera and microphone capture are live', initial.audio === 'live' && initial.video === 'live', JSON.stringify(initial));
  check('camera microphone and speaker selectors remain', ['Camera','Microphone','Speaker'].every(x => initial.selects.includes(x)), JSON.stringify(initial.selects));
  const blockedMeter = await js("var row=document.querySelector('.setup-form .meter-row');var activate=Array.from(document.querySelectorAll('.meter-resume-notice button')).find(x=>x.textContent.trim()==='Activate microphone meter');return {state:row?.dataset.audioMeterState||'',activate:Boolean(activate)};");
  check('auto-connected microphone reports the meter state', quietInput || silentInput ? blockedMeter.state === 'running' || blockedMeter.state === 'suspended' && blockedMeter.activate : blockedMeter.state === 'suspended' && blockedMeter.activate, JSON.stringify(blockedMeter));
  if (blockedMeter.activate) await driver.findElement(By.css('.meter-resume-notice button')).click();
  await wait('audio meter enters running state after user activation', async () => js("return document.querySelector('.setup-form .meter-row')?.dataset.audioMeterState==='running'"), 10000).catch(() => false);
  check('trusted setup interaction resumes the microphone meter', await js("return document.querySelector('.setup-form .meter-row')?.dataset.audioMeterState==='running'"));
  const meter = silentInput ? 0 : await wait('audio meter responds to synthetic microphone', async () => js("return parseInt(document.querySelector('.setup-form .meter').style.getPropertyValue('--level'),10)||0"), 20000).catch(() => 0);
  if (!silentInput) check(quietInput ? 'microphone meter responds to quiet input' : 'microphone meter responds to synthetic audio', meter > 0, meter);
  if (quietInput) check('quiet input does not trigger the no-signal warning', !(await js("return !!document.querySelector('.setup-page .meter-resume-notice')")));
  if (silentInput) {
    const warning = await wait('silent microphone warning', async () => js("return Array.from(document.querySelectorAll('.setup-page .meter-resume-notice')).map(node => node.textContent).find(text => text.includes('No input level detected')) || ''"), 10000).catch(() => '');
    check('connected silent microphone is reported as no level detected', warning.includes('No input level detected'), warning);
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
  }
  await js("var close=document.querySelector('.settings-titlebar .icon-button');if(close)close.click();");
  await wait('Voice FX navigation', async () => (await driver.findElements(By.css('[data-studio-panel-tab="Voice FX"]'))).length);
  await driver.findElement(By.css('[data-studio-panel-tab="Voice FX"]')).click();
  await wait('in-Studio Voice FX panel', async () => (await driver.findElements(By.css('.voice-fx-panel'))).length);
  check('Voice FX remains available inside Studio', (await driver.findElements(By.css('.voice-fx-panel'))).length > 0);
  const fxReady = await wait('Voice FX processor becomes ready', async () => js("return document.querySelector('.voice-fx-status.ready')?.textContent || ''"), 25000).catch(() => '');
  check('in-Studio Voice FX initializes with synthetic microphone', Boolean(fxReady), fxReady);
} catch (error) { check('suite completed', false, error.message); }
finally { await driver.quit(); }
console.log(JSON.stringify({ suite:'TPI-STUDIOFLOW-091-VIDEO-SETUP', base, checks, passed:checks.filter(x=>x.passed).length, failed:checks.filter(x=>!x.passed).length }, null, 2));
process.exitCode = checks.some(x=>!x.passed) ? 1 : 0;
