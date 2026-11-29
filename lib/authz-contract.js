// Versioned authorization context shared by independently deployed surfaces.
// The context is a server response, never a browser-provided permission claim.

import { CAPABILITY, resolveMemberEntitlements } from "./membership-entitlements.js";
import { effectiveStaffRole } from "./staff-roles.js";

export const AUTHZ_CONTRACT_VERSION = 1;
export const AUTHZ_CONTEXT_TTL_SECONDS = 300;

async function groupRoles(env, userId) {
  if (!env?.TPI_DB || !userId) return { roles: [], schemaPending: false };
  try {
    const result = await env.TPI_DB.prepare(`
      SELECT team_id AS teamId, role
      FROM team_members
      WHERE contributor_id = ?
      ORDER BY team_id
    `).bind(userId).all();
    return { roles: result?.results || [], schemaPending: false };
  } catch {
    return { roles: [], schemaPending: true };
  }
}

export async function buildAuthorizationContext(env, user, { now = Date.now() } = {}) {
  if (!user) return null;
  const resolved = await resolveMemberEntitlements(env, user);
  const staffRole = await effectiveStaffRole(env, user);
  const groups = await groupRoles(env, user.id);
  const capabilities = Array.isArray(resolved.capabilities) ? [...resolved.capabilities].sort() : [];
  const entitlementRevision = [
    staffRole,
    capabilities.join(","),
    (resolved.memberships || []).map(row => `${row.id}:${row.state}`).join(","),
    (resolved.sources || []).map(row => `${row.type}:${row.id}`).join(","),
  ].join("|");
  const issuedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + AUTHZ_CONTEXT_TTL_SECONDS * 1000).toISOString();
  return {
    contractVersion: AUTHZ_CONTRACT_VERSION,
    userId: user.id,
    username: user.username || null,
    accountActive: Boolean(user.active),
    emailVerified: Boolean(user.email_verified ?? user.emailVerified),
    capabilities,
    staffRole,
    editorial: {
      review: capabilities.includes(CAPABILITY.EDITORIAL_REVIEW),
      publish: capabilities.includes(CAPABILITY.EDITORIAL_PUBLISH),
    },
    groupRoles: groups.roles,
    entitlementRevision,
    issuedAt,
    expiresAt,
    schema: {
      entitlementsPending: Boolean(resolved.schemaPending),
      groupsPending: groups.schemaPending,
    },
  };
}

export function authzContextHeaders() {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-TPI-Authz-Contract": String(AUTHZ_CONTRACT_VERSION),
  };
}
