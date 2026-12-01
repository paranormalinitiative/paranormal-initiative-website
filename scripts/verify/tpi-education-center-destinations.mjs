#!/usr/bin/env node

// Browser acceptance for the Education Center subject directory and its clean
// destination routes. Uses a disposable Firefox profile and a synthetic
// member account only.
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Builder, By } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

const root = resolve(import.meta.dirname, "../..");
const base = (process.env.TPI_EDUCATION_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const firefoxBinary = process.env.TPI_FIREFOX_BINARY || "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox";
const geckodriver = process.env.TPI_GECKODRIVER || "/opt/homebrew/bin/geckodriver";
const productionAcceptance = process.env.TPI_FIREFOX_ALLOW_PRODUCTION === "1" && process.env.TPI_FIREFOX_PRODUCTION_QA === "approved";
const accountKey = process.env.TPI_EDUCATION_ACCOUNT || (productionAcceptance ? "production_qa" : "local_member");
const credentialsFile = process.env.TPI_FIREFOX_CREDENTIALS_FILE || (productionAcceptance
  ? resolve(root, ".local-dev/qa-studioflow-prod.json")
  : resolve(root, ".local-dev/local-auth-credentials.json"));
const credentials = existsSync(credentialsFile) ? JSON.parse(readFileSync(credentialsFile, "utf8")) : null;
const account = productionAcceptance ? credentials : credentials?.accounts?.[accountKey];
const localOrigin = /^http:\/\/(127\.0\.0\.1|localhost):8787$/.test(base);
const productionOrigin = base === "https://paranormalinitiative.com" && productionAcceptance && accountKey === "production_qa";
if (!localOrigin && !productionOrigin) throw new Error("Education Center verification requires the approved loopback Worker or guarded synthetic production acceptance.");
for (const file of [firefoxBinary, geckodriver, credentialsFile]) {
  if (!existsSync(file)) throw new Error(`Required verification input is unavailable: ${file}`);
}
if (!account?.username || !account?.password) throw new Error(`Synthetic ${accountKey} account is unavailable.`);

const destinations = [
  "education-area-investigation-science", "education-area-evidence-science-analysis", "education-area-instrumentation-technology",
  "education-area-environmental-research", "education-area-evp-itc-research", "education-area-consciousness-human-experience",
  "education-area-ethics-professional-standards", "education-area-reporting-documentation", "education-area-education-community-development",
  "education-area-technology-development-ai", "education-area-artificial-intelligence", "education-area-historical-cultural-research",
  "investigation-development-series", "ghostology-101", "evp-itc-lessons", "field-articles", "method-exercises", "tpi-videos",
].map((path) => `/${path}`);

const results = [];
function check(name, passed, detail = "") {
  results.push({ name, passed: Boolean(passed), detail: passed ? "" : String(detail || "") });
  console.log(`${passed ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
const safe = (error) => error instanceof Error ? error.message : String(error);
let driver;

async function loginOnOrigin() {
  return driver.executeAsyncScript(`var done=arguments[arguments.length-1], username=arguments[0], password=arguments[1];
    fetch('/api/auth/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:username,password:password})})
      .then(function(response){return response.json().catch(function(){return {};}).then(function(body){done({status:response.status,user:body.user||null});});})
      .catch(function(error){done({status:0,error:String(error)});});`, account.username, account.password);
}

async function waitForDirectory() {
  const started = Date.now();
  let lastState = null;
  while (Date.now() - started < 20_000) {
    lastState = await driver.executeScript(`var host=document.querySelector('#tpi-education-subject-directory'), shelves=document.querySelectorAll('.edu-accordion-item'), hostRect=host && host.getBoundingClientRect(), firstRect=shelves[0] && shelves[0].getBoundingClientRect(), ghostology=document.querySelector('.member-sidebar [data-nav="ghostology"]');
      return {host:!!host,loaded:host && host.dataset.loaded === 'true',count:shelves.length,member:document.body.classList.contains('member-mode'),ghostology:Boolean(ghostology),visible:Boolean(hostRect && hostRect.width > 0 && hostRect.height > 0 && firstRect && firstRect.width > 0 && firstRect.height > 0)};`);
    if (lastState.host && lastState.loaded && lastState.count === destinations.length && lastState.member && lastState.ghostology && lastState.visible) return;
    await sleep(200);
  }
  throw new Error(`Education Center directory did not finish rendering: ${JSON.stringify({ url: await driver.getCurrentUrl(), state: lastState })}`);
}

async function openRoute(path) {
  try {
    await driver.get(`${base}${path}`);
    return;
  } catch (error) {
    const current = new URL(await driver.getCurrentUrl());
    const ready = await driver.executeScript("return document.readyState !== 'loading' && Boolean(document.body && document.body.textContent.trim());");
    if (current.pathname === path && ready) return;
    throw error;
  }
}

try {
  const profile = mkdtempSync(join(tmpdir(), "tpi-education-center-firefox-"));
  const options = new firefox.Options().setBinary(firefoxBinary).addArguments("-profile", profile, "-no-remote", "-new-instance");
  driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(new firefox.ServiceBuilder(geckodriver)).build();
  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 30_000, script: 30_000 });
  await driver.manage().window().setRect({ width: 1440, height: 1000 });
  await driver.get(`${base}/member-login.html`);
  const login = await loginOnOrigin();
  check("Firefox authenticates the synthetic member", login?.status === 200 && Boolean(login?.user), JSON.stringify({ status: login?.status }));
  await driver.get(`${base}/ghostology-101?member=1`);
  await driver.wait(async () => (await driver.findElements(By.css(".member-sidebar"))).length > 0, 20_000);
  await driver.wait(async () => (await driver.findElements(By.css('.member-sidebar [data-nav="education-center"]'))).length > 0, 20_000);
  const ghostologyShell = await driver.executeScript(`return {
    memberMode: document.body.classList.contains('member-mode'),
    sidebar: Boolean(document.querySelector('.member-sidebar')),
    main: Boolean(document.querySelector('.member-main')),
    educationLabel: document.querySelector('.member-sidebar [data-nav="education-center"]')?.textContent.trim() || '',
    theme: document.documentElement.getAttribute('data-theme') || ''
  };`);
  check("Ghostology uses the shared member shell and active theme", ghostologyShell.memberMode && ghostologyShell.sidebar && ghostologyShell.main && ghostologyShell.educationLabel.includes("Education Center") && Boolean(ghostologyShell.theme), JSON.stringify(ghostologyShell));
  await driver.get(`${base}/education-center`);
  await waitForDirectory();
  const bannerLayout = await driver.executeScript(`var image=document.querySelector('.education-center-banner img'), rect=image && image.getBoundingClientRect();
    return {loaded:Boolean(image && image.complete && image.naturalWidth > 0),naturalWidth:image?.naturalWidth || 0,naturalHeight:image?.naturalHeight || 0,renderedWidth:rect?.width || 0,renderedHeight:rect?.height || 0,alt:image?.alt || '',ratio:rect && rect.width ? rect.width / rect.height : 0};`);
  check("Education Center banner loads in its full-width aspect ratio", bannerLayout.loaded && bannerLayout.naturalWidth === 2172 && bannerLayout.naturalHeight === 724 && bannerLayout.renderedWidth > 0 && Math.abs(bannerLayout.ratio - 3) < 0.02 && bannerLayout.alt.includes("Education Center"), JSON.stringify(bannerLayout));
  const ghostologyNav = await driver.executeScript(`var link=document.querySelector('[data-nav="ghostology"]'); return {exists:Boolean(link),label:link?.textContent.trim()||'',href:link ? new URL(link.getAttribute('href'),location.href).pathname + new URL(link.getAttribute('href'),location.href).search : ''};`);
  check("left navigation exposes Ghostology", ghostologyNav.exists && ghostologyNav.label === "👻 Ghostology" && ghostologyNav.href === "/ghostology-101?member=1", JSON.stringify(ghostologyNav));

  const directory = await driver.executeScript(`return Array.from(document.querySelectorAll('.edu-accordion-item')).map(function(item){var card=item.querySelector('.edu-article-card[data-subject-overview="true"]'); return {href:card ? new URL(card.getAttribute('href'),location.href).pathname : '',label:item.querySelector('.edu-accordion-title')?.textContent.trim()||'',articleCount:item.querySelectorAll('.edu-article-card').length,titles:Array.from(item.querySelectorAll('.edu-article-card h4')).map(function(title){return title.textContent.trim();}),articles:Array.from(item.querySelectorAll('.edu-article-card')).map(function(article){return {title:article.querySelector('h4')?.textContent.trim()||'',subtitle:article.querySelector('p')?.textContent.trim()||''};})};});`);
  const hrefs = directory.map((item) => item.href);
  const structure = await driver.executeScript(`var bodyText=document.body.textContent || '', directorySection=document.querySelector('#tpi-education-subject-directory')?.closest('section');
    return {quickStart:/quick start/i.test(bodyText),moreResources:/more resources/i.test(bodyText),accordionItems:document.querySelectorAll('.edu-accordion-item').length,directoryCards:document.querySelectorAll('.tpi-education-directory-card').length,directorySectionCount:document.querySelectorAll('#tpi-education-subject-directory').length,directorySectionVisible:Boolean(directorySection && directorySection.getBoundingClientRect().width > 0)};`);
  check("Education Center uses 18 compact shelves without duplicate sections", !structure.quickStart && !structure.moreResources && structure.accordionItems === destinations.length && structure.directoryCards === 0 && structure.directorySectionCount === 1 && structure.directorySectionVisible, JSON.stringify(structure));
  check("Education Center renders all 18 Nova subjects", directory.length === destinations.length, JSON.stringify({ count: directory.length }));
  check("Education Center shelves link to all catalog subjects", destinations.every((path) => hrefs.includes(path)), JSON.stringify({ missing: destinations.filter((path) => !hrefs.includes(path)) }));
  check("every subject shelf contains an article list", directory.every((item) => item.articleCount > 0), JSON.stringify({ empty: directory.filter((item) => item.articleCount === 0).map((item) => item.label) }));
  check("Investigation Science opens at its clean route", directory.find((item) => item.label === "Investigation Science")?.href === "/education-area-investigation-science", JSON.stringify(directory.find((item) => item.label === "Investigation Science")));
  const investigationShelf = directory.find((item) => item.label === "Investigation Science");
  const ghostologyShelf = directory.find((item) => item.label === "Ghostology 101");
  check("Ghostology 101 has its own Education Center shelf", ghostologyShelf?.href === "/ghostology-101" && ghostologyShelf.articleCount >= 1 && (!productionOrigin || ghostologyShelf.articleCount > 1), JSON.stringify(ghostologyShelf));
  check("Ghostology 101 content is not mixed into Investigation Science", investigationShelf && !investigationShelf.titles.some((title) => /ghostology/i.test(title)), JSON.stringify({ investigationScience: investigationShelf?.titles || [] }));
  check("Ghostology 101 shelf contains the course material", !productionOrigin || ghostologyShelf?.titles.some((title) => /Ghostology 101/.test(title)), JSON.stringify({ ghostology101: ghostologyShelf?.titles || [] }));
  const ghostologyLessons = ghostologyShelf?.articles.filter((article) => /^Ghostology 101 Lesson \d{2}$/.test(article.title)) || [];
  const genericLessonSubtitles = ghostologyLessons.filter((article) => !article.subtitle || /The Paranormal Initiative Education Series/i.test(article.subtitle));
  check("Ghostology 101 lessons explain their subject", !productionOrigin ? ghostologyLessons.length === 0 : ghostologyLessons.length === 20 && genericLessonSubtitles.length === 0, JSON.stringify({ lessonCount: ghostologyLessons.length, genericOrMissing: genericLessonSubtitles.map((article) => article.title) }));
  const openedShelf = await driver.executeScript(`var item=document.querySelector('.edu-accordion-item'), button=item && item.querySelector('[data-accordion-toggle]'); if (button) button.click(); return {open:Boolean(item && item.classList.contains('is-open')),expanded:button?.getAttribute('aria-expanded'),cards:item?.querySelectorAll('.edu-article-card').length || 0};`);
  check("subject shelves open to their article cards", openedShelf.open && openedShelf.expanded === "true" && openedShelf.cards > 0, JSON.stringify(openedShelf));
  const desktopLayout = await driver.executeScript(`var host=document.querySelector('#tpi-education-subject-directory'), first=document.querySelector('.edu-accordion-item');
    var hostRect=host.getBoundingClientRect(), firstRect=first.getBoundingClientRect();
    return {visible:hostRect.width > 0 && hostRect.height > 0, cardWidth:firstRect.width, scrollWidth:document.documentElement.scrollWidth, innerWidth:innerWidth};`);
  check("desktop subject shelves are visible and contained", desktopLayout.visible && desktopLayout.scrollWidth <= desktopLayout.innerWidth + 1, JSON.stringify(desktopLayout));
  const bottomSpacing = await driver.executeScript(`var shelves=document.querySelectorAll('.edu-accordion-item'), last=shelves[shelves.length-1], contribute=document.querySelector('.education-contribute-section'), lastRect=last && last.getBoundingClientRect(), contributeRect=contribute && contribute.getBoundingClientRect();
    return {gap:lastRect && contributeRect ? contributeRect.top - lastRect.bottom : -1,required:32};`);
  check("space separates the final TPI Videos shelf from Contribute", bottomSpacing.gap >= bottomSpacing.required, JSON.stringify(bottomSpacing));

  await driver.manage().window().setRect({ width: 390, height: 844 });
  await driver.get(`${base}/education-center`);
  await waitForDirectory();
  const mobileLayout = await driver.executeScript(`var image=document.querySelector('.education-center-banner img'), rect=image && image.getBoundingClientRect();
    return {count:document.querySelectorAll('.edu-accordion-item').length,scrollWidth:document.documentElement.scrollWidth,innerWidth:innerWidth,bannerVisible:Boolean(rect && rect.width > 0 && rect.height > 0),bannerRatio:rect && rect.width ? rect.width / rect.height : 0};`);
  check("mobile subject shelves and banner fit without horizontal overflow", mobileLayout.count === destinations.length && mobileLayout.scrollWidth <= mobileLayout.innerWidth + 1 && mobileLayout.bannerVisible && Math.abs(mobileLayout.bannerRatio - 3) < 0.02, JSON.stringify(mobileLayout));

  await openRoute("/ghostology-101");
  await driver.wait(async () => (await driver.findElements(By.css(".learning-grid .tpi-published-card"))).length >= (productionOrigin ? 20 : 0), 20_000);
  const referenceCards = await driver.executeScript(`return Array.from(document.querySelectorAll('.learning-grid .tpi-published-card')).map(function(card){var image=card.querySelector('.study-resource-card-media img'); return {title:card.querySelector('h3')?.textContent.trim()||'',src:image?.getAttribute('src')||'',loaded:Boolean(image && image.complete && image.naturalWidth > 0)};});`);
  const referenceLessonCards = referenceCards.filter((card) => /^Ghostology 101 Lesson \d{2}$/.test(card.title));
  const referenceCourseCards = referenceCards.filter((card) => card.title === "Ghostology 101 Academy" || /^Ghostology 101 Lesson \d{2}$/.test(card.title));
  const academyIndex = referenceCards.findIndex((card) => card.title === "Ghostology 101 Academy");
  const lesson01Index = referenceCards.findIndex((card) => card.title === "Ghostology 101 Lesson 01");
  check("Ghostology 101 Academy is first before Lesson 01", !productionOrigin ? true : academyIndex >= 0 && lesson01Index === academyIndex + 1, JSON.stringify({ academyIndex, lesson01Index }));
  check("Ghostology 101 Academy has its own cover", !productionOrigin ? true : referenceCourseCards.some((card) => card.title === "Ghostology 101 Academy" && card.src === "/assets/ghostology-101/reference/00.webp"), JSON.stringify({ academy: referenceCourseCards.find((card) => card.title === "Ghostology 101 Academy") || null }));
  const referenceImageResponses = productionOrigin ? await driver.executeAsyncScript(`var done=arguments[arguments.length-1]; Promise.all(Array.from(document.querySelectorAll('.learning-grid .tpi-published-card .study-resource-card-media img')).filter(function(image){return /^Ghostology 101 Lesson \\d{2}$/.test(image.closest('.tpi-published-card')?.querySelector('h3')?.textContent.trim()||'');}).map(function(image){return fetch(image.src,{credentials:'same-origin',cache:'no-store'}).then(function(response){return {src:image.getAttribute('src')||'',status:response.status,ok:response.ok};}).catch(function(error){return {src:image.getAttribute('src')||'',status:0,ok:false,error:String(error)};});})).then(done).catch(function(error){done([{src:'',status:0,ok:false,error:String(error)}]);});`) : [];
  const referenceImageFailures = referenceImageResponses.filter((item) => !item.ok || item.status !== 200);
  check("Ghostology reference lesson cards use their own images", !productionOrigin ? true : referenceLessonCards.length === 20 && referenceLessonCards.every((card) => /^\/assets\/ghostology-101\/reference\/\d{2}\.webp$/.test(card.src)) && new Set(referenceLessonCards.map((card) => card.src)).size === 20 && referenceImageResponses.length === 20 && referenceImageFailures.length === 0, JSON.stringify({ lessonCount: referenceLessonCards.length, invalidSources: referenceLessonCards.filter((card) => !/^\/assets\/ghostology-101\/reference\/\d{2}\.webp$/.test(card.src)).map((card) => card.title), imageFailures: referenceImageFailures, uniqueImages: new Set(referenceLessonCards.map((card) => card.src)).size }));
  const referenceImageFrames = await driver.executeScript(`return Array.from(document.querySelectorAll('.learning-grid .tpi-published-card .study-resource-card-media img')).filter(function(image){var title=image.closest('.tpi-published-card')?.querySelector('h3')?.textContent.trim()||''; return title === 'Ghostology 101 Academy' || /^Ghostology 101 Lesson \\d{2}$/.test(title);}).map(function(image){var rect=image.getBoundingClientRect(); return {title:image.closest('.tpi-published-card')?.querySelector('h3')?.textContent.trim()||'',width:rect.width,height:rect.height,ratio:rect.width && rect.height ? rect.width / rect.height : 0};});`);
  check("Ghostology reference images show in full square frames", !productionOrigin ? true : referenceImageFrames.length === 21 && referenceImageFrames.every((frame) => frame.width > 0 && frame.height > 0 && Math.abs(frame.ratio - 1) < 0.02), JSON.stringify({ frames: referenceImageFrames.length, nonSquare: referenceImageFrames.filter((frame) => frame.width <= 0 || frame.height <= 0 || Math.abs(frame.ratio - 1) >= 0.02) }));
  const overviewFeature = await driver.executeScript(`var card=document.querySelector('.ghostology-course-overview'), library=document.querySelector('#ghostology-101-lesson-library'), rect=card?.getBoundingClientRect(); return {exists:Boolean(card),href:card?.getAttribute('href')||'',cardTop:rect?.top||0,cardLeft:rect?.left||0,cardWidth:rect?.width||0,viewportWidth:innerWidth,libraryTop:library?.getBoundingClientRect().top||0,src:card?.querySelector('img')?.getAttribute('src')||''};`);
  check("Ghostology overview catalog is centered above the lesson library", overviewFeature.exists && overviewFeature.href === "#ghostology-101-lesson-library" && overviewFeature.cardTop < overviewFeature.libraryTop && Math.abs((overviewFeature.viewportWidth - overviewFeature.cardWidth) / 2 - overviewFeature.cardLeft) < 2 && overviewFeature.src === "assets/ghostology-101/overview.webp", JSON.stringify(overviewFeature));

  if (productionOrigin) {
    await openRoute("/published-article.html?id=legacy-ghostology-101");
    await driver.wait(async () => (await driver.getCurrentUrl()).includes("ghostology-101"), 10_000);
    const overviewDestination = await driver.executeScript("return {path:window.location.pathname, title:document.querySelector('h2')?.textContent.trim()||'', articleNotFound:/Article Not Found/i.test(document.body.textContent||'')};");
    check("Ghostology overview link opens the course catalog", overviewDestination.path.endsWith("/ghostology-101.html") && overviewDestination.title === "Ghostology 101" && !overviewDestination.articleNotFound, JSON.stringify(overviewDestination));
  }

  for (const path of destinations) {
    await openRoute(path);
    const current = new URL(await driver.getCurrentUrl());
    const hasDocument = await driver.executeScript("return document.body && document.body.textContent.trim().length > 0;");
    check(`clean route loads: ${path}`, current.pathname === path && hasDocument, JSON.stringify({ path: current.pathname, hasDocument }));
  }
} catch (error) {
  check("Education Center browser acceptance completes", false, safe(error));
} finally {
  if (driver) await driver.quit().catch(() => {});
}

const failed = results.filter((item) => !item.passed);
console.log(JSON.stringify({ suite: "TPI-EDUCATION-CENTER-DESTINATIONS", status: failed.length ? "FAIL" : "PASS", browser: "Firefox Developer Edition", environment: base, passed: results.length - failed.length, total: results.length, failed }, null, 2));
if (failed.length) process.exit(1);
