// TPI Nova application Worker.
// Nova owns its documents and editorial API paths. The shared D1/R2 bindings
// are retained during the first cutover so ownership and published documents
// remain in place.

import { onRequest as handleApiRequest } from "./functions/api/[[path]].js";
import { getSessionUser, hasCreatorStudioAccess } from "./lib/auth.js";
import { effectiveStaffRole, hasAdministrationCenterRole } from "./lib/staff-roles.js";
import { CAPABILITY, memberHasCapability } from "./lib/membership-entitlements.js";
import { applicationPathForRequest, isDelegatedApiPath, isNovaPath } from "./lib/application-boundaries.js";

function gate(status = 403) {
  return new Response(status === 404 ? "Not Found" : "Forbidden", { status, headers: { "Cache-Control": "no-store" } });
}

// The Paper Editor is a Nova-owned entry document. Keep only the exact
// app-owned root-level assets needed by the independent Worker; website
// contribution archives are intentionally not part of the Nova surface.
const NOVA_ROOT_ASSETS = new Set([
  "/api-client.js",
  "/education-subjects.js",
  "/paper-editor.js",
  "/content-editor-nova-convert.js",
]);

async function hasEditorialNovaAccess(env, user) {
  if (!user) return false;
  if (hasAdministrationCenterRole(await effectiveStaffRole(env, user))) return true;
  return memberHasCapability(env, user, CAPABILITY.CONTRIBUTOR);
}

async function hasNovaAccess(env, user, routePath) {
  if (routePath === "/nova" || routePath.startsWith("/nova/")) {
    // /nova/ is the creator-facing Nova Edit application embedded by
    // StudioFlow. Editorial authority remains separately protected by the
    // /content-editor-nova/ and /paper-editor routes below.
    return hasCreatorStudioAccess(env, user);
  }
  return hasEditorialNovaAccess(env, user);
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
    if (!await hasNovaAccess(env, user, routePath)) return gate();
    return serveAsset(request, env, routePath);
  },
};
