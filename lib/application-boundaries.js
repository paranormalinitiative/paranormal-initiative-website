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

// Future production custom domains. Declaring these hosts here does not create
// DNS records or change the official local 127.0.0.1:8787 runtime.
export const APPLICATION_HOSTS = Object.freeze({
  studioflow: "studio.paranormalinitiative.com",
  nova: "nova.paranormalinitiative.com",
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

export function isApplicationHost(request, boundary) {
  const expectedHost = APPLICATION_HOSTS[boundary];
  if (!expectedHost) return false;
  try {
    return new URL(request.url).hostname.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

// Keep the existing /studio and /nova suffixes so the current hashed bundles
// load unchanged. The canonical Nova root opens the Documents/Slides workspace;
// the older Paper Editor remains available only through its explicit protected
// compatibility route so legacy bookmarks do not become the product landing
// page again.
export function applicationPathForRequest(request, boundary) {
  const path = new URL(request.url).pathname;
  if (!isApplicationHost(request, boundary)) return path;
  if (boundary === "studioflow" && (path === "/" || path === "/index.html")) return "/studio";
  if (boundary === "nova" && (path === "/" || path === "/index.html")) return "/nova/index.html";
  return path;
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
    // The standalone StudioFlow host owns the application document, but its
    // Live/Podcast flows still use shared session and TPI destination APIs.
    // Keep these routes explicit so the canonical host can verify the shared
    // session without broadening ownership to unrelated website APIs.
    return [
      "/api/auth",
      "/api/social",
      "/api/studio",
      "/api/notes",
      "/api/media/studio-media",
      "/api/media/studio-notes",
      "/api/media/studioflow-project-snapshots",
      "/api/rooms",
      "/api/room-codes",
      "/api/tpi-broadcasts",
      "/api/tpi-channels",
      "/api/live-broadcasts",
      "/api/video-reactions"
    ].some(prefix => isExactOrChild(path, prefix));
  }
  if (boundary === "nova") {
    return isExactOrChild(path, "/api/nova")
      || isExactOrChild(path, "/api/auth")
      || isExactOrChild(path, "/api/contributors")
      || isExactOrChild(path, "/api/articles")
      || isExactOrChild(path, "/api/comments")
      || isExactOrChild(path, "/api/editorial")
      || isExactOrChild(path, "/api/invites")
      || isExactOrChild(path, "/api/tpi-videos")
      || isExactOrChild(path, "/api/admin/articles")
      || isExactOrChild(path, "/api/admin/comments")
      || isExactOrChild(path, "/api/uploads/article-media");
  }
  return false;
}

export const APPLICATION_BOUNDARY_VERSION = 1;
