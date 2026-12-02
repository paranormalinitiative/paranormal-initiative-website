#!/usr/bin/env node

// Read-only production boundary monitor for the independent application hosts.
// It intentionally uses no credentials: authenticated continuity is covered by
// the isolated Firefox acceptance, while this monitor checks public availability,
// protected entry points, redirects, and cross-application route isolation.

const checks = [];
const check = (name, passed, detail = "") => checks.push({ name, passed: Boolean(passed), detail: passed ? "" : String(detail) });

async function probe(url, expectedStatus, name, { expectNoRedirect = false, inspect } = {}) {
  try {
    const response = await fetch(url, { redirect: "manual", headers: { Accept: "text/html,application/json" } });
    const location = response.headers.get("location") || "";
    check(name, response.status === expectedStatus && (!expectNoRedirect || !location), `status=${response.status} location=${location || "none"}`);
    if (inspect) {
      const body = await response.text();
      const result = await inspect(body, response);
      check(`${name} response contract`, result.ok, result.detail || `status=${response.status}`);
    }
  } catch (error) {
    check(name, false, error instanceof Error ? error.message : String(error));
  }
}

await probe("https://paranormalinitiative.com/", 200, "main website remains publicly available", { expectNoRedirect: true });
await probe("https://paranormalinitiative.com/member-login.html", 200, "member login remains available", { expectNoRedirect: true });
await probe("https://paranormalinitiative.com/api/auth/me", 200, "anonymous main-host session probe remains available", {
  expectNoRedirect: true,
  inspect: async body => {
    try {
      const payload = JSON.parse(body);
      return { ok: payload.user === null, detail: `user=${payload.user ? "present" : "null"}` };
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
  },
});

for (const [label, url] of [
  ["canonical StudioFlow root", "https://studio.paranormalinitiative.com/"],
  ["canonical Nova root", "https://nova.paranormalinitiative.com/"],
  ["legacy StudioFlow alias", "https://paranormalinitiative.com/studio/"],
  ["legacy Nova alias", "https://paranormalinitiative.com/nova/"],
  ["canonical Nova editorial route", "https://nova.paranormalinitiative.com/paper-editor.html"],
]) {
  await probe(url, 403, `anonymous ${label} remains protected`, { expectNoRedirect: true });
}

for (const [label, url] of [
  ["Nova path on StudioFlow host", "https://studio.paranormalinitiative.com/nova/"],
  ["StudioFlow path on Nova host", "https://nova.paranormalinitiative.com/studio/"],
]) {
  await probe(url, 404, `${label} remains isolated`, { expectNoRedirect: true });
}

await probe("https://studio.paranormalinitiative.com/member-home", 302, "StudioFlow host redirects Member Home to the canonical website", {
  inspect: async (_body, response) => {
    const location = response.headers.get("location") || "";
    return {
      ok: location === "https://paranormalinitiative.com/member-home?member=1",
      detail: `location=${location || "none"}`
    };
  }
});

await probe("https://paranormalinitiative.com/api/conversations", 401, "anonymous Messenger API remains protected", { expectNoRedirect: true });
await probe("https://paranormalinitiative.com/api/notifications", 401, "anonymous notifications API remains protected", { expectNoRedirect: true });
await probe("https://paranormalinitiative.com/api/admin/members", 403, "anonymous Administration API remains protected", { expectNoRedirect: true });

const failed = checks.filter(item => !item.passed);
const result = { status: failed.length ? "FAILED" : "PASS", checks, passed: checks.length - failed.length, failed: failed.length, credentialsPrinted: false };
console.log(JSON.stringify(result, null, 2));
if (failed.length) process.exitCode = 1;
