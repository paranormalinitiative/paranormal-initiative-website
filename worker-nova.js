// TPI Nova application Worker.
// Nova owns its documents and editorial API paths. The shared D1/R2 bindings
// are retained during the first cutover so ownership and published documents
// remain in place.

import { onRequest as handleApiRequest } from "./functions/api/[[path]].js";
import { getSessionUser } from "./lib/auth.js";
import { effectiveStaffRole, hasAdministrationCenterRole } from "./lib/staff-roles.js";
import { CAPABILITY, memberHasCapability } from "./lib/membership-entitlements.js";
import { applicationPathForRequest, isDelegatedApiPath, isNovaPath } from "./lib/application-boundaries.js";

function gate(status = 403) {
  return new Response(status === 404 ? "Not Found" : "Forbidden", { status, headers: { "Cache-Control": "no-store" } });
}

// The Paper Editor is a Nova-owned entry document, but its compatibility
// bootstrap scripts historically lived beside the website pages. Keep these
// exact root-level assets inside the Nova service so the independent Worker
// can load the editor without importing the website document bootstrap.
const NOVA_ROOT_ASSETS = new Set([
  "/api-client.js",
  "/education-subjects.js",
  "/legacy-contributions.js",
  "/paper-editor.js",
  "/content-editor-nova-convert.js",
]);

async function hasNovaAccess(env, user) {
  if (!user) return false;
  if (hasAdministrationCenterRole(await effectiveStaffRole(env, user))) return true;
  return memberHasCapability(env, user, CAPABILITY.CONTRIBUTOR);
}

async function serveAsset(request, env, routePath) {
  const assetUrl = new URL(request.url);
  assetUrl.pathname = routePath;
  const response = await env.ASSETS.fetch(new Request(assetUrl, request));
  if (response.status !== 404) return response;
  if (routePath === "/nova" || routePath === "/nova/" || routePath === "/content-editor-nova" || routePath === "/content-editor-nova/") {
    const fallback = new URL(request.url);
    fallback.pathname = `${routePath.replace(/\/$/, "")}/index.html`;
    return env.ASSETS.fetch(new Request(fallback, request));
  }
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const routePath = applicationPathForRequest(request, "nova");
    if (url.pathname.startsWith("/api/")) {
      if (!isDelegatedApiPath(url.pathname, "nova")) return gate(404);
      return handleApiRequest({ request, env, ctx, params: { path: url.pathname.replace(/^\/api\/?/, "") } });
    }
    if (!isNovaPath(routePath) && !NOVA_ROOT_ASSETS.has(routePath)) return gate(404);
    const user = await getSessionUser(request, env);
    if (!await hasNovaAccess(env, user)) return gate();
    return serveAsset(request, env, routePath);
  },
};
