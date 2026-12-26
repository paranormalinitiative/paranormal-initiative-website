#!/usr/bin/env node

// Focused Firefox acceptance for the public Nova Editorial Workspace answer.
// This uses a disposable profile and the official local Worker only.
import { Builder, By } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = (process.env.TPI_NOVA_HELP_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
if (!/^http:\/\/(127\.0\.0\.1|localhost):8787$/.test(base)) throw new Error("Nova Help Firefox acceptance must use the official local Worker on port 8787.");

const profile = mkdtempSync(join(tmpdir(), "tpi-nova-help-firefox-"));
const options = new firefox.Options()
  .setBinary(process.env.TPI_FIREFOX_BINARY || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox")
  .setProfile(profile)
  .addArguments("-headless", "-no-remote", "-new-instance");
const driver = await new Builder()
  .forBrowser("firefox")
  .setFirefoxOptions(options)
  .setFirefoxService(new firefox.ServiceBuilder(process.env.TPI_GECKODRIVER || "/opt/homebrew/bin/geckodriver"))
  .build();

const checks = [];
const check = (name, passed, detail = "") => checks.push({ name, passed: Boolean(passed), detail: passed ? "" : String(detail || "") });
const waitFor = async (predicate, timeout = 10_000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await predicate()) return true;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return false;
};

try {
  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 30_000, script: 30_000 });
  await driver.get(`${base}/help-center.html`);
  await driver.findElement(By.css("[data-nova-toggle]")).click();
  await driver.findElement(By.css("input[name=question]")).sendKeys("How do I open the Nova editor?");
  await driver.findElement(By.css("[data-nova-form] button[type=submit]")).click();
  const answerVisible = await waitFor(() => driver.executeScript("return Boolean(document.querySelector('.hc-nova-message.is-nova .hc-nova-result'));"));
  const result = await driver.executeScript(`
    var box = document.querySelector('.hc-nova-messages');
    return {
      text: box ? box.innerText : '',
      links: Array.from(document.querySelectorAll('.hc-nova-message.is-nova a')).map(function (a) {
        return { text: a.textContent.trim(), href: a.getAttribute('href') };
      })
    };
  `);
  check("Nova answer is visible", answerVisible);
  check("Nova names the Editorial Workspace", result.text.includes("Nova Editorial Workspace"));
  check("Nova gives the exact Member Home navigation path", result.text.includes("Member Home") && result.text.includes("Content Tools"));
  check("Nova links directly to the standalone Editorial Workspace", result.links.some(item => item.href === "https://nova.paranormalinitiative.com/"));
  check("Nova links to the Editorial Workspace Help guide", result.links.some(item => item.href.includes("help-center-article.html?id=nova-editorial-workspace")));
  check("Nova links to the Apps & Studio Help section", result.links.some(item => item.href.includes("help-center-category.html?id=apps-studio")));

  await driver.get(`${base}/help-center-article.html?id=nova-editorial-workspace`);
  const articleText = await driver.executeScript("var body = document.querySelector('.hc-article-body'); return body ? body.innerText : '';" );
  check("Editorial Workspace guide repeats the navigation path", articleText.includes("Under Content Tools, select Nova Editorial Workspace."));
} finally {
  await driver.quit();
}

const failed = checks.filter(item => !item.passed);
console.log(JSON.stringify({ status: failed.length ? "FAIL" : "PASS", suite: "TPI-NOVA-HELP-NAVIGATION-FIREFOX", base, passed: checks.length - failed.length, total: checks.length, results: checks }, null, 2));
if (failed.length) process.exitCode = 1;
