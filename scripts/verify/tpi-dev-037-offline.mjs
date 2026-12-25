import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = file => readFileSync(file, "utf8");
const api = read("functions/api/[[path]].js");
const bridge = read("studio/workspace-bridge.js");
const migration = read("migrations/0052_my_studios.sql");
const checks = [];
const check = (name, ok) => checks.push({ name, ok });

check("DEV-037 migration is additive and recoverable", migration.includes("ADD COLUMN studio_number") && migration.includes("ADD COLUMN deleted_at") && migration.includes("CREATE TABLE studio_number_allocations") && !/DROP TABLE|DELETE FROM/i.test(migration));
check("studio numbers are allocated from a durable counter", api.includes("studio_number_allocations") && api.includes("RETURNING next_number - 1 AS studio_number") && !/COUNT\(\*\).*studio_number/i.test(api));
check("numbered payload is exposed without changing existing workspace identifiers", api.includes("studioNumber") && api.includes("deletedAt") && api.includes("localBroadcastId"));
check("duplicate, soft-delete, and restore routes are owner-scoped", api.includes("handleDuplicateStudioWorkspace") && api.includes("handleDeleteStudioWorkspace") && api.includes("handleRestoreStudioWorkspace") && api.includes("owner_id = ?"));
check("production-state and scheduled-delete guards exist", api.includes("studio_production_active") && api.includes("studio_scheduled_production") && api.includes("STUDIO_ACTIVE_PRODUCTION_STATUSES"));
check("configuration is allow-listed", api.includes("normalizeStudioConfiguration") && bridge.includes("configurationForSave") && bridge.includes("customLogo") && !bridge.includes("/api/uploads"));
check("My Studios is placed in the existing asset panel", bridge.includes("tpi-my-studios-panel") && bridge.includes("querySelector(\".asset-panel\")") && bridge.includes(".brand-row"));
check("required management actions are present", bridge.includes("Rename Project") && bridge.includes("Duplicate Project") && bridge.includes("Delete Project") && bridge.includes("Recently Deleted Studios"));
check("autosave reports only server-confirmed success", bridge.includes("setMessage(\"SAVING...\")") && bridge.includes("setMessage(\"PROJECT SAVED\")") && bridge.includes("saveInFlight"));
check("recording files remain local", bridge.includes("Recording files remain in Browser Storage") && !bridge.includes("indexedDB.deleteDatabase") && !bridge.includes("/api/uploads"));
check("cross-tab and unload production safeguards exist", bridge.includes("BroadcastChannel") && bridge.includes("beforeunload") && bridge.includes("productionLock"));
check("server access remains entitlement-gated", api.includes("requireStudioAccess") && api.includes("/studio/workspaces") && !bridge.includes("creatorStudioAccess === true"));

// Exercise the real server normalization without opening a Studio or changing D1.
const normalize = runInNewContext(`
  ${api.slice(api.indexOf("function cleanVideoText("), api.indexOf("function normalizeVideoTags("))}
  ${api.slice(api.indexOf("function clean(value)"), api.indexOf("function normalizeChatColor("))}
  ${api.slice(api.indexOf("function normalizeStudioCustomLayout("), api.indexOf("function normalizeStudioWorkspaceState("))}
  normalizeStudioConfiguration;
`);
const camera = { id: "camera", kind: "camera", label: "Camera", x: 16.9629, y: 8.63289, width: 83.0371, height: 77.8, zIndex: 2 };
const layout = { id: "cinema-layout", name: "Cinema layout", slots: [camera], privateToken: "must-not-persist" };
const normalized = normalize({ activeSceneId: "scene-1", studioScenes: [{ id: "scene-1", kind: "demo", title: "Scene 1", layout: "Custom: Cinema layout", customLayout: layout }], customLayouts: [layout], privateToken: "must-not-persist", customLogo: { id: "logo", privateToken: "must-not-persist" } });
check("server preserves Scene and catalog layout geometry", JSON.stringify(normalized.studioScenes[0].customLayout?.slots[0]) === JSON.stringify(camera) && JSON.stringify(normalized.customLayouts[0]?.slots[0]) === JSON.stringify(camera) && normalized.activeSceneId === "scene-1");
check("server retains an allow-list for configuration, assets and custom layout fields", normalized.customLogo?.id === "logo" && !JSON.stringify(normalized).includes("must-not-persist"));
const invalid = normalize({ studioScenes: [{ customLayout: { ...layout, slots: [{ ...camera, x: 200 }] } }], customLayouts: [{ ...layout, slots: [{ ...camera, width: -1 }] }] });
check("server rejects invalid custom layout geometry", !invalid.studioScenes[0].customLayout && invalid.customLayouts.length === 0);

for (const result of checks) console.log(`${result.ok ? "PASS" : "FAIL"} ${result.name}`);
const failed = checks.filter(result => !result.ok);
console.log(JSON.stringify({ directive: "TPI-DEV-037", checks: checks.length, passed: checks.length - failed.length, failed: failed.length }));
if (failed.length) process.exit(1);
