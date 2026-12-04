#!/usr/bin/env node
// TPI-NOVA-010 — End-to-end Firefox acceptance for the Nova Edit ->
// StudioFlow My Scenes bridge.
//
// The run uses the dedicated synthetic StudioFlow QA identity in a new
// Firefox Developer Edition profile. It creates one disposable Nova
// presentation, adds it to StudioFlow, previews it, advances the compositor,
// reopens it in Nova Edit, verifies a saved update returns to StudioFlow, and
// permanently removes the synthetic presentation before exiting.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Builder, By } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

const repoRoot = resolve(import.meta.dirname, "../..");
const base = (process.env.TPI_NOVA_010_BASE_URL || "https://studio.paranormalinitiative.com").replace(/\/$/, "");
const credentialsFile = process.env.TPI_NOVA_010_CREDENTIALS_FILE || resolve(repoRoot, ".local-dev/qa-studioflow-prod.json");
const binary = process.env.TPI_FIREFOX_BINARY || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox";
const geckodriver = process.env.TPI_GECKODRIVER || "/opt/homebrew/bin/geckodriver";
const production = /^https:\/\/(studio\.)?paranormalinitiative\.com$/.test(base);
const novaBase = production ? "https://nova.paranormalinitiative.com" : base;

if (production && process.env.TPI_NOVA_010_PRODUCTION !== "approved") {
  console.log(JSON.stringify({ status: "BLOCKED", suite: "TPI-NOVA-010", reason: "Live bridge acceptance requires TPI_NOVA_010_PRODUCTION=approved." }));
  process.exit(1);
}
if (![binary, geckodriver, credentialsFile].every(existsSync)) {
  console.log(JSON.stringify({ status: "BLOCKED", suite: "TPI-NOVA-010", reason: "Firefox, geckodriver, or the disposable QA credentials are unavailable." }));
  process.exit(1);
}

const rawCredentials = JSON.parse(readFileSync(credentialsFile, "utf8"));
const credentials = rawCredentials.accounts?.production_qa ?? rawCredentials;
if (!String(credentials.username || "").startsWith("qa-studioflow-")) throw new Error("Refusing a non-StudioFlow QA identity.");

const evidenceRoot = mkdtempSync(join(tmpdir(), "tpi-nova-010-"));
const profile = join(evidenceRoot, "firefox-profile");
mkdirSync(profile, { recursive: true });
const checks = [];
let driver;
let presentationId = null;
let presentationTitle = `TPI Nova Bridge QA ${Date.now()}`;
const sleep = (ms) => new Promise(resolvePromise => setTimeout(resolvePromise, ms));
const safe = error => error instanceof Error ? error.message : String(error);
const check = (name, passed, detail = "") => checks.push({ name, passed: Boolean(passed), detail: passed ? "" : String(detail || "") });
const waitFor = async (description, predicate, timeout = 30_000, interval = 250) => {
  const started = Date.now();
  let last = "";
  while (Date.now() - started < timeout) {
    try {
      const value = await predicate();
      if (value) return value;
      last = String(value);
    } catch (error) {
      last = safe(error);
    }
    await sleep(interval);
  }
  throw new Error(`${description} timed out${last ? `: ${last}` : ""}`);
};
const pageText = () => driver.findElement(By.css("body")).then(element => element.getText()).catch(() => "");
const clickButton = async (label, root = null) => {
  const script = `
    const root = arguments[0] || document;
    const label = String(arguments[1]).toLowerCase();
    const button = Array.from(root.querySelectorAll('button')).find(node =>
      (node.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase() === label ||
      (node.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase().includes(label));
    if (!button) return false;
    button.click();
    return true;`;
  return driver.executeScript(script, root, label);
};
const api = (path, init = {}) => driver.executeAsyncScript(`
  const path = arguments[0];
  const init = arguments[1];
  const done = arguments[arguments.length - 1];
  fetch(path, { ...init, credentials: 'same-origin' })
    .then(async response => done({ status: response.status, body: await response.json().catch(() => null) }))
    .catch(error => done({ status: 0, error: String(error) }));`, path, init);
const activePresentation = async () => {
  if (!presentationId) return null;
  const response = await api(`/api/nova/items/${encodeURIComponent(presentationId)}?tpi_verify=${Date.now()}`);
  return response.status === 200 ? response.body?.item : null;
};
const switchToNovaFrame = async () => {
  await driver.switchTo().defaultContent();
  const frame = await waitFor("embedded Nova frame", async () => {
    const frames = await driver.findElements(By.css("iframe.nova-edit-frame"));
    return frames[0] || null;
  });
  await driver.switchTo().frame(frame);
  try {
    await waitFor("Nova frame workspace", async () => (await driver.findElements(By.css("[data-product-mode='studioflow']"))).length === 1);
  } catch (error) {
    throw new Error(`${safe(error)}; url=${await driver.getCurrentUrl().catch(() => "")}; body=${(await pageText()).slice(0, 300)}`);
  }
};
const storedSceneItems = () => driver.executeScript(`
  let raw = localStorage.getItem('studioflow.scenePanelItems');
  try { raw = raw ? JSON.parse(raw) : []; } catch { raw = []; }
  return Array.isArray(raw) ? raw : [];`);
const waitForNovaSave = async (description) => {
  await waitFor(`${description} begins`, async () => {
    const state = await driver.findElement(By.css(".nova-save-state")).getText();
    return state === "Unsaved changes" || state === "Saving…" || state === "Needs attention";
  }, 10_000);
  await waitFor(description, async () => (await driver.findElement(By.css(".nova-save-state")).getText()) === "Saved", 20_000);
};

try {
  const options = new firefox.Options()
    .setBinary(binary)
    .setProfile(profile)
    .addArguments("-no-remote", "-new-instance")
    .setPageLoadStrategy("eager")
    .setPreference("media.autoplay.default", 0)
    .setPreference("media.autoplay.blocking_policy", 0);
  driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(new firefox.ServiceBuilder(geckodriver)).build();
  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 30_000, script: 60_000 });
  await driver.manage().window().setRect({ width: 1440, height: 1000, x: 40, y: 40 });

  await driver.get(`${base}/member-login.html`);
  const loginStatus = await driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    fetch('/api/auth/login', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: arguments[0], password: arguments[1] }) })
      .then(response => done(response.status)).catch(() => done(0));`, credentials.username, credentials.password);
  check("synthetic QA identity authenticates", loginStatus === 200, `status=${loginStatus}`);

  await driver.get(`${base}/studio/?view=nova-edit`);
  await waitFor("Nova Edit hub", async () => (await driver.findElements(By.css(".nova-edit-hub"))).length === 1);
  const cards = await driver.findElements(By.css(".nova-edit-card"));
  check("StudioFlow exposes Nova Edit Documents and Slides", cards.length === 2, `cards=${cards.length}`);
  await cards[1].click();
  await switchToNovaFrame();
  await waitFor("Nova Slides library", async () => (await driver.findElements(By.css("[data-testid='new-presentation']"))).length === 1);
  await driver.findElement(By.css("[data-testid='new-presentation']")).click();
  await waitFor("new Nova presentation editor", async () => (await driver.findElements(By.css("[data-testid='slides-editor']"))).length === 1);
  const hash = await driver.executeScript("return window.location.hash;");
  presentationId = decodeURIComponent(String(hash).match(/^#\/slides\/([^/?#]+)/)?.[1] || "");
  check("Nova creates a disposable editable presentation", Boolean(presentationId), String(hash));
  const titleInput = await driver.findElement(By.css("input[aria-label='Presentation title']"));
  await titleInput.clear();
  await titleInput.sendKeys(presentationTitle);
  await waitForNovaSave("Nova title save");
  const addButton = await driver.findElement(By.xpath("//button[normalize-space()='Add to Production']"));
  check("Nova enables Add to Production after save", await addButton.isEnabled());
  await addButton.click();
  await driver.switchTo().defaultContent();
  await waitFor("StudioFlow receives the Nova presentation", async () => (await driver.findElements(By.css(".nova-edit-notice"))).length === 1);
  const notice = await pageText();
  check("StudioFlow confirms the presentation is in My Scenes", /was (?:added|updated) (?:in|to) My Scenes/.test(notice), notice);
  await waitFor("StudioFlow confirms the Nova handoff save", async () => (await driver.executeScript("return window.__tpiStudioWorkspace?.lastStatusMessage?.()?.value || '';")) === "PROJECT SAVED", 30_000);
  check("StudioFlow confirms the Nova handoff save", true);

  await driver.get(`${base}/studio/?view=studio`);
  await waitFor("StudioFlow scene panel", async () => (await driver.findElements(By.css("[data-tpi-scenes-panel='true']"))).length === 1);
  await waitFor("StudioFlow saves the Nova presentation link", async () => (await pageText()).includes("PROJECT SAVED"), 30_000);
  const rowSelector = `[data-production-kind='nova-presentation']`;
  const findNovaRow = async title => {
    const rows = await driver.findElements(By.css(rowSelector));
    for (const candidate of rows) {
      if ((await candidate.getText()).includes(title)) return candidate;
    }
    return null;
  };
  await waitFor("Nova presentation persists in My Scenes", async () => Boolean(await findNovaRow(presentationTitle)), 30_000);
  const row = await findNovaRow(presentationTitle);
  check("Nova presentation is stored as a production item", await row.isDisplayed());
  const sceneItems = await storedSceneItems();
  check("Nova production item persists in the Studio configuration", sceneItems.some(item => item.kind === "nova-presentation" && item.novaPresentationId === presentationId), JSON.stringify(sceneItems));

  await row.findElement(By.css(".scene-panel-item-button")).click();
  await waitFor("Nova compositor preview", async () => (await driver.findElements(By.css(".stage-nova-controls"))).length === 1);
  const canvas = await driver.findElement(By.css("canvas.stage-video"));
  const canvasState = await driver.executeScript("const c=arguments[0]; return {width:c.width,height:c.height,hasPixels:typeof c.toDataURL==='function' && c.toDataURL().length > 1000};", canvas);
  check("StudioFlow renders the Nova presentation compositor", canvasState.width > 0 && canvasState.height > 0 && canvasState.hasPixels, JSON.stringify(canvasState));
  const next = await driver.findElement(By.xpath("//div[contains(@class,'stage-nova-controls')]//button[normalize-space()='Next']"));
  check("Nova presentation has a next slide", await next.isEnabled());
  await next.click();
  await waitFor("Nova compositor advances to slide two", async () => (await driver.findElement(By.css(".stage-nova-controls")).getText()).includes("Slide 2 of"));
  check("StudioFlow advances the active Nova slide", (await driver.findElement(By.css(".stage-nova-controls")).getText()).includes("Slide 2 of"));

  // Selecting a Nova slide can rerender the scene panel row. Reacquire it
  // before opening its menu so this acceptance test never holds a stale DOM
  // reference after a successful compositor interaction.
  const currentRow = await waitFor("Nova presentation row after compositor interaction", async () => findNovaRow(presentationTitle));
  const menu = await currentRow.findElement(By.css(".scene-item-menu-trigger"));
  await menu.click();
  await waitFor("Nova scene context menu", async () => (await driver.findElements(By.css(".scene-item-context-menu"))).length === 1);
  await driver.findElement(By.xpath("//div[contains(@class,'scene-item-context-menu')]//button[contains(normalize-space(),'Open in Nova Edit')]")).click();
  await waitFor("Nova Edit reopens the linked presentation", async () => (await driver.findElements(By.css("iframe.nova-edit-frame"))).length === 1);
  const frameSrc = await driver.findElement(By.css("iframe.nova-edit-frame")).getAttribute("src");
  check("StudioFlow reopens the same Nova presentation for editing", frameSrc.includes(encodeURIComponent(presentationId)), frameSrc);
  await switchToNovaFrame();
  await waitFor("linked Nova presentation editor", async () => (await driver.findElements(By.css("[data-testid='slides-editor']"))).length === 1);
  const linkedTitle = await driver.findElement(By.css("input[aria-label='Presentation title']"));
  await linkedTitle.clear();
  const updatedTitle = `${presentationTitle} Updated`;
  await linkedTitle.sendKeys(updatedTitle);
  await waitForNovaSave("Nova saved linked presentation update");
  await driver.switchTo().defaultContent();
  await waitFor("StudioFlow receives the Nova update", async () => (await driver.findElements(By.css(".nova-edit-notice"))).length === 1);
  check("Nova saved updates return to StudioFlow", /was updated (?:in|to) My Scenes/.test(await pageText()), await pageText());
  // The update notice is shown on the Nova Edit sibling route. Re-enter the
  // Studio surface before asserting that the refreshed scene row is visible.
  await driver.get(`${base}/studio/?view=studio`);
  await waitFor("StudioFlow scene panel after Nova update", async () => (await driver.findElements(By.css("[data-tpi-scenes-panel='true']"))).length === 1);
  await waitFor("StudioFlow saves the Nova title update", async () => (await pageText()).includes("PROJECT SAVED"), 30_000);
  await waitFor("updated Nova title appears in StudioFlow", async () => Boolean(await findNovaRow(updatedTitle)));
  const updatedRow = await findNovaRow(updatedTitle);
  check("StudioFlow refreshes the linked production title", Boolean(updatedRow));
  // The StudioFlow route can confirm the refreshed row, but the Nova item API
  // is owned by nova.paranormalinitiative.com. Switch to Nova's origin before
  // performing the final server-side read-back so the assertion is checking
  // the authoritative item rather than a same-path request on StudioFlow.
  await driver.get(`${novaBase}/nova/`);
  await waitFor("Nova route for linked presentation read-back", async () => (await driver.getCurrentUrl()).startsWith(`${novaBase}/`));
  await waitFor("linked Nova update persists server-side", async () => (await activePresentation())?.title === updatedTitle, 30_000);
  const saved = await activePresentation();
  check("the linked Nova update is saved server-side", saved?.title === updatedTitle, JSON.stringify({ expected: updatedTitle, actual: saved?.title }));
} catch (error) {
  let diagnostics = "";
  if (driver) {
    try {
      const state = await driver.executeScript(`
        let sceneItems = [];
        try { sceneItems = JSON.parse(localStorage.getItem("studioflow.scenePanelItems") || "[]"); } catch {}
        return {
          url: location.href,
          body: document.body?.innerText?.slice(0, 1200) || "",
          novaSceneItems: Array.isArray(sceneItems) ? sceneItems.filter(item => item && item.kind === "nova-presentation").map(item => ({ title: item.title, novaPresentationId: item.novaPresentationId })) : [],
          activeBroadcastId: localStorage.getItem("studioflow.activeBroadcastId"),
          activeStudioId: localStorage.getItem("studioflow.tpiActiveStudioId.v1"),
          bridgeStatus: window.__tpiStudioWorkspace?.lastStatusMessage?.() || null,
          bridgeStudios: window.__tpiStudioWorkspace?.listStudios?.() || []
        };`);
      diagnostics = `; diagnostics=${JSON.stringify(state)}`;
    } catch (diagnosticError) {
      diagnostics = `; diagnosticsError=${safe(diagnosticError)}`;
    }
  }
  checks.push({ name: "bridge acceptance completes without an unexpected error", passed: false, detail: `${safe(error)}${diagnostics}` });
} finally {
  if (driver && presentationId) {
    try {
      // Cleanup API calls must run on Nova's own origin. The acceptance may
      // finish inside the StudioFlow parent after the bridge update arrives.
      await driver.switchTo().defaultContent();
      await driver.get(`${novaBase}/nova/`);
      const current = await activePresentation();
      if (current) {
        const trashed = await api(`/api/nova/items/${encodeURIComponent(presentationId)}/trash`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedVersion: current.version })
        });
        const version = trashed.body?.item?.version;
        if (trashed.status === 200 && version) await api(`/api/nova/items/${encodeURIComponent(presentationId)}/permanent-delete`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedVersion: version, confirmation: "DELETE PERMANENTLY" })
        });
      }
    } catch (error) {
      checks.push({ name: "disposable Nova presentation cleanup", passed: false, detail: safe(error) });
    }
  }
  if (driver) await driver.quit().catch(() => {});
  rmSync(evidenceRoot, { recursive: true, force: true });
}

const failed = checks.filter(result => !result.passed);
console.log(JSON.stringify({ status: failed.length ? "FAILED" : "PASSED", suite: "TPI-NOVA-010", base, account: credentials.username, passed: checks.length - failed.length, total: checks.length, checks }, null, 2));
process.exit(failed.length ? 1 : 0);
