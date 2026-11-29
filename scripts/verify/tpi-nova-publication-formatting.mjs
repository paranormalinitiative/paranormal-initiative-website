#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { novaDocToHtml } from "../../lib/nova-document-html.js";

const root = resolve(import.meta.dirname, "../..");
const read = file => readFileSync(resolve(root, file), "utf8");
const style = read("style.css");
const editor = read("paper-editor.js");
const published = read("published-article.js");
const includes = read("includes.js");
const educationCenter = read("education-center-subjects.js");
const converter = read("content-editor-nova-convert.js");
const alias = resolve(root, "research-papers.html");
const checks = [
  ["research paper creation uses a catalog destination", editor.includes('destination: "education-area-investigation-science.html"')],
  ["the former research-paper destination has a compatibility page", existsSync(alias) && read("research-papers.html").includes("education-center.html")],
  ["older research papers remain in the Investigation Science shelf", educationCenter.includes('"research-papers.html": "education-area-investigation-science.html"')],
  ["published article back links keep the research-library label and canonical route", published.includes("getDestinationHref") && published.includes("Back to Research Library") && published.includes("education-area-investigation-science.html")],
  ["published article back links stay inside the article card after the author footer", published.includes("article-navigation") && includes.includes('article.appendChild(navigation)')],
  ["published articles style tables at the reading width", style.includes(".lesson-reading-copy table") && style.includes("width: 100%")],
  ["published tables style headers and cells", style.includes(".lesson-reading-copy th") && style.includes(".lesson-reading-copy td")],
  ["the narrow table sentinel is repaired site wide", style.includes('table[style*="width:40px"]') && style.includes('width: 100% !important')],
  ["published article rendering keeps structured HTML", published.includes("formatPublishedBody") && published.includes("bodyHtml || article.articleHtml")],
  ["browser conversion retains server renderer parity", converter.includes("defaultWindowWidth") && converter.includes("width:100%")],
  ["server conversion emits the repaired table width", /width:100%/.test(novaDocToHtml({ type: "doc", content: [{ type: "table", attrs: { widthPx: 40 }, content: [] }] }))]
];
let failed = 0;
for (const [name, pass] of checks) {
  if (pass) console.log(`  ok   ${name}`);
  else { failed += 1; console.log(`  FAIL ${name}`); }
}
console.log(`TPI-NOVA-PUBLICATION-FORMATTING: ${checks.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
