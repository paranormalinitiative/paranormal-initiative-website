#!/usr/bin/env node

// TPI-ARCH-001 Track 2 — StudioFlow/Nova media authorization.
//
// Inventory of the shared media route (GET /api/media/<key>) before this suite:
//   - messenger/       authenticated + attachment conversation access
//   - private-library/ authenticated + owner-only
//   - every other key  public if the key was known
// StudioFlow wrote two owner-scoped prefixes into that public space:
//   - studio-media/    studio_media_assets.owner_id (migration 0054)
//   - studio-notes/    studio_note_attachments.owner_id (migration 0055)
// Both objects also carry server-written R2 customMetadata.ownerId.
//
// This suite drives the real router with an in-memory D1 stand-in and an
// in-memory R2 stand-in. It writes nothing to production and no fixture is
// persisted.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onRequest } from "../../functions/api/[[path]].js";

const apiSource = readFileSync(new URL("../../functions/api/[[path]].js", import.meta.url), "utf8");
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

const ACTORS = {
  owner: { id: "owner-1", username: "owner", display_name: "Owner", role: "creator", active: 1 },
  other: { id: "member-2", username: "member-2", display_name: "Other member", role: "member", active: 1 }
};

// Object keys hold identity segments on purpose: several rows below prove the
// key segment is never what grants access.
const ASSETS = new Map([
  ["studio-media/owner-1/ws-1/asset-1", { ownerId: "owner-1", bytes: "studio-media-bytes", row: { table: "studio_media_assets", ownerId: "owner-1" } }],
  ["studio-media/owner-1/ws-1/legacy-1", { ownerId: "owner-1", bytes: "legacy-studio-media-bytes", row: null }],
  ["studio-media/member-2/ws-1/asset-2", { ownerId: "owner-1", bytes: "mislabelled-key-bytes", row: { table: "studio_media_assets", ownerId: "owner-1" } }],
  ["studio-notes/owner-1/note-1/att-1", { ownerId: "owner-1", bytes: "studio-notes-bytes", row: { table: "studio_note_attachments", ownerId: "owner-1" } }],
  ["private-library/owner-1/report.txt", { contributorId: "owner-1", bytes: "private-library-bytes", row: null }],
  ["profiles/owner-1/photo.png", { contributorId: "owner-1", bytes: "public-profile-bytes", row: null }],
  ["studio-media-extra/owner-1/loose.txt", { ownerId: "owner-1", bytes: "lookalike-prefix-bytes", row: null }],
  ["messenger/conversation-1/attachment-1.txt", { contributorId: "owner-1", bytes: "messenger-bytes", row: null }],
  // Studio recovery snapshots: new objects are owner-stamped, legacy objects
  // carry no owner metadata at all.
  ["studioflow-project-snapshots/owner-1/ws-1/new-1.json", { ownerId: "owner-1", bytes: "{\"applicationId\":\"tpi-studioflow\"}", row: null }],
  ["studioflow-project-snapshots/owner-1/ws-1/legacy-1.json", { ownerId: "", bytes: "{\"applicationId\":\"tpi-studioflow\",\"legacy\":true}", row: null }],
  ["studioflow-project-snapshots/member-2/ws-1/mislabelled.json", { ownerId: "owner-1", bytes: "{\"mislabelled\":true}", row: null }]
]);

function dbEnv(actorName) {
  const actor = actorName ? ACTORS[actorName] : null;
  return {
    TPI_DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              async first() {
                if (sql.includes("FROM sessions s")) return actor ? { ...actor } : null;
                if (sql.includes("FROM studio_media_assets")) {
                  const entry = ASSETS.get(values[0]);
                  return entry?.row?.table === "studio_media_assets" ? { ownerId: entry.row.ownerId } : null;
                }
                if (sql.includes("FROM studio_note_attachments")) {
                  const entry = ASSETS.get(values[0]);
                  return entry?.row?.table === "studio_note_attachments" ? { ownerId: entry.row.ownerId } : null;
                }
                if (sql.includes("FROM messages")) return null;
                return null;
              },
              async all() {
                if (sql.includes("FROM messages")) return { results: [] };
                return { results: [] };
              },
              async run() { return { success: true }; }
            };
          },
          // hasMessengerMediaAccess reads through prepare(sql).all() without a
          // bind, so the unbound statement must behave like the bound one.
          all() { return this.bind().all(); }
        };
      }
    },
    TPI_MEDIA: {
      async head(key) {
        const entry = ASSETS.get(key);
        if (!entry) return null;
        const customMetadata = {};
        if (entry.ownerId) customMetadata.ownerId = entry.ownerId;
        if (entry.contributorId) customMetadata.contributorId = entry.contributorId;
        return { key, customMetadata };
      },
      async get(key) {
        const entry = ASSETS.get(key);
        if (!entry) return null;
        return {
          body: new Blob([entry.bytes]).stream(),
          writeHttpMetadata(headers) { headers.set("Content-Type", "text/plain"); }
        };
      }
    }
  };
}

async function media(actorName, key) {
  const response = await onRequest({
    request: new Request(`https://example.test/api/media/${key}`, {
      headers: actorName ? { Cookie: `tpi_session=${ACTORS[actorName].id}` } : {}
    }),
    env: dbEnv(actorName),
    params: { path: ["media", key] }
  });
  return {
    status: response.status,
    cacheControl: response.headers.get("cache-control") || "",
    body: await response.text()
  };
}

const ownerAsset = await media("owner", "studio-media/owner-1/ws-1/asset-1");
check("the Studio media owner can still retrieve their own object", () => {
  assert.equal(ownerAsset.status, 200);
  assert.equal(ownerAsset.body, "studio-media-bytes");
  assert.equal(ownerAsset.cacheControl, "private, no-store");
});

const anonymousStudio = await Promise.all([
  media(null, "studio-media/owner-1/ws-1/asset-1"),
  media(null, "studio-notes/owner-1/note-1/att-1")
]);
check("anonymous requests for protected StudioFlow/Nova media are refused", () => {
  assert.deepEqual(anonymousStudio.map(row => row.status), [401, 401]);
  assert.match(anonymousStudio[0].body, /Member login required\./);
  assert.equal(anonymousStudio[0].cacheControl, "private, no-store");
});

const otherRows = await Promise.all([
  media("other", "studio-media/owner-1/ws-1/asset-1"),
  media("other", "studio-notes/owner-1/note-1/att-1")
]);
check("an unrelated member cannot retrieve someone else's media", () => {
  assert.deepEqual(otherRows.map(row => row.status), [404, 404]);
  assert.deepEqual(otherRows.map(row => row.body), ['{"error":"Media file not found."}', '{"error":"Media file not found."}']);
});

const missingRows = await Promise.all([
  media("owner", "studio-media/owner-1/ws-1/absent"),
  media(null, "studio-media/owner-1/ws-1/absent")
]);
check("missing objects keep the correct not-found response", () => {
  assert.equal(missingRows[0].status, 404);
  assert.equal(missingRows[1].status, 401);
  assert.equal(missingRows[0].body, '{"error":"Media file not found."}');
});

const notesOwner = await media("owner", "studio-notes/owner-1/note-1/att-1");
check("the Nova/Studio Notes attachment owner can still retrieve their object", () => {
  assert.equal(notesOwner.status, 200);
  assert.equal(notesOwner.body, "studio-notes-bytes");
  assert.equal(notesOwner.cacheControl, "private, no-store");
});

const legacyOwner = await media("owner", "studio-media/owner-1/ws-1/legacy-1");
const legacyOther = await media("other", "studio-media/owner-1/ws-1/legacy-1");
check("an object with no D1 row stays readable only for the server-recorded owner", () => {
  // R2 customMetadata.ownerId is written by the upload handler, so a legacy or
  // metadata-only object is still provable without trusting the key.
  assert.equal(legacyOwner.status, 200);
  assert.equal(legacyOwner.body, "legacy-studio-media-bytes");
  assert.equal(legacyOther.status, 404);
});

const mislabelledKeyOwner = await media("owner", "studio-media/member-2/ws-1/asset-2");
const mislabelledKeyOther = await media("other", "studio-media/member-2/ws-1/asset-2");
check("the key's identity segment is not the authorization mechanism", () => {
  // The key says member-2 but the D1 row and R2 metadata say owner-1.
  assert.equal(mislabelledKeyOther.status, 404);
  assert.equal(mislabelledKeyOwner.status, 200);
});

const traversal = await media("owner", "studio-media/..%2F..%2Fsecret.txt");
check("traversal attempts are rejected before any lookup", () => {
  assert.equal(traversal.status, 400);
  assert.match(traversal.body, /Media key is invalid\./);
});

const lookalike = await media(null, "studio-media-extra/owner-1/loose.txt");
check("prefix matching is exact, so a look-alike area is not silently protected", () => {
  // "studio-media-extra/" is not StudioFlow media. Asserting the truthful
  // behavior keeps this suite from implying coverage it does not have.
  assert.equal(lookalike.status, 200);
});

const privateLibrary = await Promise.all([
  media(null, "private-library/owner-1/report.txt"),
  media("owner", "private-library/owner-1/report.txt"),
  media("other", "private-library/owner-1/report.txt")
]);
check("existing private-library rules are unchanged", () => {
  assert.deepEqual(privateLibrary.map(row => row.status), [401, 200, 404]);
  assert.equal(privateLibrary[1].body, "private-library-bytes");
});

const messenger = await Promise.all([
  media(null, "messenger/conversation-1/attachment-1.txt"),
  media("other", "messenger/conversation-1/attachment-1.txt")
]);
check("existing Messenger media rules are unchanged", () => {
  assert.deepEqual(messenger.map(row => row.status), [401, 404]);
});

const snapshotAnonymous = await media(null, "studioflow-project-snapshots/owner-1/ws-1/new-1.json");
const snapshotOwner = await media("owner", "studioflow-project-snapshots/owner-1/ws-1/new-1.json");
const snapshotOther = await media("other", "studioflow-project-snapshots/owner-1/ws-1/new-1.json");
check("new owner-stamped recovery snapshots are owner-only", () => {
  assert.equal(snapshotAnonymous.status, 401);
  assert.equal(snapshotOwner.status, 200);
  assert.equal(snapshotOwner.cacheControl, "private, no-store");
  assert.equal(snapshotOther.status, 404);
  assert.equal(snapshotOther.body, '{"error":"Media file not found."}');
});

const snapshotMislabelledOther = await media("other", "studioflow-project-snapshots/member-2/ws-1/mislabelled.json");
const snapshotMislabelledOwner = await media("owner", "studioflow-project-snapshots/member-2/ws-1/mislabelled.json");
check("snapshot ownership never comes from the key's identity segment", () => {
  assert.equal(snapshotMislabelledOther.status, 404);
  assert.equal(snapshotMislabelledOwner.status, 200);
});

const legacySnapshotAnonymous = await media(null, "studioflow-project-snapshots/owner-1/ws-1/legacy-1.json");
check("legacy snapshots without owner metadata keep their previous behavior", () => {
  // Deliberate, documented exception: these objects are unchanged until the
  // owner approves a legacy policy. Nothing about this branch may be read as
  // authorization evidence for new snapshots.
  assert.equal(legacySnapshotAnonymous.status, 200);
  console.log("KNOWN RISK: legacy (unstamped) recovery snapshots remain URL-secret; owner decision required.");
});

const publicProfile = await media(null, "profiles/owner-1/photo.png");
check("unrelated public assets keep public delivery and long-lived caching", () => {
  assert.equal(publicProfile.status, 200);
  assert.equal(publicProfile.body, "public-profile-bytes");
  assert.match(publicProfile.cacheControl, /public/);
});

check("the handler proves ownership from server-written records, never from the key", () => {
  assert.match(apiSource, /const STUDIO_MEDIA_OWNER_TABLES = Object\.freeze\(\{/);
  assert.match(apiSource, /SELECT owner_id AS ownerId FROM \$\{table\} WHERE object_key = \? LIMIT 1/);
  assert.match(apiSource, /metadata\.customMetadata\?\.ownerId === user\.id/);
  // The protected prefixes must be decided before the generic object read.
  const gateIndex = apiSource.indexOf("const protectedStudioPrefix = studioMediaOwnerTable(key);");
  const readIndex = apiSource.indexOf("const object = await env.TPI_MEDIA.get(key);", apiSource.indexOf("async function handleMediaRequest"));
  assert.ok(gateIndex > 0 && readIndex > gateIndex, "Studio media authorization must precede the object read");
});

// --- Snapshot creation -----------------------------------------------------
const createdPuts = [];
function snapshotEnv(actorName) {
  const actor = actorName ? ACTORS[actorName] : null;
  const workspace = {
    id: "ws-1", owner_id: actor ? actor.id : "", channel_id: null, room_id: null,
    local_broadcast_id: "local-1", title: "QA Recovery Studio", description: "",
    workspace_type: "broadcast", status: "active", studio_number: 4, deleted_at: null,
    state_json: "{}", version: 3, last_opened_at: null,
    created_at: "2026-11-28T00:00:00.000Z", updated_at: "2026-11-28T00:00:00.000Z"
  };
  return {
    TPI_DB: {
      prepare(sql) {
        return {
          bind() {
            return {
              async first() {
                if (sql.includes("FROM sessions s")) return actor ? { ...actor } : null;
                if (sql.includes("FROM studio_workspaces")) return actor ? { ...workspace } : null;
                return null;
              },
              async all() { return { results: [] }; },
              async run() { return { success: true }; }
            };
          },
          all() { return this.bind().all(); }
        };
      }
    },
    TPI_MEDIA: {
      async put(key, body, options) {
        createdPuts.push({ key, body: String(body), metadata: { ...(options?.customMetadata || {}) } });
      },
      async list() { return { objects: [] }; },
      async delete() {},
      async head() { return null; },
      async get() { return null; }
    }
  };
}

const created = await onRequest({
  request: new Request("https://example.test/api/studio/workspaces/ws-1/snapshots", {
    method: "POST",
    headers: { Cookie: `tpi_session=${ACTORS.owner.id}`, "Content-Type": "application/json" },
    body: JSON.stringify({ expectedVersion: 3 })
  }),
  env: snapshotEnv("owner"),
  params: { path: ["studio", "workspaces", "ws-1", "snapshots"] }
});
const createdBody = await created.clone().json();
check("snapshot creation stamps a server-generated owner onto the object", () => {
  assert.equal(created.status, 201);
  assert.equal(createdPuts.length, 1);
  const written = createdPuts[0];
  assert.equal(written.metadata.ownerId, ACTORS.owner.id);
  assert.equal(written.metadata.workspaceId, "ws-1");
  // Existing listing and recovery metadata is preserved, not replaced.
  assert.equal(written.metadata.title, "QA Recovery Studio");
  assert.equal(written.metadata.version, "3");
  assert.ok(written.metadata.createdAt, "createdAt is still recorded");
  // The snapshot document itself is unchanged.
  const snapshot = JSON.parse(written.body);
  assert.equal(snapshot.applicationId, "tpi-studioflow");
  assert.equal(snapshot.snapshotFormatVersion, 1);
  assert.equal(snapshot.workspace.id, "ws-1");
  assert.equal(snapshot.snapshotId, createdBody.snapshot.snapshotId);
});

check("snapshot owner metadata is server-derived and never client-supplied", () => {
  assert.match(apiSource, /customMetadata: \{ title: workspace\.title, version: String\(workspace\.version\), createdAt, ownerId: user\.id, workspaceId \}/);
  assert.doesNotMatch(apiSource, /customMetadata:[\s\S]{0,240}data\.ownerId/);
});

const failed = checks.filter(row => !row.pass);
console.log(`\nTPI-ARCH-001 media authorization: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
