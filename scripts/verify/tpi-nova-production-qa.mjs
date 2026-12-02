// Authenticated Nova production acceptance for a disposable qa-nova-* account.
// This is intentionally owner-gated and never uses the owner's browser profile.
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Builder, By, Key, until } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

if (process.env.TPI_NOVA_PRODUCTION_ACCEPTANCE !== "approved") {
  throw new Error("Set TPI_NOVA_PRODUCTION_ACCEPTANCE=approved to run live Nova QA.");
}

const origin = process.env.TPI_NOVA_PRODUCTION_ORIGIN || "https://nova.paranormalinitiative.com";
const credentialPath = resolve(process.env.TPI_NOVA_QA_CREDENTIALS || ".local-dev/qa-nova-live.json");
const credentials = JSON.parse(readFileSync(credentialPath, "utf8"));
if (!String(credentials.username || "").startsWith("qa-nova-")) throw new Error("Refusing a non-Nova QA account.");

const evidenceRoot = mkdtempSync(join(tmpdir(), "tpi-nova-production-qa-"));
const profile = join(evidenceRoot, "firefox-profile");
mkdirSync(profile, { recursive: true });
const firefoxBinary = process.env.TPI_FIREFOX_BINARY || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox";
const geckodriver = process.env.TPI_GECKODRIVER || "/opt/homebrew/bin/geckodriver";
const checks = [];
let driver;
let createdId = null;

function check(name, condition, detail = "") {
  checks.push({ name, passed: Boolean(condition), detail: detail || "" });
  if (!condition) throw new Error(`${name}${detail ? ` — ${detail}` : ""}`);
}

async function fetchJson(path, init = {}) {
  return driver.executeAsyncScript(`
    const path = arguments[0];
    const init = arguments[1];
    const done = arguments[arguments.length - 1];
    fetch(path, { ...init, credentials: "same-origin" })
      .then(async response => done({ status: response.status, body: await response.json().catch(() => null) }))
      .catch(error => done({ status: 0, error: String(error) }));
  `, path, init);
}

async function waitFor(selector, timeout = 20_000) {
  return driver.wait(until.elementLocated(By.css(selector)), timeout, `missing ${selector}`);
}

async function sendText(element, value) {
  for (const character of value) await element.sendKeys(character);
}

try {
  const options = new firefox.Options()
    .setBinary(firefoxBinary)
    .setProfile(profile)
    .addArguments("-no-remote", "-new-instance");
  const service = new firefox.ServiceBuilder(geckodriver);
  driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(service).build();
  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 30_000, script: 60_000 });
  await driver.manage().window().setRect({ width: 1280, height: 1000, x: 20, y: 20 });

  await driver.get(`${origin}/`);
  const login = await fetchJson("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials)
  });
  check("disposable QA account authenticates on the canonical Nova host", login.status === 200, JSON.stringify(login.body));

  const me = await fetchJson("/api/auth/me");
  check("authenticated identity is qa-nova-live", me.status === 200 && me.body?.user?.username === credentials.username);
  check("authenticated identity has the temporary Nova editorial entitlement", me.body?.user?.novaEditorialWorkspaceAccess === true);

  await driver.get(`${origin}/`);
  await waitFor("[data-testid='nova-sidebar']");
  check("canonical Nova root renders the Documents workspace", (await driver.findElement(By.css("[data-product-mode='editorial']"))).isDisplayed());
  check("canonical Nova root does not render the Paper Editor compatibility surface", !(await driver.getPageSource()).includes("Paper Editor"));
  const activeNav = await driver.findElement(By.css(".nova-topnav-link.is-active"));
  check("Documents navigation is active", (await activeNav.getText()).trim() === "Documents");
  check("Education Center sidebar section renders", (await driver.findElements(By.css(".nova-sidebar-editorial"))).length === 1);

  const newDocument = await waitFor("[data-testid='new-document']");
  await newDocument.click();
  await waitFor("[data-testid='document-title']");
  const title = `Nova QA ${Date.now()}`;
  const titleInput = await driver.findElement(By.css("[data-testid='document-title']"));
  await titleInput.clear();
  await sendText(titleInput, title);
  await titleInput.sendKeys(Key.TAB);
  const editor = await waitFor("[contenteditable='true']");
  await editor.click();
  await sendText(editor, "Authenticated Nova production editing acceptance.");
  check("disposable document editor accepts title and body", (await titleInput.getAttribute("value")) === title && (await editor.getText()).includes("Authenticated Nova production editing acceptance."));

  await driver.wait(async () => (await driver.findElement(By.css("[data-testid='save-status']")).getAttribute("data-save-state")) === "saved", 20_000, "document did not autosave");
  check("disposable document autosaves through the production API", true);

  const hash = await driver.executeScript("return window.location.hash;");
  createdId = decodeURIComponent(String(hash).match(/^#\/documents\/([^/?#]+)/)?.[1] || "");
  check("saved document has a Nova route identity", Boolean(createdId), String(hash));
  const saved = await fetchJson(`/api/nova/items/${encodeURIComponent(createdId)}`);
  check("saved title and body are present server-side", saved.status === 200 && saved.body?.item?.title === title && JSON.stringify(saved.body.item.content).includes("Authenticated Nova production editing acceptance."));

  await driver.navigate().refresh();
  await waitFor("[data-testid='document-title']");
  check("saved document survives a real browser refresh", (await driver.findElement(By.css("[data-testid='document-title']")).getAttribute("value")) === title && (await driver.findElement(By.css("[contenteditable='true']")).getText()).includes("Authenticated Nova production editing acceptance."));

  const current = await fetchJson(`/api/nova/items/${encodeURIComponent(createdId)}`);
  const trashed = await fetchJson(`/api/nova/items/${encodeURIComponent(createdId)}/trash`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expectedVersion: current.body?.item?.version })
  });
  check("disposable acceptance document moves to Trash", trashed.status === 200 && trashed.body?.item?.status === "trash", JSON.stringify(trashed.body));
  const deletion = await fetchJson(`/api/nova/items/${encodeURIComponent(createdId)}/permanent-delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expectedVersion: trashed.body?.item?.version, confirmation: "DELETE PERMANENTLY" })
  });
  check("disposable acceptance document is permanently removed", deletion.status === 200 && deletion.body?.deletedId === createdId, JSON.stringify(deletion.body));
  createdId = null;
} finally {
  if (driver) await driver.quit().catch(() => {});
  if (createdId) rmSync(evidenceRoot, { recursive: true, force: true });
  else rmSync(evidenceRoot, { recursive: true, force: true });
}

console.log(JSON.stringify({ status: "PASS", browser: "Firefox Developer Edition", account: credentials.username, passed: checks.length, checks }, null, 2));
