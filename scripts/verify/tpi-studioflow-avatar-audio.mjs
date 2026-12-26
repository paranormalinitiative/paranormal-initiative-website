#!/usr/bin/env node
// StudioFlow avatar/audio regression: isolated Firefox Developer Edition.
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';

const base = process.env.TPI_AVATAR_AUDIO_BASE_URL || 'http://127.0.0.1:8787';
const profile = join(mkdtempSync(join(tmpdir(), 'tpi-avatar-audio-')), 'profile');
mkdirSync(profile, { recursive: true });
const fixture = resolve(new URL('../../creator-studio/src/assets/SFIcon.png', import.meta.url).pathname);
const credentialsPath = process.env.TPI_FIREFOX_CREDENTIALS_FILE || new URL('../../.local-dev/local-auth-credentials.json', import.meta.url);
const credentials = JSON.parse(readFileSync(credentialsPath, 'utf8'));
const options = new firefox.Options()
  .setBinary(process.env.TPI_FIREFOX_BINARY || '/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox')
  .setProfile(profile)
  .addArguments('-headless', '-no-remote', '-new-instance')
  .setPreference('media.navigator.streams.fake', true)
  .setPreference('media.navigator.audio.fake', true)
  .setPreference('media.navigator.permission.disabled', true)
  .setPreference('media.autoplay.default', 5)
  .setPreference('media.autoplay.blocking_policy', 2);
const driver = await new Builder()
  .forBrowser('firefox')
  .setFirefoxOptions(options)
  .setFirefoxService(new firefox.ServiceBuilder(process.env.TPI_GECKODRIVER || '/opt/homebrew/bin/geckodriver'))
  .build();
const checks = [];
const check = (name, passed, detail = '') => checks.push({ name, passed: Boolean(passed), detail: passed ? '' : String(detail) });
const js = (script, ...args) => driver.executeScript(script, ...args);
async function wait(description, predicate, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const result = await predicate();
      if (result) return result;
    } catch {}
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 200));
  }
  throw new Error(`${description} timed out`);
}
async function clickText(selector, text) {
  return js(`
    const node = Array.from(document.querySelectorAll(arguments[0])).find((item) => item.textContent.includes(arguments[1]));
    if (!node) return false;
    node.click();
    return true;
  `, selector, text);
}

try {
  await driver.manage().setTimeouts({ pageLoad: 30000, script: 30000 });
  await driver.manage().window().setRect({ width: 1440, height: 1000 });

  await driver.get(`${base}/member-login.html`);
  const loginStatus = await driver.executeAsyncScript(`
    const account = arguments[0];
    const done = arguments[arguments.length - 1];
    fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(account) })
      .then((response) => done(response.status)).catch((error) => done(String(error)));
  `, credentials.accounts.test_admin);
  if (loginStatus !== 200) throw new Error(`Disposable login failed: ${loginStatus}`);

  await driver.get(`${base}/robots.txt`);
  await js(`
    ['studioflow.route', 'studioflow.microphoneDeviceId', 'studioflow.tpiActiveStudioId.v1',
      'studioflow.activeBroadcastId', 'studioflow.activeStudioId', 'studioflow.tpiWorkspaceCache.v2']
      .forEach((key) => localStorage.removeItem(key));
    localStorage.setItem('studioflow.route', JSON.stringify('home'));
  `);
  await driver.get(`${base}/studio/`);
  await wait('StudioFlow home', async () => js("return !!document.querySelector('.home-page') && !!Array.from(document.querySelectorAll('button')).find((button) => button.textContent.includes('Record without going live'));"));
  await clickText('button', 'Record without going live');
  await wait('recording modal', async () => js("return !!Array.from(document.querySelectorAll('button')).find((button) => button.textContent.trim() === 'Continue to setup');"));
  await clickText('button', 'Continue to setup');
  await wait('setup capture', async () => js("const video = document.querySelector('.setup-page video'); return !!(video && video.srcObject && video.srcObject.getAudioTracks().length && video.srcObject.getVideoTracks().length);"));
  await clickText('button', 'Enter studio');
  await wait('StudioFlow workspace', async () => !!(await driver.findElements(By.css('.right-rail'))).length);
  check('StudioFlow workspace opens with a live microphone track', await js("const video = Array.from(document.querySelectorAll('video')).find((item) => item.srcObject); return !!(video && video.srcObject.getAudioTracks().some((track) => track.readyState === 'live'));"));

  const hostCard = await driver.findElement(By.css('.owner-participant-card'));
  const hostOnStage = await hostCard.getAttribute('class');
  if (!hostOnStage.includes('on-stage')) await hostCard.click();
  check('host three-dot menu button is visible above the stage overlay', await js("const button = document.querySelector('.owner-participant-card [aria-label=\"Host options\"]'); const style = button && getComputedStyle(button); return !!(button && button.getClientRects().length && style.opacity !== '0' && Number(style.zIndex) >= 10);"));
  await driver.findElement(By.css('.owner-participant-card [aria-label="Host options"]')).click();
  await wait('host menu', async () => js("return !!document.querySelector('.host-participant-action-menu');"));
  check('host menu exposes Edit avatar', await js("return Array.from(document.querySelectorAll('.host-participant-action-menu button')).some((button) => button.textContent.trim() === 'Edit avatar');"));
  await clickText('.host-participant-action-menu button', 'Edit avatar');
  await wait('avatar editor', async () => js("return !!document.querySelector('.avatar-editor-body') && !!document.querySelector('input[type=file]');"));
  check('avatar editor explains camera-off audio continuity', await js("return document.querySelector('.avatar-editor-description')?.textContent.includes('microphone and Voice FX continue to work') === true;"));

  const fileInput = await driver.findElement(By.css('.avatar-editor-body input[type="file"]'));
  await fileInput.sendKeys(fixture);
  await wait('avatar preview', async () => js("return !!document.querySelector('.avatar-editor-preview img');"));
  await clickText('.avatar-editor-buttons button', 'Save');
  await wait('avatar editor save', async () => !(await driver.findElements(By.css('.avatar-editor-body'))).length);
  await driver.findElement(By.css('.owner-participant-card [aria-label="Host options"]')).click();
  await wait('host menu after avatar save', async () => js("return !!document.querySelector('.host-participant-action-menu');"));
  await clickText('.host-participant-action-menu button', 'Edit avatar');
  await wait('saved avatar editor', async () => js("return !!document.querySelector('.avatar-editor-choice[aria-label=\"Current uploaded avatar\"] img');"));
  check('uploaded avatar remains selected after saving', await js("return !!document.querySelector('.avatar-editor-choice[aria-label=\"Current uploaded avatar\"] img');"));
  await driver.findElement(By.css('[aria-label="Close avatar editor"]')).click();
  await wait('saved avatar editor close', async () => !(await driver.findElements(By.css('.avatar-editor-body'))).length);
  await driver.findElement(By.css('.owner-participant-card [aria-label="Host options"]')).click();
  await wait('host menu before camera off', async () => js("return !!document.querySelector('.host-participant-action-menu');"));
  await clickText('.host-participant-action-menu button', 'Stop camera');
  await wait('camera-off avatar', async () => js("const image = document.querySelector('.owner-participant-card .participant-avatar.image'); return !!(image && image.complete && image.naturalWidth > 0);"));
  await driver.findElement(By.css('.owner-participant-card [aria-label="Host options"]')).click();
  await wait('camera-off host menu', async () => js("return !!document.querySelector('.host-participant-action-menu');"));
  const cameraOffState = await js(`
    const card = document.querySelector('.owner-participant-card');
    const image = card?.querySelector('.participant-avatar.image');
    const video = card?.querySelector('video.participant-video');
    return {
      avatarSource: image?.getAttribute('src') || '',
      cameraOff: !video?.srcObject,
      micStatusVisible: Boolean(card?.querySelector('.participant-status')),
      micButtonLabel: Array.from(document.querySelectorAll('.host-participant-action-menu button')).find((button) => button.textContent.includes('mic'))?.textContent || ''
    };
  `);
  check('camera-off stage uses the uploaded avatar', cameraOffState.avatarSource.startsWith('blob:') && cameraOffState.cameraOff, JSON.stringify(cameraOffState));
  check('camera-off participant card omits the redundant microphone status icon', !cameraOffState.micStatusVisible && !cameraOffState.micButtonLabel.includes('Start mic'), JSON.stringify(cameraOffState));
  const stageVoiceRing = await js(`
    const wrapper = document.querySelector('.program-live-grid .program-live-avatar-wrap, .stage-share-rail .program-live-avatar-wrap');
    const avatar = wrapper?.querySelector('.program-live-avatar');
    const style = wrapper ? getComputedStyle(wrapper) : null;
    return {
      present: Boolean(wrapper && avatar),
      voiceActive: Boolean(wrapper?.classList.contains('voice-active')),
      ringOpacity: style?.getPropertyValue('--voice-ring-opacity').trim() || '',
      ringScale: style?.getPropertyValue('--voice-ring-scale').trim() || '',
      borderRadius: avatar ? getComputedStyle(avatar).borderRadius : '',
      ringAnimation: wrapper ? getComputedStyle(wrapper, '::before').animationName : '',
      ringDuration: wrapper ? getComputedStyle(wrapper, '::before').animationDuration : ''
    };
  `);
  check('on-stage camera-off host exposes a voice-reactive avatar ring', stageVoiceRing.present && stageVoiceRing.ringOpacity && stageVoiceRing.ringScale, JSON.stringify(stageVoiceRing));
  const speakingRing = await js(`
    const wrapper = document.querySelector('.program-live-grid .program-live-avatar-wrap, .stage-share-rail .program-live-avatar-wrap');
    if (!wrapper) return { animation: '', duration: '' };
    // Firefox's fake microphone supplies a live track but no audible speech.
    // Exercise the same voice-active state that programMicLevel sets while a
    // person is speaking, then verify that the visual ring actually animates.
    wrapper.classList.add('voice-active');
    const style = getComputedStyle(wrapper, '::before');
    return { animation: style.animationName, duration: style.animationDuration };
  `);
  check('voice ring animates in the speaking state', speakingRing.animation === 'program-avatar-voice-ring' && speakingRing.duration !== '0s', JSON.stringify(speakingRing));
  check('on-stage camera-off host avatar is circular', stageVoiceRing.borderRadius === '999px', JSON.stringify(stageVoiceRing));
  check('camera-off participant still exposes the Voice FX panel', await js("return !!document.querySelector('[data-studio-panel-tab=\"Voice FX\"]');"));
} catch (error) {
  checks.push({ name: 'avatar/audio regression completed', passed: false, detail: error instanceof Error ? error.message : String(error) });
} finally {
  await driver.quit();
}

const failed = checks.filter((item) => !item.passed);
console.log(JSON.stringify({ checks, passed: checks.length - failed.length, failed: failed.length }, null, 2));
if (failed.length) process.exitCode = 1;
