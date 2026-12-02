// TPI StudioFlow application Worker.
//
// This Worker owns the StudioFlow document, its application assets, and the
// Studio-owned API/media paths. It intentionally uses the existing D1/R2
// bindings during the first separation phase; storage identity is not changed.

import { onRequest as handleApiRequest } from "./functions/api/[[path]].js";
import { getSessionUser, hasCreatorStudioAccess } from "./lib/auth.js";
import { applicationPathForRequest, isApplicationHost, isDelegatedApiPath, isStudioFlowPath } from "./lib/application-boundaries.js";

function forbidden() {
  return new Response("Forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
}

function notFound() {
  return new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

function redirectWebsiteMemberHome(request) {
  const source = new URL(request.url);
  const destination = new URL("https://paranormalinitiative.com/member-home");
  destination.search = source.search;
  if (!destination.searchParams.has("member")) destination.searchParams.set("member", "1");
  return Response.redirect(destination.toString(), 302);
}

async function serveStudioAsset(request, env, routePath) {
  const assetUrl = new URL(request.url);
  const stripped = routePath.replace(/^\/studio(?=\/|$)/, "") || "/";
  assetUrl.pathname = stripped;
  const response = await env.ASSETS.fetch(new Request(assetUrl, request));
  if (response.status !== 404) return response;
  const fallback = stripped === "/" ? "/index.html" : (!stripped.includes(".") ? `${stripped}.html` : null);
  if (!fallback) return response;
  assetUrl.pathname = fallback;
  return env.ASSETS.fetch(new Request(assetUrl, request));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Member Home belongs to the website/groups boundary. A stale browser
    // link or a relative application link must never strand a member at a
    // StudioFlow-host 404; send it to the canonical website host instead.
    if (isApplicationHost(request, "studioflow") && (url.pathname === "/member-home" || url.pathname === "/member-home/")) {
      return redirectWebsiteMemberHome(request);
    }
    const routePath = applicationPathForRequest(request, "studioflow");
    if (url.pathname.startsWith("/api/")) {
      if (!isDelegatedApiPath(url.pathname, "studioflow")) return notFound();
      return handleApiRequest({ request, env, ctx, params: { path: url.pathname.replace(/^\/api\/?/, "") } });
    }
    if (!isStudioFlowPath(routePath)) return notFound();
    const user = await getSessionUser(request, env);
    if (!await hasCreatorStudioAccess(env, user)) return forbidden();
    return serveStudioAsset(request, env, routePath);
  },
};
