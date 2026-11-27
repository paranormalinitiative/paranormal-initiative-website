import assert from "node:assert/strict";
import fs from "node:fs";
import { normalizeCommunityText } from "../../lib/community-text.js";

const home = fs.readFileSync("member-home.html", "utf8");
const api = fs.readFileSync("functions/api/[[path]].js", "utf8");

const sample = "  First paragraph.\r\n\r\nSecond\u00a0paragraph.\t\n\n\nThird paragraph.  ";
assert.equal(normalizeCommunityText(sample), "First paragraph.\n\nSecond paragraph.\n\nThird paragraph.");
assert.equal(normalizeCommunityText("one\r\ntwo"), "one\ntwo");

assert.match(home, /function getCommunityPasteText\(clipboard\)/);
assert.match(home, /getData\("text\/html"\)/);
assert.match(home, /return text\.split\(\/\\n\{2,\}\/\)/);
assert.match(home, /feed-card-body p:last-child/);
assert.ok(home.includes("'<div class=\"feed-comment-body\">' + renderFeedBody"));
assert.match(api, /import \{ normalizeCommunityText \} from "\.\.\/\.\.\/lib\/community-text\.js"/);
assert.equal((api.match(/normalizeCommunityText\(data\.body\)/g) || []).length, 3);

console.log("Community post formatting checks passed.");
