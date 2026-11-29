#!/usr/bin/env node

// Local/source-only contract for the separately deployed application phase.
// This test never contacts a hosted Worker and never changes D1/R2 state.
import assert from "node:assert/strict";
import {
  migrateSessionCookieResponse,
  sessionCookieAttributes,
} from "../../lib/auth.js";
import {
  applicationPathForRequest,
  isApplicationHost,
} from "../../lib/application-boundaries.js";

const env = { TPI_SESSION_COOKIE_DOMAIN: "paranormalinitiative.com" };
const checks = [];

function check(name, assertion) {
  try {
    assertion();
    checks.push({ name, pass: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    checks.push({ name, pass: false, detail: error instanceof Error ? error.message : String(error) });
    console.log(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

check("local HTTP keeps the existing host-only cookie policy", () => {
  const attributes = sessionCookieAttributes(
    new Request("http://127.0.0.1:8787/api/auth/login"),
    { TPI_ENV: "local", TPI_LOCAL_ONLY: "1", TPI_SESSION_COOKIE_DOMAIN: "paranormalinitiative.com" },
    60,
  );
  assert.doesNotMatch(attributes, /Secure|Domain=/);
});

check("controlled production application hosts receive the shared domain", () => {
  const attributes = sessionCookieAttributes(new Request("https://studio.paranormalinitiative.com/api/auth/me"), env, 60);
  assert.match(attributes, /Secure/);
  assert.match(attributes, /Domain=paranormalinitiative\.com/);
});

check("unrelated hosts cannot opt into the shared domain", () => {
  const attributes = sessionCookieAttributes(new Request("https://paranormalinitiative.com.evil.test/api/auth/me"), env, 60);
  assert.doesNotMatch(attributes, /Domain=/);
});

check("an existing main-host session migrates to the shared cookie", () => {
  const request = new Request("https://paranormalinitiative.com/member-home", { headers: { Cookie: "tpi_session=legacy-token" } });
  const response = migrateSessionCookieResponse(new Response("ok"), request, env);
  const cookies = response.headers.get("Set-Cookie") || "";
  assert.match(cookies, /tpi_session=legacy-token[^,]*Domain=paranormalinitiative\.com/);
  assert.match(cookies, /tpi_session=;[^,]*Max-Age=0/);
});

check("a logout response never revives the cleared session", () => {
  const request = new Request("https://paranormalinitiative.com/member-home", { headers: { Cookie: "tpi_session=legacy-token" } });
  const response = new Response(null, {
    headers: { "Set-Cookie": "tpi_session=; Path=/; HttpOnly; Secure; Domain=paranormalinitiative.com; SameSite=Lax; Max-Age=0" },
  });
  const cookies = migrateSessionCookieResponse(response, request, env).headers.get("Set-Cookie") || "";
  assert.doesNotMatch(cookies, /tpi_session=legacy-token/);
  assert.match(cookies, /Max-Age=0/);
});

check("future application roots normalize without changing legacy paths", () => {
  const studio = new Request("https://studio.paranormalinitiative.com/");
  const nova = new Request("https://nova.paranormalinitiative.com/");
  assert.equal(isApplicationHost(studio, "studioflow"), true);
  assert.equal(applicationPathForRequest(studio, "studioflow"), "/studio");
  assert.equal(applicationPathForRequest(nova, "nova"), "/paper-editor.html");
  assert.equal(applicationPathForRequest(new Request("http://127.0.0.1:8787/studio/"), "studioflow"), "/studio/");
});

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI subdomain compatibility: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
