// TPI Nova Editorial Workspace entry authorization regression.
//
// Exercises the real Worker route with disposable in-memory D1 responses. The
// important case is a founding member whose legacy account role is still
// `member` but whose active membership supplies the Contributor capability.
// StudioFlow is not opened or changed by this check.
import assert from "node:assert/strict";
import worker from "../../worker.js";

const paperEditorAsset = new Response(
  "<!doctype html><html><head></head><body><main id=paper-editor>Nova Editorial Workspace</main></body></html>",
  { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
);

function envFor({ classCode = null, staffRole = null, role = "member" } = {}) {
  const user = {
    id: "synthetic-bill",
    username: "BillH",
    display_name: "Bill Heiland",
    role,
    active: 1,
  };
  return {
    TPI_ENV: "production",
    ASSETS: { fetch: async () => paperEditorAsset.clone() },
    TPI_DB: {
      prepare(sql) {
        return {
          bind() {
            return {
              first: async () => {
                if (sql.includes("FROM sessions s")) return user;
                if (sql.includes("FROM staff_role_appointments")) {
                  return staffRole ? { roleCode: staffRole } : null;
                }
                return null;
              },
              all: async () => {
                if (sql.includes("FROM founding_memberships")) {
                  return { results: classCode ? [{ id: "founding-1", classCode, sequenceNumber: 2, membershipNumber: `${classCode}-002`, state: "active" }] : [] };
                }
                return { results: [] };
              },
            };
          },
        };
      },
    },
  };
}

async function openPaperEditor(env) {
  return worker.fetch(
    new Request("https://example.test/paper-editor.html", { headers: { Cookie: "tpi_session=synthetic" } }),
    env,
    {},
  );
}

const allAccess = await openPaperEditor(envFor({ classCode: "FAA" }));
assert.equal(allAccess.status, 200, "Founding All-Access members must pass the Nova entry gate");
assert.match(await allAccess.text(), /Nova Editorial Workspace/);
console.log("PASS Founding All-Access member with legacy member role opens Nova");

const contributor = await openPaperEditor(envFor({ classCode: "FCT" }));
assert.equal(contributor.status, 200, "Founding Contributors must pass the Nova entry gate");
console.log("PASS Founding Contributor with legacy member role opens Nova");

const executive = await openPaperEditor(envFor({ staffRole: "executive" }));
assert.equal(executive.status, 200, "Effective editorial managers must pass the Nova entry gate");
console.log("PASS Effective editorial manager opens Nova");

const ordinaryMember = await openPaperEditor(envFor());
assert.equal(ordinaryMember.status, 403, "Ordinary members must remain outside Nova");
assert.match(await ordinaryMember.text(), /Contributor Tools/);
console.log("PASS Ordinary member remains blocked from Nova");

console.log("TPI Nova entry access: 4/4 passed");
