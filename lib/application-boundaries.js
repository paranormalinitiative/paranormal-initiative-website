// TPI application boundary contract.
//
// This file is intentionally dependency-light. It is imported by the main
// Worker, the application Workers, release tooling, and verification suites so
// route ownership cannot drift through copied regular expressions.

export const APPLICATION_BOUNDARIES = Object.freeze({
  website: Object.freeze({
    id: "website",
    worker: "theparanormalinitiative",
    publicPrefixes: Object.freeze(["/"]),
  }),
  groups: Object.freeze({
    id: "groups",
    worker: "theparanormalinitiative",
    publicPrefixes: Object.freeze(["/member-home", "/member-login", "/admin-panel"]),
  }),
  studioflow: Object.freeze({
    id: "studioflow",
    worker: "tpi-studioflow",
    publicPrefixes: Object.freeze(["/studio", "/api/studio", "/api/notes", "/api/media/studio-media/", "/api/media/studio-notes/", "/api/media/studioflow-project-snapshots/", "/api/rooms", "/api/room-codes"]),
  }),
  nova: Object.freeze({
    id: "nova",
    worker: "tpi-nova",
    publicPrefixes: Object.freeze(["/nova", "/content-editor-nova", "/paper-editor", "/paper-editor.html", "/api/nova", "/api/articles", "/api/editorial"]),
  }),
});

function isExactOrChild(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function boundaryForPath(pathname) {
  const path = String(pathname || "/");
  if (APPLICATION_BOUNDARIES.studioflow.publicPrefixes.some(prefix => isExactOrChild(path, prefix))) return "studioflow";
  if (APPLICATION_BOUNDARIES.nova.publicPrefixes.some(prefix => isExactOrChild(path, prefix))) return "nova";
  return "website";
}

export function isStudioFlowPath(pathname) {
  return boundaryForPath(pathname) === "studioflow";
}

export function isNovaPath(pathname) {
  return boundaryForPath(pathname) === "nova";
}

export function applicationServiceBinding(boundary) {
  if (boundary === "studioflow") return "STUDIOFLOW_SERVICE";
  if (boundary === "nova") return "NOVA_SERVICE";
  return null;
}

export function isDelegatedApiPath(pathname, boundary) {
  const path = String(pathname || "");
  if (boundary === "studioflow") {
    return ["/api/studio", "/api/notes", "/api/media/studio-media", "/api/media/studio-notes", "/api/media/studioflow-project-snapshots", "/api/rooms", "/api/room-codes"].some(prefix => isExactOrChild(path, prefix));
  }
  if (boundary === "nova") {
    return isExactOrChild(path, "/api/nova") || /^\/api\/articles(?:\/|$)/.test(path) || isExactOrChild(path, "/api/editorial");
  }
  return false;
}

export const APPLICATION_BOUNDARY_VERSION = 1;
