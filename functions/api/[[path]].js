import { SESSION_COOKIE, getCookie, getSessionUser, hasCreatorStudioAccess, sessionCookieAttributes } from "../../lib/auth.js";
import { scrapeAndUpdateEvents } from "../../lib/event-scraper.js";
import { scrapeNews } from "../../lib/news-scraper.js";
import { scrapeVideos, PROVIDER_STATUS } from "../../lib/video-scraper.js";
import { handleMemberLibrary, recordMemberUpload } from "../../lib/member-library.js";
import { handlePersonalization, handleSiteTheme, handlePublicStyle, handleBlockedUsers } from "../../lib/member-settings.js";
import { handleNovaApi, createNovaItemForOwner, updateNovaItemForOwner, getOwnedItem as getOwnedNovaItem, novaItemPayloadForArticle, validateNovaEnvelope } from "../../lib/nova.js";
import { isNovaLocked, canStartRevision, validateTransition, verifyNovaItemForSubmission, buildEvent, hasEditorialReview, hasEditorialPublish, requireEditorialReview, requireEditorialPublish, checkVersionCurrent, checkApprovalMatchesSubmission, detectReviewedMetadataChange, validatePublication } from "../../lib/editorial-workflow.js";
import { buildPublicationSnapshot, novaDocumentFromContent, novaDocHasPublishableContent } from "../../lib/nova-document-html.js";
import { validateThumbnailUrl, validateVideoSource } from "../../lib/video-providers.js";
import { fetchExternalLinkPreview, isSafePreviewUrl } from "../../lib/link-preview.js";
import { isLocalEnvironment, localFetch } from "../../lib/outbound-fetch.js";
import { authzContextHeaders, buildAuthorizationContext } from "../../lib/authz-contract.js";
import { passwordResetEmail, randomCode, sendEmail, verificationEmail } from "../../lib/email.js";
import { hashPassword, hashRateLimitKey, isLegacyPasswordHash, verifyPassword } from "../../lib/passwords.js";
import { normalizeCommunityText } from "../../lib/community-text.js";
import {
  CAPABILITY,
  CREATOR_INCENTIVE_POLICY_STATUS,
  CREATOR_INCENTIVE_PAYOUTS_ENABLED,
  MEMBERSHIP_CLASSES,
  describeCapabilities,
  incentiveEligibility,
  memberHasCapability,
  primaryBadge,
  publicMembershipIdentity,
  resolveMemberEntitlements,
} from "../../lib/membership-entitlements.js";
import {
  MembershipError,
  assignFoundingMembership,
  foundingClassSummary,
  grantCapability,
  listFoundingRegistry,
  listIncentiveParticipation,
  listMembershipHistory,
  revokeCapability,
  setFoundingMembershipState,
  setIncentiveParticipation,
} from "../../lib/founding-memberships.js";
import {
  DISTINCTION_CATALOG,
  LEADERSHIP_ROLE_CATALOG,
  distinctionPayload,
  leadershipRolePayload,
  listLeadershipDistinctions,
  listLeadershipProfiles,
} from "../../lib/leadership-distinctions.js";
import { BOARD_DOMAIN_CATALOG, BOARD_MEMBER_BADGE, BOARD_ROLE_CATALOG, boardRolePayload, getBoardMembership, listBoardMembers } from "../../lib/board-members.js";
import { STAFF_ROLE_CATALOG, activeStaffAppointment, effectiveStaffRole, hasAdministrationCenterRole, mayUseAdminRoute, publicStaffIdentity, validOfficeTitle } from "../../lib/staff-roles.js";
import {
  SocialDestinationError,
  buildAuthorizationUrl,
  completeAuthorization,
  createLiveIngest,
  destinationPayload,
  disconnectConnection,
  listConnections,
  normalizeSocialProvider,
  publishFacebookLink,
  safeReturnPath,
  supportedSocialProviders,
} from "../../lib/social-destinations.js";

async function handleAuthorizationContext(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "authentication_required" }, 401, authzContextHeaders());
  return new Response(JSON.stringify(await buildAuthorizationContext(env, user)), { status: 200, headers: authzContextHeaders() });
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const routePath = Array.isArray(params.path) ? params.path.join("/") : params.path || "";
  const path = `/${routePath}`;

  // Mystic's public assistant is intentionally unauthenticated so signed-out
  // Help Center visitors can use it. The AI Search instance is separately
  // constrained to public website paths and this handler adds a second
  // fail-closed audience boundary before returning any source links.
  if (request.method === "POST" && path === "/mystic/ask") {
    return handleMysticAsk(request, env);
  }
  if (request.method === "POST" && path === "/nova/ask") {
    return handleNovaAsk(request, env);
  }

  if (!env.TPI_DB) {
    return json({ error: "D1 database binding TPI_DB is not configured." }, 500);
  }

  try {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });
    if (request.method === "GET" && path === "/authz/context") return handleAuthorizationContext(request, env);
    if (request.method === "GET" && path === "/auth/me") return handleMe(request, env);
    if (request.method === "GET" && path === "/social/destinations") return requireDestinationAccess(request, env, user => handleSocialDestinations(env, user));
    if (request.method === "GET" && path === "/social/destinations/capabilities") return requireDestinationAccess(request, env, user => handleSocialDestinationCapabilities(env, user));
    if (request.method === "GET" && path.match(/^\/social\/oauth\/(facebook|youtube)\/start$/)) return requireDestinationAccess(request, env, user => handleSocialOAuthStart(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/social\/oauth\/(facebook|youtube)\/callback$/)) return handleSocialOAuthCallback(path, request, env);
    if (request.method === "POST" && path.match(/^\/social\/destinations\/[^/]+\/live$/)) return requireDestinationAccess(request, env, user => handleSocialDestinationLive(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/social\/destinations\/[^/]+\/disconnect$/)) return requireDestinationAccess(request, env, user => handleSocialDestinationDisconnect(path, env, user));
    if (request.method === "POST" && path === "/social/share/facebook") return requireDestinationAdmin(request, env, user => handleSocialFacebookShare(request, env, user));
    if (path === "/me/personalization") return requireMember(request, env, user => handlePersonalization(request, env, user));
    if (request.method === "POST" && path === "/contributors/me/theme") return requireMember(request, env, user => handleSiteTheme(request, env, user));
    if (request.method === "GET" && path === "/profile-style") return handlePublicStyle(request, env);
    if (request.method === "GET" && path === "/me/blocked-users") return requireMember(request, env, user => handleBlockedUsers(request, env, user));
    if (path === "/me/library" || path.startsWith("/me/library/")) return requireMember(request, env, user => handleMemberLibrary(path, request, env, user));
    if (request.method === "POST" && path === "/uploads/library") return requireMember(request, env, user => handleMediaUpload(request, env, user, "private-library", "library", ["image/", "video/", "application/pdf", "text/plain", "text/csv", "application/json", "application/rtf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/zip", "application/octet-stream"]));
    if (request.method === "GET" && path === "/me/pulse") return requireMember(request, env, user => handleMyPulse(request, env, user));
    if (request.method === "POST" && path === "/auth/login") return handleLogin(request, env);
    if (request.method === "POST" && path === "/auth/logout") return handleLogout(request, env);
    if (request.method === "POST" && path === "/auth/password-reset/request") return handlePasswordResetRequest(request, env);
    if (request.method === "POST" && path === "/auth/password-reset/confirm") return handlePasswordResetConfirm(request, env);
    if (request.method === "POST" && path === "/auth/verify-email/request") return requireMember(request, env, user => handleVerifyEmailRequest(request, env, user));
    if (request.method === "POST" && path === "/auth/verify-email/confirm") return requireMember(request, env, user => handleVerifyEmailConfirm(request, env, user));
    if (request.method === "POST" && path === "/members/register") return handleMemberRegister(request, env, context);
    if (request.method === "POST" && path === "/owner/bootstrap") return handleOwnerBootstrap(request, env);
    if (request.method === "GET" && path === "/admin/staff-roles") return requireExecutive(request, env, user => handleAdminStaffRoles(request, env, user));
    if (request.method === "POST" && path === "/admin/staff-roles") return requireExecutive(request, env, user => handleAdminSetStaffRole(request, env, user));
    if (request.method === "GET" && path === "/admin/staff-directory") return requireAdmin(request, env, user => handleAdminStaffDirectory(request, env, user));
    if (request.method === "GET" && path === "/moderation/queue") return requireModeration(request, env, user => handleModerationQueue(request, env, user));
    if (request.method === "POST" && path.match(/^\/moderation\/(posts|comments)\/[^/]+\/status$/)) return requireModeration(request, env, user => handleModerationStatus(path, request, env, user));
    if (request.method === "GET" && path === "/admin/overview") return requireAdmin(request, env, user => handleAdminOverview(request, env, user));
    if (request.method === "GET" && path === "/admin/analytics") return requireAdmin(request, env, user => handleAdminAnalytics(request, env, user));
    if (request.method === "GET" && path === "/admin/audit-logs") return requireAdmin(request, env, user => handleAdminAuditLogs(request, env, user));
    if (request.method === "GET" && path === "/admin/founding-50") return requireAdmin(request, env, user => handleAdminFounding50(env, user));
    if (request.method === "GET" && path === "/admin/founding-50/applications") return requireAdmin(request, env, user => handleAdminFounding50Applications(request, env, user));
    if (request.method === "POST" && path === "/admin/founding-50/applications") return requireAdmin(request, env, user => handleAdminCreateFounding50Application(request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/founding-50\/applications\/[^/]+\/status$/)) return requireAdmin(request, env, user => handleAdminFounding50ApplicationStatus(path, request, env, user));
    if (request.method === "POST" && path === "/admin/founding-50/allocate") return requireOwner(request, env, user => handleAdminAllocateFounding50(request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/founding-50\/memberships\/[^/]+\/status$/)) return requireOwner(request, env, user => handleAdminFounding50MembershipStatus(path, request, env, user));
    // TPI-CREATOR-INCENTIVE-001: permanent Founding Membership registry and the
    // cumulative capability ledger. Every route requires an authenticated owner
    // or administrator session (server-side). Ordinary members, including a
    // forged request from a member session, cannot reach any of them.
    if (request.method === "GET" && path === "/admin/founding-memberships") return requireAdmin(request, env, user => handleAdminFoundingMemberships(request, env, user));
    if (request.method === "GET" && path === "/admin/founding-memberships/members") return requireAdmin(request, env, user => handleAdminFoundingMembershipMembers(request, env, user));
    if (request.method === "POST" && path === "/admin/founding-memberships/assign") return requireAdmin(request, env, user => handleAdminAssignFoundingMembership(request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/founding-memberships\/[^/]+\/history$/)) return requireAdmin(request, env, user => handleAdminFoundingMembershipHistory(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/founding-memberships\/[^/]+\/status$/)) return requireAdmin(request, env, user => handleAdminFoundingMembershipStatus(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/members\/[^/]+\/entitlements$/)) return requireAdmin(request, env, user => handleAdminMemberEntitlements(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/members\/[^/]+\/entitlements$/)) return requireAdmin(request, env, user => handleAdminGrantMemberCapability(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/members\/entitlements\/[^/]+\/revoke$/)) return requireAdmin(request, env, user => handleAdminRevokeMemberCapability(path, request, env, user));
    if (request.method === "GET" && path === "/admin/leadership/distinctions") return requireAdmin(request, env, user => handleAdminLeadershipDistinctions(request, env, user));
    if (request.method === "POST" && path === "/admin/leadership/distinctions") return requireAdmin(request, env, user => handleAdminAssignLeadershipDistinction(request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/leadership\/distinctions\/[^/]+\/revoke$/)) return requireAdmin(request, env, user => handleAdminRevokeLeadershipDistinction(path, env, user));
    if (request.method === "GET" && path === "/admin/board-members") return requireAdmin(request, env, user => handleAdminBoardMembers(request, env, user));
    if (request.method === "POST" && path === "/admin/board-members") return requireAdmin(request, env, user => handleAdminAssignBoardMember(request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/board-members\/[^/]+\/revoke$/)) return requireAdmin(request, env, user => handleAdminRevokeBoardMember(path, env, user));
    if (request.method === "GET" && path === "/admin/creator-incentive") return requireAdmin(request, env, user => handleAdminCreatorIncentive(request, env, user));
    if (request.method === "POST" && path === "/admin/creator-incentive/participation") return requireAdmin(request, env, user => handleAdminSetIncentiveParticipation(request, env, user));
    if (request.method === "GET" && path === "/me/entitlements") return requireMember(request, env, user => handleMyEntitlements(env, user));
    if (request.method === "GET" && path === "/me/creator-incentive") return requireMember(request, env, user => handleMyCreatorIncentive(env, user));
    if (request.method === "GET" && path === "/admin/creator-partnership") return requireAdmin(request, env, user => handleAdminCreatorPartnership(request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/creators\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminCreatorDetail(path, env, user));
    if (request.method === "GET" && path === "/admin/creator-studio/entitlements") return requireAdmin(request, env, user => handleAdminCreatorStudioEntitlements(request, env, user));
    if (request.method === "POST" && path === "/admin/creator-studio/access/grant") return requireOwnerOnly(request, env, user => handleAdminGrantCreatorStudioAccess(request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/creator-studio\/access\/[^/]+\/revoke$/)) return requireOwnerOnly(request, env, user => handleAdminRevokeCreatorStudioAccess(path, request, env, user));
    if (request.method === "GET" && path === "/invites") return requireAdmin(request, env, user => handleListInvites(request, env, user));
    if (request.method === "POST" && path === "/invites") return requireAdmin(request, env, user => handleCreateInvite(request, env, user));
    if (request.method === "GET" && path === "/admin/contributors") return requireAdmin(request, env, user => handleListContributors(request, env, user));
    if (request.method === "POST" && path === "/admin/contributors/title") return requireAdmin(request, env, user => handleUpdateContributorTitle(request, env, user));
    if (request.method === "GET" && path === "/admin/members") return requireAdmin(request, env, user => handleAdminListMembers(request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/members\/[^/]+\/profile$/)) return requireAdmin(request, env, user => handleAdminUpdateMemberProfile(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/members\/[^/]+\/activity$/)) return requireAdmin(request, env, user => handleAdminMemberActivity(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/members\/[^/]+\/access$/)) return requireAdmin(request, env, user => handleAdminUpdateMemberAccess(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/members\/[^/]+\/notifications$/)) return requireAdmin(request, env, user => handleAdminSendMemberNotification(path, request, env, user));
    if (request.method === "POST" && path.startsWith("/admin/members/") && path.endsWith("/block")) return requireAdmin(request, env, user => handleAdminSetMemberActive(path, env, user, false));
    if (request.method === "POST" && path.startsWith("/admin/members/") && path.endsWith("/unblock")) return requireAdmin(request, env, user => handleAdminSetMemberActive(path, env, user, true));
    if (request.method === "GET" && path === "/admin/community/posts") return requireAdmin(request, env, user => handleAdminCommunityPosts(request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/community\/posts\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminCommunityPostDetail(path, env, user));
    if (request.method === "GET" && path === "/admin/community/comments") return requireAdmin(request, env, user => handleAdminCommunityComments(request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/community\/comments\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminCommunityCommentDetail(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/community\/posts\/[^/]+\/status$/)) return requireAdmin(request, env, user => handleAdminSetCommunityPostStatus(path, request, env, user));
    if (request.method === "GET" && path === "/admin/comments") return requireAdmin(request, env, user => handleAdminListComments(request, env, user));
    if (request.method === "GET" && path === "/admin/articles") return requireAdmin(request, env, user => handleAdminArticles(request, env, user));
    if (request.method === "DELETE" && path.match(/^\/admin\/articles\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminRemoveArticle(path, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/articles\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminArticleDetail(path, env, user));
    if ((request.method === "PUT" || request.method === "PATCH") && path.match(/^\/admin\/articles\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminArticleUpdate(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/articles\/[^/]+\/status$/)) return requireAdmin(request, env, user => handleAdminArticleStatus(path, request, env, user));
    if (request.method === "GET" && path === "/admin/reports") return requireAdmin(request, env, user => handleAdminReports(request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/reports\/(video|messenger|bug|location)\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminReportDetail(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/reports\/(video|messenger|bug|location)\/[^/]+\/status$/)) return requireAdmin(request, env, user => handleAdminReportStatus(path, request, env, user));
    if (request.method === "GET" && path === "/admin/moderation-actions") return requireAdmin(request, env, user => handleAdminModerationActions(request, env, user));
    if (request.method === "GET" && path === "/admin/appeals") return requireAdmin(request, env, user => handleAdminAppeals(request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/appeals\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminAppealDetail(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/appeals\/[^/]+\/status$/)) return requireAdmin(request, env, user => handleAdminAppealStatus(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/moderation-actions\/[^/]+\/revoke$/)) return requireAdmin(request, env, user => handleAdminModerationActionRevoke(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/members\/[^/]+\/moderation-actions$/)) return requireAdmin(request, env, user => handleAdminCreateModerationAction(path, request, env, user));
    if (request.method === "GET" && path === "/admin/notifications") return requireAdmin(request, env, user => handleAdminNotifications(request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/notifications\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminNotificationDetail(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/notifications\/[^/]+\/(read|unread)$/)) return requireAdmin(request, env, user => handleAdminNotificationState(path, env, user));
    if (request.method === "POST" && path === "/admin/notifications/read-all") return requireAdmin(request, env, user => handleAdminMarkAllNotificationsRead(env, user));
    if (request.method === "GET" && path === "/admin/channels") return requireAdmin(request, env, user => handleAdminChannels(request, env, user));
    if (request.method === "GET" && path === "/admin/roles") return requireAdmin(request, env, user => handleAdminRoles(request, env, user));
    if (request.method === "GET" && path === "/admin/membership-entitlements") return requireAdmin(request, env, user => handleAdminMembershipEntitlements(request, env, user));
    if (request.method === "GET" && path === "/admin/restrictions") return requireAdmin(request, env, user => handleAdminRestrictions(request, env, user));
    if (request.method === "GET" && path === "/admin/events") return requireAdmin(request, env, user => handleAdminEvents(request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/events\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminEventDetail(path, env, user));
    if ((request.method === "PUT" || request.method === "PATCH") && path.match(/^\/admin\/events\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminEventUpdate(path, request, env, user));
    if (request.method === "DELETE" && path.match(/^\/admin\/events\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminEventCancel(path, env, user));
    if (request.method === "POST" && path.startsWith("/admin/comments/") && path.endsWith("/approve")) return requireAdmin(request, env, user => handleAdminApproveComment(path, env, user));
    if (request.method === "DELETE" && path.startsWith("/admin/comments/")) return requireAdmin(request, env, user => handleAdminDeleteComment(path, env, user));
    if (request.method === "GET" && path === "/admin/settings") return requireAdmin(request, env, user => handleAdminGetSettings(env, user));
    if (request.method === "POST" && path === "/admin/settings") return requireAdmin(request, env, user => handleAdminUpdateSettings(request, env, user));
    if (request.method === "POST" && path === "/invites/check") return handleCheckInvite(request, env);
    if (request.method === "POST" && path === "/contributors/register") return handleRegister(request, env);
    if (request.method === "POST" && path === "/contributors/me/profile") return requireMember(request, env, user => handleUpdateProfile(request, env, user));
    if (request.method === "POST" && path === "/contributors/me/username") return requireMember(request, env, user => handleUpdateUsername(request, env, user));
    if (request.method === "POST" && path === "/contributors/me/password") return requireMember(request, env, user => handleChangePassword(request, env, user));
    if (request.method === "GET" && path === "/contributors/me/articles") return requireEditorialWorkspaceAccess(request, env, user => handleContributorArticles(request, env, user));
    if (request.method === "GET" && path === "/notifications") return requireMember(request, env, user => handleListNotifications(env, user));
    if (request.method === "GET" && path === "/notifications/unread-count") return requireMember(request, env, user => handleNotificationUnreadCount(env, user));
    if (request.method === "POST" && path === "/notifications/read-all") return requireMember(request, env, user => handleMarkAllNotificationsRead(request, env, user));
    if (request.method === "GET" && path === "/notifications/preferences") return requireMember(request, env, user => handleGetNotificationPreferences(env, user));
    if (request.method === "POST" && path === "/notifications/preferences") return requireMember(request, env, user => handleSetNotificationPreferences(request, env, user));
    if (request.method === "POST" && path.match(/^\/notifications\/[^/]+\/read$/)) return requireMember(request, env, user => handleMarkNotificationRead(path, env, user));
    if (request.method === "GET" && path === "/moderation-actions") return requireMember(request, env, user => handleMemberModerationActions(env, user));
    if (request.method === "GET" && path === "/moderation-appeals") return requireMember(request, env, user => handleMemberModerationAppeals(env, user));
    if (request.method === "POST" && path === "/moderation-appeals") return requireMember(request, env, user => handleMemberCreateModerationAppeal(request, env, user));
    if (request.method === "GET" && path === "/contributors") return handleListPublicContributors(env);
    if (request.method === "GET" && path === "/contributors/profile") return handlePublicContributorProfile(request, env);
    if (request.method === "GET" && path === "/leadership/profiles") return handleLeadershipProfiles(env);
    if (request.method === "GET" && path.match(/^\/leadership\/profiles\/[^/]+$/)) return handleLeadershipProfile(path, env);
    if (request.method === "GET" && path === "/members/directory") return requireMember(request, env, user => handleMemberDirectory(request, env, user));
    if (request.method === "GET" && path === "/members/profile") return requireMember(request, env, user => handleMemberProfile(request, env, user));
    if (request.method === "GET" && path === "/members/discover") return requireMember(request, env, user => handleDiscoverMembers(env, user));
    if (request.method === "GET" && path === "/members/recently-viewed") return requireMember(request, env, user => handleRecentlyViewedMembers(env, user));
    if (request.method === "GET" && path === "/friends") return requireMember(request, env, user => handleListFriends(env, user));
    if (request.method === "POST" && path === "/friends/follow") return requireMember(request, env, user => handleFollowMember(request, env, user));
    if (request.method === "POST" && path === "/friends/unfollow") return requireMember(request, env, user => handleUnfollowMember(request, env, user));
    if (request.method === "POST" && path === "/friends/request") return requireMember(request, env, user => handleFriendRequest(request, env, user));
    if (request.method === "POST" && path === "/friends/request/accept") return requireMember(request, env, user => handleFriendRequestDecision(request, env, user, "accepted"));
    if (request.method === "POST" && path === "/friends/request/decline") return requireMember(request, env, user => handleFriendRequestDecision(request, env, user, "declined"));
    if (request.method === "POST" && path === "/friends/request/cancel") return requireMember(request, env, user => handleFriendRequestDecision(request, env, user, "cancelled"));
    if (request.method === "POST" && path === "/bug-reports") return requireMember(request, env, user => handleCreateBugReport(request, env, user));
    if (request.method === "POST" && path === "/haunted-location-submissions") return requireMember(request, env, user => handleCreateHauntedLocationSubmission(request, env, user));
    if (request.method === "POST" && path === "/messenger/presence") return requireMember(request, env, user => handlePresenceHeartbeat(request, env, user));
    if (request.method === "GET" && path === "/messenger/roster") return requireMember(request, env, user => handleMessengerRoster(request, env, user));
    if (request.method === "GET" && path === "/conversations") return requireMember(request, env, user => handleListConversations(request, env, user));
    if (request.method === "POST" && path === "/conversations") return requireMember(request, env, user => handleCreateConversation(request, env, user));
    if (request.method === "GET" && path === "/conversations/unread-count") return requireMember(request, env, user => handleConversationUnreadCount(env, user));
    if (request.method === "GET" && path === "/admin/scraper-runs") return requireAdmin(request, env, user => handleAdminScraperRuns(request, env, user));
    if (request.method === "PUT" && path.match(/^\/conversations\/[^/]+\/members$/)) return requireMember(request, env, user => handleReplaceConversationMembers(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/conversations\/[^/]+$/)) return requireMember(request, env, user => handleGetConversation(path, env, user));
    if (request.method === "GET" && path.match(/^\/conversations\/[^/]+\/messages$/)) return requireMember(request, env, user => handleListMessages(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/messages$/)) return requireMember(request, env, user => handleCreateMessage(path, request, env, user));
    if (request.method === "PUT" && path.match(/^\/conversations\/[^/]+\/messages\/[^/]+$/)) return requireMember(request, env, user => handleUpdateMessage(path, request, env, user));
    if (request.method === "DELETE" && path.match(/^\/conversations\/[^/]+\/messages\/[^/]+$/)) return requireMember(request, env, user => handleRemoveMessage(path, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/read$/)) return requireMember(request, env, user => handleMarkConversationRead(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/hide$/)) return requireMember(request, env, user => handleHideConversation(path, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/unhide$/)) return requireMember(request, env, user => handleUnhideConversation(path, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/archive$/)) return requireMember(request, env, user => handleArchiveConversation(path, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/unarchive$/)) return requireMember(request, env, user => handleUnarchiveConversation(path, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/preferences$/)) return requireMember(request, env, user => handleUpdateConversationPreferences(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/nickname$/)) return requireMember(request, env, user => handleSetNickname(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/conversations\/[^/]+\/nicknames$/)) return requireMember(request, env, user => handleGetNicknames(path, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/mute$/)) return requireMember(request, env, user => handleMuteConversation(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/unmute$/)) return requireMember(request, env, user => handleUnmuteConversation(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/block$/)) return requireMember(request, env, user => handleBlockMember(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/unblock$/)) return requireMember(request, env, user => handleUnblockMember(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/restrict$/)) return requireMember(request, env, user => handleRestrictMember(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/unrestrict$/)) return requireMember(request, env, user => handleUnrestrictMember(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/conversations\/[^/]+\/report$/)) return requireMember(request, env, user => handleReportConversation(path, request, env, user));
    if (request.method === "POST" && path === "/uploads/profile-photo") return requireMember(request, env, user => handleProfilePhotoUpload(request, env, user));
    if (request.method === "POST" && path === "/uploads/profile-banner") return requireMember(request, env, user => handleProfileBannerUpload(request, env, user));
    if (request.method === "POST" && path === "/uploads/community-media") return requireMember(request, env, user => handleCommunityMediaUpload(request, env, user));
    if (request.method === "POST" && path === "/uploads/messenger-media") return requireMember(request, env, user => handleMessengerMediaUpload(request, env, user));
    if (request.method === "POST" && path === "/uploads/article-media") return requireContributor(request, env, user => handleArticleMediaUpload(request, env, user));
    // StudioFlow room relay: guest invite links carry the roomId as the
    // credential (no website account). Same API shape as the local dev
    // room server so the frontend uses one code-scoped room id
    // (`show-<code>`; see 0024_studioflow_invite_codes.sql).
    // The room relay is Creator Studio functionality, not an Administration
    // Center route. Keep invite-code administration staff-gated, while the
    // authenticated Creator Studio host can publish and read room presence and
    // signals through the same Worker origin.
    if (request.method === "GET" && path === "/room-codes/current") return requireAdmin(request, env, () => handleRoomCodeCurrent(env));
    if (request.method === "POST" && path === "/room-codes/current/close") return requireAdmin(request, env, () => handleRoomCodeClose(env));
    if (request.method === "GET" && path.match(/^\/room-codes\/[^/]+$/)) return requireAdmin(request, env, () => handleRoomCodeValidate(path, env));
    if (request.method === "GET" && path.match(/^\/rooms\/([^/]+)\/guests$/)) return requireStudioAccess(request, env, () => handleRoomListGuests(path, env));
    if (request.method === "POST" && path.match(/^\/rooms\/([^/]+)\/guests$/)) return requireStudioAccess(request, env, () => handleRoomUpsertGuest(path, request, env));
    if (request.method === "DELETE" && path.match(/^\/rooms\/([^/]+)\/guests\/[^/]+$/)) return requireStudioAccess(request, env, () => handleRoomRemoveGuest(path, env));
    if (request.method === "GET" && path.match(/^\/rooms\/([^/]+)\/status$/)) return requireStudioAccess(request, env, () => handleRoomStatus(path, env));
    if (request.method === "POST" && path.match(/^\/rooms\/([^/]+)\/signals$/)) return requireStudioAccess(request, env, () => handleRoomPostSignal(path, request, env));
    if (request.method === "GET" && path.match(/^\/rooms\/([^/]+)\/signals$/)) return requireStudioAccess(request, env, () => handleRoomGetSignals(path, request, env));
    if (request.method === "GET" && path === "/studio/rooms") return requireStudioAccess(request, env, user => handleListStudioRooms(request, env, user));
    if (request.method === "POST" && path === "/studio/rooms") return requireStudioAccess(request, env, user => handleCreateStudioRoom(request, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/rooms\/[^/]+\/guest-token$/)) return requireStudioAccess(request, env, user => handleStudioGuestToken(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/rooms\/[^/]+\/close$/)) return requireStudioAccess(request, env, user => handleCloseStudioRoom(path, env, user));
    if (request.method === "POST" && path === "/studio/production/start") return requireStudioAccess(request, env, user => handleStartStudioProduction(request, env, user));
    if (request.method === "POST" && path === "/studio/production/heartbeat") return requireStudioAccess(request, env, user => handleHeartbeatStudioProduction(request, env, user));
    if (request.method === "POST" && path === "/studio/production/stop") return requireStudioAccess(request, env, user => handleStopStudioProduction(request, env, user));
    if (request.method === "GET" && path === "/studio/production/active") return requireStudioAccess(request, env, user => handleGetActiveStudioProduction(env, user));
    if (request.method === "POST" && path.match(/^\/studio\/rooms\/[^/]+\/livestream\/start$/)) return requireStudioAccess(request, env, user => handleStartStudioLivestream(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/rooms\/[^/]+\/livestream\/stop$/)) return requireStudioAccess(request, env, user => handleStopStudioLivestream(path, env, user));
    if (request.method === "GET" && path === "/studio/workspaces") return requireStudioAccess(request, env, user => handleListStudioWorkspaces(request, env, user));
    if (request.method === "POST" && path === "/studio/workspaces") return requireStudioAccess(request, env, user => handleCreateStudioWorkspace(request, env, user));
    if (request.method === "GET" && path.match(/^\/studio\/workspaces\/[^/]+\/snapshots$/)) return requireStudioAccess(request, env, user => handleListStudioWorkspaceSnapshots(path, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/workspaces\/[^/]+\/snapshots$/)) return requireStudioAccess(request, env, user => handleCreateStudioWorkspaceSnapshot(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/studio\/workspaces\/[^/]+\/snapshots\/[^/]+$/)) return requireStudioAccess(request, env, user => handleGetStudioWorkspaceSnapshot(path, env, user));
    if (request.method === "GET" && path.match(/^\/studio\/workspaces\/[^/]+\/media$/)) return requireStudioAccess(request, env, user => handleListStudioMedia(path, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/workspaces\/[^/]+\/media$/)) return requireStudioAccess(request, env, user => handleUploadStudioMedia(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/studio\/workspaces\/[^/]+\/media\/[^/]+$/)) return requireStudioAccess(request, env, user => handleGetStudioMedia(path, env, user));
    if (request.method === "GET" && path.match(/^\/studio\/workspaces\/[^/]+$/)) return requireStudioAccess(request, env, user => handleGetStudioWorkspace(path, request, env, user));
    if ((request.method === "PUT" || request.method === "PATCH") && path.match(/^\/studio\/workspaces\/[^/]+$/)) return requireStudioAccess(request, env, user => handleUpdateStudioWorkspace(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/workspaces\/[^/]+\/duplicate$/)) return requireStudioAccess(request, env, user => handleDuplicateStudioWorkspace(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/workspaces\/[^/]+\/delete$/)) return requireStudioAccess(request, env, user => handleDeleteStudioWorkspace(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/workspaces\/[^/]+\/restore$/)) return requireStudioAccess(request, env, user => handleRestoreStudioWorkspace(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/workspaces\/[^/]+\/archive$/)) return requireStudioAccess(request, env, user => handleArchiveStudioWorkspace(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/workspaces\/[^/]+\/purge$/)) return requireStudioAccess(request, env, user => handlePurgeStudioWorkspace(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/studio\/workspaces\/[^/]+\/deletion-inventory$/)) return requireStudioAccess(request, env, user => handleStudioDeletionInventory(path, env, user));
    if (request.method === "GET" && path === "/notes") return requireStudioAccess(request, env, user => handleListNotes(request, env, user));
    if (request.method === "POST" && path === "/notes") return requireStudioAccess(request, env, user => handleCreateNoteResource(request, env, user));
    if (request.method === "POST" && path.match(/^\/notes\/collections\/[^/]+\/delete$/)) return requireStudioAccess(request, env, user => handleDeleteNoteCollection(path, request, env, user));
    if (request.method === "PATCH" && path.match(/^\/notes\/[^/]+$/)) return requireStudioAccess(request, env, user => handleUpdateNoteResource(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/notes\/[^/]+\/revisions$/)) return requireStudioAccess(request, env, user => handleListNoteRevisions(path, env, user));
    if (request.method === "POST" && path.match(/^\/notes\/[^/]+\/revisions\/[^/]+\/restore$/)) return requireStudioAccess(request, env, user => handleRestoreNoteRevision(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/notes\/[^/]+\/permanent-delete$/)) return requireStudioAccess(request, env, user => handlePermanentlyDeleteNote(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/notes\/[^/]+\/(duplicate|archive|trash|restore)$/)) return requireStudioAccess(request, env, user => handleNoteAction(path, request, env, user));
    if (request.method === "POST" && path === "/notes/attachments") return requireStudioAccess(request, env, user => handleUploadNoteAttachment(request, env, user));
    if (request.method === "GET" && path.match(/^\/notes\/attachments\/[^/]+$/)) return requireStudioAccess(request, env, user => handleGetNoteAttachment(path, env, user));
    if (request.method === "DELETE" && path.match(/^\/notes\/attachments\/[^/]+$/)) return requireStudioAccess(request, env, user => handleDeleteNoteAttachment(path, env, user));
    // TPI-NOVA-004R6C: linked article workflow status for the standalone Nova
    // Editorial Workspace. The route is read-only; mutations continue through
    // the existing contributor workflow routes below.
    if (request.method === "GET" && path.match(/^\/nova\/items\/[^/]+\/editorial$/)) return requireStudioAccess(request, env, user => handleNovaEditorialStatus(path, env, user));
    // TPI-NOVA-003: Nova Core persistence. Nova Edit and the Nova Editorial
    // Workspace share this one owner-scoped storage layer; handlers live in
    // lib/nova.js and every route is gated by Studio access (never public).
    if (path === "/nova" || path.startsWith("/nova/")) return requireStudioAccess(request, env, user => handleNovaApi(path, request, env, user));
    if (request.method === "GET" && path.startsWith("/media/")) return handleMediaRequest(path, env, request);
    if (request.method === "GET" && path === "/articles/reactions") return handleArticleReactions(request, env);
    if (request.method === "POST" && path === "/articles/reactions") return requireMember(request, env, user => handleSetArticleReaction(request, env, user));
    if (request.method === "GET" && path === "/articles") return handleListArticles(request, env);
    if (request.method === "POST" && path === "/articles") return requireEditorialWorkspaceAccess(request, env, user => handleCreateArticle(request, env, user));
    if (request.method === "POST" && path.match(/^\/articles\/[^/]+\/nova$/)) return requireContributorArticleAccess(request, env, path, user => handleArticleNovaLink(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/articles\/[^/]+\/nova\/publish$/)) return requireContributorArticleAccess(request, env, path, user => handleArticleNovaCompatibilityPublish(path, env, user));
    if (request.method === "GET" && path.match(/^\/articles\/[^/]+\/nova\/item$/)) return requireContributorArticleAccess(request, env, path, user => handleArticleNovaItem(path, env, user));
    if (request.method === "PUT" && path.match(/^\/articles\/[^/]+\/nova\/item$/)) return requireContributorArticleAccess(request, env, path, user => handleArticleNovaItemUpdate(path, request, env, user));
    if (request.method === "PUT" && path.match(/^\/articles\/[^/]+\/metadata$/)) return requireContributorArticleAccess(request, env, path, user => handleArticleMetadataUpdate(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/articles\/[^/]+\/submission\/resubmit$/)) return requireContributorArticleAccess(request, env, path, user => handleArticleResubmission(path, env, user));
    if (request.method === "POST" && path.match(/^\/articles\/[^/]+\/submission$/)) return requireContributorArticleAccess(request, env, path, user => handleArticleSubmission(path, env, user));
  if (request.method === "POST" && path.match(/^\/articles\/[^/]+\/revision\/start$/)) return requireContributorArticleAccess(request, env, path, user => handleStartRevision(path, env, user));
    if (request.method === "POST" && path.match(/^\/articles\/[^/]+\/submission\/withdraw$/)) return requireContributorArticleAccess(request, env, path, user => handleArticleWithdrawal(path, env, user));
    // TPI-NOVA-004R6D: reviewer routes for the Editorial Review Queue. Every
    // route requires EDITORIAL_REVIEW; access is not derived from the admin role.
    if (request.method === "GET" && path === "/editorial/access") return requireMember(request, env, user => handleEditorialAccess(env, user));
    if (request.method === "GET" && path === "/editorial/queue") return requireEditorial(request, env, () => handleEditorialQueue(request, env));
    if (request.method === "GET" && path.match(/^\/editorial\/submissions\/[^/]+$/)) return requireEditorial(request, env, () => handleEditorialSubmission(path, env));
    if (request.method === "POST" && path.match(/^\/editorial\/submissions\/[^/]+\/start-review$/)) return requireEditorial(request, env, (user, capabilities) => handleEditorialStartReview(path, env, user, capabilities));
    if (request.method === "POST" && path.match(/^\/editorial\/submissions\/[^/]+\/request-changes$/)) return requireEditorial(request, env, (user, capabilities) => handleEditorialRequestChanges(path, request, env, user, capabilities));
    if (request.method === "POST" && path.match(/^\/editorial\/submissions\/[^/]+\/approve$/)) return requireEditorial(request, env, (user, capabilities) => handleEditorialApprove(path, env, user, capabilities));
    // TPI-NOVA-004R6E: the Publisher side of the same workspace. Every route
    // requires EDITORIAL_PUBLISH, which the admin role, Contributor, Creator and
    // EDITORIAL_REVIEW each fail to imply. Publication is the only action that
    // changes the public Education Center snapshot.
    if (request.method === "GET" && path === "/editorial/publications") return requirePublisher(request, env, () => handleEditorialPublications(env));
    if (request.method === "GET" && path.match(/^\/editorial\/articles\/[^/]+\/publication$/)) return requirePublisher(request, env, user => handleEditorialPublication(path, env, user));
    if (request.method === "POST" && path.match(/^\/editorial\/articles\/[^/]+\/publish$/)) return requirePublisher(request, env, (user, capabilities) => handleEditorialPublish(path, request, env, user, capabilities));
    // An article/publication removal is distinct from moving the Nova working
    // document to Archive or Trash. Owners may remove their own publications
    // at any age, and editorial managers may remove another member's content.
    if (request.method === "DELETE" && path.match(/^\/articles\/[^/]+\/publication$/)) return requireContributorArticleAccess(request, env, path, user => handleRemoveArticle(path, env, user));
    if (request.method === "DELETE" && path.startsWith("/articles/")) return requireContributorArticleAccess(request, env, path, user => handleDeleteArticle(path, env, user));
    if (request.method === "GET" && path === "/link-preview") return handleLinkPreview(request, env);
    if (request.method === "GET" && path === "/feed") return handleCommunityFeed(request, env);
    if (request.method === "GET" && path === "/feed/user") return handleUserFeed(request, env);

    // Community Feed (TPI's single community discussion system). The dedicated
    // Community data model (community_*) replaced the retired Forum tables —
    // see FORUM_DEPENDENCY_AUDIT.md and migrations 0032–0034.
    if (request.method === "GET" && path === "/community/categories") return handleListCommunityCategories(env);
    if (request.method === "GET" && path === "/community/posts") return handleListCommunityPosts(request, env);
    if (request.method === "GET" && path === "/community/shared-files") return requireMember(request, env, user => handleListSharedCommunityFiles(request, env, user));
    if (request.method === "POST" && path === "/community/posts") return requireMember(request, env, user => handleCreateCommunityPost(request, env, user));
    if (request.method === "PUT" && path.match(/^\/community\/posts\/[^/]+$/)) return requireMember(request, env, user => handleUpdateCommunityPost(path, request, env, user));
    if (request.method === "DELETE" && path.match(/^\/community\/posts\/[^/]+$/)) return requireMember(request, env, user => handleDeleteCommunityPost(path, env, user));
    if (request.method === "GET" && path.match(/^\/community\/posts\/[^/]+\/comments$/)) return handleListCommunityComments(path, request, env);
    if (request.method === "POST" && path.match(/^\/community\/posts\/[^/]+\/comments$/)) return requireMember(request, env, user => handleCreateCommunityComment(path, request, env, user));
    if (request.method === "PUT" && path.match(/^\/community\/comments\/[^/]+$/)) return requireMember(request, env, user => handleUpdateCommunityComment(path, request, env, user));
    if (request.method === "DELETE" && path.match(/^\/community\/comments\/[^/]+$/)) return requireMember(request, env, user => handleDeleteCommunityComment(path, env, user));
    if (request.method === "POST" && path.match(/^\/community\/posts\/[^/]+\/reactions$/)) return requireMember(request, env, user => handleSetCommunityReaction(path, request, env, user, "post"));
    if (request.method === "POST" && path.match(/^\/community\/comments\/[^/]+\/reactions$/)) return requireMember(request, env, user => handleSetCommunityReaction(path, request, env, user, "comment"));
    if (request.method === "GET" && path === "/comments") return handleListComments(request, env);
    if (request.method === "POST" && path === "/comments") return handleCreateComment(request, env);
    if (request.method === "GET" && path === "/video-comments") return handleListVideoComments(request, env);
    if (request.method === "POST" && path === "/video-comments") return requireMember(request, env, user => handleCreateVideoComment(request, env, user));
    if (request.method === "POST" && path === "/studio/live-broadcasts") return requireStudioAccess(request, env, user => handleRegisterLiveBroadcast(request, env, user));
    if (request.method === "POST" && path.match(/^\/studio\/live-broadcasts\/[^/]+\/(start|stop)$/)) return requireStudioAccess(request, env, user => handleSetLiveBroadcastStatus(path, request, env, user));
    if (request.method === "GET" && path === "/tpi-broadcasts") return handleListTpiBroadcasts(request, env);
    if (request.method === "POST" && path === "/tpi-broadcasts") return requireContributorOrStudio(request, env, user => handleCreateTpiBroadcast(request, env, user));
    if (request.method === "GET" && path.match(/^\/tpi-broadcasts\/[^/]+$/)) return handleGetTpiBroadcast(path, request, env);
    if (request.method === "PUT" && path.match(/^\/tpi-broadcasts\/[^/]+$/)) return requireContributorOrStudio(request, env, user => handleUpdateTpiBroadcast(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/tpi-broadcasts\/[^/]+\/(publish|unpublish|cancel|status|playback|replay)$/)) return requireContributorOrStudio(request, env, user => handleTpiBroadcastAction(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/live-broadcasts\/[^/]+\/events$/)) return requireMember(request, env, user => handleLiveBroadcastEvents(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/live-broadcasts\/[^/]+\/comments$/)) return requireMember(request, env, user => handleListLiveComments(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/live-broadcasts\/[^/]+\/comments$/)) return requireMember(request, env, user => handleCreateLiveComment(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/live-broadcasts\/[^/]+\/comments\/[^/]+\/(star|display|hide|moderate|reply)$/)) return requireAdmin(request, env, user => handleLiveCommentControl(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/live-broadcasts\/[^/]+\/reactions$/)) return requireMember(request, env, user => handleSetLiveReaction(path, request, env, user));
    if (request.method === "GET" && path.match(/^\/live-broadcasts\/[^/]+\/reactions$/)) return requireMember(request, env, user => handleGetLiveReactions(path, env, user));
    if (request.method === "GET" && path === "/tpi-videos") return handleListTpiVideos(request, env);
    if (request.method === "GET" && path.match(/^\/tpi-videos\/[^/]+$/)) return handleGetTpiVideo(path, env, request);
    if (request.method === "POST" && path === "/tpi-videos") return requireEducationLeadership(request, env, user => handleCreateTpiVideo(request, env, user));
    if (request.method === "PUT" && path.match(/^\/tpi-videos\/[^/]+$/)) return requireEducationLeadership(request, env, user => handleUpdateTpiVideo(path, request, env, user));
    if (request.method === "POST" && path.match(/^\/tpi-videos\/[^/]+\/(publish|unpublish|remove)$/)) return requireEducationLeadership(request, env, user => handleTpiVideoLifecycle(path, env, user));
    if (request.method === "POST" && path.match(/^\/tpi-videos\/[^/]+\/share$/)) return requireMember(request, env, user => handleShareTpiVideo(path, request, env, user));
    if (request.method === "DELETE" && path.match(/^\/tpi-videos\/[^/]+$/)) return requireEducationLeadership(request, env, user => handleDeleteTpiVideo(path, env, user));
    if (request.method === "GET" && path === "/tpi-channels/me") return requireContributorOrStudio(request, env, user => handleGetMyTpiChannel(env, user));
    if (request.method === "PUT" && path === "/tpi-channels/me") return requireContributorOrStudio(request, env, user => handleUpdateMyTpiChannel(request, env, user));
    if (request.method === "POST" && path.match(/^\/tpi-channels\/[^/]+\/follow$/)) return requireMember(request, env, user => handleToggleTpiChannelFollow(path, env, user, true));
    if (request.method === "DELETE" && path.match(/^\/tpi-channels\/[^/]+\/follow$/)) return requireMember(request, env, user => handleToggleTpiChannelFollow(path, env, user, false));
    if (request.method === "GET" && path.match(/^\/tpi-channels\/[^/]+$/)) return handleGetTpiChannel(path, env, request);
    if (request.method === "GET" && path === "/video-reactions") return handleGetVideoReactions(request, env);
    if (request.method === "POST" && path === "/video-reactions") return requireMember(request, env, user => handleSetVideoReaction(request, env, user));
    if (request.method === "GET" && path === "/video-saves") return requireMember(request, env, user => handleGetVideoSaves(env, user));
    if (request.method === "POST" && path === "/video-saves") return requireMember(request, env, user => handleToggleVideoSave(request, env, user));
    if (request.method === "GET" && path === "/video-history") return requireMember(request, env, user => handleGetVideoHistory(env, user));
    if (request.method === "POST" && path === "/video-history") return requireMember(request, env, user => handleRecordVideoHistory(request, env, user));
    if (request.method === "DELETE" && path === "/video-history") return requireMember(request, env, user => handleClearVideoHistory(request, env, user));
    if (request.method === "POST" && path === "/video-reports") return requireMember(request, env, user => handleCreateVideoReport(request, env, user));

    // Events API
    // Manual refresh endpoints trigger expensive external scraping, so they
    // require owner/admin authorization (ordinary members and anonymous
    // visitors are rejected). The scheduled cron calls the shared scraper
    // functions directly and does not go through these HTTP routes.
    if (request.method === "GET" && path === "/events") return handleListEvents(request, env);
    if (request.method === "GET" && path === "/events/refresh") return requireAdmin(request, env, () => handleRefreshEvents(env));


    if (request.method === "GET" && path === "/news") return handleListNews(request, env);
    if (request.method === "GET" && path === "/news/refresh") return requireAdmin(request, env, () => handleRefreshNews(env));
    if (request.method === "GET" && path === "/videos") return handleListVideos(request, env);
    if (request.method === "GET" && path === "/videos/refresh") return requireAdmin(request, env, () => handleRefreshVideos(env));
    if (request.method === "GET" && path.match(/^\/events\/[^/]+$/)) return handleGetEvent(path, env);
    if (request.method === "POST" && path === "/events") return requireAdmin(request, env, user => handleCreateEvent(request, env, user));
    if (request.method === "POST" && path === "/events/submit") return handleCommunityEventSubmit(request, env);
    if (request.method === "POST" && path.match(/^\/events\/[^/]+\/rsvp$/)) return handleEventRsvp(path, request, env);

    // ============================================================
    // PARANORMAL TEAMS API
    // ============================================================

    // Public endpoints
    if (request.method === "GET" && path === "/teams/counts") return handleTeamCounts(env);
    if (request.method === "GET" && path.match(/^\/teams\/[^/]+$/) && !path.includes("/counts")) return handleGetTeam(path, env);
    if (request.method === "GET" && path === "/teams") return handleListTeams(request, env);
    if (request.method === "POST" && path === "/teams") return handleSubmitTeam(request, env);
    if (request.method === "PUT" && path.match(/^\/teams\/[^/]+$/)) return requireMember(request, env, user => handleUpdateTeam(path, request, env, user));

    // Team links
    if (request.method === "GET" && path.match(/^\/teams\/[^/]+\/links$/)) return handleGetTeamLinks(path, env);
    if (request.method === "POST" && path.match(/^\/teams\/[^/]+\/links$/)) return requireMember(request, env, user => handleAddTeamLink(path, request, env, user));

    // Team verification
    if (request.method === "GET" && path.match(/^\/teams\/[^/]+\/verification$/)) return handleGetTeamVerification(path, env);
    if (request.method === "POST" && path.match(/^\/teams\/[^/]+\/verification$/)) return requireAdmin(request, env, user => handleAddTeamVerification(path, request, env, user));

    // Team claims
    if (request.method === "POST" && path.match(/^\/teams\/[^/]+\/claim$/)) return requireMember(request, env, user => handleSubmitClaim(path, request, env, user));

    // Admin endpoints
    if (request.method === "GET" && path === "/admin/teams") return requireAdmin(request, env, user => handleAdminListTeams(request, env, user));
    if (request.method === "GET" && path === "/admin/teams/claims") return requireAdmin(request, env, user => handleAdminListClaims(request, env, user));
    if (request.method === "GET" && path.match(/^\/admin\/teams\/[^/]+\/history$/)) return requireAdmin(request, env, user => handleAdminTeamHistory(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/teams\/claims\/[^/]+\/(approve|reject)$/)) return requireAdmin(request, env, user => handleAdminReviewClaim(path, request, env, user));
    if (request.method === "DELETE" && path.match(/^\/admin\/teams\/[^/]+$/)) return requireAdmin(request, env, user => handleAdminDeleteTeam(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/teams\/[^/]+\/approve$/)) return requireAdmin(request, env, user => handleAdminApproveTeam(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/teams\/[^/]+\/reject$/)) return requireAdmin(request, env, user => handleAdminRejectTeam(path, env, user));
    if (request.method === "POST" && path.match(/^\/admin\/teams\/[^/]+\/status$/)) return requireAdmin(request, env, user => handleAdminSetTeamStatus(path, request, env, user));

    return json({ error: "Not found." }, 404);
  } catch (error) {
    return json({ error: error.message || "Request failed." }, 500);
  }
}

const MYSTIC_PUBLIC_INSTANCE = "tpi-mystic-public";
const MYSTIC_PUBLIC_ORIGIN = "https://paranormalinitiative.com";
const MYSTIC_GENERATION_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MYSTIC_PUBLIC_SYSTEM_PROMPT = [
  "You are Mystic, the public member assistant for The Paranormal Initiative (TPI).",
  "Answer only from the retrieved public TPI website context provided by AI Search.",
  "Be warm, clear, concise, and practical. Use TPI's own terminology and guidance.",
  "Answer the member's question directly when the retrieved context contains the answer. For terminology and research-concept questions, cross-check as many as six distinct public TPI sources when available and synthesize them instead of sending the member to search elsewhere.",
  "Never invent a policy, feature, person, location, book, or instruction.",
  "If the retrieved context does not answer the question, say that you do not have a verified public answer yet and direct the member to the public Help Center or member support.",
  "Never reveal or summarize internal Help Desk, Administration Center, moderator, staff, owner, credential, or private member information.",
  "If a question asks for internal procedures, explain that those instructions are protected and available only to authorized internal staff.",
  "When the context supports it, name the relevant public TPI page or resource. Do not claim that a source says something it does not say."
].join(" ");

const MYSTIC_PRIVATE_PATHS = [
  /^\/internal-help-center/i,
  /^\/admin(?:[-/]|$)/i,
  /^\/api(?:\/|$)/i,
  /^\/member-/i,
  /^\/moderation(?:[-/]|$)/i,
  /^\/studio(?:\/|$)/i,
  /^\/paper-editor/i,
  /^\/nova[-/]/i
];

const MYSTIC_PUBLIC_TERM_FALLBACKS = [
  {
    patterns: [
      "what is a thoughtform",
      "what is a thought form",
      "define thoughtform",
      "define thought form",
      "thoughtform meaning",
      "thought form meaning",
      "what is a tulpa",
      "define tulpa",
      "tulpas",
      "thoughtforms"
    ],
    answer: "A thoughtform is a concept from esoteric and paranormal traditions describing an apparent form, presence, or agent associated with sustained thought, expectation, emotion, imagination, or group belief. Tulpa is a related term whose meaning varies across Tibetan Buddhist, modern occult, and internet subcultures; it should not be treated as a single universally defined phenomenon. At TPI, these are research and report terms—not proof that an independently existing entity has been created. Document the witness account, circumstances, expectations, environmental conditions, and repeatability, then test ordinary explanations before drawing a conclusion.",
    sources: [
      { title: "Complete Paranormal Terminology", url: "/TPI_Terminology_Reference_Unified.html" },
      { title: "Official Field Encyclopedia", url: "/TPI_Field_Encyclopedia.html" },
      { title: "Investigation Compendium", url: "/TPI_Investigation_Compendium.html" },
      { title: "Evidence Compendium", url: "/TPI_Evidence_Compendium.html" },
      { title: "Forensic Analysis Compendium", url: "/TPI_Forensic_Analysis_Compendium.html" },
      { title: "Ghostology 101", url: "/ghostology-101.html" }
    ]
  }
];

function normalizeMysticQuestion(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}

function mysticPublicTermFallback(question) {
  const normalized = normalizeMysticQuestion(question);
  return MYSTIC_PUBLIC_TERM_FALLBACKS.find(entry => entry.patterns.some(pattern => normalized.includes(pattern))) || null;
}

function mysticPublicSource(key, metadata = {}) {
  let url;
  try {
    url = new URL(String(key || ""));
  } catch {
    return null;
  }
  if (url.origin !== MYSTIC_PUBLIC_ORIGIN || MYSTIC_PRIVATE_PATHS.some(pattern => pattern.test(url.pathname))) return null;
  return {
    title: String(metadata.title || url.pathname.split("/").pop() || "TPI public source").replace(/[-_]+/g, " "),
    url: `${url.pathname}${url.search}${url.hash}`
  };
}

async function handleMysticAsk(request, env) {
  const data = await readJson(request);
  const question = typeof data?.question === "string" ? data.question.trim() : "";
  if (!question || question.length > 240) return json({ error: "Ask Mystic a question up to 240 characters long." }, 400);
  if (!env.AI_SEARCH || typeof env.AI_SEARCH.get !== "function") {
    return json({ ok: false, error: "Mystic's public knowledge service is not configured." }, 503);
  }
  try {
    const response = await env.AI_SEARCH.get(MYSTIC_PUBLIC_INSTANCE).chatCompletions({
      messages: [
        { role: "system", content: MYSTIC_PUBLIC_SYSTEM_PROMPT },
        { role: "user", content: question }
      ],
      model: MYSTIC_GENERATION_MODEL,
      ai_search_options: {
        retrieval: {
          retrieval_type: "hybrid",
          max_num_results: 6,
          match_threshold: 0.45,
          context_expansion: 1,
          keyword_match_mode: "or"
        },
        query_rewrite: { enabled: true },
        reranking: { enabled: true, match_threshold: 0.35 }
      }
    });
    const answer = String(response?.choices?.[0]?.message?.content || "").trim();
    const sources = [];
    for (const chunk of Array.isArray(response?.chunks) ? response.chunks : []) {
      const source = mysticPublicSource(chunk?.item?.key, chunk?.item?.metadata || {});
      if (!source || sources.some(item => item.url === source.url)) continue;
      sources.push(source);
      if (sources.length === 3) break;
    }
    if (!answer || !sources.length) {
      const fallback = mysticPublicTermFallback(question);
      if (fallback) return json({ ok: true, answer: fallback.answer, sources: fallback.sources }, 200, { "Cache-Control": "no-store" });
      return json({ ok: false, error: "Mystic did not receive a verified answer from the public knowledge base." }, 503);
    }
    return json({ ok: true, answer, sources }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    console.error("Mystic public AI Search request failed", error);
    return json({ ok: false, error: "Mystic's public knowledge service is temporarily unavailable." }, 503);
  }
}

const NOVA_PUBLIC_INSTANCE = "tpi-mystic-public";
const NOVA_INTERNAL_INSTANCE = "tpi-nova-internal";
const NOVA_PUBLIC_SYSTEM_PROMPT = [
  "You are Nova, The Paranormal Initiative's Everything Assistant for members and visitors.",
  "Answer only from retrieved public TPI website context provided by AI Search.",
  "Be friendly, clear, practical, and concise. Use TPI's own terminology.",
  "You may explain public site features, member Help Center guidance, public policies, Education Center material, public research resources, and public TPI applications.",
  "Never invent a feature, policy, person, resource, permission, or procedure.",
  "Never reveal or summarize internal Help Desk, Administration Center, moderator, staff, owner, credential, or private member information.",
  "If the question is internal, say that internal procedures are protected and available only to authorized staff through the Help Desk.",
  "If the retrieved context does not answer the question, say that you do not have a verified public answer yet and direct the member to the public Help Center or member support.",
  "When the context supports it, name the relevant public TPI page or resource."
].join(" ");
const NOVA_INTERNAL_SYSTEM_PROMPT = [
  "You are Nova, the protected TPI Everything Assistant for authorized internal people.",
  "Answer only from retrieved approved TPI internal Help Desk and policy context provided by AI Search.",
  "You may explain documented Administration Center, staff, moderation, member-support, security, release, policy, and application procedures.",
  "Do not invent permissions or imply that a title, badge, membership, or chat answer grants access.",
  "Never reveal passwords, tokens, cookies, private member data, private messages, stream keys, or secret-bearing URLs.",
  "Nova explains documented procedures but cannot change roles, ban members, delete data, deploy releases, or bypass an authorization boundary.",
  "If the context does not answer the question, say that the procedure is not documented and direct the user to the authorized human escalation path.",
  "Distinguish clearly between a documented current procedure, a historical record, a future proposal, and an unverified hypothesis."
].join(" ");

const NOVA_INTERNAL_ROLES = ["owner", "executive", "full_administrator", "administrator", "moderator"];

async function hasNovaInternalAccess(env, user) {
  if (!user) return false;
  try {
    const role = await effectiveStaffRole(env, user);
    if (NOVA_INTERNAL_ROLES.includes(role)) return true;
    const appointment = await activeStaffAppointment(env, user.id);
    return NOVA_INTERNAL_ROLES.includes(appointment?.roleCode);
  } catch (error) {
    return false;
  }
}

function novaInternalSource(key, metadata = {}) {
  const safeKey = String(key || "").replace(/[^a-zA-Z0-9._/-]/g, "");
  if (!safeKey || safeKey.includes("..") || safeKey.startsWith("/") || !safeKey.endsWith(".md")) return null;
  const name = safeKey.split("/").pop().replace(/\.md$/i, "").replace(/[-_]+/g, " ").trim();
  return { title: String(metadata.title || name || "Approved TPI internal source"), sourceKey: safeKey };
}

async function handleNovaAsk(request, env) {
  const data = await readJson(request);
  const question = typeof data?.question === "string" ? data.question.trim() : "";
  const audience = data?.audience === "internal" ? "internal" : "public";
  if (!question || question.length > 240) return json({ error: "Ask Nova a question up to 240 characters long." }, 400);

  let role = "public";
  if (audience === "internal") {
    if (!env.TPI_DB) return json({ ok: false, error: "Nova's protected Help Desk is unavailable." }, 503);
    const user = await getSessionUser(request, env);
    if (!(await hasNovaInternalAccess(env, user))) return json({ ok: false, error: "Authorized internal Help Desk access is required." }, 403);
    role = await effectiveStaffRole(env, user);
  }

  const instance = audience === "internal" ? NOVA_INTERNAL_INSTANCE : NOVA_PUBLIC_INSTANCE;
  const systemPrompt = audience === "internal" ? NOVA_INTERNAL_SYSTEM_PROMPT : NOVA_PUBLIC_SYSTEM_PROMPT;
  if (!env.AI_SEARCH || typeof env.AI_SEARCH.get !== "function") {
    return json({ ok: false, error: "Nova's knowledge service is not configured." }, 503);
  }
  try {
    const response = await env.AI_SEARCH.get(instance).chatCompletions({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: question }
      ],
      model: MYSTIC_GENERATION_MODEL,
      ai_search_options: {
        retrieval: {
          retrieval_type: "hybrid",
          max_num_results: audience === "internal" ? 8 : 6,
          match_threshold: audience === "internal" ? 0.35 : 0.45,
          context_expansion: 1,
          keyword_match_mode: "or"
        },
        query_rewrite: { enabled: true },
        reranking: { enabled: true, match_threshold: 0.35 }
      }
    });
    const answer = String(response?.choices?.[0]?.message?.content || "").trim();
    const sources = [];
    for (const chunk of Array.isArray(response?.chunks) ? response.chunks : []) {
      const source = audience === "internal"
        ? novaInternalSource(chunk?.item?.key, chunk?.item?.metadata || {})
        : mysticPublicSource(chunk?.item?.key, chunk?.item?.metadata || {});
      if (!source) continue;
      const identity = source.url || source.sourceKey;
      if (sources.some(item => (item.url || item.sourceKey) === identity)) continue;
      sources.push(source);
      if (sources.length === 4) break;
    }
    if (!answer) return json({ ok: false, error: "Nova did not receive a verified answer from the approved knowledge base." }, 503);
    return json({ ok: true, audience, role, answer, sources }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    console.error(`Nova ${audience} AI Search request failed`, error);
    return json({ ok: false, error: "Nova's approved knowledge service is temporarily unavailable." }, 503);
  }
}

async function handleOwnerBootstrap(request, env) {
  const data = await readJson(request);
  if (!env.TPI_OWNER_SETUP_KEY || data.setupKey !== env.TPI_OWNER_SETUP_KEY) {
    return json({ error: "Owner setup key did not match." }, 403);
  }

  const username = clean(data.username || "tpi-owner");
  const password = String(data.password || "");
  if (!username || !password) return json({ error: "Username and password are required." }, 400);
  if (!isValidUsername(username)) return json({ error: "Username cannot contain spaces. Use letters, numbers, dashes, underscores, periods, or symbols." }, 400);

  const user = await getUserByUsername(env, username);
  const payload = [
    user?.id || crypto.randomUUID(),
    username,
    await hashPassword(password),
    clean(data.displayName || "Todd Wayne"),
    clean(data.title || "Founder / Director"),
    "owner",
    clean(data.correspondence || "theparanormalinitiative@gmail.com"),
    clean(data.affiliation || "The Paranormal Initiative - Applied Paranormal Research and Studies"),
    clean(data.organization || "Somerset Paranormal Research Society"),
    clean(data.website || ""),
    clean(data.bio || ""),
    clean(data.photoUrl || "")
  ];

  await env.TPI_DB.prepare(`
    INSERT INTO contributors (id, username, password_hash, display_name, title, role, correspondence, affiliation, organization, website, bio, photo_url, comment_signature_enabled, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
    ON CONFLICT(username) DO UPDATE SET
      password_hash = excluded.password_hash,
      display_name = excluded.display_name,
      title = excluded.title,
      role = 'owner',
      correspondence = excluded.correspondence,
      affiliation = excluded.affiliation,
      organization = excluded.organization,
      website = excluded.website,
      bio = excluded.bio,
      photo_url = excluded.photo_url,
      active = 1
  `).bind(...payload).run();

  return json({ ok: true });
}

async function handleLogin(request, env) {
  const data = await readJson(request);
  const username = clean(data.username);
  const password = String(data.password || "");
  const user = await getUserByLoginIdentifier(env, username);
  if (!user || !user.active || !(await verifyPassword(password, user.password_hash))) {
    return json({ error: "Username or password did not match." }, 401);
  }

  // Existing accounts use the original unsalted SHA-256 format. Upgrade that
  // row after a successful login without making authentication depend on a
  // best-effort migration write; a later login can retry if the write is
  // temporarily unavailable.
  if (isLegacyPasswordHash(user.password_hash)) {
    try {
      await env.TPI_DB.prepare("UPDATE contributors SET password_hash = ? WHERE id = ? AND password_hash = ?")
        .bind(await hashPassword(password), user.id, user.password_hash)
        .run();
    } catch (error) {
      console.error("password hash upgrade failed", error.message || error);
    }
  }

  const token = crypto.randomUUID();
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();
  await env.TPI_DB.prepare("INSERT INTO sessions (token, contributor_id, expires_at) VALUES (?, ?, ?)")
    .bind(token, user.id, expires)
    .run();

  // Return the same server-resolved product capabilities used by the
  // protected routes. Founding members often retain the base `member` role,
  // so client navigation must not infer access from that role alone.
  let creatorStudioAccess = false;
  let novaEditorialWorkspaceAccess = false;
  try {
    creatorStudioAccess = await hasCreatorStudioAccess(env, user);
    novaEditorialWorkspaceAccess = await memberHasCapability(env, user, CAPABILITY.CONTRIBUTOR);
  } catch (error) {
    // Product navigation hints are optional. A missing additive table or a
    // transient capability lookup must never turn a valid password into a
    // failed login after the session has already been created.
    creatorStudioAccess = false;
    novaEditorialWorkspaceAccess = false;
  }

  let staffIdentity = null;
  let educationLeadershipAccess = false;
  try { staffIdentity = await publicStaffIdentity(env, user); } catch (error) {}
  try { educationLeadershipAccess = await hasEducationLeadershipAccess(env, user); } catch (error) {}

  return json({ user: {
    ...privateMemberUser(user, creatorStudioAccess, novaEditorialWorkspaceAccess),
    // The editor uses the same server-resolved staff appointment as the
    // Administration Center. A base member role must never hide an active
    // executive/administrator appointment from a protected workspace.
    staffIdentity,
    educationLeadershipAccess,
  } }, 200, {
    "Set-Cookie": `${SESSION_COOKIE}=${token}; ${sessionCookieAttributes(request, env, 60 * 60 * 24 * 14)}`
  });
}

async function handlePasswordResetRequest(request, env) {
  const data = await readJson(request);
  const email = clean(data.email).toLowerCase();
  if (!email || !email.includes("@")) return json({ error: "Enter the email address on the account." }, 400);

  const genericResponse = () => json({
    ok: true,
    message: "If that email belongs to a member account, check your inbox for a reset code. Wait a few minutes before requesting another."
  });
  const clientIp = request.headers.get("CF-Connecting-IP") || (isLocalEnvironment(env) ? "local-test" : "");
  if (!clientIp) return json({ error: "Password recovery is temporarily unavailable. Please try again." }, 503);
  const ipAllowed = await recoveryRateAllowed(env, "request-ip", clientIp);
  if (ipAllowed === null) return json({ error: "Password recovery is temporarily unavailable. Please try again." }, 503);
  if (!ipAllowed) return genericResponse();
  const emailAllowed = await recoveryRateAllowed(env, "request-email", email);
  if (emailAllowed === null) return json({ error: "Password recovery is temporarily unavailable. Please try again." }, 503);
  if (!emailAllowed) return genericResponse();

  const user = await getUserByEmail(env, email);
  if (user?.active && user.correspondence) {
    try {
      const recent = await env.TPI_DB.prepare(`
        SELECT COUNT(*) AS count FROM password_reset_tokens
        WHERE contributor_id = ? AND created_at >= datetime('now', '-1 hour')
      `).bind(user.id).first();
      if (Number(recent?.count || 0) >= 6) return genericResponse();
      const token = randomCode();
      const expires = new Date(Date.now() + 1000 * 60 * 30).toISOString();
      await env.TPI_DB.prepare(`
        INSERT INTO password_reset_tokens (token, contributor_id, expires_at)
        VALUES (?, ?, ?)
      `).bind(token, user.id, expires).run();
      const emailResult = await sendEmail(env, {
        to: user.correspondence,
        ...passwordResetEmail(token)
      });
      if (!emailResult.ok) console.error("password reset email was not sent", emailResult.error || "unknown-error");
    } catch (error) {
      console.error("password reset request failed", error.message || error);
    }
  }

  return genericResponse();
}

async function handlePasswordResetConfirm(request, env) {
  const data = await readJson(request);
  const code = clean(data.code);
  const password = String(data.password || "");
  const clientIp = request.headers.get("CF-Connecting-IP") || (isLocalEnvironment(env) ? "local-test" : "");
  if (!clientIp) return json({ error: "Password recovery is temporarily unavailable. Please try again." }, 503);
  const attemptAllowed = await recoveryRateAllowed(env, "confirm-ip", clientIp);
  if (attemptAllowed === null) return json({ error: "Password recovery is temporarily unavailable. Please try again." }, 503);
  if (!attemptAllowed) {
    return json({ error: "Too many reset attempts. Wait a minute and try again." }, 429);
  }
  if (!/^\d{8}$/.test(code)) return json({ error: "Enter the 8-digit reset code from your email." }, 400);
  if (password.length < 8) return json({ error: "Password must be at least 8 characters." }, 400);

  const candidate = await env.TPI_DB.prepare(`
    SELECT prt.contributor_id AS contributorId
    FROM password_reset_tokens prt
    JOIN contributors c ON c.id = prt.contributor_id
    WHERE prt.token = ? AND prt.used = 0 AND datetime(prt.expires_at) > CURRENT_TIMESTAMP AND c.active = 1
    LIMIT 1
  `).bind(code).first();
  if (!candidate) return json({ error: "That reset code is invalid or expired." }, 400);

  // Validate the code before doing the expensive password work. A
  // malformed/expired code must remain a normal 400 response, and a runtime
  // hashing failure must not consume a usable recovery code.
  const passwordHash = await hashPassword(password);
  const reset = await env.TPI_DB.prepare(`
    UPDATE password_reset_tokens SET used = 1
    WHERE token = ? AND used = 0 AND datetime(expires_at) > CURRENT_TIMESTAMP
      AND EXISTS (SELECT 1 FROM contributors c WHERE c.id = contributor_id AND c.active = 1)
    RETURNING contributor_id AS contributorId
  `).bind(code).first();
  if (!reset) return json({ error: "That reset code is invalid or expired." }, 400);

  const sessionToken = crypto.randomUUID();
  const sessionExpires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();
  await env.TPI_DB.batch([
    env.TPI_DB.prepare("UPDATE contributors SET password_hash = ? WHERE id = ?").bind(passwordHash, reset.contributorId),
    env.TPI_DB.prepare("DELETE FROM sessions WHERE contributor_id = ?").bind(reset.contributorId),
    env.TPI_DB.prepare("INSERT INTO sessions (token, contributor_id, expires_at) VALUES (?, ?, ?)").bind(sessionToken, reset.contributorId, sessionExpires)
  ]);

  return json({ ok: true, signedIn: true, message: "Password saved. Opening Member Home." }, 200, {
    "Set-Cookie": `${SESSION_COOKIE}=${sessionToken}; ${sessionCookieAttributes(request, env, 60 * 60 * 24 * 14)}`
  });
}

async function handleVerifyEmailRequest(request, env, user) {
  const email = clean(user.correspondence).toLowerCase();
  if (!email || !email.includes("@")) return json({ error: "No email address is set on your account." }, 400);
  if (user.email_verified) return json({ ok: true, alreadyVerified: true });

  const clientIp = request.headers.get("CF-Connecting-IP") || (isLocalEnvironment(env) ? "local-test" : "");
  if (!clientIp) return json({ error: "Email verification is temporarily unavailable. Please try again." }, 503);
  const ipAllowed = await recoveryRateAllowed(env, "verification-request-ip", clientIp);
  if (ipAllowed === null) return json({ error: "Email verification is temporarily unavailable. Please try again." }, 503);
  if (!ipAllowed) return json({ error: "Too many verification requests. Wait a minute and try again." }, 429);

  try {
    const recent = await env.TPI_DB.prepare(`
      SELECT COUNT(*) AS count FROM email_verification_tokens
      WHERE contributor_id = ? AND created_at >= datetime('now', '-1 hour')
    `).bind(user.id).first();
    if (Number(recent?.count || 0) >= 6) {
      return json({ error: "Too many verification requests. Wait a while and try again." }, 429);
    }

    // Only one current code remains usable. This prevents an older email from
    // unexpectedly verifying an address after a member requests a newer code.
    await env.TPI_DB.prepare("UPDATE email_verification_tokens SET used = 1 WHERE contributor_id = ? AND used = 0").bind(user.id).run();
    const code = randomCode();
    const expires = new Date(Date.now() + 1000 * 60 * 30).toISOString();
    await env.TPI_DB.prepare(`
      INSERT INTO email_verification_tokens (token, contributor_id, expires_at)
      VALUES (?, ?, ?)
    `).bind(code, user.id, expires).run();
    const content = verificationEmail(code);
    const result = await sendEmail(env, { to: email, ...content });
    if (!result.ok) {
      await env.TPI_DB.prepare("DELETE FROM email_verification_tokens WHERE token = ? AND contributor_id = ?").bind(code, user.id).run();
      if (result.error !== "email-not-configured") console.error("verify-email send failed", result.error || "unknown-error");
      return json({ error: result.error === "email-not-configured" ? "Email delivery is not configured yet. Please try again later." : "The verification email could not be sent right now. Please try again later." }, 503);
    }
    return json({ ok: true, sentTo: email });
  } catch (error) {
    console.error("verify-email request failed", error.message || error);
    return json({ error: "Email verification is temporarily unavailable. Please try again." }, 503);
  }
}

async function handleVerifyEmailConfirm(request, env, user) {
  const data = await readJson(request);
  const code = clean(data.code).replace(/\s+/g, "");
  if (!/^\d{8}$/.test(code)) return json({ error: "Enter the 8-digit verification code from your email." }, 400);

  const clientIp = request.headers.get("CF-Connecting-IP") || (isLocalEnvironment(env) ? "local-test" : "");
  if (!clientIp) return json({ error: "Email verification is temporarily unavailable. Please try again." }, 503);
  const attemptAllowed = await recoveryRateAllowed(env, "verification-confirm-ip", clientIp);
  if (attemptAllowed === null) return json({ error: "Email verification is temporarily unavailable. Please try again." }, 503);
  if (!attemptAllowed) return json({ error: "Too many verification attempts. Wait a minute and try again." }, 429);

  const row = await env.TPI_DB.prepare(`
    SELECT token FROM email_verification_tokens
    WHERE token = ? AND contributor_id = ? AND used = 0 AND datetime(expires_at) > CURRENT_TIMESTAMP
    LIMIT 1
  `).bind(code, user.id).first();
  if (!row) return json({ error: "That code is invalid or has expired. Request a new one." }, 400);

  // Consume the code only after the member update succeeds. The conditional
  // update keeps a code single-use even if two browser tabs submit together.
  const verified = await env.TPI_DB.prepare("UPDATE contributors SET email_verified = 1 WHERE id = ? AND email_verified = 0").bind(user.id).run();
  if (!verified?.meta?.changes && !user.email_verified) {
    const refreshed = await env.TPI_DB.prepare("SELECT email_verified FROM contributors WHERE id = ?").bind(user.id).first();
    if (!refreshed?.email_verified) return json({ error: "Your email could not be verified right now. Please try again." }, 503);
  }
  await env.TPI_DB.prepare("UPDATE email_verification_tokens SET used = 1 WHERE token = ? AND contributor_id = ?").bind(code, user.id).run();
  return json({ ok: true, emailVerified: true });
}

async function recoveryRateAllowed(env, category, identity) {
  if (!env.TPI_AUTH_RATE_LIMITER?.limit) {
    if (isLocalEnvironment(env)) return true;
    console.error("password recovery rate protection is unavailable");
    return null;
  }
  try {
    const key = await hashRateLimitKey(`${category}:${identity}`);
    const result = await env.TPI_AUTH_RATE_LIMITER.limit({ key });
    return result.success === true;
  } catch (error) {
    console.error("password recovery rate protection failed", error.message || error);
    return null;
  }
}

async function handleLogout(request, env) {
  // Local fixtures must not leave replayable session tokens behind. Hosted
  // behavior remains unchanged: clearing the browser cookie is the existing
  // logout contract, and hosted session lifecycle remains untouched here.
  if (env?.TPI_ENV === "local" && env?.TPI_LOCAL_ONLY === "1") {
    const token = getCookie(request, SESSION_COOKIE);
    if (token) await env.TPI_DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
  }
  return json({ ok: true }, 200, {
    "Set-Cookie": `${SESSION_COOKIE}=; ${sessionCookieAttributes(request, env, 0)}`
  });
}

async function handleSocialDestinations(env, user) {
  const connections = await listConnections(env, user.id);
  return json({
    providers: supportedSocialProviders(env),
    connections,
    hostedRelay: {
      state: "not_configured",
      startLivestream: false,
      stopLivestream: false,
      message: "Provider authorization is separate from the hosted StudioFlow RTMP relay. Configure an approved relay before presenting one-click live controls.",
    },
    rumble: {
      state: "manual_rtmp",
      startLivestream: "manual",
      stopLivestream: "provider_controlled",
      message: "Rumble remains a manual RTMP destination. Start and stop controls are supplied by Rumble, not TPI.",
    },
  }, 200, { "Cache-Control": "no-store" });
}

async function handleSocialDestinationCapabilities(env, user) {
  const connections = await listConnections(env, user.id);
  return json({
    generatedAt: new Date().toISOString(),
    providers: supportedSocialProviders(env).map(provider => ({
      ...provider,
      connected: connections.some(connection => connection.provider === provider.provider),
      connectionCount: connections.filter(connection => connection.provider === provider.provider).length,
    })),
    hostedRelayConfigured: Boolean(env.STUDIOFLOW_HOSTED_RTMP_RELAY_URL),
    rumble: { configured: false, start: "manual", stop: "provider_controlled" },
  }, 200, { "Cache-Control": "no-store" });
}

async function handleSocialOAuthStart(path, request, env, user) {
  const provider = normalizeSocialProvider(path.split("/")[3]);
  const returnPath = safeReturnPath(new URL(request.url).searchParams.get("returnTo"));
  const state = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  try {
    const authorizationUrl = buildAuthorizationUrl(request, env, provider, state, returnPath);
    await env.TPI_DB.prepare(`INSERT INTO social_oauth_states (state, owner_id, provider, return_path, expires_at) VALUES (?, ?, ?, ?, ?)`).bind(state, user.id, provider, returnPath, expiresAt).run();
    return Response.redirect(authorizationUrl, 302);
  } catch (error) {
    return socialDestinationErrorResponse(error);
  }
}

async function handleSocialOAuthCallback(path, request, env) {
  const provider = normalizeSocialProvider(path.split("/")[4]);
  const url = new URL(request.url);
  const state = clean(url.searchParams.get("state"));
  const code = clean(url.searchParams.get("code"));
  const errorCode = clean(url.searchParams.get("error"));
  const stateRow = state
    ? await env.TPI_DB.prepare("SELECT state, owner_id, provider, return_path, expires_at FROM social_oauth_states WHERE state = ? LIMIT 1").bind(state).first()
    : null;
  const redirectFailure = (codeValue) => {
    const target = safeReturnPath(stateRow?.return_path || "/admin-panel#destinations");
    const redirect = new URL(target, request.url);
    redirect.searchParams.set("social_error", codeValue);
    return Response.redirect(redirect.toString(), 302);
  };
  if (errorCode) {
    if (stateRow) await env.TPI_DB.prepare("DELETE FROM social_oauth_states WHERE state = ?").bind(state).run();
    return redirectFailure("provider_denied");
  }
  if (!state || !code || !provider) return redirectFailure("invalid_callback");
  const sessionUser = await getSessionUser(request, env);
  if (!sessionUser) return Response.redirect(new URL("/member-login.html?returnTo=/admin-panel%23destinations", request.url).toString(), 302);
  const role = await effectiveStaffRole(env, sessionUser);
  if (!hasAdministrationCenterRole(role) && !(await hasCreatorStudioAccess(env, sessionUser))) return redirectFailure("not_authorized");
  await env.TPI_DB.prepare("DELETE FROM social_oauth_states WHERE state = ?").bind(state).run();
  if (!stateRow || stateRow.owner_id !== sessionUser.id || stateRow.provider !== provider || Date.parse(stateRow.expires_at) <= Date.now()) return redirectFailure("expired_callback");
  try {
    const connections = await completeAuthorization(env, request, stateRow, code);
    await writeAdminAuditLog(env, sessionUser, "social.destination.connected", "social_destination", connections[0]?.id || provider, { provider, connectionCount: connections.length });
    const target = safeReturnPath(stateRow.return_path);
    const redirect = new URL(target, request.url);
    redirect.searchParams.set("social", "connected");
    return Response.redirect(redirect.toString(), 302);
  } catch (error) {
    return redirectFailure(error instanceof SocialDestinationError ? error.code : "connection_failed");
  }
}

async function handleSocialDestinationLive(path, request, env, user) {
  const connectionId = clean(decodeURIComponent(path.match(/^\/social\/destinations\/([^/]+)\/live$/)?.[1] || ""));
  if (!connectionId) return json({ error: "Connected destination id is required." }, 400);
  const data = await readJson(request);
  try {
    const result = await createLiveIngest(env, user.id, {
      connectionId,
      provider: clean(data.provider).toLowerCase(),
      title: clean(data.title),
      description: clean(data.description),
    });
    await writeAdminAuditLog(env, user, "social.destination.live_created", "social_destination", connectionId, { provider: result.provider, providerBroadcastId: result.providerBroadcastId || null });
    return json(result, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return socialDestinationErrorResponse(error);
  }
}

async function handleSocialDestinationDisconnect(path, env, user) {
  const id = clean(decodeURIComponent(path.split("/")[3] || ""));
  if (!id) return json({ error: "Destination id is required." }, 400);
  const removed = await disconnectConnection(env, user.id, id);
  if (!removed) return json({ error: "Connected destination not found." }, 404);
  await writeAdminAuditLog(env, user, "social.destination.disconnected", "social_destination", id, {});
  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

async function handleSocialFacebookShare(request, env, user) {
  const data = await readJson(request);
  const message = clean(data.message);
  const link = clean(data.link);
  if (!message && !link) return json({ error: "A message or link is required." }, 400);
  try {
    const result = await publishFacebookLink(env, user.id, { connectionId: clean(data.connectionId), message, link });
    await writeAdminAuditLog(env, user, "social.facebook.link_published", "social_destination", result.connection.id, { provider: "facebook", providerPostId: result.providerPostId });
    return json({ ok: true, provider: "facebook", connection: result.connection, providerPostId: result.providerPostId }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return socialDestinationErrorResponse(error);
  }
}

function socialDestinationRedirect(request, path) {
  return Response.redirect(new URL(path, request.url).toString(), 302);
}

function socialDestinationErrorResponse(error) {
  if (error instanceof SocialDestinationError) return json({ error: error.message, code: error.code }, error.status);
  return json({ error: "The connected destination request could not be completed.", code: "destination_request_failed" }, 502);
}

async function requireDestinationAdmin(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Administrative access required." }, 403);
  const role = await effectiveStaffRole(env, user);
  if (!hasAdministrationCenterRole(role)) return json({ error: "Owner, Executive, or Administrator authorization required." }, 403);
  return handler(user);
}

async function requireDestinationAccess(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "An authenticated StudioFlow or administrative account is required." }, 403);
  const role = await effectiveStaffRole(env, user);
  if (hasAdministrationCenterRole(role) || await hasCreatorStudioAccess(env, user)) return handler(user);
  return json({ error: "Creator Studio or administration access is required." }, 403);
}

async function handleMe(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ user: null }, 200, { "Cache-Control": "no-store" });
  // TPI-CREATOR-INCENTIVE-001: the member's own Founding identity is public-safe
  // (class, permanent number, badge) and is what profile surfaces render.
  // TPI-NOVA-004R6D: navigation hints only. EDITORIAL_REVIEW is resolved from
  // active entitlements and never from the admin role; both flags are repeated
  // by the authoritative checks on every protected route.
  let memberCapabilities = [];
  let editorialReviewAccess = false;
  try {
    memberCapabilities = await contributorCapabilities(env, user);
    editorialReviewAccess = hasEditorialReview(memberCapabilities);
  } catch (error) {
    editorialReviewAccess = false;
  }
  let staffRole = user.role === "admin" ? "administrator" : (user.role || "member");
  try { staffRole = await effectiveStaffRole(env, user); } catch (error) {}
  let educationLeadershipAccess = false;
  try { educationLeadershipAccess = await hasEducationLeadershipAccess(env, user); } catch (error) {}
  let creatorStudioAccess = false;
  try { creatorStudioAccess = await hasCreatorStudioAccess(env, user); } catch (error) {}
  const novaEditorialWorkspaceAccess = memberCapabilities.includes(CAPABILITY.CONTRIBUTOR);
  let staffIdentity = null;
  let foundingMembership = null;
  let leadershipDistinctions = [];
  let boardMembership = null;
  try { staffIdentity = await publicStaffIdentity(env, user); } catch (error) {}
  try { foundingMembership = await publicMembershipIdentity(env, user.id); } catch (error) {}
  try { leadershipDistinctions = await listLeadershipDistinctions(env, "member", user.id); } catch (error) {}
  try { boardMembership = await getBoardMembership(env, user.id); } catch (error) {}
  return json({
    user: {
      ...privateMemberUser(user, creatorStudioAccess, novaEditorialWorkspaceAccess),
      staffIdentity,
      editorialReviewAccess,
      adminAccess: hasAdministrationCenterRole(staffRole) || editorialReviewAccess,
      educationLeadershipAccess,
      foundingMembership,
      leadershipDistinctions,
      boardMembership,
    },
  }, 200, { "Cache-Control": "no-store" });
}

// My Pulse stats: every number is a truthful count from real tables —
// no estimates. Likes = reactions the member gave across community posts,
// articles and videos. Comments = article + video comments. Uploads =
// media objects the member put in R2. Posts = everything the member has
// posted across the site: community posts, community comments, and
// published articles/papers. Following / Live Streams have no feature
// yet, so they report 0 until those features exist.

async function handleMemberRegister(request, env, context = null) {
  const data = await readJson(request);
  const communityRulesVersion = clean(data.communityRulesVersion);
  const username = clean(data.username);
  const password = String(data.password || "");
  const displayName = clean(data.displayName || username);
  const email = clean(data.email || data.correspondence).toLowerCase();
  if (!username || !password || !displayName) {
    return json({ error: "Display name, username, and password are required." }, 400);
  }
  if (!isValidUsername(username)) return json({ error: "Username cannot contain spaces. Use letters, numbers, dashes, underscores, periods, or symbols." }, 400);
  if (!email || !email.includes("@")) return json({ error: "A valid email address is required." }, 400);
  if (password.length < 8) return json({ error: "Password must be at least 8 characters." }, 400);
  if (!communityRulesVersion) return json({ error: "You must agree to the Community Rules before creating an account." }, 400);
  if (await getUserByUsername(env, username)) return json({ error: "That username already exists." }, 409);
  if (await getUserByEmail(env, email)) return json({ error: "That email is already connected to an account." }, 409);

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const profile = {
    id,
    username,
    password_hash: passwordHash,
    display_name: displayName,
    title: clean(data.title || "Member"),
    role: "member",
    correspondence: email,
    contact_name: clean(data.contactName || displayName),
    phone: clean(data.phone),
    address_line1: clean(data.addressLine1),
    address_line2: clean(data.addressLine2),
    city: clean(data.city),
    state: clean(data.state),
    postal_code: clean(data.postalCode),
    affiliation: clean(data.affiliation),
    organization: clean(data.organization),
    website: clean(data.website),
    bio: clean(data.bio).slice(0, 175),
    photo_url: clean(data.photoUrl),
    comment_signature_enabled: data.commentSignatureEnabled === false ? 0 : 1,
    community_rules_version: communityRulesVersion,
    community_rules_accepted_at: new Date().toISOString(),
    active: 1,
    created_at: new Date().toISOString(),
  };

  // Account and first session are one atomic D1 batch. A transient failure
  // cannot leave a half-created account that the member cannot enter.
  const sessionToken = crypto.randomUUID();
  const sessionExpires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();
  try {
    await env.TPI_DB.batch([
      env.TPI_DB.prepare(`
        INSERT INTO contributors (
          id, username, password_hash, display_name, title, role, correspondence,
          contact_name, phone, address_line1, address_line2, city, state, postal_code,
          affiliation, organization, website, bio, photo_url, comment_signature_enabled, community_rules_version, community_rules_accepted_at, active
        )
        VALUES (?, ?, ?, ?, ?, 'member', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).bind(
        id,
        username,
        passwordHash,
        displayName,
        profile.title,
        email,
        profile.contact_name,
        profile.phone,
        profile.address_line1,
        profile.address_line2,
        profile.city,
        profile.state,
        profile.postal_code,
        profile.affiliation,
        profile.organization,
        profile.website,
        profile.bio,
        profile.photo_url,
        profile.comment_signature_enabled,
        profile.community_rules_version,
        profile.community_rules_accepted_at
      ),
      env.TPI_DB.prepare("INSERT INTO sessions (token, contributor_id, expires_at) VALUES (?, ?, ?)")
        .bind(sessionToken, id, sessionExpires)
    ]);
  } catch (error) {
    const message = String(error?.message || "");
    if (/unique constraint|unique failed|already exists/i.test(message)) {
      return json({ error: "That username or email is already connected to an account." }, 409);
    }
    console.error("member registration failed", message || "unknown database error");
    return json({ error: "Account creation is temporarily unavailable. Please try again in a moment." }, 503);
  }

  // Registration remains atomic and does not depend on outbound email. The
  // welcome verification is queued after the response so a slow mail provider
  // cannot turn a successful signup into a generic mobile "Request failed".
  const sendWelcomeVerification = async () => {
    try {
      const code = randomCode();
      const expires = new Date(Date.now() + 1000 * 60 * 30).toISOString();
      await env.TPI_DB.prepare(`
        INSERT INTO email_verification_tokens (token, contributor_id, expires_at)
        VALUES (?, ?, ?)
      `).bind(code, id, expires).run();
      const content = verificationEmail(code);
      const result = await sendEmail(env, { to: email, ...content });
      if (!result.ok) {
        await env.TPI_DB.prepare("DELETE FROM email_verification_tokens WHERE token = ? AND contributor_id = ?").bind(code, id).run();
        if (result.error !== "email-not-configured") console.error("welcome verification email failed", result.error || "unknown-error");
      }
    } catch (error) {
      // Mail delivery is a follow-up convenience. The account/session already
      // committed atomically and the member can request a fresh code in Home.
      console.error("welcome verification setup failed", error.message || error);
    }
  };
  if (typeof context?.waitUntil === "function") context.waitUntil(sendWelcomeVerification());
  else void sendWelcomeVerification();

  // Return the first session in the same response as account creation. The
  // browser no longer has to perform a second login and a third session probe,
  // which removes two avoidable failure points from the public signup path.
  return json({
    ok: true,
    signedIn: true,
    user: privateMemberUser(profile),
    message: "Account created. Opening Member Home.",
  }, 200, {
    "Set-Cookie": `${SESSION_COOKIE}=${sessionToken}; ${sessionCookieAttributes(request, env, 60 * 60 * 24 * 14)}`
  });
}

async function handleCreateInvite(request, env, user) {
  const data = await readJson(request);
  const code = clean(data.code || makeInviteCode());
  const assignment = getInviteAssignment(code);
  const role = assignment?.role || (["owner", "admin", "contributor", "member"].includes(data.role) ? data.role : "contributor");
  if (!code) return json({ error: "Invite code is required." }, 400);
  if (["owner", "admin"].includes(role) && !["owner", "executive"].includes(await effectiveStaffRole(env, user))) {
    return json({ error: "Only the Owner or Executive leadership can create leadership or Administrator invites." }, 403);
  }

  await env.TPI_DB.prepare("INSERT INTO invite_codes (code, role, created_by) VALUES (?, ?, ?)")
    .bind(code, role, user.id)
    .run();
  return json({ invite: { code, role, used: false } });
}

async function handleListInvites(request, env) {
  const url = new URL(request.url);
  const paginated = url.searchParams.has("page") || url.searchParams.has("pageSize");
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "25", 10) || 25, 100));
  const limitSql = paginated ? "LIMIT ? OFFSET ?" : "";
  const { results } = await env.TPI_DB.prepare(`
    SELECT code, role, used, used_by, used_at, created_at
    FROM invite_codes
    ORDER BY created_at DESC
    ${limitSql}
  `).bind(...(paginated ? [pageSize, (page - 1) * pageSize] : [])).all();
  const payload = { invites: results };
  if (!paginated) return json(payload);
  const count = await env.TPI_DB.prepare("SELECT COUNT(*) AS total FROM invite_codes").first();
  const total = Number(count?.total || 0);
  return json({ ...payload, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
}

async function handleListContributors(request, env) {
  const url = new URL(request.url);
  const paginated = url.searchParams.has("page") || url.searchParams.has("pageSize") || url.searchParams.has("status") || url.searchParams.has("search");
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const status = clean(url.searchParams.get("status") || "all");
  const search = clean(url.searchParams.get("search") || "").slice(0, 120);
  const filters = [];
  const binds = [];
  if (status === "active" || status === "inactive") {
    filters.push("active = ?");
    binds.push(status === "active" ? 1 : 0);
  }
  if (search) {
    filters.push("(username LIKE ? OR display_name LIKE ? OR title LIKE ? OR role LIKE ?)");
    const pattern = `%${search}%`;
    binds.push(pattern, pattern, pattern, pattern);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const limitSql = paginated ? "LIMIT ? OFFSET ?" : "";
  const { results } = await env.TPI_DB.prepare(`
    SELECT username, display_name, title, role, correspondence, active, created_at
    FROM contributors
    ${where}
    ORDER BY active DESC, display_name COLLATE NOCASE, username COLLATE NOCASE
    ${limitSql}
  `).bind(...(paginated ? [...binds, pageSize, (page - 1) * pageSize] : binds)).all();
  const payload = { contributors: results.map(publicUser) };
  if (!paginated) return json(payload);
  const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM contributors ${where}`).bind(...binds).first();
  const total = Number(count?.total || 0);
  return json({ ...payload, status, search, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
}

async function handleUpdateContributorTitle(request, env, actingUser) {
  const data = await readJson(request);
  const username = clean(data.username);
  const title = clean(data.title).slice(0, 160);
  const requestedRole = clean(data.role);
  const target = await getUserByUsername(env, username);
  if (!target || !target.active) return json({ error: "Contributor was not found." }, 404);
  if (target.role === "owner" && actingUser.role !== "owner") {
    return json({ error: "Only the owner can change an owner profile." }, 403);
  }

  let nextRole = target.role;
  if (requestedRole && requestedRole !== target.role) {
    const changingLeadershipAccess = ["owner", "admin"].includes(requestedRole) || ["owner", "admin"].includes(target.role);
    if (changingLeadershipAccess && actingUser.role !== "owner") {
      return json({ error: "Only the owner can change owner or admin access." }, 403);
    }
    if (!["owner", "admin", "contributor", "member"].includes(requestedRole)) {
      return json({ error: "Account access type was not recognized." }, 400);
    }
    nextRole = requestedRole;
  }

  await env.TPI_DB.prepare("UPDATE contributors SET title = ?, role = ? WHERE username = ?")
    .bind(title, nextRole, username)
    .run();

  await writeAdminAuditLog(env, actingUser, "member.role_or_title_updated", "member", username, {
    previousRole: target.role,
    role: nextRole,
    titleChanged: title !== clean(target.title)
  });

  const updated = await getUserByUsername(env, username);
  return json({ contributor: publicUser(updated) });
}

async function handleAdminListMembers(request, env) {
  const url = new URL(request.url);
  const search = clean(url.searchParams.get("search")).slice(0, 80);
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "25", 10) || 25, 100));
  const status = clean(url.searchParams.get("status")).toLowerCase();
  const role = clean(url.searchParams.get("role")).toLowerCase();
  const sort = { name: "c.display_name COLLATE NOCASE", username: "c.username COLLATE NOCASE", created: "c.created_at", activity: "(topicCount + postCount)" }[clean(url.searchParams.get("sort")).toLowerCase()] || "c.active";
  const direction = clean(url.searchParams.get("direction")).toLowerCase() === "asc" ? "ASC" : "DESC";
  const where = [];
  const binds = [];
  if (search) {
    const like = `%${search}%`;
    where.push("(c.username LIKE ? OR c.display_name LIKE ? OR c.title LIKE ? OR c.role LIKE ?)");
    binds.push(like, like, like, like);
  }
  if (status === "active" || status === "inactive") {
    where.push("c.active = ?");
    binds.push(status === "active" ? 1 : 0);
  }
  if (["member", "contributor", "creator", "admin", "owner"].includes(role)) {
    where.push("c.role = ?");
    binds.push(role);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const baseSql = `
    FROM contributors c
    LEFT JOIN community_posts cp ON cp.author_id = c.id AND cp.status != 'deleted'
    LEFT JOIN community_comments cm ON cm.author_id = c.id AND cm.status = 'visible'
    ${whereSql}
    GROUP BY c.id
  `;
  const countRow = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM contributors c ${whereSql}`).bind(...binds).first();
  const { results } = await env.TPI_DB.prepare(`
    SELECT c.username, c.display_name AS displayName, c.title, c.role, c.active,
           c.created_at AS createdAt,
           COUNT(DISTINCT cp.id) AS topicCount,
           COUNT(DISTINCT cm.id) AS postCount
    ${baseSql}
    ORDER BY ${sort} ${direction}, c.username COLLATE NOCASE ASC
    LIMIT ? OFFSET ?
  `).bind(...binds, pageSize, (page - 1) * pageSize).all();
  const total = Number(countRow?.total || 0);
  return json({
    members: results.map(member => ({
      ...member,
      active: Boolean(member.active),
      topicCount: Number(member.topicCount || 0),
      postCount: Number(member.postCount || 0)
    })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }
  });
}

async function handleAdminUpdateMemberProfile(path, request, env, actingUser) {
  const username = clean(decodeURIComponent(path.match(/^\/admin\/members\/([^/]+)\/profile$/)?.[1] || ""));
  if (!username) return json({ error: "Member username is required." }, 400);
  const target = await getUserByUsername(env, username);
  if (!target || !target.active) return json({ error: "Member was not found or is inactive." }, 404);
  if (target.role === "owner" && actingUser.role !== "owner") {
    return json({ error: "Only the owner can edit an owner profile." }, 403);
  }
  const data = await readJson(request);
  const displayName = clean(data.displayName).slice(0, 120);
  const title = clean(data.title).slice(0, 160);
  const affiliation = clean(data.affiliation).slice(0, 240);
  const organization = clean(data.organization).slice(0, 240);
  const website = clean(data.website).slice(0, 500);
  const bio = clean(data.bio).slice(0, 5000);
  const photoUrl = clean(data.photoUrl).slice(0, 1000);
  if (!displayName) return json({ error: "Display name is required." }, 400);
  if (website && !/^https?:\/\//i.test(website)) return json({ error: "Website must start with http:// or https://." }, 400);

  await env.TPI_DB.prepare(`
    UPDATE contributors
    SET display_name = ?, title = ?, affiliation = ?, organization = ?, website = ?, bio = ?, photo_url = ?
    WHERE id = ?
  `).bind(displayName, title, affiliation, organization, website, bio, photoUrl, target.id).run();

  await writeAdminAuditLog(env, actingUser, "member.public_profile_updated", "member", username, {
    fields: ["displayName", "title", "affiliation", "organization", "website", "bio", "photoUrl"]
  });
  return json({ member: publicUser(await getUserByUsername(env, username)) });
}

function adminDateRange(request) {
  const url = new URL(request.url);
  const preset = clean(url.searchParams.get("range") || "30d").toLowerCase();
  const now = new Date();
  const requestedEnd = clean(url.searchParams.get("to"));
  const end = /^\d{4}-\d{2}-\d{2}$/.test(requestedEnd) ? requestedEnd : now.toISOString().slice(0, 10);
  const startDate = new Date(`${end}T00:00:00Z`);
  if (preset === "today") startDate.setUTCDate(startDate.getUTCDate());
  else if (preset === "7d") startDate.setUTCDate(startDate.getUTCDate() - 7);
  else if (preset === "90d") startDate.setUTCDate(startDate.getUTCDate() - 90);
  else if (preset === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(clean(url.searchParams.get("from")))) {
    return { preset, start: clean(url.searchParams.get("from")), end };
  } else startDate.setUTCDate(startDate.getUTCDate() - 30);
  return { preset: ["today", "7d", "90d"].includes(preset) ? preset : "30d", start: startDate.toISOString().slice(0, 10), end };
}

async function handleAdminOverview(request, env, user) {
  const range = adminDateRange(request);
  const queries = [
    ["members", "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END), 0) AS active, COALESCE(SUM(CASE WHEN active = 0 THEN 1 ELSE 0 END), 0) AS inactive FROM contributors"],
    ["communityPosts", "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'visible' THEN 1 ELSE 0 END), 0) AS visible, COALESCE(SUM(CASE WHEN status = 'hidden' THEN 1 ELSE 0 END), 0) AS hidden FROM community_posts"],
    ["communityComments", "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'visible' THEN 1 ELSE 0 END), 0) AS visible, COALESCE(SUM(CASE WHEN status = 'hidden' THEN 1 ELSE 0 END), 0) AS hidden FROM community_comments"],
    ["videos", "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END), 0) AS published FROM tpi_videos"],
    ["events", "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END), 0) AS published FROM events"],
    ["communityReactions", "SELECT COUNT(*) AS total FROM community_reactions"],
    ["articles", "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END), 0) AS published FROM articles"],
    ["creatorChannels", "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN visibility = 'public' THEN 1 ELSE 0 END), 0) AS public FROM tpi_video_channels"],
    ["founding50", "SELECT COUNT(*) AS allocated FROM founding50_allocations"],
    ["teams", "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END), 0) AS approved FROM paranormal_teams"],
    ["notifications", "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN read_at IS NULL THEN 1 ELSE 0 END), 0) AS unread FROM member_notifications"],
    ["scraperRuns", "SELECT COUNT(*) AS total, MAX(started_at) AS lastStartedAt, MAX(CASE WHEN status = 'failed' THEN started_at END) AS lastFailedAt FROM scraper_runs"],
    ["creatorAccounts", "SELECT COUNT(*) AS total FROM contributors WHERE role IN ('creator', 'contributor')"],
    ["videoReports", "SELECT COUNT(*) AS total FROM video_reports WHERE status IN ('open', 'pending')"],
    ["messengerReports", "SELECT COUNT(*) AS total FROM messenger_reports WHERE status IN ('open', 'pending')"],
    ["pendingReports", "SELECT COUNT(*) AS total FROM messenger_reports WHERE status = 'pending'"],
    ["pendingEvents", "SELECT COUNT(*) AS total FROM events WHERE status = 'pending'"],
    ["pendingCreatorApplications", "SELECT COUNT(*) AS total FROM founding50_applications WHERE status = 'pending'"],
    ["pendingContent", "SELECT COUNT(*) AS total FROM articles WHERE status = 'draft'"],
    ["pendingModeration", "SELECT (SELECT COUNT(*) FROM comments WHERE status = 'pending') + (SELECT COUNT(*) FROM video_reports WHERE status IN ('open', 'pending')) + (SELECT COUNT(*) FROM messenger_reports WHERE status IN ('open', 'pending')) AS total"]
  ];
  const entries = await Promise.all(queries.map(async ([key, sql]) => {
    try {
      const row = await env.TPI_DB.prepare(sql).first();
      return [key, row || {}];
    } catch (error) {
      // A missing optional table should make only that card unavailable, not
      // break the rest of the admin dashboard.
      return [key, { unavailable: true }];
    }
  }));
  const data = Object.fromEntries(entries);
  const trends = await getAdminTrends(env, range);
  return json({
    generatedAt: new Date().toISOString(),
    viewer: { username: user?.username, role: user?.role },
    range,
    metrics: data,
    trends
  }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminAnalytics(request, env, user) {
  const overview = await handleAdminOverview(request, env, user);
  const body = await overview.json();
  const analytics = await getAdminAnalyticsData(env, body.range, body.metrics || {}, body.trends || {});
  return json({
    range: body.range,
    trends: body.trends,
    definitions: analytics.definitions,
    series: analytics.series,
    summary: analytics.summary,
    membershipDistribution: analytics.membershipDistribution,
    contentOverview: analytics.contentOverview,
    websiteActivity: analytics.websiteActivity
  }, 200, { "Cache-Control": "no-store" });
}

async function getAdminAnalyticsData(env, range, metrics, trends) {
  const creatorSeries = await Promise.all([
    getAdminDailySeries(env, "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM contributors WHERE role IN ('creator', 'contributor') AND created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day", range),
    getAdminDailySeries(env, "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM tpi_video_channels WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day", range),
    getAdminDailySeries(env, "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM (SELECT created_at FROM tpi_videos WHERE status = 'published' UNION ALL SELECT created_at FROM articles WHERE status = 'published') GROUP BY day ORDER BY day", range)
  ]);
  const memberGrowth = await getAdminMemberGrowthSeries(env, range);
  const moderation = await getAdminModerationAnalytics(env, range);
  const membershipDistribution = await getAdminMembershipDistribution(env);

  const community = {
    posts: normalizeAdminSeries(trends.communityPosts, range),
    comments: normalizeAdminSeries(trends.communityComments, range),
    reactions: normalizeAdminSeries(trends.communityReactions, range)
  };
  const creator = {
    accounts: creatorSeries[0],
    channels: creatorSeries[1],
    publishedContent: creatorSeries[2]
  };
  const creatorEngagement = await getAdminCreatorEngagement(env);
  const rangeTotals = {
    posts: sumAdminSeries(community.posts),
    comments: sumAdminSeries(community.comments),
    reactions: sumAdminSeries(community.reactions)
  };

  return {
    definitions: {
      members: "Contributor accounts created per day; total membership is cumulative through each day.",
      communityPosts: "Visible and historical Community Feed posts grouped by created_at day.",
      communityComments: "Community Feed comments grouped by created_at day.",
      communityReactions: "Community Feed reactions grouped by created_at day.",
      videos: "Published TPI Videos grouped by created_at day.",
      events: "Event records grouped by created_at day.",
      membershipDistribution: membershipDistribution.definition,
      websiteActivity: "Unavailable: the current application does not expose a reliable first-party visits or page-views table."
    },
    series: {
      memberGrowth,
      communityEngagement: community,
      creatorActivity: creator,
      moderation: moderation.series
    },
    summary: {
      communityEngagement: { ...rangeTotals, range: range.preset },
      creatorActivity: {
        accounts: metricNumber(metrics.creatorAccounts, "total"),
        channels: metricNumber(metrics.creatorChannels, "total"),
        publishedContent: metricNumber(metrics.videos, "published") + metricNumber(metrics.articles, "published"),
        engagement: creatorEngagement
      },
      moderation: moderation.summary,
      content: [
        { key: "communityPosts", label: "Community posts", count: metricNumber(metrics.communityPosts, "visible") },
        { key: "articles", label: "Education articles", count: metricNumber(metrics.articles, "published") },
        { key: "videos", label: "TPI Videos", count: metricNumber(metrics.videos, "published") },
        { key: "events", label: "Published events", count: metricNumber(metrics.events, "published") }
      ]
    },
    membershipDistribution,
    contentOverview: [
      { key: "communityPosts", label: "Community posts", count: metricNumber(metrics.communityPosts, "visible") },
      { key: "articles", label: "Education articles", count: metricNumber(metrics.articles, "published") },
      { key: "videos", label: "TPI Videos", count: metricNumber(metrics.videos, "published") },
      { key: "events", label: "Published events", count: metricNumber(metrics.events, "published") }
    ],
    websiteActivity: {
      unavailable: true,
      reason: "No reliable first-party visits or page-views data source is configured."
    }
  };
}

function metricNumber(metric, key) {
  if (!metric || metric.unavailable) return 0;
  return Number(metric[key] || 0);
}

function sumAdminSeries(series) {
  return Array.isArray(series) ? series.reduce((total, point) => total + Number(point.count || 0), 0) : 0;
}

function adminDateKeys(range) {
  const dates = [];
  const cursor = new Date(`${range.start}T00:00:00Z`);
  const end = new Date(`${range.end}T00:00:00Z`);
  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function normalizeAdminSeries(series, range) {
  if (series && !Array.isArray(series)) return series;
  const byDay = new Map((series || []).map(point => [point.day, Number(point.count || 0)]));
  return adminDateKeys(range).map(day => ({ day, count: byDay.get(day) || 0 }));
}

async function getAdminDailySeries(env, sql, range) {
  try {
    const { results } = await env.TPI_DB.prepare(sql).bind(`${range.start}T00:00:00`, `${range.end}T23:59:59`).all();
    return normalizeAdminSeries((results || []).map(row => ({ day: row.day, count: Number(row.count || 0) })), range);
  } catch (error) {
    return { unavailable: true, reason: "The source table or timestamp field is unavailable." };
  }
}

async function getAdminMemberGrowthSeries(env, range) {
  try {
    const [baseline, daily] = await Promise.all([
      env.TPI_DB.prepare("SELECT COUNT(*) AS count FROM contributors WHERE created_at < ?").bind(`${range.start}T00:00:00`).first(),
      env.TPI_DB.prepare("SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM contributors WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day").bind(`${range.start}T00:00:00`, `${range.end}T23:59:59`).all()
    ]);
    const byDay = new Map((daily.results || []).map(row => [row.day, Number(row.count || 0)]));
    let total = Number(baseline?.count || 0);
    const newMembers = [];
    const totalMembers = [];
    for (const day of adminDateKeys(range)) {
      const count = byDay.get(day) || 0;
      total += count;
      newMembers.push({ day, count });
      totalMembers.push({ day, count: total });
    }
    return { newMembers, totalMembers };
  } catch (error) {
    return { unavailable: true, reason: "Member creation timestamps are unavailable." };
  }
}

async function getAdminCreatorEngagement(env) {
  const queries = [
    ["videoReactions", "SELECT COUNT(*) AS count FROM video_reactions"],
    ["videoComments", "SELECT COUNT(*) AS count FROM video_comments"]
  ];
  const values = await Promise.all(queries.map(async ([key, sql]) => {
    try {
      const row = await env.TPI_DB.prepare(sql).first();
      return [key, Number(row?.count || 0)];
    } catch (error) {
      return [key, null];
    }
  }));
  const available = values.some(([, value]) => value !== null);
  if (!available) return { unavailable: true, reason: "No creator-specific engagement tables are available." };
  return { available: true, videoReactions: values[0][1], videoComments: values[1][1] };
}

async function getAdminMembershipDistribution(env) {
  try {
    const { results } = await env.TPI_DB.prepare("SELECT membership_type AS category, COUNT(*) AS count FROM creator_partnership_memberships GROUP BY membership_type ORDER BY count DESC, category ASC").all();
    return {
      available: true,
      source: "creator_partnership_memberships",
      definition: "Actual creator partnership membership records grouped by membership_type. General free/paid plan categories are not present in the current schema.",
      categories: (results || []).map(row => ({ key: row.category || "unknown", label: row.category || "Unknown", count: Number(row.count || 0) }))
    };
  } catch (error) {
    return {
      available: false,
      source: "none",
      definition: "Unavailable: the current schema does not expose a general membership-category table.",
      categories: [],
      reason: "No membership distribution source is available."
    };
  }
}

async function getAdminModerationAnalytics(env, range) {
  const tables = ["video_reports", "messenger_reports"];
  const summaries = await Promise.all(tables.map(async table => {
    try {
      const row = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN status IN ('pending', 'open') THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved, SUM(CASE WHEN status = 'dismissed' THEN 1 ELSE 0 END) AS dismissed FROM ${table}`).first();
      return { table, available: true, values: { total: Number(row?.total || 0), pending: Number(row?.pending || 0), resolved: Number(row?.resolved || 0), dismissed: Number(row?.dismissed || 0) } };
    } catch (error) {
      return { table, available: false, values: { total: 0, pending: 0, resolved: 0, dismissed: 0 } };
    }
  }));
  const seriesRows = await Promise.all(tables.map(table => getAdminDailySeries(env, `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM ${table} WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day`, range)));
  const availableSeries = seriesRows.some(series => Array.isArray(series));
  const byDay = new Map();
  for (const series of seriesRows) {
    if (!Array.isArray(series)) continue;
    for (const point of series) byDay.set(point.day, (byDay.get(point.day) || 0) + point.count);
  }
  const summary = summaries.reduce((total, item) => ({
    total: total.total + item.values.total,
    pending: total.pending + item.values.pending,
    resolved: total.resolved + item.values.resolved,
    dismissed: total.dismissed + item.values.dismissed
  }), { total: 0, pending: 0, resolved: 0, dismissed: 0 });
  return {
    summary: { ...summary, available: summaries.some(item => item.available) },
    series: { available: availableSeries, reports: availableSeries ? adminDateKeys(range).map(day => ({ day, count: byDay.get(day) || 0 })) : { unavailable: true, reason: "No moderation report source is available." } }
  };
}

async function getAdminTrends(env, range) {
  const sources = {
    members: "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM contributors WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day",
    communityPosts: "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM community_posts WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day",
    communityComments: "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM community_comments WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day",
    communityReactions: "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM community_reactions WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day",
    videos: "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM tpi_videos WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day",
    events: "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM events WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day"
  };
  const start = `${range.start}T00:00:00`;
  const end = `${range.end}T23:59:59`;
  const entries = await Promise.all(Object.entries(sources).map(async ([key, sql]) => {
    try {
      const { results } = await env.TPI_DB.prepare(sql).bind(start, end).all();
      return [key, (results || []).map(row => ({ day: row.day, count: Number(row.count || 0) }))];
    } catch (error) {
      return [key, { unavailable: true }];
    }
  }));
  return Object.fromEntries(entries);
}

async function handleAdminFounding50(env) {
  try {
    const summary = await env.TPI_DB.prepare(`
      SELECT
        COUNT(*) AS allocated,
        COALESCE(SUM(CASE WHEN cpm.membership_state = 'active' THEN 1 ELSE 0 END), 0) AS active,
        COALESCE(SUM(CASE WHEN cpm.membership_state = 'suspended' THEN 1 ELSE 0 END), 0) AS suspended,
        COALESCE(SUM(CASE WHEN cpm.membership_state = 'revoked' THEN 1 ELSE 0 END), 0) AS revoked
      FROM founding50_allocations f
      JOIN creator_partnership_memberships cpm ON cpm.id = f.membership_id
    `).first();
    const applications = await env.TPI_DB.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
        COALESCE(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END), 0) AS approved,
        COALESCE(SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected
      FROM founding50_applications
    `).first();
    const allocated = Number(summary?.allocated || 0);
    return json({
      program: "Founding 50",
      status: allocated ? "partially_allocated" : "not_activated",
      capacity: 50,
      allocated,
      remaining: Math.max(0, 50 - allocated),
      active: Number(summary?.active || 0),
      suspended: Number(summary?.suspended || 0),
      revoked: Number(summary?.revoked || 0),
      pendingApplications: Number(applications?.pending || 0),
      approvedApplications: Number(applications?.approved || 0),
      rejectedApplications: Number(applications?.rejected || 0),
      slotPolicy: "Only activated founding50 allocations consume one of the 50 slots.",
      eligibility: "existing-account-only",
      entitlement: "complimentary-lifetime-creator + creator_studio_lifetime",
      creatorStudioAccess: "production-award-gated",
      note: "No production award is possible until the explicit activation gate is enabled by the owner. Allocated slots are never silently recycled."
    }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({ program: "Founding 50", status: "migration_pending", capacity: 50, allocated: null, remaining: null, note: "The additive Creator Partnership migration is not available in this environment." }, 200, { "Cache-Control": "no-store" });
  }
}

async function handleAdminFounding50Applications(request, env) {
  const url = new URL(request.url);
  const status = ["pending", "approved", "rejected", "all"].includes(clean(url.searchParams.get("status")).toLowerCase()) ? clean(url.searchParams.get("status")).toLowerCase() : "pending";
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "25", 10) || 25, 100));
  const where = status === "all" ? "" : "WHERE fa.status = ?";
  const binds = status === "all" ? [] : [status];
  try {
    const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM founding50_applications fa ${where}`).bind(...binds).first();
    const { results } = await env.TPI_DB.prepare(`
      SELECT fa.id, fa.status, fa.administrative_notes AS administrativeNotes,
             fa.created_at AS createdAt, fa.reviewed_at AS reviewedAt,
             fa.contact_email AS contactEmail, fa.website_url AS websiteUrl,
             fa.social_channels AS socialChannels, fa.video_channels AS videoChannels,
             fa.creator_description AS creatorDescription, fa.applicant_id AS applicantId,
             cpm.id AS membershipId, cpm.membership_state AS membershipState,
             cse.entitlement_state AS entitlementState,
             c.username, c.display_name AS displayName, c.role, c.active
      FROM founding50_applications fa
      JOIN contributors c ON c.id = fa.applicant_id
      LEFT JOIN creator_partnership_memberships cpm ON cpm.application_id = fa.id
      LEFT JOIN creator_studio_entitlements cse ON cse.source_membership_id = cpm.id
      ${where}
      ORDER BY fa.created_at DESC
      LIMIT ? OFFSET ?
    `).bind(...binds, pageSize, (page - 1) * pageSize).all();
    const total = Number(count?.total || 0);
    return json({ applications: (results || []).map(founderApplicationPayload), pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  } catch (error) {
    return json({ applications: [], pagination: { page, pageSize, total: 0, totalPages: 0 }, status: "migration_pending" });
  }
}

function founderApplicationPayload(row) {
  const parseList = value => {
    try {
      const parsed = JSON.parse(value || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  };
  return {
    ...row,
    active: Boolean(row.active),
    socialChannels: parseList(row.socialChannels),
    videoChannels: parseList(row.videoChannels),
    readiness: row.entitlementState === "active" && row.membershipState === "active"
      ? "activated"
      : row.status === "approved"
        ? "ready_for_owner_activation"
        : row.status === "rejected"
          ? "rejected"
          : "under_review"
  };
}

function normalizeApplicationUrlList(value, label) {
  const raw = Array.isArray(value) ? value : String(value || "").split(/[\n,]+/);
  const values = Array.from(new Set(raw.map(item => clean(String(item)).slice(0, 500)).filter(Boolean)));
  if (values.length > 8) return { error: `${label} may contain up to eight URLs.` };
  if (values.some(value => !/^https?:\/\//i.test(value))) return { error: `${label} must contain only http or https URLs.` };
  return { values };
}

async function handleAdminCreateFounding50Application(request, env, actingUser) {
  const data = await readJson(request);
  const username = clean(data.accountUsername || data.username);
  if (!username) return json({ error: "An existing TPI account username is required." }, 400);
  const member = await getUserByUsername(env, username);
  if (!member || !member.active) return json({ error: "An active existing TPI account is required." }, 400);
  const contactEmail = clean(data.contactEmail).slice(0, 320).toLowerCase();
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return json({ error: "Contact email is invalid." }, 400);
  const websiteUrl = clean(data.websiteUrl).slice(0, 500);
  if (websiteUrl && !/^https?:\/\//i.test(websiteUrl)) return json({ error: "Website URL must start with http:// or https://." }, 400);
  const social = normalizeApplicationUrlList(data.socialChannels, "Social channels");
  const video = normalizeApplicationUrlList(data.videoChannels, "Video channels");
  if (social.error || video.error) return json({ error: social.error || video.error }, 400);
  const description = clean(data.creatorDescription || data.description).slice(0, 4000);
  const administrativeNotes = clean(data.administrativeNotes || data.notes).slice(0, 2000);
  try {
    const existing = await env.TPI_DB.prepare(`
      SELECT id, status FROM founding50_applications
      WHERE applicant_id = ? AND status IN ('pending', 'approved')
      ORDER BY created_at DESC LIMIT 1
    `).bind(member.id).first();
    if (existing) return json({ error: "This account already has a pending or approved Founding 50 application.", applicationId: existing.id }, 409);
    const id = crypto.randomUUID();
    await env.TPI_DB.prepare(`
      INSERT INTO founding50_applications
        (id, applicant_id, status, administrative_notes, contact_email, website_url, social_channels, video_channels, creator_description)
      VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?)
    `).bind(id, member.id, administrativeNotes, contactEmail, websiteUrl, JSON.stringify(social.values), JSON.stringify(video.values), description).run();
    await writeAdminAuditLog(env, actingUser, "founding50.application_created", "founding50_application", id, { applicantUsername: member.username, status: "pending" });
    return json({ application: { id, applicantId: member.id, username: member.username, status: "pending", readiness: "under_review" } }, 201);
  } catch (error) {
    return json({ error: "Creator application storage is not available in this development database." }, 503);
  }
}

async function handleAdminFounding50ApplicationStatus(path, request, env, actingUser) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/founding-50\/applications\/([^/]+)\/status$/)?.[1] || ""));
  const data = await readJson(request);
  const status = clean(data.status).toLowerCase();
  if (!id || !["approved", "rejected", "pending"].includes(status)) return json({ error: "A valid application and status are required." }, 400);
  try {
    const application = await env.TPI_DB.prepare("SELECT id, applicant_id, status FROM founding50_applications WHERE id = ?").bind(id).first();
    if (!application) return json({ error: "Founding 50 application was not found." }, 404);
    await env.TPI_DB.prepare("UPDATE founding50_applications SET status = ?, administrative_notes = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .bind(status, clean(data.notes).slice(0, 2000), actingUser.id, id).run();
    await writeAdminAuditLog(env, actingUser, `founding50.application_${status}`, "founding50_application", id, { previousStatus: application.status });
    return json({ application: { id, status } });
  } catch (error) {
    return json({ error: "Founding 50 application storage is not available." }, 503);
  }
}

async function handleAdminCreatorPartnership(request, env) {
  const url = new URL(request.url);
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "25", 10) || 25, 100));
  const search = clean(url.searchParams.get("search")).slice(0, 120);
  const where = search ? "WHERE lower(c.username) LIKE lower(?) OR lower(c.display_name) LIKE lower(?) OR lower(cpm.membership_type) LIKE lower(?) OR lower(cpm.membership_state) LIKE lower(?)" : "";
  const binds = search ? Array(4).fill(`%${search}%`) : [];
  try {
    const count = await env.TPI_DB.prepare(`
      SELECT COUNT(*) AS total
      FROM creator_partnership_memberships cpm
      JOIN contributors c ON c.id = cpm.contributor_id
      ${where}
    `).bind(...binds).first();
    const { results } = await env.TPI_DB.prepare(`
      SELECT cpm.id, cpm.membership_type AS membershipType, cpm.membership_state AS membershipState,
             cpm.entitlement_code AS entitlementCode, cpm.founding50_slot AS founding50Slot,
             cpm.awarded_at AS awardedAt, cpm.created_at AS createdAt,
             c.username, c.display_name AS displayName, c.role, c.active,
             cse.entitlement_state AS creatorStudioEntitlementState
      FROM creator_partnership_memberships cpm
      JOIN contributors c ON c.id = cpm.contributor_id
      LEFT JOIN creator_studio_entitlements cse ON cse.contributor_id = c.id
      ${where}
      ORDER BY cpm.created_at DESC
      LIMIT ? OFFSET ?
    `).bind(...binds, pageSize, (page - 1) * pageSize).all();
    const total = Number(count?.total || 0);
    return json({ memberships: results || [], search, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  } catch (error) {
    return json({ memberships: [], search, pagination: { page, pageSize, total: 0, totalPages: 0 }, status: "migration_pending" });
  }
}

async function handleAdminCreatorDetail(path, env) {
  const username = clean(decodeURIComponent(path.match(/^\/admin\/creators\/([^/]+)$/)?.[1] || ""));
  if (!username) return json({ error: "Creator username is required." }, 400);
  const creator = await env.TPI_DB.prepare("SELECT id, username, display_name AS displayName, role, active, title, organization, website, created_at AS createdAt FROM contributors WHERE username = ?").bind(username).first();
  if (!creator) return json({ error: "Creator account was not found." }, 404);
  try {
    const [memberships, entitlements, applications, channels, history] = await Promise.all([
      env.TPI_DB.prepare(`SELECT id, membership_type AS membershipType, membership_state AS membershipState, entitlement_code AS entitlementCode, founding50_slot AS founding50Slot, awarded_at AS awardedAt, created_at AS createdAt, updated_at AS updatedAt, notes FROM creator_partnership_memberships WHERE contributor_id = ? ORDER BY created_at DESC`).bind(creator.id).all(),
      env.TPI_DB.prepare(`SELECT id, entitlement_code AS entitlementCode, entitlement_state AS entitlementState, granted_at AS grantedAt, revoked_at AS revokedAt, created_at AS createdAt, updated_at AS updatedAt FROM creator_studio_entitlements WHERE contributor_id = ? ORDER BY created_at DESC`).bind(creator.id).all(),
      env.TPI_DB.prepare(`SELECT id, status, administrative_notes AS administrativeNotes, contact_email AS contactEmail, website_url AS websiteUrl, social_channels AS socialChannels, video_channels AS videoChannels, creator_description AS creatorDescription, created_at AS createdAt, updated_at AS updatedAt, reviewed_at AS reviewedAt, reviewed_by AS reviewedBy FROM founding50_applications WHERE applicant_id = ? ORDER BY created_at DESC`).bind(creator.id).all(),
      env.TPI_DB.prepare(`SELECT ch.id, ch.slug, ch.display_name AS displayName, ch.description, ch.visibility, ch.created_at AS createdAt, ch.updated_at AS updatedAt, COUNT(CASE WHEN tv.status = 'published' THEN 1 END) AS publishedVideoCount FROM tpi_video_channels ch LEFT JOIN tpi_videos tv ON tv.channel_id = ch.id WHERE ch.owner_id = ? GROUP BY ch.id, ch.slug, ch.display_name, ch.description, ch.visibility, ch.created_at, ch.updated_at ORDER BY ch.updated_at DESC`).bind(creator.id).all(),
      env.TPI_DB.prepare(`SELECT id, actor_username AS actorUsername, actor_role AS actorRole, action, target_type AS targetType, target_id AS targetId, metadata_json AS metadata, created_at AS createdAt FROM admin_audit_logs WHERE (target_type = 'member' AND target_id = ?) OR (target_type = 'creator_partnership_membership' AND target_id IN (SELECT id FROM creator_partnership_memberships WHERE contributor_id = ?)) OR (target_type = 'founding50_application' AND target_id IN (SELECT id FROM founding50_applications WHERE applicant_id = ?)) ORDER BY created_at DESC LIMIT 100`).bind(username, creator.id, creator.id).all().catch(() => ({ results: [] }))
    ]);
    const parseList = value => safeJsonParse(value) || [];
    return json({ creator, memberships: memberships.results || [], entitlements: entitlements.results || [], applications: (applications.results || []).map(row => ({ ...row, socialChannels: parseList(row.socialChannels), videoChannels: parseList(row.videoChannels) })), channels: channels.results || [], history: (history.results || []).map(row => ({ ...row, metadata: safeJsonParse(row.metadata) || {} })) }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({ error: "Creator management details are unavailable in this development database." }, 503);
  }
}

async function handleAdminCreatorStudioEntitlements(request, env) {
  const url = new URL(request.url);
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "25", 10) || 25, 100));
  try {
    const count = await env.TPI_DB.prepare(`
      SELECT COUNT(*) AS total FROM (
        SELECT cse.id FROM creator_studio_entitlements cse
        UNION ALL
        SELECT me.id FROM member_entitlements me WHERE me.capability = 'creator' AND me.source_type = 'admin_grant'
      )
    `).first();
    const { results } = await env.TPI_DB.prepare(`
      SELECT * FROM (
        SELECT cse.id, cse.entitlement_code AS entitlementCode, cse.entitlement_state AS entitlementState,
               cse.granted_at AS grantedAt, cse.revoked_at AS revokedAt,
               c.username, c.display_name AS displayName, c.role, c.active,
               'legacy_creator_studio' AS sourceType, 0 AS canManage
        FROM creator_studio_entitlements cse
        JOIN contributors c ON c.id = cse.contributor_id
        UNION ALL
        SELECT me.id, me.capability AS entitlementCode, me.state AS entitlementState,
               me.granted_at AS grantedAt, me.revoked_at AS revokedAt,
               c.username, c.display_name AS displayName, c.role, c.active,
               me.source_type AS sourceType, 1 AS canManage
        FROM member_entitlements me
        JOIN contributors c ON c.id = me.contributor_id
        WHERE me.capability = 'creator' AND me.source_type = 'admin_grant'
      )
      ORDER BY grantedAt DESC
      LIMIT ? OFFSET ?
    `).bind(pageSize, (page - 1) * pageSize).all();
    const total = Number(count?.total || 0);
    return json({ entitlements: results || [], pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  } catch (error) {
    return json({ entitlements: [], pagination: { page, pageSize, total: 0, totalPages: 0 }, status: "migration_pending" });
  }
}

async function handleAdminGrantCreatorStudioAccess(request, env, actingUser) {
  const data = await readJson(request);
  const member = await findExistingMember(env, data.username);
  if (!member) return json({ error: "An active existing TPI account is required." }, 400, { "Cache-Control": "no-store" });
  if (await hasCreatorStudioAccess(env, member)) {
    return json({ error: "This account already has Creator Studio access through an authoritative role, membership, or entitlement source. No duplicate grant was created." }, 409, { "Cache-Control": "no-store" });
  }
  try {
    const result = await grantCapability(env, {
      member,
      capability: CAPABILITY.CREATOR,
      actor: actingUser,
      notes: clean(data.notes).slice(0, 2000),
    });
    return json({ ...result, username: member.username, access: true }, 201, { "Cache-Control": "no-store" });
  } catch (error) {
    return membershipErrorResponse(error);
  }
}

async function handleAdminRevokeCreatorStudioAccess(path, request, env, actingUser) {
  const entitlementId = clean(decodeURIComponent(path.match(/^\/admin\/creator-studio\/access\/([^/]+)\/revoke$/)?.[1] || ""));
  if (!entitlementId) return json({ error: "A direct Creator Studio grant id is required." }, 400, { "Cache-Control": "no-store" });
  const entitlement = await env.TPI_DB.prepare(`
    SELECT id, contributor_id AS contributorId, capability, source_type AS sourceType, state
    FROM member_entitlements WHERE id = ?
  `).bind(entitlementId).first();
  if (!entitlement || entitlement.capability !== CAPABILITY.CREATOR || entitlement.sourceType !== "admin_grant") {
    return json({ error: "Only a direct administrative Creator Studio grant can be revoked here. Membership and existing approved sources are protected." }, 409, { "Cache-Control": "no-store" });
  }
  try {
    const result = await revokeCapability(env, {
      entitlementId,
      actor: actingUser,
      notes: clean((await readJson(request)).notes).slice(0, 2000),
    });
    return json({ ...result, access: true }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return membershipErrorResponse(error);
  }
}

async function handleAdminAllocateFounding50(request, env, actingUser) {
  const activationApproved = env.TPI_ENV === "development"
    ? String(env.FOUNDING50_DEVELOPMENT_ACTIVATION || "").toLowerCase() === "approved"
    : String(env.FOUNDING50_PRODUCTION_ACTIVATION || "").toLowerCase() === "approved";
  if (!activationApproved) {
    return json({ error: "Founding 50 activation is owner-gated. No membership or Creator Studio entitlement was changed." }, 423);
  }
  const data = await readJson(request);
  const username = clean(data.username);
  const applicationId = clean(data.applicationId);
  const application = applicationId
    ? await env.TPI_DB.prepare("SELECT id, applicant_id, status FROM founding50_applications WHERE id = ?").bind(applicationId).first()
    : null;
  if (applicationId && (!application || application.status !== "approved")) return json({ error: "An approved Founding 50 application is required before activation." }, 409);
  const member = application
    ? await env.TPI_DB.prepare("SELECT * FROM contributors WHERE id = ? AND active = 1").bind(application.applicant_id).first()
    : await getUserByUsername(env, username);
  if (!member || !member.active) return json({ error: "An active existing account is required." }, 400);
  try {
    const existing = await env.TPI_DB.prepare("SELECT id FROM creator_partnership_memberships WHERE contributor_id = ? AND membership_type = 'founding50'").bind(member.id).first();
    if (existing) return json({ error: "This account already has a Creator Partnership membership." }, 409);
    const slots = await env.TPI_DB.prepare("SELECT slot_number AS slot FROM founding50_allocations ORDER BY slot_number").all();
    const used = new Set((slots.results || []).map(row => Number(row.slot)));
    const slot = Array.from({ length: 50 }, (_, index) => index + 1).find(value => !used.has(value));
    if (!slot) return json({ error: "All 50 Founding 50 memberships have already been allocated." }, 409);
    const membershipId = crypto.randomUUID();
    const entitlementId = crypto.randomUUID();
    const historyId = crypto.randomUUID();
    await env.TPI_DB.batch([
      env.TPI_DB.prepare(`INSERT INTO creator_partnership_memberships (id, contributor_id, membership_type, membership_state, entitlement_code, founding50_slot, awarded_at, awarded_by, notes, application_id) VALUES (?, ?, 'founding50', 'active', 'creator_studio_lifetime', ?, CURRENT_TIMESTAMP, ?, ?, ?)`)
        .bind(membershipId, member.id, slot, actingUser.id, clean(data.notes).slice(0, 2000), application?.id || null),
      env.TPI_DB.prepare("INSERT INTO founding50_allocations (slot_number, membership_id, contributor_id, allocated_by) VALUES (?, ?, ?, ?)").bind(slot, membershipId, member.id, actingUser.id),
      env.TPI_DB.prepare("INSERT INTO creator_studio_entitlements (id, contributor_id, source_membership_id, entitlement_code, entitlement_state, granted_by) VALUES (?, ?, ?, 'creator_studio_lifetime', 'active', ?)").bind(entitlementId, member.id, membershipId, actingUser.id),
      env.TPI_DB.prepare("INSERT INTO creator_partnership_membership_history (id, membership_id, contributor_id, from_state, to_state, action, actor_id) VALUES (?, ?, ?, NULL, 'active', 'founding50_awarded', ?)").bind(historyId, membershipId, member.id, actingUser.id)
    ]);
    await writeAdminAuditLog(env, actingUser, "founding50.membership_awarded", "member", member.username, { slot, membershipId, entitlementId, applicationId: application?.id || null });
    return json({ membership: { id: membershipId, username: member.username, slot, membershipState: "active", entitlementState: "active" } }, 201);
  } catch (error) {
    if (String(error?.message || "").toLowerCase().includes("unique") || String(error?.message || "").toLowerCase().includes("constraint")) {
      return json({ error: "The account or Founding 50 slot was allocated concurrently. No duplicate award was created." }, 409);
    }
    return json({ error: "Founding 50 allocation could not be completed." }, 500);
  }
}

async function handleAdminFounding50MembershipStatus(path, request, env, actingUser) {
  const activationApproved = env.TPI_ENV === "development"
    ? String(env.FOUNDING50_DEVELOPMENT_ACTIVATION || "").toLowerCase() === "approved"
    : String(env.FOUNDING50_PRODUCTION_ACTIVATION || "").toLowerCase() === "approved";
  if (!activationApproved) {
    return json({ error: "Founding 50 status changes are owner-gated. No membership or entitlement was changed." }, 423);
  }
  const membershipId = clean(decodeURIComponent(path.match(/^\/admin\/founding-50\/memberships\/([^/]+)\/status$/)?.[1] || ""));
  const data = await readJson(request);
  const nextState = clean(data.status).toLowerCase();
  if (!membershipId || !["active", "suspended", "revoked"].includes(nextState)) {
    return json({ error: "A valid Founding 50 membership and status are required." }, 400);
  }
  try {
    const membership = await env.TPI_DB.prepare(`
      SELECT cpm.id, cpm.contributor_id AS contributorId, cpm.membership_type AS membershipType,
             cpm.membership_state AS membershipState, cpm.founding50_slot AS founding50Slot,
             c.username, c.active AS accountActive, cse.id AS entitlementId,
             cse.entitlement_state AS entitlementState
      FROM creator_partnership_memberships cpm
      JOIN contributors c ON c.id = cpm.contributor_id
      LEFT JOIN creator_studio_entitlements cse ON cse.source_membership_id = cpm.id
      WHERE cpm.id = ?
    `).bind(membershipId).first();
    if (!membership || membership.membershipType !== "founding50") return json({ error: "Founding 50 membership was not found." }, 404);
    if (membership.membershipState === nextState) return json({ error: `Membership is already ${nextState}.` }, 409);
    if (nextState === "active" && !membership.accountActive) return json({ error: "An inactive account cannot be reactivated." }, 409);
    const action = `founding50.membership_${nextState}`;
    const historyId = crypto.randomUUID();
    const entitlementState = nextState === "active" ? "active" : nextState;
    await env.TPI_DB.batch([
      env.TPI_DB.prepare(`
        UPDATE creator_partnership_memberships
        SET membership_state = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).bind(nextState, membershipId),
      env.TPI_DB.prepare(`
        UPDATE creator_studio_entitlements
        SET entitlement_state = ?, revoked_at = ?, updated_at = CURRENT_TIMESTAMP
        WHERE source_membership_id = ?
      `).bind(entitlementState, nextState === "active" ? null : new Date().toISOString(), membershipId),
      env.TPI_DB.prepare(`
        INSERT INTO creator_partnership_membership_history
          (id, membership_id, contributor_id, from_state, to_state, action, notes, actor_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(historyId, membershipId, membership.contributorId, membership.membershipState, nextState, action, clean(data.notes).slice(0, 2000), actingUser.id)
    ]);
    await writeAdminAuditLog(env, actingUser, action, "creator_partnership_membership", membershipId, {
      username: membership.username,
      fromState: membership.membershipState,
      toState: nextState,
      founding50Slot: membership.founding50Slot,
      slotPolicy: "allocated_slots_are_not_recycled"
    });
    return json({ membership: {
      id: membershipId,
      username: membership.username,
      founding50Slot: membership.founding50Slot,
      membershipState: nextState,
      entitlementState
    }, slotConsumed: true, slotPolicy: "allocated_slots_are_not_recycled" });
  } catch (error) {
    return json({ error: "Founding 50 membership status could not be updated." }, 500);
  }
}

// ---------------------------------------------------------------------------
// TPI-CREATOR-INCENTIVE-001 — Founding Membership registry, cumulative
// capability ledger, and Creator Incentive eligibility.
//
// Every capability decision below is derived from server-side records. No
// request field can name a membership number, a capability outcome, or another
// account's identity; identity always comes from the session or from an
// owner-authorized lookup of an existing registered account.
// ---------------------------------------------------------------------------

function membershipErrorResponse(error) {
  if (error instanceof MembershipError) {
    const detail = error.detail && Object.keys(error.detail).length ? { detail: error.detail } : {};
    return json({ error: error.message, code: error.code, ...detail }, error.status, { "Cache-Control": "no-store" });
  }
  return json({ error: "The membership operation failed. Nothing was changed." }, 500, { "Cache-Control": "no-store" });
}

async function findExistingMember(env, username) {
  const member = await getUserByUsername(env, normalizeAdminMemberUsername(username));
  if (!member || !member.active) return null;
  return member;
}

function normalizeAdminMemberUsername(value) {
  return clean(value).replace(/^@+/, "");
}

function maskAdminMemberEmail(value) {
  const email = clean(value);
  const at = email.indexOf("@");
  if (at <= 0 || at === email.length - 1) return "";
  const local = email.slice(0, at);
  return `${local.slice(0, 1)}${local.length > 1 ? "***" : ""}@${email.slice(at + 1)}`;
}

async function handleAdminFoundingMembershipMembers(request, env) {
  const url = new URL(request.url);
  const search = normalizeAdminMemberUsername(url.searchParams.get("search")).slice(0, 120);
  if (search.length < 2) return json({ members: [] }, 200, { "Cache-Control": "no-store" });
  const like = `%${search}%`;
  const exact = search.toLowerCase();
  const { results } = await env.TPI_DB.prepare(`
    SELECT id, username, display_name AS displayName, correspondence, role
    FROM contributors
    WHERE active = 1
      AND (lower(username) LIKE lower(?) OR lower(display_name) LIKE lower(?) OR lower(correspondence) LIKE lower(?))
    ORDER BY CASE WHEN lower(username) = ? THEN 0 WHEN lower(display_name) = ? THEN 1 ELSE 2 END, lower(username)
    LIMIT 25
  `).bind(like, like, like, exact, exact).all();
  return json({ members: (results || []).map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.displayName || row.username,
    role: row.role || "member",
    maskedEmail: maskAdminMemberEmail(row.correspondence),
  })) }, 200, { "Cache-Control": "no-store" });
}

// TPI-GOVERNANCE-004: Gold/Silver/Bronze distinctions are a separate,
// owner/admin-assigned presentation layer. They never write role or entitlement data.
async function handleAdminLeadershipDistinctions(request, env) {
  const url = new URL(request.url);
  const search = clean(url.searchParams.get("search")).slice(0, 120);
  const like = `%${search}%`;
  try {
    const { results } = await env.TPI_DB.prepare(`
      SELECT d.id, d.subject_type AS subjectType, d.subject_id AS subjectId,
             d.distinction_code AS code, d.label, d.description, d.asset_path AS assetPath,
             d.color, d.status, d.issued_at AS issuedAt, d.issued_by AS issuedBy,
             d.role_code AS roleCode,
             c.username, c.display_name AS displayName, p.slug, p.display_name AS profileName
      FROM leadership_distinctions d
      LEFT JOIN contributors c ON d.subject_type = 'member' AND c.id = d.subject_id
      LEFT JOIN leadership_profiles p ON d.subject_type = 'leadership_profile' AND p.id = d.subject_id
      WHERE d.status = 'active'
        AND (? = '' OR lower(COALESCE(c.username, p.slug, '')) LIKE lower(?) OR lower(COALESCE(c.display_name, p.display_name, '')) LIKE lower(?))
      ORDER BY CASE d.distinction_code WHEN 'gold' THEN 0 WHEN 'silver' THEN 1 ELSE 2 END, d.issued_at ASC
    `).bind(search, like, like).all();
    return json({
      catalog: Object.values(DISTINCTION_CATALOG).map(item => ({ code: item.code, label: item.label, color: item.color, assetPath: item.assetPath })),
      roles: Object.values(LEADERSHIP_ROLE_CATALOG).map(item => ({ ...item, medallion: DISTINCTION_CATALOG[item.medallionCode] })),
      distinctions: results || [],
      profiles: await listLeadershipProfiles(env),
    }, 200, { "Cache-Control": "no-store" });
  } catch {
    return json({ catalog: Object.values(DISTINCTION_CATALOG), roles: Object.values(LEADERSHIP_ROLE_CATALOG), distinctions: [], profiles: [], schemaPending: true }, 200, { "Cache-Control": "no-store" });
  }
}

async function handleAdminAssignLeadershipDistinction(request, env, actingUser) {
  const data = await readJson(request);
  const username = normalizeAdminMemberUsername(data.username);
  const role = leadershipRolePayload(data.roleCode);
  const distinction = role ? distinctionPayload(role.medallion.code, data.description) : null;
  if (!username) return json({ error: "An existing member username is required." }, 400, { "Cache-Control": "no-store" });
  if (!role || !distinction) return json({ error: "Choose an approved leadership role. Its medallion is assigned automatically by rank." }, 400, { "Cache-Control": "no-store" });
  const member = await findExistingMember(env, username);
  if (!member) return json({ error: "An active existing TPI account is required." }, 404, { "Cache-Control": "no-store" });
  try {
    const existing = await env.TPI_DB.prepare(`
      SELECT id FROM leadership_distinctions
      WHERE subject_type = 'member' AND subject_id = ? AND distinction_code = ? AND status = 'active'
      LIMIT 1
    `).bind(member.id, distinction.code).first();
    if (existing) return json({ error: "That member already has this active distinction.", code: "duplicate_distinction" }, 409, { "Cache-Control": "no-store" });
    const id = crypto.randomUUID();
    await env.TPI_DB.prepare(`
      INSERT INTO leadership_distinctions
        (id, subject_type, subject_id, distinction_code, label, description, asset_path, color, issued_by, notes, role_code)
      VALUES (?, 'member', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id, member.id, distinction.code, distinction.label, distinction.description,
      distinction.assetPath, distinction.color, actingUser.id, clean(data.notes).slice(0, 2000), role.code
    ).run();
    await writeAdminAuditLog(env, actingUser, "leadership.distinction_assigned", "member", member.username, {
      distinction: distinction.code,
      label: distinction.label,
    });
    return json({
      distinction: { id, ...distinction, status: "active", issuedAt: new Date().toISOString() },
      account: { username: member.username, displayName: member.display_name },
    }, 201, { "Cache-Control": "no-store" });
  } catch {
    return json({ error: "The leadership distinction could not be assigned. No permission or account record was changed." }, 500, { "Cache-Control": "no-store" });
  }
}

async function handleAdminRevokeLeadershipDistinction(path, env, actingUser) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/leadership\/distinctions\/([^/]+)\/revoke$/)?.[1] || ""));
  if (!id) return json({ error: "A distinction id is required." }, 400, { "Cache-Control": "no-store" });
  const current = await env.TPI_DB.prepare(`
    SELECT id, subject_type AS subjectType, subject_id AS subjectId, distinction_code AS code, status
    FROM leadership_distinctions WHERE id = ? LIMIT 1
  `).bind(id).first();
  if (!current) return json({ error: "The distinction was not found." }, 404, { "Cache-Control": "no-store" });
  if (current.status !== "active") return json({ error: "The distinction is already inactive." }, 409, { "Cache-Control": "no-store" });
  await env.TPI_DB.prepare("UPDATE leadership_distinctions SET status = 'revoked', revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'active'").bind(id).run();
  await writeAdminAuditLog(env, actingUser, "leadership.distinction_revoked", current.subjectType, current.subjectId, { distinction: current.code });
  return json({ ok: true, id, status: "revoked" }, 200, { "Cache-Control": "no-store" });
}

// TPI-GOVERNANCE-005: Board appointments are an audited governance record,
// separate from Founding Memberships, medallions, and account permissions.
async function handleAdminBoardMembers(request, env) {
  const search = clean(new URL(request.url).searchParams.get("search") || "").slice(0, 120);
  return json({
    badge: BOARD_MEMBER_BADGE,
    roles: Object.values(BOARD_ROLE_CATALOG),
    domains: Object.entries(BOARD_DOMAIN_CATALOG).map(([code, label]) => ({ code, label })),
    boardMembers: await listBoardMembers(env, search),
  }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminAssignBoardMember(request, env, actingUser) {
  const data = await readJson(request);
  const username = normalizeAdminMemberUsername(data.username);
  if (!username) return json({ error: "An existing member username is required." }, 400, { "Cache-Control": "no-store" });
  const member = await findExistingMember(env, username);
  if (!member) return json({ error: "An active existing TPI account is required." }, 404, { "Cache-Control": "no-store" });
  const boardRole = boardRolePayload(data.roleCode, data.domainCode);
  if (!boardRole) return json({ error: "Choose an approved Board role and, where required, its paranormal domain." }, 400, { "Cache-Control": "no-store" });
  const positionTitle = boardRole.positionTitle;
  try {
    const existing = await env.TPI_DB.prepare(`
      SELECT id FROM board_members
      WHERE contributor_id = ? AND status = 'active'
      LIMIT 1
    `).bind(member.id).first();
    if (existing) return json({ error: "That member already has an active Board Member appointment.", code: "duplicate_board_member" }, 409, { "Cache-Control": "no-store" });
    const id = crypto.randomUUID();
    await env.TPI_DB.prepare(`
      INSERT INTO board_members
        (id, contributor_id, position_title, badge_path, badge_path_2x, appointed_by, notes, role_code, domain_code, medallion_code)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id, member.id, positionTitle, BOARD_MEMBER_BADGE.assetPath,
      BOARD_MEMBER_BADGE.assetPath2x, actingUser.id, clean(data.notes).slice(0, 2000),
      boardRole.code, boardRole.domainCode, boardRole.medallion.code
    ).run();
    await writeAdminAuditLog(env, actingUser, "board.member_appointed", "member", member.username, {
      positionTitle,
      badge: BOARD_MEMBER_BADGE.label,
    });
    return json({
      boardMember: {
        id,
        contributorId: member.id,
        username: member.username,
        displayName: member.display_name,
        positionTitle,
        label: BOARD_MEMBER_BADGE.label,
        badgePath: BOARD_MEMBER_BADGE.assetPath,
        badgePath2x: BOARD_MEMBER_BADGE.assetPath2x,
        badgeAlt: BOARD_MEMBER_BADGE.alt,
        roleCode: boardRole.code,
        domainCode: boardRole.domainCode,
        domainLabel: boardRole.domainLabel,
        medallion: boardRole.medallion,
        status: "active",
        appointedAt: new Date().toISOString(),
      },
    }, 201, { "Cache-Control": "no-store" });
  } catch {
    return json({ error: "The Board Member appointment could not be saved. No permission or account record was changed." }, 500, { "Cache-Control": "no-store" });
  }
}

async function handleAdminRevokeBoardMember(path, env, actingUser) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/board-members\/([^/]+)\/revoke$/)?.[1] || ""));
  if (!id) return json({ error: "A Board Member appointment id is required." }, 400, { "Cache-Control": "no-store" });
  const current = await env.TPI_DB.prepare(`
    SELECT id, contributor_id AS contributorId, position_title AS positionTitle, status
    FROM board_members WHERE id = ? LIMIT 1
  `).bind(id).first();
  if (!current) return json({ error: "The Board Member appointment was not found." }, 404, { "Cache-Control": "no-store" });
  if (current.status !== "active") return json({ error: "The Board Member appointment is already inactive." }, 409, { "Cache-Control": "no-store" });
  await env.TPI_DB.prepare("UPDATE board_members SET status = 'revoked', revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'active'").bind(id).run();
  await writeAdminAuditLog(env, actingUser, "board.member_revoked", "member", current.contributorId, { positionTitle: current.positionTitle });
  return json({ ok: true, id, status: "revoked" }, 200, { "Cache-Control": "no-store" });
}

async function participationStateFor(env, contributorId) {
  try {
    const row = await env.TPI_DB.prepare(`
      SELECT state, enrolled_at AS enrolledAt, updated_at AS updatedAt
      FROM creator_incentive_participation WHERE contributor_id = ?
    `).bind(contributorId).first();
    return row || null;
  } catch {
    return null;
  }
}

function activeBadge(resolved) {
  return primaryBadge((resolved.memberships || []).filter((row) => row.state === "active").map((row) => row.classCode));
}

async function handleAdminFoundingMemberships(request, env) {
  const url = new URL(request.url);
  const requestedClass = clean(url.searchParams.get("class")).toUpperCase();
  const classCode = MEMBERSHIP_CLASSES.some((entry) => entry.classCode === requestedClass) ? requestedClass : null;
  const summary = await foundingClassSummary(env);
  const registry = await listFoundingRegistry(env, {
    classCode,
    page: url.searchParams.get("page"),
    pageSize: url.searchParams.get("pageSize"),
  });
  return json({
    program: "Founding Memberships",
    // Server-decided development marker. Production never satisfies
    // isLocalEnvironment(), so the review-data notice cannot render there.
    localReviewData: isLocalEnvironment(env),
    classes: summary.classes,
    lifetimeIssuanceTotal: summary.lifetimeIssuanceTotal,
    lifetimeCapacityTotal: summary.lifetimeCapacityTotal,
    numbering: summary.numbering,
    schemaPending: summary.schemaPending,
    ...registry,
    assignmentPolicy: {
      authority: "owner-only server-side authorization",
      accountSource: "existing active registered account",
      duplicateBehavior: "refused with 409; the existing permanent number is reported and no new number is issued",
      numbering: "permanent, non-recycled, 50 per class lifetime",
      transitions: "additional memberships accumulate; historical issuance is never erased",
    },
    creatorIncentive: {
      policyStatus: CREATOR_INCENTIVE_POLICY_STATUS,
      payoutsEnabled: CREATOR_INCENTIVE_PAYOUTS_ENABLED,
      note: "Eligibility follows the Creator capability. Amounts, thresholds, percentages, schedules and payouts are not defined by any authoritative directive and are not implemented here.",
      participation: await listIncentiveParticipation(env, 200),
    },
  }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminAssignFoundingMembership(request, env, actingUser) {
  const data = await readJson(request);
  const classCode = clean(data.classCode || data.class).toUpperCase();
  const accountId = clean(data.accountId);
  const member = accountId
    ? await env.TPI_DB.prepare("SELECT * FROM contributors WHERE id = ? AND active = 1 LIMIT 1").bind(accountId).first()
    : await findExistingMember(env, data.username || data.accountUsername);
  if (!member) {
    return json({ error: "An active existing TPI account is required. Founding Memberships are never issued to placeholder or self-declared accounts." }, 400, { "Cache-Control": "no-store" });
  }
  try {
    const result = await assignFoundingMembership(env, {
      member,
      classCode,
      actor: actingUser,
      notes: clean(data.notes).slice(0, 2000),
    });
    const resolved = await resolveMemberEntitlements(env, member);
    const description = describeCapabilities(resolved.capabilities);
    return json({
      ...result,
      account: { username: member.username, displayName: member.display_name, role: member.role },
      capabilities: description.capabilities,
      creator: description.creator,
      contributor: description.contributor,
      badge: activeBadge(resolved),
    }, 201, { "Cache-Control": "no-store" });
  } catch (error) {
    return membershipErrorResponse(error);
  }
}

async function handleAdminFoundingMembershipStatus(path, request, env, actingUser) {
  const membershipId = clean(decodeURIComponent(path.match(/^\/admin\/founding-memberships\/([^/]+)\/status$/)?.[1] || ""));
  const data = await readJson(request);
  try {
    const result = await setFoundingMembershipState(env, {
      membershipId,
      state: clean(data.state || data.status).toLowerCase(),
      actor: actingUser,
      notes: clean(data.notes).slice(0, 2000),
    });
    return json(result, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return membershipErrorResponse(error);
  }
}

async function handleAdminFoundingMembershipHistory(path, env) {
  const membershipId = clean(decodeURIComponent(path.match(/^\/admin\/founding-memberships\/([^/]+)\/history$/)?.[1] || ""));
  if (!membershipId) return json({ error: "A Founding Membership id is required." }, 400);
  return json({ membershipId, history: await listMembershipHistory(env, membershipId, 100) }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminMemberEntitlements(path, env) {
  const username = clean(decodeURIComponent(path.match(/^\/admin\/members\/([^/]+)\/entitlements$/)?.[1] || ""));
  const member = await getUserByUsername(env, username);
  if (!member) return json({ error: "Account was not found." }, 404);
  const resolved = await resolveMemberEntitlements(env, member);
  const description = describeCapabilities(resolved.capabilities);
  const participation = await participationStateFor(env, member.id);
  return json({
    account: {
      id: member.id,
      username: member.username,
      displayName: member.display_name,
      role: member.role,
      active: Boolean(member.active),
    },
    capabilities: description.capabilities,
    creator: description.creator,
    contributor: description.contributor,
    memberships: resolved.memberships,
    sources: resolved.sources,
    badge: activeBadge(resolved),
    entitled: description.entitled,
    available: description.available,
    creatorIncentive: incentiveEligibility({
      capabilities: resolved.capabilities,
      accountActive: Boolean(member.active),
      participationState: participation?.state || "not_enrolled",
    }),
    schemaPending: resolved.schemaPending,
  }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminGrantMemberCapability(path, request, env, actingUser) {
  const username = clean(decodeURIComponent(path.match(/^\/admin\/members\/([^/]+)\/entitlements$/)?.[1] || ""));
  const data = await readJson(request);
  const member = await findExistingMember(env, username);
  if (!member) return json({ error: "An active existing TPI account is required." }, 400, { "Cache-Control": "no-store" });
  const capability = clean(data.capability).toLowerCase();
  if ([CAPABILITY.EDITORIAL_REVIEW, CAPABILITY.EDITORIAL_PUBLISH].includes(capability) && actingUser?.role !== "owner") {
    return json({ error: "Only the owner can grant Nova editorial authority." }, 403, { "Cache-Control": "no-store" });
  }
  try {
    const result = await grantCapability(env, {
      member,
      capability,
      actor: actingUser,
      notes: clean(data.notes).slice(0, 2000),
    });
    const resolved = await resolveMemberEntitlements(env, member);
    const description = describeCapabilities(resolved.capabilities);
    return json({
      ...result,
      capabilities: description.capabilities,
      creator: description.creator,
      contributor: description.contributor,
      memberships: resolved.memberships,
    }, 201, { "Cache-Control": "no-store" });
  } catch (error) {
    return membershipErrorResponse(error);
  }
}

async function handleAdminRevokeMemberCapability(path, request, env, actingUser) {
  const entitlementId = clean(decodeURIComponent(path.match(/^\/admin\/members\/entitlements\/([^/]+)\/revoke$/)?.[1] || ""));
  const data = await readJson(request);
  if (!entitlementId) return json({ error: "An entitlement id is required." }, 400, { "Cache-Control": "no-store" });
  const entitlement = await env.TPI_DB.prepare("SELECT capability FROM member_entitlements WHERE id = ?").bind(entitlementId).first();
  if (entitlement && [CAPABILITY.EDITORIAL_REVIEW, CAPABILITY.EDITORIAL_PUBLISH].includes(entitlement.capability) && actingUser?.role !== "owner") {
    return json({ error: "Only the owner can revoke Nova editorial authority." }, 403, { "Cache-Control": "no-store" });
  }
  try {
    const result = await revokeCapability(env, {
      entitlementId,
      actor: actingUser,
      notes: clean(data.notes).slice(0, 2000),
    });
    return json(result, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return membershipErrorResponse(error);
  }
}

// Accounts that hold the Creator capability through any legitimate source. One
// query keeps the admin view truthful without resolving every account in turn.
async function listCreatorCapableAccounts(env) {
  try {
    const { results } = await env.TPI_DB.prepare(`
      SELECT c.id, c.username, c.display_name AS displayName, c.role, c.active,
             COALESCE(p.state, 'not_enrolled') AS participationState,
             p.enrolled_at AS enrolledAt,
             EXISTS(SELECT 1 FROM founding_memberships fm
                    WHERE fm.contributor_id = c.id AND fm.state = 'active'
                      AND fm.class_code IN ('FC', 'FAA')) AS foundingCreator,
             EXISTS(SELECT 1 FROM member_entitlements me
                    WHERE me.contributor_id = c.id AND me.capability = 'creator' AND me.state = 'active') AS grantedCreator,
             EXISTS(SELECT 1 FROM creator_studio_entitlements cse
                    WHERE cse.contributor_id = c.id AND cse.entitlement_state = 'active'
                      AND cse.entitlement_code = 'creator_studio_lifetime') AS legacyStudioCreator
      FROM contributors c
      LEFT JOIN creator_incentive_participation p ON p.contributor_id = c.id
      WHERE c.role IN ('owner', 'admin', 'creator')
         OR EXISTS(SELECT 1 FROM founding_memberships fm
                   WHERE fm.contributor_id = c.id AND fm.state = 'active'
                     AND fm.class_code IN ('FC', 'FAA'))
         OR EXISTS(SELECT 1 FROM member_entitlements me
                   WHERE me.contributor_id = c.id AND me.capability = 'creator' AND me.state = 'active')
         OR EXISTS(SELECT 1 FROM creator_studio_entitlements cse
                   WHERE cse.contributor_id = c.id AND cse.entitlement_state = 'active'
                     AND cse.entitlement_code = 'creator_studio_lifetime')
      ORDER BY c.active DESC, c.display_name COLLATE NOCASE
      LIMIT 500
    `).all();
    return (results || []).map((row) => ({
      ...row,
      active: Boolean(row.active),
      creatorCapable: true,
      eligible: Boolean(row.active) && !["suspended", "withdrawn"].includes(row.participationState),
    }));
  } catch {
    return [];
  }
}

async function handleAdminCreatorIncentive(request, env) {
  const accounts = await listCreatorCapableAccounts(env);
  return json({
    program: "Creator Incentive",
    policyStatus: CREATOR_INCENTIVE_POLICY_STATUS,
    payoutsEnabled: CREATOR_INCENTIVE_PAYOUTS_ENABLED,
    policyNote: "No authoritative directive defines incentive amounts, payout values, qualification thresholds, point systems, revenue percentages, reward schedules, approval requirements, payout frequency, creator eligibility earnings rules, or accounting rules. Only eligibility and participation tracking are implemented.",
    eligibilityBasis: "creator capability (Founding Creator, Founding All-Access, or a legitimate independent creator source)",
    accounts,
    totals: {
      creatorCapable: accounts.length,
      eligible: accounts.filter((row) => row.eligible).length,
      enrolled: accounts.filter((row) => row.participationState === "enrolled").length,
    },
  }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminSetIncentiveParticipation(request, env, actingUser) {
  const data = await readJson(request);
  const member = await findExistingMember(env, data.username);
  if (!member) return json({ error: "An active existing TPI account is required." }, 400, { "Cache-Control": "no-store" });
  // Server-side capability gate: an administrator cannot enrol a Contributor-only
  // account in Creator Incentives through the API.
  if (!(await memberHasCapability(env, member, CAPABILITY.CREATOR))) {
    return json({ error: "Creator Incentive participation requires the Creator capability. This account does not hold it.", code: "capability_required" }, 403, { "Cache-Control": "no-store" });
  }
  try {
    const result = await setIncentiveParticipation(env, {
      member,
      state: clean(data.state).toLowerCase(),
      actor: actingUser,
      notes: clean(data.notes).slice(0, 2000),
    });
    return json(result, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return membershipErrorResponse(error);
  }
}

async function handleMyEntitlements(env, user) {
  const resolved = await resolveMemberEntitlements(env, user);
  const description = describeCapabilities(resolved.capabilities);
  const participation = await participationStateFor(env, user.id);
  return json({
    capabilities: description.capabilities,
    creator: description.creator,
    contributor: description.contributor,
    memberships: resolved.memberships,
    badge: activeBadge(resolved),
    badges: (resolved.memberships || []).filter((row) => row.state === "active").map((row) => row.badge).filter(Boolean),
    entitled: description.entitled,
    available: description.available,
    creatorIncentive: incentiveEligibility({
      capabilities: resolved.capabilities,
      accountActive: Boolean(user.active),
      participationState: participation?.state || "not_enrolled",
    }),
  }, 200, { "Cache-Control": "no-store" });
}

async function handleMyCreatorIncentive(env, user) {
  const resolved = await resolveMemberEntitlements(env, user);
  const participation = await participationStateFor(env, user.id);
  return json({
    eligibility: incentiveEligibility({
      capabilities: resolved.capabilities,
      accountActive: Boolean(user.active),
      participationState: participation?.state || "not_enrolled",
    }),
    participation,
  }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminAuditLogs(request, env) {
  const url = new URL(request.url);
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || url.searchParams.get("pageSize") || "50", 10), 1), 100);
  const offset = Math.min(Math.max(parseInt(url.searchParams.get("offset") || String((page - 1) * limit), 10), 0), 10000);
  const actor = clean(url.searchParams.get("actor")).slice(0, 120);
  const action = clean(url.searchParams.get("action")).slice(0, 120);
  const target = clean(url.searchParams.get("target")).slice(0, 160);
  const query = clean(url.searchParams.get("q")).slice(0, 160);
  const scope = clean(url.searchParams.get("scope")).toLowerCase();
  const from = clean(url.searchParams.get("from")).slice(0, 30);
  const to = clean(url.searchParams.get("to")).slice(0, 30);
  const filters = [];
  const binds = [];
  if (actor) { filters.push("actor_username LIKE ?"); binds.push(`%${actor}%`); }
  if (action) { filters.push("action LIKE ?"); binds.push(`%${action}%`); }
  if (target) { filters.push("(target_id LIKE ? OR target_type LIKE ?)"); binds.push(`%${target}%`, `%${target}%`); }
  if (query) { filters.push("(actor_username LIKE ? OR action LIKE ? OR target_id LIKE ? OR target_type LIKE ?)"); binds.push(`%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`); }
  if (scope === "moderation") {
    filters.push("(action LIKE '%moder%' OR action LIKE '%comment%' OR action LIKE '%community%' OR action LIKE '%block%' OR action LIKE '%deactivat%' OR action LIKE '%report%')");
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { filters.push("created_at >= ?"); binds.push(`${from}T00:00:00`); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { filters.push("created_at <= ?"); binds.push(`${to}T23:59:59`); }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  try {
    const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM admin_audit_logs ${where}`).bind(...binds).first();
    const { results } = await env.TPI_DB.prepare(`
      SELECT id, actor_username AS actorUsername, actor_role AS actorRole,
             action, target_type AS targetType, target_id AS targetId,
             metadata_json AS metadata, created_at AS createdAt
      FROM admin_audit_logs
      ${where}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `).bind(...binds, limit, offset).all();
    const total = Number(count?.total || 0);
    return json({ logs: (results || []).map(row => ({
      ...row,
      metadata: safeJsonParse(row.metadata) || {}
    })), limit, offset, page, pagination: { page, pageSize: limit, total, totalPages: Math.ceil(total / limit) } }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({ logs: [], limit, offset, status: "migration_pending" }, 200, { "Cache-Control": "no-store" });
  }
}

async function handleAdminReports(request, env) {
  const url = new URL(request.url);
  const requestedStatus = clean(url.searchParams.get("status") || "open").toLowerCase();
  const allowedStatuses = ["open", "pending", "reviewed", "dismissed", "actioned", "all"];
  const status = allowedStatuses.includes(requestedStatus) ? requestedStatus : "open";
  const search = clean(url.searchParams.get("search") || "").slice(0, 120);
  const requestedType = clean(url.searchParams.get("type") || "all").toLowerCase();
  const reportType = ["video", "messenger", "bug", "location", "all"].includes(requestedType) ? requestedType : "all";
  const from = clean(url.searchParams.get("from") || "");
  const to = clean(url.searchParams.get("to") || "");
  const requestedSort = clean(url.searchParams.get("sort") || "created").toLowerCase();
  const sort = requestedSort === "status" ? "status" : "created";
  const direction = clean(url.searchParams.get("direction") || "desc").toLowerCase() === "asc" ? "ASC" : "DESC";
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const offset = (page - 1) * pageSize;
  const filters = [];
  const binds = [];
  if (status !== "all") {
    filters.push(status === "open" ? "status IN ('open', 'pending')" : "status = ?");
    if (status !== "open") binds.push(status);
  }
  if (search) {
    const pattern = `%${search}%`;
    filters.push("(reportType LIKE ? OR contentLabel LIKE ? OR reason LIKE ? OR reporterUsername LIKE ? OR reporterName LIKE ? OR reportedUsername LIKE ? OR reportedName LIKE ?)");
    binds.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern);
  }
  if (reportType !== "all") { filters.push("reportType = ?"); binds.push(reportType); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { filters.push("createdAt >= ?"); binds.push(`${from}T00:00:00`); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { filters.push("createdAt <= ?"); binds.push(`${to}T23:59:59`); }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const queueSource = `
    FROM (
      SELECT vr.id, 'video' AS reportType, 'video' AS contentType,
             vr.video_id AS contentId, tv.title AS contentLabel, vr.reason,
             vr.status, reporter.username AS reporterUsername,
             reporter.display_name AS reporterName, NULL AS reportedUsername,
             NULL AS reportedName, vr.created_at AS createdAt,
             vr.reviewed_at AS reviewedAt, reviewer.username AS reviewedBy,
             'Video report metadata only; report details are not exposed here.' AS evidenceNote,
             NULL AS description
      FROM video_reports vr
      LEFT JOIN tpi_videos tv ON tv.id = vr.video_id
      LEFT JOIN contributors reporter ON reporter.id = vr.contributor_id
      LEFT JOIN contributors reviewer ON reviewer.id = vr.reviewed_by
      UNION ALL
      SELECT mr.id, 'messenger' AS reportType, 'private-conversation' AS contentType,
             NULL AS contentId, NULL AS contentLabel, mr.reason, mr.status,
             reporter.username AS reporterUsername, reporter.display_name AS reporterName,
             reported.username AS reportedUsername, reported.display_name AS reportedName,
             mr.created_at AS createdAt, mr.reviewed_at AS reviewedAt,
             reviewer.username AS reviewedBy,
             'Private conversation evidence is report-scoped and not exposed here.' AS evidenceNote,
             NULL AS description
      FROM messenger_reports mr
      LEFT JOIN contributors reporter ON reporter.id = mr.reporter_id
      LEFT JOIN contributors reported ON reported.id = mr.reported_contributor_id
      LEFT JOIN contributors reviewer ON reviewer.id = mr.reviewed_by
      UNION ALL
      SELECT br.id, 'bug' AS reportType, 'member-bug-report' AS contentType,
             br.page_url AS contentId, br.title AS contentLabel, br.description AS reason,
             br.status, reporter.username AS reporterUsername,
             reporter.display_name AS reporterName, NULL AS reportedUsername,
             NULL AS reportedName, br.created_at AS createdAt,
             br.reviewed_at AS reviewedAt, reviewer.username AS reviewedBy,
             'Member bug-report details are limited to the authenticated submission metadata.' AS evidenceNote,
             br.description AS description
      FROM member_bug_reports br
      LEFT JOIN contributors reporter ON reporter.id = br.reporter_id
      LEFT JOIN contributors reviewer ON reviewer.id = br.reviewed_by
      UNION ALL
      SELECT hls.id, 'location' AS reportType, 'haunted-location-submission' AS contentType,
             hls.id AS contentId, hls.location_name AS contentLabel,
             hls.city || ', ' || hls.state || ' · ' || hls.county || ' County' AS reason,
             hls.status, reporter.username AS reporterUsername,
             reporter.display_name AS reporterName, NULL AS reportedUsername,
             NULL AS reportedName, hls.created_at AS createdAt,
             hls.reviewed_at AS reviewedAt, reviewer.username AS reviewedBy,
             'Member-submitted location research fields are available to authorized reviewers for verification. Nothing is published automatically.' AS evidenceNote,
             hls.description AS description
      FROM haunted_location_submissions hls
      LEFT JOIN contributors reporter ON reporter.id = hls.submitter_id
      LEFT JOIN contributors reviewer ON reviewer.id = hls.reviewed_by
    ) reportQueue`;
  const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total ${queueSource} ${where}`).bind(...binds).first();
  const { results } = await env.TPI_DB.prepare(`
    SELECT id, reportType, contentType, contentId, contentLabel, reason, description, status,
           reporterUsername, reporterName, reportedUsername, reportedName,
           createdAt, reviewedAt, reviewedBy, evidenceNote
    ${queueSource}
    ${where}
    ORDER BY ${sort === "status" ? "status" : "createdAt"} ${direction}
    LIMIT ? OFFSET ?`).bind(...binds, pageSize, offset).all();
  const total = Number(count?.total || 0);
  return json({ reports: results || [], status, search, filters: { type: reportType, from, to, sort, direction: direction.toLowerCase() }, pagination: { page, pageSize, returned: (results || []).length, total, totalPages: Math.ceil(total / pageSize) }, metadataOnly: true }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminReportDetail(path, env) {
  const match = path.match(/^\/admin\/reports\/(video|messenger|bug|location)\/([^/]+)$/);
  const reportType = match?.[1] || "";
  const reportId = clean(decodeURIComponent(match?.[2] || ""));
  if (!reportId) return json({ error: "Report id is required." }, 400);
  try {
    let report;
    if (reportType === "video") {
      report = await env.TPI_DB.prepare(`
        SELECT vr.id, 'video' AS reportType, 'video' AS contentType,
               vr.video_id AS contentId, tv.title AS contentLabel, vr.reason,
               vr.status, reporter.username AS reporterUsername,
               reporter.display_name AS reporterName, vr.created_at AS createdAt,
               vr.reviewed_at AS reviewedAt, reviewer.username AS reviewedBy,
               'Video report details are limited to supported metadata; private media and credentials are excluded.' AS evidenceNote
        FROM video_reports vr
        LEFT JOIN tpi_videos tv ON tv.id = vr.video_id
        LEFT JOIN contributors reporter ON reporter.id = vr.contributor_id
        LEFT JOIN contributors reviewer ON reviewer.id = vr.reviewed_by
        WHERE vr.id = ?
      `).bind(reportId).first();
    } else if (reportType === "messenger") {
      report = await env.TPI_DB.prepare(`
        SELECT mr.id, 'messenger' AS reportType, 'private-conversation' AS contentType,
               NULL AS contentId, NULL AS contentLabel, mr.reason, mr.status,
               reporter.username AS reporterUsername, reporter.display_name AS reporterName,
               reported.username AS reportedUsername, reported.display_name AS reportedName,
               mr.created_at AS createdAt, mr.reviewed_at AS reviewedAt,
               reviewer.username AS reviewedBy,
               'Private conversation evidence is report-scoped and not exposed here.' AS evidenceNote
        FROM messenger_reports mr
        LEFT JOIN contributors reporter ON reporter.id = mr.reporter_id
        LEFT JOIN contributors reported ON reported.id = mr.reported_contributor_id
        LEFT JOIN contributors reviewer ON reviewer.id = mr.reviewed_by
        WHERE mr.id = ?
      `).bind(reportId).first();
    } else if (reportType === "bug") {
      report = await env.TPI_DB.prepare(`
        SELECT br.id, 'bug' AS reportType, 'member-bug-report' AS contentType,
               br.page_url AS contentId, br.title AS contentLabel,
               br.description AS reason, br.status,
               reporter.username AS reporterUsername,
               reporter.display_name AS reporterName,
               NULL AS reportedUsername, NULL AS reportedName,
               br.created_at AS createdAt, br.reviewed_at AS reviewedAt,
               reviewer.username AS reviewedBy,
               'Member bug-report details are limited to the authenticated submission metadata.' AS evidenceNote
        FROM member_bug_reports br
        LEFT JOIN contributors reporter ON reporter.id = br.reporter_id
        LEFT JOIN contributors reviewer ON reviewer.id = br.reviewed_by
        WHERE br.id = ?
      `).bind(reportId).first();
    } else {
      report = await env.TPI_DB.prepare(`
        SELECT hls.id, 'location' AS reportType, 'haunted-location-submission' AS contentType,
               hls.id AS contentId, hls.location_name AS contentLabel,
               hls.city || ', ' || hls.state || ' · ' || hls.county || ' County' AS reason,
               hls.description, hls.historical_context AS historicalContext,
               hls.reported_claims AS reportedClaims,
               hls.investigation_zones AS investigationZones,
               hls.address, hls.coordinates, hls.access_details AS accessDetails,
               hls.source_references AS sourceReferences,
               hls.submitter_notes AS submitterNotes,
               hls.status, reporter.username AS reporterUsername,
               reporter.display_name AS reporterName,
               hls.created_at AS createdAt, hls.reviewed_at AS reviewedAt,
               reviewer.username AS reviewedBy,
               'Member-submitted location research fields are available to authorized reviewers for verification. Nothing is published automatically.' AS evidenceNote
        FROM haunted_location_submissions hls
        LEFT JOIN contributors reporter ON reporter.id = hls.submitter_id
        LEFT JOIN contributors reviewer ON reviewer.id = hls.reviewed_by
        WHERE hls.id = ?
      `).bind(reportId).first();
      if (report) {
        report = {
          ...report,
          description: [
            `Location: ${report.contentLabel}`,
            `City / State: ${report.reason}`,
            `Address: ${report.address}`,
            report.coordinates ? `Coordinates: ${report.coordinates}` : null,
            `Access: ${report.accessDetails}`,
            `Historical context:\n${report.historicalContext}`,
            `Reported activity:\n${report.reportedClaims}`,
            `Investigation zones:\n${report.investigationZones}`,
            `Sources:\n${report.sourceReferences}`,
            report.submitterNotes ? `Submitter notes:\n${report.submitterNotes}` : null,
          ].filter(Boolean).join("\n\n"),
        };
      }
    }
    if (!report) return json({ error: "Report was not found." }, 404);
    const history = await env.TPI_DB.prepare(`
      SELECT id, actor_username AS actorUsername, actor_role AS actorRole,
             action, target_type AS targetType, target_id AS targetId,
             metadata_json AS metadata, created_at AS createdAt
      FROM admin_audit_logs
      WHERE target_type = ? AND target_id = ?
      ORDER BY created_at DESC
      LIMIT 50
    `).bind(`${reportType}_report`, reportId).all().catch(() => ({ results: [] }));
    return json({ report, history: (history.results || []).map(row => ({ ...row, metadata: safeJsonParse(row.metadata) || {} })), privateEvidence: false, metadataOnly: reportType !== "location" }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({ error: "Report details are unavailable." }, 503);
  }
}

async function handleAdminReportStatus(path, request, env, actingUser) {
  const match = path.match(/^\/admin\/reports\/(video|messenger|bug|location)\/([^/]+)\/status$/);
  const reportType = match?.[1] || "";
  const reportId = clean(decodeURIComponent(match?.[2] || ""));
  const data = await readJson(request);
  const status = clean(data.status).toLowerCase();
  const reason = clean(data.reason).slice(0, 500);
  const allowedStatuses = reportType === "messenger"
    ? ["pending", "reviewed", "dismissed", "actioned"]
    : ["open", "reviewed", "dismissed", "actioned"];
  const terminalStatuses = ["reviewed", "dismissed", "actioned"];
  if (!reportId) return json({ error: "Report id is required." }, 400);
  if (!allowedStatuses.includes(status)) return json({ error: "Report status was not recognized." }, 400);
  if (terminalStatuses.includes(status) && reason.length < 3) {
    return json({ error: "A triage note is required when closing or actioning a report." }, 400);
  }
  const table = reportType === "video" ? "video_reports" : reportType === "messenger" ? "messenger_reports" : reportType === "location" ? "haunted_location_submissions" : "member_bug_reports";
  const current = await env.TPI_DB.prepare(`SELECT id, status FROM ${table} WHERE id = ?`).bind(reportId).first();
  if (!current) return json({ error: "Report was not found." }, 404);
  if (status === "open" || status === "pending") {
    await env.TPI_DB.prepare(`UPDATE ${table} SET status = ?, reviewed_at = NULL, reviewed_by = NULL WHERE id = ?`).bind(status, reportId).run();
  } else {
    await env.TPI_DB.prepare(`UPDATE ${table} SET status = ?, reviewed_at = CURRENT_TIMESTAMP, reviewed_by = ? WHERE id = ?`).bind(status, actingUser.id, reportId).run();
  }
  await writeAdminAuditLog(env, actingUser, `report.${status}`, `${reportType}_report`, reportId, { previousStatus: current.status, status, reason: reason || undefined });
  return json({ report: { id: reportId, reportType, status } });
}

async function handleAdminNotifications(request, env, actingUser) {
  const url = new URL(request.url);
  const requestedStatus = clean(url.searchParams.get("status") || "all").toLowerCase();
  const allowedStatuses = ["unread", "read", "all"];
  const status = allowedStatuses.includes(requestedStatus) ? requestedStatus : "all";
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const offset = (page - 1) * pageSize;
  const type = clean(url.searchParams.get("type") || "").slice(0, 80);
  const filters = [];
  const filterBinds = [];
  if (status === "unread") filters.push("mn.read_at IS NULL");
  if (status === "read") filters.push("mn.read_at IS NOT NULL");
  if (type) { filters.push("mn.type = ?"); filterBinds.push(type); }
  const statusWhere = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM member_notifications mn ${statusWhere}`).bind(...filterBinds).first();
  const { results } = await env.TPI_DB.prepare(`
    SELECT mn.id, mn.title, mn.type, mn.read_at AS readAt, mn.created_at AS createdAt,
           CASE WHEN mn.contributor_id = ? THEN 1 ELSE 0 END AS canMutate,
           recipient.username AS recipientUsername, recipient.display_name AS recipientName,
           creator.username AS createdByUsername
    FROM member_notifications mn
    LEFT JOIN contributors recipient ON recipient.id = mn.contributor_id
    LEFT JOIN contributors creator ON creator.id = mn.created_by
    ${statusWhere}
    ORDER BY mn.created_at DESC
    LIMIT ? OFFSET ?
  `).bind(actingUser.id, ...filterBinds, pageSize, offset).all();
  const total = Number(count?.total || 0);
  return json({ notifications: results || [], status, type, metadataOnly: true, privateContentBoundary: "Bodies and action targets are returned only by the owning member notification workflow.", pagination: { page, pageSize, returned: (results || []).length, total, totalPages: Math.ceil(total / pageSize) } }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminNotificationDetail(path, env, actingUser) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/notifications\/([^/]+)$/)?.[1] || ""));
  if (!id) return json({ error: "Notification id is required." }, 400);
  const notification = await env.TPI_DB.prepare(`
    SELECT mn.id, mn.title, mn.type, mn.read_at AS readAt, mn.created_at AS createdAt,
           mn.contributor_id AS recipientId, mn.body, mn.action_href AS actionHref,
           recipient.username AS recipientUsername, recipient.display_name AS recipientName,
           creator.username AS createdByUsername
    FROM member_notifications mn
    LEFT JOIN contributors recipient ON recipient.id = mn.contributor_id
    LEFT JOIN contributors creator ON creator.id = mn.created_by
    WHERE mn.id = ?
  `).bind(id).first();
  if (!notification) return json({ error: "Notification was not found." }, 404);
  const ownsNotification = notification.recipientId === actingUser.id;
  const detail = { ...notification, body: ownsNotification ? notification.body : undefined, actionHref: ownsNotification ? notification.actionHref : undefined, canMutate: ownsNotification };
  delete detail.recipientId;
  return json({ notification: detail, metadataOnly: !ownsNotification, privateContentBoundary: ownsNotification ? "Owner-scoped notification content." : "Private notification content is not exposed to administrative oversight." }, 200, { "Cache-Control": "private, no-store" });
}

async function handleAdminNotificationState(path, env, actingUser) {
  const match = path.match(/^\/admin\/notifications\/([^/]+)\/(read|unread)$/);
  const id = clean(decodeURIComponent(match?.[1] || ""));
  const nextState = match?.[2];
  if (!id || !nextState) return json({ error: "Notification state is required." }, 400);
  const notification = await env.TPI_DB.prepare("SELECT id, contributor_id, read_at FROM member_notifications WHERE id = ?").bind(id).first();
  if (!notification) return json({ error: "Notification was not found." }, 404);
  if (notification.contributor_id !== actingUser.id) return json({ error: "Only the notification recipient can change its read state." }, 403);
  const readAt = nextState === "read" ? "CURRENT_TIMESTAMP" : "NULL";
  await env.TPI_DB.prepare(`UPDATE member_notifications SET read_at = ${readAt} WHERE id = ? AND contributor_id = ?`).bind(id, actingUser.id).run();
  await writeAdminAuditLog(env, actingUser, `notification.${nextState}`, "member_notification", id, { previousReadAt: notification.read_at || null });
  return json({ ok: true, id, read: nextState === "read" });
}

async function handleAdminMarkAllNotificationsRead(env, actingUser) {
  const result = await env.TPI_DB.prepare("UPDATE member_notifications SET read_at = datetime('now') WHERE contributor_id = ? AND read_at IS NULL").bind(actingUser.id).run();
  const updated = Number(result.meta?.changes || 0);
  if (updated) await writeAdminAuditLog(env, actingUser, "notification.read_all", "member_notifications", actingUser.id, { updated });
  return json({ ok: true, updated });
}

async function handleAdminChannels(request, env) {
  const url = new URL(request.url);
  const visibility = clean(url.searchParams.get("visibility") || "all").toLowerCase();
  const search = clean(url.searchParams.get("search") || "").slice(0, 120);
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const offset = (page - 1) * pageSize;
  const filters = [];
  const binds = [];
  if (["public", "private"].includes(visibility)) {
    filters.push("ch.visibility = ?");
    binds.push(visibility);
  }
  if (search) {
    filters.push("(ch.display_name LIKE ? OR ch.slug LIKE ? OR owner.username LIKE ?)");
    const pattern = `%${search}%`;
    binds.push(pattern, pattern, pattern);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const baseFrom = `
    FROM tpi_video_channels ch
    LEFT JOIN contributors owner ON owner.id = ch.owner_id`;
  const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total ${baseFrom} ${where}`).bind(...binds).first();
  const { results } = await env.TPI_DB.prepare(`
    SELECT ch.id, ch.slug, ch.display_name AS displayName, ch.visibility,
           ch.created_at AS createdAt, ch.updated_at AS updatedAt,
           owner.username AS ownerUsername, owner.display_name AS ownerName,
           COUNT(CASE WHEN tv.status = 'published' THEN 1 END) AS publishedVideoCount
    ${baseFrom}
    LEFT JOIN tpi_videos tv ON tv.channel_id = ch.id
    ${where}
    GROUP BY ch.id, ch.slug, ch.display_name, ch.visibility, ch.created_at,
             ch.updated_at, owner.username, owner.display_name
    ORDER BY ch.updated_at DESC
    LIMIT ? OFFSET ?
  `).bind(...binds, pageSize, offset).all();
  const total = Number(count?.total || 0);
  return json({ channels: results || [], visibility: ["public", "private"].includes(visibility) ? visibility : "all", search, metadataOnly: true, pagination: { page, pageSize, returned: (results || []).length, total, totalPages: Math.ceil(total / pageSize) } }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminRoles(request, env) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT role,
           COUNT(*) AS total,
           SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active,
           SUM(CASE WHEN can_post = 1 THEN 1 ELSE 0 END) AS canPost,
           SUM(CASE WHEN can_comment = 1 THEN 1 ELSE 0 END) AS canComment,
           SUM(CASE WHEN can_message = 1 THEN 1 ELSE 0 END) AS canMessage
    FROM contributors
    GROUP BY role
    ORDER BY CASE role
      WHEN 'owner' THEN 1
      WHEN 'admin' THEN 2
      WHEN 'creator' THEN 3
      WHEN 'contributor' THEN 4
      WHEN 'member' THEN 5
      ELSE 6
    END, role
  `).all();
  return json({ roles: results || [], metadataOnly: true, mutationBoundary: "Role and capability changes remain on existing protected Contributor Management workflows." }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminMembershipEntitlements(request, env) {
  const url = new URL(request.url);
  const search = clean(url.searchParams.get("search")).slice(0, 120);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const offset = (page - 1) * pageSize;
  const binds = [];
  const where = [];
  if (search) {
    const pattern = `%${search}%`;
    where.push("(c.username LIKE ? OR c.display_name LIKE ? OR c.title LIKE ? OR c.role LIKE ?)");
    binds.push(pattern, pattern, pattern, pattern);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM contributors c ${whereSql}`).bind(...binds).first();
  const { results } = await env.TPI_DB.prepare(`
    SELECT c.id, c.username, c.display_name AS displayName, c.title,
           c.role, c.active, c.can_post AS canPost, c.can_comment AS canComment,
           c.can_message AS canMessage, c.created_at AS createdAt
    FROM contributors c
    ${whereSql}
    ORDER BY c.active DESC, c.display_name COLLATE NOCASE ASC, c.username COLLATE NOCASE ASC
    LIMIT ? OFFSET ?
  `).bind(...binds, pageSize, offset).all();
  const members = results || [];
  const ids = members.map((member) => member.id);
  const staffByMember = new Map();
  let appointmentSchemaAvailable = true;
  if (ids.length) {
    try {
      const placeholders = ids.map(() => "?").join(",");
      const appointmentRows = await env.TPI_DB.prepare(`
        SELECT id, contributor_id AS contributorId, role_code AS roleCode,
               office_title AS officeTitle, status, reason,
               appointed_at AS appointedAt, changed_at AS changedAt
        FROM staff_role_appointments
        WHERE contributor_id IN (${placeholders}) AND status = 'active'
      `).bind(...ids).all();
      for (const appointment of appointmentRows.results || []) staffByMember.set(appointment.contributorId, appointment);
    } catch {
      appointmentSchemaAvailable = false;
    }
  }
  const moderationByMember = new Map();
  let moderationSchemaAvailable = true;
  if (ids.length) {
    try {
      const placeholders = ids.map(() => "?").join(",");
      const moderationRows = await env.TPI_DB.prepare(`
        SELECT id, member_id AS memberId, action_type AS actionType, scope,
               reason, starts_at AS startsAt, expires_at AS expiresAt, status
        FROM member_moderation_actions
        WHERE member_id IN (${placeholders}) AND status = 'active'
        ORDER BY created_at DESC
      `).bind(...ids).all();
      for (const action of moderationRows.results || []) {
        const current = moderationByMember.get(action.memberId) || [];
        current.push(action);
        moderationByMember.set(action.memberId, current);
      }
    } catch {
      moderationSchemaAvailable = false;
    }
  }
  const records = await Promise.all(members.map(async (member) => {
    const appointment = staffByMember.get(member.id) || null;
    const effectiveRole = member.role === "owner" ? "owner" : appointment?.roleCode || (member.role === "admin" ? "administrator" : "member");
    const resolved = await resolveMemberEntitlements(env, member);
    const capabilities = Array.isArray(resolved.capabilities) ? resolved.capabilities : [];
    const activeRestrictions = moderationByMember.get(member.id) || [];
    const accountRestrictions = [];
    if (!Boolean(member.active)) accountRestrictions.push("account_inactive");
    if (!Boolean(member.canPost)) accountRestrictions.push("posting_disabled");
    if (!Boolean(member.canComment)) accountRestrictions.push("commenting_disabled");
    if (!Boolean(member.canMessage)) accountRestrictions.push("messaging_disabled");
    return {
      id: member.id,
      username: member.username,
      displayName: member.displayName,
      title: member.title || "",
      role: member.role,
      effectiveRole,
      effectiveRoleLabel: (STAFF_ROLE_CATALOG[effectiveRole] || STAFF_ROLE_CATALOG.member).label,
      active: Boolean(member.active),
      createdAt: member.createdAt,
      capabilities: {
        creator: capabilities.includes(CAPABILITY.CREATOR),
        contributor: capabilities.includes(CAPABILITY.CONTRIBUTOR),
        editorialReview: capabilities.includes(CAPABILITY.EDITORIAL_REVIEW),
        editorialPublish: capabilities.includes(CAPABILITY.EDITORIAL_PUBLISH),
        canPost: Boolean(member.canPost),
        canComment: Boolean(member.canComment),
        canMessage: Boolean(member.canMessage),
      },
      creatorStudioAccess: ["owner", "admin"].includes(member.role) || effectiveRole === "executive" || capabilities.includes(CAPABILITY.CREATOR),
      foundingMemberships: resolved.memberships || [],
      entitlementSources: resolved.sources || [],
      entitlementSchemaPending: Boolean(resolved.schemaPending),
      accountRestrictions,
      activeModerationActions: activeRestrictions,
      restricted: accountRestrictions.length > 0 || activeRestrictions.length > 0,
      staffAppointment: appointment,
    };
  }));
  const totals = {
    returned: records.length,
    active: records.filter((member) => member.active).length,
    staff: records.filter((member) => member.effectiveRole !== "member").length,
    creatorCapable: records.filter((member) => member.capabilities.creator).length,
    contributorCapable: records.filter((member) => member.capabilities.contributor).length,
    creatorStudioAccess: records.filter((member) => member.creatorStudioAccess).length,
    restricted: records.filter((member) => member.restricted).length,
  };
  return json({
    members: records,
    totals,
    metadataOnly: true,
    mutationBoundary: "Read-only inspection. Account state, staff appointments, memberships, entitlements, and moderation actions remain on their existing confirmed workflows.",
    schema: { appointmentSchemaAvailable, moderationSchemaAvailable, entitlementSchemaAvailable: !records.some((member) => member.entitlementSchemaPending) },
    search,
    pagination: { page, pageSize, returned: records.length, total: Number(count?.total || 0), totalPages: Math.ceil(Number(count?.total || 0) / pageSize) },
  }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminStaffRoles(request, env, actingUser) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT a.id, a.role_code AS roleCode, a.office_title AS officeTitle,
           a.status, a.reason, a.appointed_at AS appointedAt,
           a.changed_at AS changedAt, a.change_note AS changeNote,
           target.username, target.display_name AS displayName,
           target.role AS accountRole, target.active AS accountActive,
           actor.username AS appointedBy
    FROM staff_role_appointments a
    JOIN contributors target ON target.id = a.contributor_id
    JOIN contributors actor ON actor.id = a.appointed_by
    ORDER BY CASE a.status WHEN 'active' THEN 0 WHEN 'suspended' THEN 1 ELSE 2 END,
             a.appointed_at DESC
    LIMIT 300
  `).all();
  return json({ appointments: results || [], canAssignExecutive: actingUser.role === "owner", metadataOnly: true }, 200, { "Cache-Control": "no-store" });
}

const STAFF_DIRECTORY_AREAS = Object.freeze([
  ["overview", "Command Center", "/admin/overview"],
  ["analytics", "Analytics", "/admin/analytics"],
  ["activity", "Activity and audit logs", "/admin/audit-logs"],
  ["members", "Member Directory", "/admin/members"],
  ["membership-entitlements", "Membership & Entitlements", "/admin/membership-entitlements"],
  ["roles", "Roles and permissions", "/admin/roles"],
  ["staff-directory", "Staff Directory", "/admin/staff-directory"],
  ["restrictions", "Account Restrictions", "/admin/restrictions"],
  ["community", "Community moderation", "/admin/community/posts"],
  ["community-content", "Posts & Comments", "/admin/community/posts"],
  ["reactions", "Reactions", "/admin/community/posts"],
  ["reports", "Reports and moderation", "/admin/reports"],
  ["enforcement", "Enforcement and appeals", "/admin/moderation-actions"],
  ["moderation-history", "Moderation history", "/admin/audit-logs"],
  ["staff", "Staff appointments", "/admin/staff-roles"],
  ["creators", "Creator directory", "/admin/creator-partnership"],
  ["founding", "Founding 50", "/admin/founding-50"],
  ["founding-memberships", "Founding Memberships", "/admin/founding-memberships"],
  ["studio-access", "Creator Studio access", "/admin/creator-studio/entitlements"],
  ["channels", "Creator channels", "/admin/channels"],
  ["leadership", "Leadership distinctions", "/admin/leadership/distinctions"],
  ["board-members", "Board members", "/admin/board-members"],
  ["contributors", "Contributor management", "/admin/contributors"],
  ["editorial", "Editorial review", "/admin/articles"],
  ["teams", "Paranormal Teams", "/admin/teams"],
  ["education", "Education Center", "/admin/articles"],
  ["comments", "Article comments", "/admin/comments"],
  ["videos", "TPI Videos", "/tpi-videos"],
  ["events", "Events", "/admin/events"],
  ["notifications", "Notifications", "/admin/notifications"],
  ["health", "Platform health", "/admin/scraper-runs"],
  ["security", "Security", "/admin/security"],
  ["settings", "System settings", "/admin/settings"],
  ["audit", "Audit logs", "/admin/audit-logs"],
  ["help-desk", "Help Desk", "/internal-help-center"],
]);

function staffDirectoryAreaAllowed(roleCode, route) {
  // These surfaces are read-only or separately capability-gated inside the
  // protected Center. Their server contracts remain the final authority for
  // any mutation or private data access.
  if (route === "/internal-help-center" || route === "/tpi-videos") {
    return hasAdministrationCenterRole(roleCode);
  }
  return mayUseAdminRoute(roleCode, route, "GET");
}

function staffDirectoryRole(roleCode) {
  const catalog = STAFF_ROLE_CATALOG[roleCode] || STAFF_ROLE_CATALOG.member;
  return {
    code: roleCode,
    label: catalog.label,
    rank: catalog.rank,
    capabilities: catalog.capabilities,
    areas: STAFF_DIRECTORY_AREAS.map(([key, label, route]) => ({ key, label, route, allowed: staffDirectoryAreaAllowed(roleCode, route) }))
  };
}

async function handleAdminStaffDirectory(request, env) {
  const url = new URL(request.url);
  const search = clean(url.searchParams.get("search")).slice(0, 120);
  const pattern = `%${search}%`;
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const offset = (page - 1) * pageSize;
  let results = [];
  let history = [];
  let total = 0;
  let appointmentSchemaAvailable = true;
  try {
    const searchClause = search ? "AND (c.username LIKE ? OR c.display_name LIKE ? OR c.title LIKE ? OR a.role_code LIKE ?)" : "";
    const searchBinds = search ? [pattern, pattern, pattern, pattern] : [];
    const count = await env.TPI_DB.prepare(`
      SELECT COUNT(*) AS total
      FROM contributors c
      LEFT JOIN staff_role_appointments a ON a.contributor_id = c.id AND a.status = 'active'
      WHERE (c.role = 'owner' OR c.role = 'admin' OR a.id IS NOT NULL) ${searchClause}
    `).bind(...searchBinds).first();
    const staffRows = await env.TPI_DB.prepare(`
      SELECT c.id, c.username, c.display_name AS displayName, c.title,
             c.role AS accountRole, c.active AS accountActive, c.created_at AS createdAt,
             a.id AS appointmentId, a.role_code AS appointmentRole,
             a.office_title AS officeTitle, a.status AS appointmentStatus,
             a.reason AS appointmentReason, a.appointed_at AS appointedAt,
             a.changed_at AS appointmentChangedAt
      FROM contributors c
      LEFT JOIN staff_role_appointments a ON a.contributor_id = c.id AND a.status = 'active'
      WHERE (c.role = 'owner' OR c.role = 'admin' OR a.id IS NOT NULL) ${searchClause}
      ORDER BY CASE WHEN c.role = 'owner' THEN 0 ELSE 1 END,
               CASE a.role_code WHEN 'executive' THEN 0 WHEN 'full_administrator' THEN 1 WHEN 'administrator' THEN 2 WHEN 'moderator' THEN 3 ELSE 4 END,
               c.display_name COLLATE NOCASE
      LIMIT ? OFFSET ?
    `).bind(...searchBinds, pageSize, offset).all();
    results = staffRows.results || [];
    total = Number(count?.total || 0);
    const historyQuery = search
      ? env.TPI_DB.prepare(`
          SELECT a.id, a.contributor_id AS contributorId, target.username,
                 target.display_name AS displayName, a.role_code AS roleCode,
                 a.office_title AS officeTitle, a.status, a.reason,
                 a.appointed_at AS appointedAt, a.changed_at AS changedAt,
                 a.change_note AS changeNote, actor.username AS changedBy
          FROM staff_role_appointments a
          JOIN contributors target ON target.id = a.contributor_id
          LEFT JOIN contributors actor ON actor.id = COALESCE(a.changed_by, a.appointed_by)
          WHERE target.username LIKE ? OR target.display_name LIKE ? OR a.role_code LIKE ?
          ORDER BY a.appointed_at DESC LIMIT 300
        `).bind(pattern, pattern, pattern)
      : env.TPI_DB.prepare(`
          SELECT a.id, a.contributor_id AS contributorId, target.username,
                 target.display_name AS displayName, a.role_code AS roleCode,
                 a.office_title AS officeTitle, a.status, a.reason,
                 a.appointed_at AS appointedAt, a.changed_at AS changedAt,
                 a.change_note AS changeNote, actor.username AS changedBy
          FROM staff_role_appointments a
          JOIN contributors target ON target.id = a.contributor_id
          LEFT JOIN contributors actor ON actor.id = COALESCE(a.changed_by, a.appointed_by)
          ORDER BY a.appointed_at DESC LIMIT 300
        `);
    history = (await historyQuery.all()).results || [];
  } catch (error) {
    // Production may temporarily lack the additive appointment table. The
    // directory must remain useful for legacy Owner/Admin accounts without
    // turning a missing optional table into a 500 or bypassing the gate.
    appointmentSchemaAvailable = false;
    const searchClause = search ? "AND (username LIKE ? OR display_name LIKE ? OR title LIKE ? OR role LIKE ?)" : "";
    const searchBinds = search ? [pattern, pattern, pattern, pattern] : [];
    const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM contributors WHERE (role = 'owner' OR role = 'admin') ${searchClause}`).bind(...searchBinds).first();
    const staffRows = await env.TPI_DB.prepare(`
      SELECT id, username, display_name AS displayName, title, role AS accountRole,
             active AS accountActive, created_at AS createdAt
      FROM contributors
      WHERE (role = 'owner' OR role = 'admin') ${searchClause}
      ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END, display_name COLLATE NOCASE
      LIMIT ? OFFSET ?
    `).bind(...searchBinds, pageSize, offset).all();
    results = staffRows.results || [];
    total = Number(count?.total || 0);
  }
  const staff = (results || []).map(row => {
    const effectiveRole = row.accountRole === "owner" ? "owner" : row.appointmentRole || (row.accountRole === "admin" ? "administrator" : "member");
    const definition = staffDirectoryRole(effectiveRole);
    return {
      id: row.id,
      username: row.username,
      displayName: row.displayName,
      title: row.title || "",
      accountRole: row.accountRole,
      effectiveRole,
      roleLabel: definition.label,
      rank: definition.rank,
      capabilities: definition.capabilities,
      areas: definition.areas,
      active: row.accountActive !== 0,
      source: row.accountRole === "owner" || (!row.appointmentId && row.accountRole === "admin") ? "existing account role" : "active appointment",
      officeTitle: row.officeTitle || "",
      appointment: row.appointmentId ? {
        id: row.appointmentId,
        status: row.appointmentStatus,
        reason: row.appointmentReason || "",
        appointedAt: row.appointedAt,
        changedAt: row.appointmentChangedAt
      } : null,
      createdAt: row.createdAt
    };
  });
  const roleDefinitions = Object.keys(STAFF_ROLE_CATALOG).map(staffDirectoryRole);
  return json({
    staff,
    history: history || [],
    roleDefinitions,
    metadataOnly: true,
    appointmentSchemaAvailable,
    mutationBoundary: "Read-only capability inspection. Staff appointments, revocations, account state, and member capabilities are not changed here.",
    search,
    pagination: { page, pageSize, returned: staff.length, total, totalPages: Math.ceil(total / pageSize) }
  }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminSetStaffRole(request, env, actingUser) {
  const data = await readJson(request);
  const reason = clean(data.reason).slice(0, 1000);
  if (reason.length < 8) return json({ error: "Add a brief appointment or change reason (at least 8 characters)." }, 400);

  if (data.appointmentId) {
    const appointment = await env.TPI_DB.prepare(`
      SELECT id, contributor_id AS contributorId, role_code AS roleCode, status
      FROM staff_role_appointments WHERE id = ?
    `).bind(clean(data.appointmentId)).first();
    if (!appointment) return json({ error: "Staff appointment was not found." }, 404);
    if (appointment.status !== "active") return json({ error: "Only an active appointment can be changed." }, 409);
    const target = await env.TPI_DB.prepare("SELECT id, username FROM contributors WHERE id = ?").bind(appointment.contributorId).first();
    if (!target || target.id === actingUser.id) return json({ error: "You cannot change your own staff appointment." }, 403);
    if (actingUser.role !== "owner" && ["executive", "full_administrator"].includes(appointment.roleCode)) {
      return json({ error: "Only the Owner can revoke executive or Full Administrator appointments." }, 403);
    }
    await env.TPI_DB.prepare(`
      UPDATE staff_role_appointments
      SET status = 'revoked', changed_by = ?, changed_at = CURRENT_TIMESTAMP, change_note = ?
      WHERE id = ? AND status = 'active'
    `).bind(actingUser.id, reason, appointment.id).run();
    await writeAdminAuditLog(env, actingUser, "staff_role.revoked", "staff_role_appointment", appointment.id, { username: target.username, roleCode: appointment.roleCode, reason });
    return json({ appointment: { id: appointment.id, username: target.username, roleCode: appointment.roleCode, status: "revoked" } });
  }

  const username = clean(data.username).slice(0, 80);
  const roleCode = clean(data.roleCode).toLowerCase();
  const officeTitle = clean(data.officeTitle).slice(0, 80);
  if (!username || !["executive", "full_administrator", "administrator", "moderator"].includes(roleCode)) {
    return json({ error: "Choose a registered member and a supported staff role." }, 400);
  }
  if (["executive", "full_administrator"].includes(roleCode) && actingUser.role !== "owner") {
    return json({ error: "Only the Owner can appoint an Executive or Full Administrator." }, 403);
  }
  if (roleCode === "executive" && !validOfficeTitle(officeTitle)) {
    return json({ error: "Choose CEO, Founder, Director, or Assistant Director." }, 400);
  }
  if (roleCode !== "executive" && officeTitle) return json({ error: "Office titles apply only to executive appointments." }, 400);
  const target = await getUserByUsername(env, username);
  if (!target || !target.active) return json({ error: "Active member was not found." }, 404);
  if (target.id === actingUser.id || target.role === "owner") return json({ error: "Owner accounts cannot receive or change staff appointments." }, 403);
  const current = await activeStaffAppointment(env, target.id);
  if (current) return json({ error: "This member already has an active staff appointment. Revoke it before assigning another role." }, 409);
  const id = crypto.randomUUID();
  await env.TPI_DB.prepare(`
    INSERT INTO staff_role_appointments
      (id, contributor_id, role_code, office_title, reason, appointed_by, changed_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(id, target.id, roleCode, officeTitle, reason, actingUser.id, actingUser.id).run();
  await writeAdminAuditLog(env, actingUser, "staff_role.appointed", "staff_role_appointment", id, { username: target.username, roleCode, officeTitle, reason });
  return json({ appointment: { id, username: target.username, displayName: target.display_name, roleCode, officeTitle, status: "active" } }, 201);
}

async function handleModerationQueue(request, env) {
  const url = new URL(request.url);
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "40", 10) || 40, 100));
  const [posts, comments] = await Promise.all([
    env.TPI_DB.prepare(`
      SELECT cp.id, cp.title, cp.body, cp.status, cp.created_at AS createdAt,
             c.username AS authorUsername, c.display_name AS authorDisplayName,
             cc.title AS categoryTitle
      FROM community_posts cp LEFT JOIN contributors c ON c.id = cp.author_id
      LEFT JOIN community_categories cc ON cc.id = cp.category_id
      WHERE cp.status IN ('visible', 'hidden')
      ORDER BY cp.created_at DESC LIMIT ?
    `).bind(pageSize).all(),
    env.TPI_DB.prepare(`
      SELECT cm.id, cm.post_id AS postId, cm.body, cm.status,
             cm.created_at AS createdAt, c.username AS authorUsername,
             c.display_name AS authorDisplayName, cp.title AS postTitle
      FROM community_comments cm JOIN community_posts cp ON cp.id = cm.post_id
      LEFT JOIN contributors c ON c.id = cm.author_id
      WHERE cm.status IN ('visible', 'hidden')
      ORDER BY cm.created_at DESC LIMIT ?
    `).bind(pageSize).all()
  ]);
  return json({ posts: posts.results || [], comments: comments.results || [], metadataOnly: true }, 200, { "Cache-Control": "no-store" });
}

async function handleModerationStatus(path, request, env, actingUser) {
  const [, kind, rawId] = path.match(/^\/moderation\/(posts|comments)\/([^/]+)\/status$/) || [];
  const id = clean(decodeURIComponent(rawId || ""));
  const data = await readJson(request);
  const status = clean(data.status).toLowerCase();
  const reason = clean(data.reason).slice(0, 1000);
  if (!id || !["hidden", "deleted"].includes(status)) return json({ error: "Moderators may hide or remove content." }, 400);
  if (reason.length < 8) return json({ error: "Add a brief reason (at least 8 characters)." }, 400);
  const table = kind === "posts" ? "community_posts" : "community_comments";
  const item = await env.TPI_DB.prepare(`SELECT id, status FROM ${table} WHERE id = ?`).bind(id).first();
  if (!item) return json({ error: "Community content was not found." }, 404);
  await env.TPI_DB.prepare(`UPDATE ${table} SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(status, id).run();
  await writeAdminAuditLog(env, actingUser, `community.${kind.slice(0, -1)}_moderated`, kind === "posts" ? "community_post" : "community_comment", id, { previousStatus: item.status, status, reason });
  return json({ item: { id, status } });
}

async function handleAdminRestrictions(request, env) {
  const url = new URL(request.url);
  const search = clean(url.searchParams.get("search") || "").slice(0, 120);
  const paginated = url.searchParams.has("page") || url.searchParams.has("pageSize");
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const binds = [];
  const filters = ["(active = 0 OR can_post = 0 OR can_comment = 0 OR can_message = 0)"];
  if (search) {
    filters.push("(username LIKE ? OR display_name LIKE ? OR role LIKE ?)");
    const pattern = `%${search}%`;
    binds.push(pattern, pattern, pattern);
  }
  const limitSql = paginated ? "LIMIT ? OFFSET ?" : "LIMIT 100";
  const { results } = await env.TPI_DB.prepare(`
    SELECT username, display_name AS displayName, title, role, active,
           can_post AS canPost, can_comment AS canComment, can_message AS canMessage,
           created_at AS createdAt
    FROM contributors
    WHERE ${filters.join(" AND ")}
    ORDER BY active ASC, username COLLATE NOCASE ASC
    ${limitSql}
  `).bind(...(paginated ? [...binds, pageSize, (page - 1) * pageSize] : binds)).all();
  const payload = { restrictions: (results || []).map(row => ({ ...row, active: Boolean(row.active), canPost: Boolean(row.canPost), canComment: Boolean(row.canComment), canMessage: Boolean(row.canMessage) })), search, metadataOnly: true, boundary: "Capability restrictions only; user-to-user member_restrictions and administrative suspension are separate workflows." };
  if (!paginated) return json(payload, 200, { "Cache-Control": "no-store" });
  const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM contributors WHERE ${filters.join(" AND ")}`).bind(...binds).first();
  const total = Number(count?.total || 0);
  return json({ ...payload, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } }, 200, { "Cache-Control": "no-store" });
}

function moderationActionPayload(row) {
  if (!row) return null;
  const expired = row.actionType === "temporary_restriction"
    && row.status === "active"
    && row.expiresAt
    && new Date(row.expiresAt).getTime() <= Date.now();
  return { ...row, status: expired ? "expired" : row.status };
}

async function handleAdminCreateModerationAction(path, request, env, actingUser) {
  const username = clean(decodeURIComponent(path.match(/^\/admin\/members\/([^/]+)\/moderation-actions$/)?.[1] || ""));
  if (!username) return json({ error: "Member username is required." }, 400);
  const target = await getUserByUsername(env, username);
  if (!target) return json({ error: "Member was not found." }, 404);
  const actingRole = await effectiveStaffRole(env, actingUser);
  const targetRole = await effectiveStaffRole(env, target);
  if (["owner", "executive", "full_administrator", "administrator", "moderator"].includes(targetRole)) {
    return json({ error: "Staff accounts require a separate staff-authority workflow." }, 403);
  }
  if (target.id === actingUser.id) return json({ error: "You cannot issue an action against your own account." }, 400);
  const data = await readJson(request);
  const actionType = clean(data.actionType).toLowerCase();
  const scope = clean(data.scope || "all_content").toLowerCase();
  const reason = clean(data.reason).slice(0, 1000);
  const allowedTypes = ["warning", "temporary_restriction"];
  const allowedScopes = ["posting", "commenting", "messaging", "all_content"];
  if (!allowedTypes.includes(actionType)) return json({ error: "Choose a warning or temporary restriction." }, 400);
  if (!allowedScopes.includes(scope)) return json({ error: "Restriction scope was not recognized." }, 400);
  if (reason.length < 8) return json({ error: "Add a clear reason (at least 8 characters)." }, 400);
  let expiresAt = null;
  if (actionType === "temporary_restriction") {
    const durationHours = Number.parseInt(String(data.durationHours || ""), 10);
    if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 720) {
      return json({ error: "Temporary restrictions must be between 1 and 720 hours." }, 400);
    }
    expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();
  }
  const sourceReportType = ["video", "messenger", "bug"].includes(clean(data.sourceReportType).toLowerCase()) ? clean(data.sourceReportType).toLowerCase() : null;
  const sourceReportId = clean(data.sourceReportId).slice(0, 160) || null;
  const id = crypto.randomUUID();
  try {
    await env.TPI_DB.prepare(`
      INSERT INTO member_moderation_actions
        (id, member_id, actor_id, action_type, scope, reason, source_report_type, source_report_id, starts_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?)
    `).bind(id, target.id, actingUser.id, actionType, scope, reason, sourceReportType, sourceReportId, expiresAt).run();
  } catch (error) {
    return json({ error: "The moderation action could not be recorded. Verify the enforcement schema is available." }, 503);
  }
  await writeAdminAuditLog(env, actingUser, actionType === "warning" ? "moderation.warning_issued" : "moderation.restriction_issued", "member_moderation_action", id, {
    memberUsername: target.username, actionType, scope, expiresAt, sourceReportType, sourceReportId, reason
  });
  if (categoryEnabledForType(target.notification_prefs, "warning")) {
    const title = actionType === "warning" ? "TPI community notice" : "Temporary TPI account restriction";
    const body = actionType === "warning"
      ? `A staff warning was recorded for your account: ${reason}`
      : `Your ${scope === "all_content" ? "community activity" : scope} is temporarily restricted until ${new Date(expiresAt).toLocaleString()}. Reason: ${reason}`;
    await env.TPI_DB.prepare(`
      INSERT INTO member_notifications (id, contributor_id, title, body, action_href, type, created_by)
      VALUES (?, ?, ?, ?, ?, 'warning', ?)
    `).bind(crypto.randomUUID(), target.id, title, body.slice(0, 1000), "/member-dashboard.html#account", actingUser.id).run();
  }
  return json({ action: moderationActionPayload({ id, memberId: target.id, memberUsername: target.username, memberName: target.display_name, actorUsername: actingUser.username, actionType, scope, reason, status: "active", startsAt: new Date().toISOString(), expiresAt }) }, 201, { "Cache-Control": "no-store" });
}

async function handleAdminModerationActions(request, env) {
  const url = new URL(request.url);
  const status = ["active", "expired", "revoked", "all"].includes(clean(url.searchParams.get("status")).toLowerCase()) ? clean(url.searchParams.get("status")).toLowerCase() : "active";
  const actionType = ["warning", "temporary_restriction", "all"].includes(clean(url.searchParams.get("type")).toLowerCase()) ? clean(url.searchParams.get("type")).toLowerCase() : "all";
  const search = clean(url.searchParams.get("search")).slice(0, 120);
  const page = Math.max(1, Math.min(Number.parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(Number.parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const filters = [];
  const binds = [];
  if (actionType !== "all") { filters.push("a.action_type = ?"); binds.push(actionType); }
  if (status === "active") filters.push("a.status = 'active' AND (a.expires_at IS NULL OR datetime(a.expires_at) > CURRENT_TIMESTAMP)");
  if (status === "expired") filters.push("a.status = 'active' AND a.expires_at IS NOT NULL AND datetime(a.expires_at) <= CURRENT_TIMESTAMP");
  if (status === "revoked") { filters.push("a.status = 'revoked'"); }
  if (search) { filters.push("(c.username LIKE ? OR c.display_name LIKE ? OR a.reason LIKE ?)"); const pattern = `%${search}%`; binds.push(pattern, pattern, pattern); }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  try {
    const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM member_moderation_actions a JOIN contributors c ON c.id = a.member_id ${where}`).bind(...binds).first();
    const { results } = await env.TPI_DB.prepare(`
      SELECT a.id, a.member_id AS memberId, c.username AS memberUsername, c.display_name AS memberName,
             a.actor_id AS actorId, actor.username AS actorUsername, a.action_type AS actionType,
             a.scope, a.reason, a.source_report_type AS sourceReportType,
             a.source_report_id AS sourceReportId, a.starts_at AS startsAt, a.expires_at AS expiresAt,
             a.status, a.revoked_at AS revokedAt, a.revocation_note AS revocationNote, a.created_at AS createdAt
      FROM member_moderation_actions a
      JOIN contributors c ON c.id = a.member_id
      LEFT JOIN contributors actor ON actor.id = a.actor_id
      ${where}
      ORDER BY a.created_at DESC LIMIT ? OFFSET ?
    `).bind(...binds, pageSize, (page - 1) * pageSize).all();
    const total = Number(count?.total || 0);
    return json({ actions: (results || []).map(moderationActionPayload), status, actionType, search, metadataOnly: true, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({ actions: [], status, actionType, search, metadataOnly: true, schema: "migration_pending", pagination: { page, pageSize, total: 0, totalPages: 0 } }, 200, { "Cache-Control": "no-store" });
  }
}

async function handleAdminModerationActionRevoke(path, request, env, actingUser) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/moderation-actions\/([^/]+)\/revoke$/)?.[1] || ""));
  const reason = clean((await readJson(request)).reason).slice(0, 1000);
  if (!id) return json({ error: "Moderation action id is required." }, 400);
  if (reason.length < 8) return json({ error: "Add a clear revocation reason (at least 8 characters)." }, 400);
  const action = await env.TPI_DB.prepare("SELECT id, member_id AS memberId, status FROM member_moderation_actions WHERE id = ?").bind(id).first();
  if (!action) return json({ error: "Moderation action was not found." }, 404);
  if (action.status !== "active") return json({ error: "Only an active moderation action can be revoked." }, 409);
  await env.TPI_DB.prepare("UPDATE member_moderation_actions SET status = 'revoked', revoked_at = CURRENT_TIMESTAMP, revoked_by = ?, revocation_note = ? WHERE id = ?").bind(actingUser.id, reason, id).run();
  await writeAdminAuditLog(env, actingUser, "moderation.action_revoked", "member_moderation_action", id, { reason });
  return json({ ok: true, id, status: "revoked" }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminAppeals(request, env) {
  const url = new URL(request.url);
  const status = ["pending", "under_review", "accepted", "denied", "withdrawn", "all"].includes(clean(url.searchParams.get("status")).toLowerCase()) ? clean(url.searchParams.get("status")).toLowerCase() : "pending";
  const search = clean(url.searchParams.get("search")).slice(0, 120);
  const page = Math.max(1, Math.min(Number.parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(Number.parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const filters = [];
  const binds = [];
  if (status !== "all") { filters.push("ap.status = ?"); binds.push(status); }
  if (search) { filters.push("(c.username LIKE ? OR c.display_name LIKE ? OR ap.statement LIKE ?)"); const pattern = `%${search}%`; binds.push(pattern, pattern, pattern); }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  try {
    const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM moderation_appeals ap JOIN contributors c ON c.id = ap.member_id ${where}`).bind(...binds).first();
    const { results } = await env.TPI_DB.prepare(`
      SELECT ap.id, ap.action_id AS actionId, ap.member_id AS memberId,
             c.username AS memberUsername, c.display_name AS memberName,
             a.action_type AS actionType, a.scope, a.reason AS actionReason,
             a.starts_at AS startsAt, a.expires_at AS expiresAt,
             ap.statement, ap.status, ap.reviewed_by AS reviewedById,
             reviewer.username AS reviewerUsername, ap.reviewed_at AS reviewedAt,
             ap.response_note AS responseNote, ap.created_at AS createdAt, ap.updated_at AS updatedAt
      FROM moderation_appeals ap
      JOIN contributors c ON c.id = ap.member_id
      JOIN member_moderation_actions a ON a.id = ap.action_id
      LEFT JOIN contributors reviewer ON reviewer.id = ap.reviewed_by
      ${where}
      ORDER BY ap.created_at DESC LIMIT ? OFFSET ?
    `).bind(...binds, pageSize, (page - 1) * pageSize).all();
    const total = Number(count?.total || 0);
    return json({ appeals: results || [], status, search, metadataOnly: true, privateEvidence: false, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({ appeals: [], status, search, metadataOnly: true, privateEvidence: false, schema: "migration_pending", pagination: { page, pageSize, total: 0, totalPages: 0 } }, 200, { "Cache-Control": "no-store" });
  }
}

async function handleAdminAppealDetail(path, env) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/appeals\/([^/]+)$/)?.[1] || ""));
  if (!id) return json({ error: "Appeal id is required." }, 400);
  const appeal = await env.TPI_DB.prepare(`
    SELECT ap.id, ap.action_id AS actionId, ap.member_id AS memberId,
           c.username AS memberUsername, c.display_name AS memberName,
           a.action_type AS actionType, a.scope, a.reason AS actionReason,
           a.starts_at AS startsAt, a.expires_at AS expiresAt, a.status AS actionStatus,
           ap.statement, ap.status, ap.reviewed_at AS reviewedAt,
           ap.response_note AS responseNote, ap.created_at AS createdAt, ap.updated_at AS updatedAt
    FROM moderation_appeals ap
    JOIN contributors c ON c.id = ap.member_id
    JOIN member_moderation_actions a ON a.id = ap.action_id
    WHERE ap.id = ?
  `).bind(id).first();
  if (!appeal) return json({ error: "Appeal was not found." }, 404);
  return json({ appeal, metadataOnly: true, privateEvidence: false }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminAppealStatus(path, request, env, actingUser) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/appeals\/([^/]+)\/status$/)?.[1] || ""));
  const data = await readJson(request);
  const status = clean(data.status).toLowerCase();
  const responseNote = clean(data.responseNote || data.reason).slice(0, 1000);
  if (!id) return json({ error: "Appeal id is required." }, 400);
  if (!["under_review", "accepted", "denied"].includes(status)) return json({ error: "Appeal status was not recognized." }, 400);
  if (responseNote.length < 8) return json({ error: "Add a clear appeal decision note (at least 8 characters)." }, 400);
  const appeal = await env.TPI_DB.prepare("SELECT id, action_id AS actionId, member_id AS memberId, status FROM moderation_appeals WHERE id = ?").bind(id).first();
  if (!appeal) return json({ error: "Appeal was not found." }, 404);
  if (["accepted", "denied", "withdrawn"].includes(appeal.status)) return json({ error: "This appeal already has a final decision." }, 409);
  const now = new Date().toISOString();
  await env.TPI_DB.prepare("UPDATE moderation_appeals SET status = ?, reviewed_by = ?, reviewed_at = ?, response_note = ?, updated_at = ? WHERE id = ?").bind(status, actingUser.id, now, responseNote, now, id).run();
  if (status === "accepted") {
    await env.TPI_DB.prepare("UPDATE member_moderation_actions SET status = 'revoked', revoked_at = ?, revoked_by = ?, revocation_note = ? WHERE id = ? AND status = 'active'").bind(now, actingUser.id, `Appeal accepted: ${responseNote}`, appeal.actionId).run();
  }
  await writeAdminAuditLog(env, actingUser, `moderation.appeal_${status}`, "moderation_appeal", id, { actionId: appeal.actionId, responseNote });
  const target = await env.TPI_DB.prepare("SELECT notification_prefs FROM contributors WHERE id = ?").bind(appeal.memberId).first();
  if (target && categoryEnabledForType(target.notification_prefs, "warning")) {
    const title = status === "accepted" ? "Your TPI appeal was accepted" : status === "denied" ? "Your TPI appeal was reviewed" : "Your TPI appeal is under review";
    await env.TPI_DB.prepare(`INSERT INTO member_notifications (id, contributor_id, title, body, action_href, type, created_by) VALUES (?, ?, ?, ?, ?, 'warning', ?)`).bind(crypto.randomUUID(), appeal.memberId, title, responseNote, "/member-dashboard.html#account", actingUser.id).run();
  }
  return json({ ok: true, id, status, actionRevoked: status === "accepted" }, 200, { "Cache-Control": "no-store" });
}

async function handleMemberModerationActions(env, user) {
  try {
    const { results } = await env.TPI_DB.prepare(`
      SELECT id, action_type AS actionType, scope, reason, starts_at AS startsAt,
             expires_at AS expiresAt, status, revoked_at AS revokedAt,
             revocation_note AS revocationNote, created_at AS createdAt
      FROM member_moderation_actions
      WHERE member_id = ? ORDER BY created_at DESC LIMIT 50
    `).bind(user.id).all();
    return json({ actions: (results || []).map(moderationActionPayload), metadataOnly: true }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return json({ actions: [], metadataOnly: true, schema: "migration_pending" }, 200, { "Cache-Control": "private, no-store" });
  }
}

async function handleMemberModerationAppeals(env, user) {
  try {
    const { results } = await env.TPI_DB.prepare(`
      SELECT ap.id, ap.action_id AS actionId, a.action_type AS actionType, a.scope,
             a.reason AS actionReason, a.starts_at AS startsAt, a.expires_at AS expiresAt,
             a.status AS actionStatus, ap.statement, ap.status, ap.reviewed_at AS reviewedAt,
             ap.response_note AS responseNote, ap.created_at AS createdAt
      FROM moderation_appeals ap
      JOIN member_moderation_actions a ON a.id = ap.action_id
      WHERE ap.member_id = ? ORDER BY ap.created_at DESC LIMIT 50
    `).bind(user.id).all();
    return json({ appeals: results || [], metadataOnly: true }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return json({ appeals: [], metadataOnly: true, schema: "migration_pending" }, 200, { "Cache-Control": "private, no-store" });
  }
}

async function handleMemberCreateModerationAppeal(request, env, user) {
  const data = await readJson(request);
  const actionId = clean(data.actionId);
  const statement = clean(data.statement).slice(0, 2000);
  if (!actionId) return json({ error: "Choose the moderation action you want reviewed." }, 400);
  if (statement.length < 20) return json({ error: "Explain the appeal in at least 20 characters." }, 400);
  const action = await env.TPI_DB.prepare("SELECT id, action_type AS actionType, scope, status, expires_at AS expiresAt FROM member_moderation_actions WHERE id = ? AND member_id = ?").bind(actionId, user.id).first();
  if (!action) return json({ error: "That moderation action was not found for your account." }, 404);
  if (action.status !== "active" || (action.expiresAt && new Date(action.expiresAt).getTime() <= Date.now())) return json({ error: "Only an active moderation action can be appealed." }, 409);
  const id = crypto.randomUUID();
  try {
    await env.TPI_DB.prepare("INSERT INTO moderation_appeals (id, action_id, member_id, statement) VALUES (?, ?, ?, ?)").bind(id, actionId, user.id, statement).run();
  } catch (error) {
    return json({ error: "An open appeal already exists for this action, or the appeal schema is unavailable." }, 409);
  }
  return json({ appeal: { id, actionId, actionType: action.actionType, scope: action.scope, status: "pending", statement } }, 201, { "Cache-Control": "private, no-store" });
}

async function handleAdminEvents(request, env) {
  const url = new URL(request.url);
  const requestedStatus = clean(url.searchParams.get("status")).toLowerCase();
  const status = ["approved", "pending", "rejected", "cancelled", "all"].includes(requestedStatus) ? requestedStatus : "approved";
  const search = clean(url.searchParams.get("search")).slice(0, 100);
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const where = [];
  const binds = [];
  if (status !== "all") { where.push("e.status = ?"); binds.push(status); }
  if (search) {
    where.push("(e.title LIKE ? OR e.type LIKE ? OR e.category LIKE ? OR e.city LIKE ? OR e.state LIKE ? OR e.organizer_name LIKE ?)");
    const like = `%${search}%`;
    binds.push(like, like, like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  try {
    const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM events e ${whereSql}`).bind(...binds).first();
    const { results } = await env.TPI_DB.prepare(`
      SELECT e.id, e.title, e.type, e.category, e.start_date, e.end_date,
             e.location_name, e.city, e.state, e.country, e.organizer_name,
             e.source, e.status, e.featured, e.created_at
      FROM events e
      ${whereSql}
      ORDER BY CASE e.status WHEN 'pending' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END,
               e.start_date ASC, e.created_at DESC
      LIMIT ? OFFSET ?
    `).bind(...binds, pageSize, (page - 1) * pageSize).all();
    const total = Number(count?.total || 0);
    return json({ events: results || [], status, search, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }, metadataOnly: true, mutationBoundary: "Event creation, review, and lifecycle changes remain on the existing protected event workflow." }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({ events: [], status, search, pagination: { page, pageSize, total: 0, totalPages: 0 }, metadataOnly: true, statusCode: "events_unavailable" }, 503);
  }
}

function adminEventIdFromPath(path) {
  return clean(decodeURIComponent(path.replace(/^\/admin\/events\//, "")));
}

async function getAdminEvent(path, env) {
  const id = adminEventIdFromPath(path);
  if (!id) return { id: "", event: null };
  const event = await env.TPI_DB.prepare("SELECT * FROM events WHERE id = ? LIMIT 1").bind(id).first();
  return { id, event };
}

async function handleAdminEventDetail(path, env) {
  const { id, event } = await getAdminEvent(path, env);
  if (!id) return json({ error: "Event id is required." }, 400);
  if (!event) return json({ error: "Event not found." }, 404);
  return json({ event, metadataOnly: true }, 200, { "Cache-Control": "no-store" });
}

function eventMutationValues(data) {
  const requestedStatus = clean(data.status || "approved").toLowerCase();
  const maxAttendeesRaw = data.maxAttendees;
  const maxAttendees = maxAttendeesRaw === "" || maxAttendeesRaw == null ? null : Number(maxAttendeesRaw);
  const maxAttendeesValid = maxAttendees === null || (Number.isInteger(maxAttendees) && maxAttendees >= 0);
  const organizerUrl = clean(data.organizerUrl || "");
  const imageUrl = clean(data.imageUrl || "");
  const virtualLink = clean(data.virtualLink || "");
  return {
    title: clean(data.title),
    description: clean(data.description || ""),
    type: clean(data.type || ""),
    category: clean(data.category || "general"),
    startDate: clean(data.startDate || ""),
    endDate: clean(data.endDate || ""),
    locationName: clean(data.locationName || ""),
    address: clean(data.address || ""),
    city: clean(data.city || ""),
    state: clean(data.state || ""),
    country: clean(data.country || "United States"),
    isVirtual: data.isVirtual ? 1 : 0,
    virtualLink,
    platform: clean(data.platform || ""),
    organizerName: clean(data.organizerName || data.organizer || ""),
    organizerUrl,
    imageUrl,
    maxAttendees,
    maxAttendeesValid,
    price: clean(data.price || ""),
    status: ["approved", "pending", "rejected", "cancelled"].includes(requestedStatus) ? requestedStatus : "approved",
    featured: data.featured ? 1 : 0
  };
}

function isValidEventDate(value) {
  return Boolean(value && Number.isFinite(new Date(value).getTime()));
}

function isValidEventUrl(value) {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (error) {
    return false;
  }
}

function validateEventMutation(values) {
  if (!values.title) return "Title is required.";
  if (!values.type) return "Event type is required.";
  if (!isValidEventDate(values.startDate)) return "A valid start date and time are required.";
  if (values.endDate && !isValidEventDate(values.endDate)) return "The end date and time are invalid.";
  if (values.endDate && new Date(values.endDate).getTime() < new Date(values.startDate).getTime()) return "The end date and time cannot be before the start date and time.";
  if (!isValidEventUrl(values.virtualLink) || !isValidEventUrl(values.organizerUrl) || !isValidEventUrl(values.imageUrl)) return "Event links must use http:// or https:// URLs.";
  if (!values.maxAttendeesValid) return "Maximum attendees must be a non-negative whole number.";
  if (!["approved", "pending", "rejected", "cancelled"].includes(values.status)) return "Event status was not recognized.";
  return "";
}

async function handleAdminEventUpdate(path, request, env, user) {
  const { id, event } = await getAdminEvent(path, env);
  if (!id) return json({ error: "Event id is required." }, 400);
  if (!event) return json({ error: "Event not found." }, 404);
  const data = await readJson(request);
  const values = eventMutationValues(data);
  const validationError = validateEventMutation(values);
  if (validationError) return json({ error: validationError }, 400);

  await env.TPI_DB.prepare(`
    UPDATE events SET title = ?, description = ?, type = ?, category = ?, start_date = ?, end_date = ?,
      location_name = ?, address = ?, city = ?, state = ?, country = ?, is_virtual = ?, virtual_link = ?,
      platform = ?, organizer_name = ?, organizer_url = ?, image_url = ?, max_attendees = ?, price = ?,
      status = ?, featured = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(
    values.title, values.description, values.type, values.category, values.startDate, values.endDate,
    values.locationName, values.address, values.city, values.state, values.country, values.isVirtual,
    values.virtualLink, values.platform, values.organizerName, values.organizerUrl, values.imageUrl,
    values.maxAttendees, values.price, values.status, values.featured, id
  ).run();
  await writeAdminAuditLog(env, user, "event.updated", "event", id, { previousStatus: event.status, status: values.status, title: values.title });
  const updated = await env.TPI_DB.prepare("SELECT * FROM events WHERE id = ? LIMIT 1").bind(id).first();
  return json({ ok: true, event: updated }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminEventCancel(path, env, user) {
  const { id, event } = await getAdminEvent(path, env);
  if (!id) return json({ error: "Event id is required." }, 400);
  if (!event) return json({ error: "Event not found." }, 404);
  await env.TPI_DB.prepare("UPDATE events SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(id).run();
  await writeAdminAuditLog(env, user, "event.cancelled", "event", id, { previousStatus: event.status, title: event.title });
  return json({ ok: true, status: "cancelled" }, 200, { "Cache-Control": "no-store" });
}

async function writeAdminAuditLog(env, actor, action, targetType = null, targetId = null, metadata = {}) {
  try {
    await env.TPI_DB.prepare(`
      INSERT INTO admin_audit_logs
        (id, actor_id, actor_username, actor_role, action, target_type, target_id, metadata_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(), actor?.id || null, clean(actor?.username || "unknown"), clean(actor?.role || "unknown"),
      clean(action).slice(0, 120), clean(targetType).slice(0, 80) || null,
      clean(targetId).slice(0, 160) || null, JSON.stringify(metadata || {})
    ).run();
  } catch (error) {
    // Audit logging must never turn a completed admin action into a failed
    // request while an older deployment is still missing the new table.
  }
}

async function handleAdminSetMemberActive(path, env, actingUser, active) {
  const username = clean(decodeURIComponent(path.replace(/^\/admin\/members\//, "").replace(/\/(?:un)?block$/, "")));
  if (!username) return json({ error: "Member username is required." }, 400);
  const target = await getUserByUsername(env, username);
  if (!target) return json({ error: "Member was not found." }, 404);
  if (target.id === actingUser.id) return json({ error: "You cannot block your own account." }, 400);
  const actingRole = await effectiveStaffRole(env, actingUser);
  const targetRole = await effectiveStaffRole(env, target);
  if (targetRole === "owner") return json({ error: "The Owner account is protected from staff account changes." }, 403);
  if (targetRole !== "member" && !["owner", "executive"].includes(actingRole)) return json({ error: "Only the Owner or Executive leadership can change a staff account." }, 403);
  if (targetRole === "executive" && actingRole !== "owner") return json({ error: "Only the Owner can change an Executive account." }, 403);

  await env.TPI_DB.prepare("UPDATE contributors SET active = ? WHERE username = ?")
    .bind(active ? 1 : 0, username)
    .run();

  await writeAdminAuditLog(env, actingUser, active ? "member.reactivated" : "member.deactivated", "member", username);

  const updated = await getUserByUsername(env, username);
  return json({ member: { username: updated.username, displayName: updated.display_name, title: updated.title, role: updated.role, active: Boolean(updated.active) } });
}

async function handleAdminUpdateMemberAccess(path, request, env, actingUser) {
  const username = clean(decodeURIComponent(path.match(/^\/admin\/members\/([^/]+)\/access$/)?.[1] || ""));
  if (!username) return json({ error: "Member username is required." }, 400);
  const target = await getUserByUsername(env, username);
  if (!target) return json({ error: "Member was not found." }, 404);
  const actingRole = await effectiveStaffRole(env, actingUser);
  const targetRole = await effectiveStaffRole(env, target);
  if (targetRole === "owner") return json({ error: "The Owner account is protected from staff account changes." }, 403);
  if (targetRole !== "member" && !["owner", "executive"].includes(actingRole)) return json({ error: "Only the Owner or Executive leadership can change a staff account." }, 403);
  if (targetRole === "executive" && actingRole !== "owner") return json({ error: "Only the Owner can change an Executive account." }, 403);
  const data = await readJson(request);
  await env.TPI_DB.prepare(`
    UPDATE contributors
    SET can_post = ?, can_comment = ?, can_message = ?
    WHERE username = ?
  `).bind(
    data.canPost === false ? 0 : 1,
    data.canComment === false ? 0 : 1,
    data.canMessage === false ? 0 : 1,
    username
  ).run();
  await writeAdminAuditLog(env, actingUser, "member.access_updated", "member", username, {
    canPost: data.canPost !== false,
    canComment: data.canComment !== false,
    canMessage: data.canMessage !== false
  });
  const updated = await getUserByUsername(env, username);
  return json({ member: privateMemberUser(updated) });
}

async function handleAdminSendMemberNotification(path, request, env, actingUser) {
  const username = clean(decodeURIComponent(path.match(/^\/admin\/members\/([^/]+)\/notifications$/)?.[1] || ""));
  if (!username) return json({ error: "Member username is required." }, 400);
  const target = await getUserByUsername(env, username);
  if (!target) return json({ error: "Member was not found." }, 404);
  const data = await readJson(request);
  if (!categoryEnabledForType(target.notification_prefs, data.type || "profile-request")) {
    return json({ suppressed: true, category: NOTIFICATION_TYPE_CATEGORY[normalizeNotificationType(data.type)] || "other", username: target.username }, 200, { "Cache-Control": "no-store" });
  }
  const title = clean(data.title || "Please verify your account email").slice(0, 160);
  const body = clean(data.body || "Please confirm that your account email is current. Phone and address information are optional and private.").slice(0, 1000);
  const actionHref = clean(data.actionHref || "member-dashboard.html").slice(0, 500);
  const id = crypto.randomUUID();
  await env.TPI_DB.prepare(`
    INSERT INTO member_notifications (id, contributor_id, title, body, action_href, type, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(id, target.id, title, body, actionHref, clean(data.type || "profile-request"), actingUser.id).run();
  await writeAdminAuditLog(env, actingUser, "member.notification_sent", "member", username, {
    type: clean(data.type || "profile-request"),
    title
  });
  return json({ notification: { id, username: target.username, title, body, actionHref, read: false } });
}

async function notifyActiveMembers(env, notification) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT id, notification_prefs AS notificationPrefs FROM contributors WHERE active = 1 AND id != ?
  `).bind(notification.excludeContributorId || "").all();
  const recipients = (results || []).filter(recipient => categoryEnabledForType(recipient.notificationPrefs, notification.type));
  if (!recipients.length) return 0;
  await env.TPI_DB.batch(recipients.map(recipient => env.TPI_DB.prepare(`
    INSERT INTO member_notifications (id, contributor_id, title, body, action_href, type, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID(),
    recipient.id,
    clean(notification.title).slice(0, 160),
    clean(notification.body).slice(0, 500),
    clean(notification.actionHref).slice(0, 500),
    clean(notification.type).slice(0, 60),
    notification.createdBy || null
  )));
  return recipients.length;
}

async function createCommunityContentNotifications(env, user, content) {
  const postTarget = `post-${encodeURIComponent(content.postId)}`;
  const actionHref = content.commentId
    ? `/member-home?member=1&post=${encodeURIComponent(content.postId)}&comment=${encodeURIComponent(content.commentId)}#${postTarget}`
    : `/member-home?member=1&post=${encodeURIComponent(content.postId)}#${postTarget}`;
  const kindLabel = content.isComment ? "commented on a community post" : "posted in the community";
  const authorName = user.display_name || user.username || "A member";
  await notifyActiveMembers(env, {
    title: `${authorName} ${kindLabel}`,
    body: clean(content.body).slice(0, 180),
    actionHref,
    type: content.isComment ? "community_comment" : "community_post",
    createdBy: user.id,
    excludeContributorId: user.id
  });
  const attachments = Array.isArray(content.attachments) ? content.attachments : [];
  if (!content.isComment && attachments.some(item => item.mediaType === "image")) {
    await notifyActiveMembers(env, {
      title: `${authorName} added new photos`,
      body: `Open the community post to see the new photos.`,
      actionHref,
      type: "photo",
      createdBy: user.id,
      excludeContributorId: user.id
    });
  }
  if (!content.isComment && attachments.some(item => item.mediaType === "video")) {
    await notifyActiveMembers(env, {
      title: `${authorName} added a new video`,
      body: `Open the community post to watch the new video.`,
      actionHref,
      type: "video",
      createdBy: user.id,
      excludeContributorId: user.id
    });
  }
}

async function handleMyPulse(request, env, user) {
  const counts = {
    likes: 0,
    following: 0,
    posts: 0,
    comments: 0,
    uploads: 0,
    liveStreams: 0
  };
  const queries = [
    env.TPI_DB.prepare("SELECT COUNT(*) AS n FROM community_reactions WHERE contributor_id = ?").bind(user.id).first(),
    env.TPI_DB.prepare("SELECT COUNT(*) AS n FROM article_reactions WHERE contributor_id = ?").bind(user.id).first(),
    env.TPI_DB.prepare("SELECT COUNT(*) AS n FROM video_reactions WHERE contributor_id = ?").bind(user.id).first(),
    env.TPI_DB.prepare("SELECT COUNT(*) AS n FROM community_posts WHERE author_id = ? AND status = 'visible'").bind(user.id).first(),
    env.TPI_DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE contributor_id = ? AND status = 'approved'").bind(user.id).first(),
    env.TPI_DB.prepare("SELECT COUNT(*) AS n FROM video_comments WHERE contributor_id = ? AND status = 'visible'").bind(user.id).first(),
    env.TPI_DB.prepare("SELECT COUNT(*) AS n FROM community_comments WHERE author_id = ? AND status = 'visible'").bind(user.id).first(),
    env.TPI_DB.prepare("SELECT COUNT(*) AS n FROM articles WHERE created_by = ? AND status = 'published'").bind(user.id).first()
  ];
  const results = await Promise.all(queries.map(q => q.catch(() => ({ n: 0 }))));
  counts.likes = Number(results[0]?.n || 0) + Number(results[1]?.n || 0) + Number(results[2]?.n || 0);
  // Posts = community posts + community comments + published articles.
  counts.posts = Number(results[3]?.n || 0) + Number(results[6]?.n || 0) + Number(results[7]?.n || 0);
  counts.comments = Number(results[4]?.n || 0) + Number(results[5]?.n || 0);
  // R2 media keys are area/<username>/<date>/... so a prefix scan counts
  // this member's uploads directly.
  if (env.TPI_MEDIA && typeof env.TPI_MEDIA.list === "function" && user.username) {
    const safeUser = clean(user.username).toLowerCase().replace(/[^a-z0-9-]/g, "-") || "contributor";
    const markers = ["/" + safeUser + "/"];
    try {
      let cursor, done = false;
      while (!done) {
        const page = await env.TPI_MEDIA.list({ cursor, limit: 500 });
        for (const obj of (page.objects || [])) {
          for (const marker of markers) {
            if (obj.key.includes(marker)) { counts.uploads++; break; }
          }
        }
        if (page.truncated && page.cursor) { cursor = page.cursor; } else { done = true; }
      }
    } catch (e) { /* media count stays at what we could read */ }
  }
  return json({ pulse: counts });
}

async function handleAdminCommunityPosts(request, env) {
  const url = new URL(request.url);
  const username = clean(url.searchParams.get("username"));
  if (!username) {
    const search = clean(url.searchParams.get("search")).slice(0, 100);
    const author = clean(url.searchParams.get("author")).slice(0, 80);
    const sort = clean(url.searchParams.get("sort")).toLowerCase();
    const direction = clean(url.searchParams.get("direction")).toLowerCase() === "asc" ? "ASC" : "DESC";
    const sortColumn = sort === "updated" ? "cp.updated_at" : "cp.created_at";
    const requestedStatus = clean(url.searchParams.get("status")).toLowerCase();
    // Active is the safe default for administrative lists: deleted records
    // remain in D1 and are available only through an explicit deleted view.
    const status = ["visible", "hidden", "deleted", "active"].includes(requestedStatus) ? requestedStatus : "active";
    const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
    const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "25", 10) || 25, 100));
    const where = [];
    const binds = [];
    if (status === "active") where.push("cp.status IN ('visible', 'hidden')");
    else { where.push("cp.status = ?"); binds.push(status); }
    if (search) { where.push("(cp.title LIKE ? OR cp.body LIKE ? OR c.username LIKE ? OR c.display_name LIKE ?)"); const like = `%${search}%`; binds.push(like, like, like, like); }
    if (author) { where.push("c.username LIKE ?"); binds.push(`%${author}%`); }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    try {
      const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM community_posts cp LEFT JOIN contributors c ON c.id = cp.author_id ${whereSql}`).bind(...binds).first();
      const { results } = await env.TPI_DB.prepare(`
        SELECT cp.id, cp.title, substr(cp.body, 1, 240) AS preview, cp.status,
               cp.created_at AS createdAt, c.username AS authorUsername,
               c.display_name AS authorDisplayName, cc.title AS categoryTitle,
               (SELECT COUNT(*) FROM community_comments cm WHERE cm.post_id = cp.id AND cm.status != 'deleted') AS commentCount,
               (SELECT COUNT(*) FROM community_reactions cr WHERE cr.target_type = 'post' AND cr.target_id = cp.id) AS reactionCount
        FROM community_posts cp
        LEFT JOIN contributors c ON c.id = cp.author_id
        LEFT JOIN community_categories cc ON cc.id = cp.category_id
        ${whereSql}
        ORDER BY ${sortColumn} ${direction}
        LIMIT ? OFFSET ?
      `).bind(...binds, pageSize, (page - 1) * pageSize).all();
      const total = Number(count?.total || 0);
      return json({ posts: results || [], pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }, filters: { search, author, sort: sort === "updated" ? "updated" : "created", direction: direction.toLowerCase() } });
    } catch (error) {
      return json({ posts: [], pagination: { page, pageSize, total: 0, totalPages: 0 }, status: "community_unavailable" }, 503);
    }
  }
  const member = await getUserByUsername(env, username);
  if (!member) return json({ error: "Member was not found." }, 404);

  const postsQuery = env.TPI_DB.prepare(`
    SELECT
      cp.id,
      cp.body,
      cp.status,
      cp.created_at AS createdAt,
      cc.title AS categoryTitle
    FROM community_posts cp
    LEFT JOIN community_categories cc ON cc.id = cp.category_id
    WHERE cp.author_id = ?
    ORDER BY cp.created_at DESC
    LIMIT 100
  `).bind(member.id);
  const commentsQuery = env.TPI_DB.prepare(`
    SELECT
      cm.id,
      cm.post_id AS postId,
      cm.body,
      cm.status,
      cm.created_at AS createdAt,
      '' AS topicTitle,
      '' AS categoryTitle
    FROM community_comments cm
    WHERE cm.author_id = ?
    ORDER BY cm.created_at DESC
    LIMIT 100
  `).bind(member.id);

  const [postsResult, commentsResult] = await Promise.all([postsQuery.all().catch(() => ({ results: [] })), commentsQuery.all().catch(() => ({ results: [] }))]);

  const posts = (postsResult.results || []).map(row => ({
    ...row,
    topicId: row.id,
    topicTitle: "Community post",
    topicStatus: row.status
  }));
  // Include comment activity as separate rows so leadership sees the member's
  // full community footprint (posts and comments in one list).
  const comments = (commentsResult.results || []).map(row => ({
    id: row.id,
    topicId: row.postId,
    topicTitle: "Community comment",
    topicStatus: row.status,
    body: row.body,
    status: row.status,
    createdAt: row.createdAt,
    categoryTitle: "Comment"
  }));

  return json({
    member: { username: member.username, displayName: member.display_name, title: member.title, role: member.role, active: Boolean(member.active) },
    posts: posts.concat(comments).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
  });
}

async function handleAdminSetCommunityPostStatus(path, request, env, actingUser) {
  const postId = clean(decodeURIComponent(path.match(/^\/admin\/community\/posts\/([^/]+)\/status$/)?.[1] || ""));
  const data = await readJson(request);
  const status = clean(data.status).toLowerCase();
  const reason = clean(data.reason).slice(0, 1000);
  if (!postId) return json({ error: "Post id is required." }, 400);
  if (!["visible", "hidden", "deleted"].includes(status)) {
    return json({ error: "Post status was not recognized." }, 400);
  }
  if (status !== "visible" && reason.length < 8) return json({ error: "Add a brief reason (at least 8 characters) before hiding or removing this post." }, 400);

  const post = await env.TPI_DB.prepare("SELECT id, title, status FROM community_posts WHERE id = ?").bind(postId).first();
  if (!post) return json({ error: "Post was not found." }, 404);

  await env.TPI_DB.prepare("UPDATE community_posts SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .bind(status, postId)
    .run();

  await writeAdminAuditLog(env, actingUser, "community.post_status_updated", "community_post", postId, {
    previousStatus: post.status,
    status,
    reason: reason || undefined
  });

  return json({ post: { id: post.id, title: post.title, status } });
}

async function handleAdminCommunityPostDetail(path, env) {
  const postId = clean(decodeURIComponent(path.match(/^\/admin\/community\/posts\/([^/]+)$/)?.[1] || ""));
  if (!postId) return json({ error: "Post id is required." }, 400);
  try {
    const post = await env.TPI_DB.prepare(`
      SELECT cp.id, cp.title, cp.body, cp.status, cp.created_at AS createdAt,
             cp.updated_at AS updatedAt, cc.title AS categoryTitle,
             c.username AS authorUsername, c.display_name AS authorDisplayName,
             c.role AS authorRole
      FROM community_posts cp
      LEFT JOIN community_categories cc ON cc.id = cp.category_id
      LEFT JOIN contributors c ON c.id = cp.author_id
      WHERE cp.id = ?
    `).bind(postId).first();
    if (!post) return json({ error: "Post was not found." }, 404);
    const [comments, reactions] = await Promise.all([
      env.TPI_DB.prepare(`
        SELECT cm.id, cm.post_id AS postId, substr(cm.body, 1, 500) AS preview,
               cm.status, cm.created_at AS createdAt,
               c.username AS authorUsername, c.display_name AS authorDisplayName
        FROM community_comments cm
        LEFT JOIN contributors c ON c.id = cm.author_id
        WHERE cm.post_id = ?
        ORDER BY cm.created_at DESC
        LIMIT 100
      `).bind(postId).all(),
      env.TPI_DB.prepare(`
        SELECT cr.id, cr.reaction, cr.created_at AS createdAt,
               c.username AS contributorUsername, c.display_name AS contributorDisplayName
        FROM community_reactions cr
        LEFT JOIN contributors c ON c.id = cr.contributor_id
        WHERE cr.target_type = 'post' AND cr.target_id = ?
        ORDER BY cr.created_at DESC
        LIMIT 100
      `).bind(postId).all()
    ]);
    return json({
      post,
      comments: comments.results || [],
      reactions: reactions.results || [],
      reports: [],
      reportsAvailable: false,
      reportsNote: "No community-post report table or supported report contract is present; video and private-message reports remain separate."
    }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({ error: "Community post details are unavailable." }, 503);
  }
}

async function handleAdminCommunityComments(request, env) {
  const url = new URL(request.url);
  const requestedStatus = clean(url.searchParams.get("status")).toLowerCase();
  const status = ["visible", "deleted", "all"].includes(requestedStatus) ? requestedStatus : "visible";
  const search = clean(url.searchParams.get("search")).slice(0, 100);
  const author = clean(url.searchParams.get("author")).slice(0, 80);
  const from = clean(url.searchParams.get("from"));
  const to = clean(url.searchParams.get("to"));
  const requestedSort = clean(url.searchParams.get("sort")).toLowerCase();
  const sort = requestedSort === "updated" ? "updated" : "created";
  const direction = clean(url.searchParams.get("direction")).toLowerCase() === "asc" ? "ASC" : "DESC";
  const sortColumn = sort === "updated" ? "cm.updated_at" : "cm.created_at";
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "25", 10) || 25, 100));
  const where = [];
  const binds = [];
  if (status !== "all") { where.push("cm.status = ?"); binds.push(status); }
  if (search) {
    where.push("(cm.body LIKE ? OR cp.title LIKE ? OR c.username LIKE ? OR c.display_name LIKE ?)");
    const like = `%${search}%`;
    binds.push(like, like, like, like);
  }
  if (author) { where.push("(c.username LIKE ? OR c.display_name LIKE ?)"); binds.push(`%${author}%`, `%${author}%`); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push("cm.created_at >= ?"); binds.push(`${from}T00:00:00`); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push("cm.created_at <= ?"); binds.push(`${to}T23:59:59`); }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  try {
    const count = await env.TPI_DB.prepare(`
      SELECT COUNT(*) AS total
      FROM community_comments cm
      LEFT JOIN community_posts cp ON cp.id = cm.post_id
      LEFT JOIN contributors c ON c.id = cm.author_id
      ${whereSql}
    `).bind(...binds).first();
    const { results } = await env.TPI_DB.prepare(`
      SELECT cm.id, cm.post_id AS postId, substr(cm.body, 1, 240) AS preview,
             cm.status, cm.created_at AS createdAt,
             cp.title AS postTitle, cp.status AS postStatus,
             c.username AS authorUsername, c.display_name AS authorDisplayName
      FROM community_comments cm
      LEFT JOIN community_posts cp ON cp.id = cm.post_id
      LEFT JOIN contributors c ON c.id = cm.author_id
      ${whereSql}
      ORDER BY ${sortColumn} ${direction}
      LIMIT ? OFFSET ?
    `).bind(...binds, pageSize, (page - 1) * pageSize).all();
    const total = Number(count?.total || 0);
    return json({ comments: results || [], pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }, filters: { status, search, author, from, to, sort, direction: direction.toLowerCase() }, metadataOnly: true });
  } catch (error) {
    return json({ comments: [], pagination: { page, pageSize, total: 0, totalPages: 0 }, filters: { status, search, author, from, to, sort, direction: direction.toLowerCase() }, metadataOnly: true, status: "community_comments_unavailable" }, 503);
  }
}

async function handleAdminCommunityCommentDetail(path, env) {
  const commentId = clean(decodeURIComponent(path.match(/^\/admin\/community\/comments\/([^/]+)$/)?.[1] || ""));
  if (!commentId) return json({ error: "Comment id is required." }, 400);
  try {
    const comment = await env.TPI_DB.prepare(`
      SELECT cm.id, cm.post_id AS postId, cm.body, cm.status,
             cm.created_at AS createdAt, cm.updated_at AS updatedAt,
             c.username AS authorUsername, c.display_name AS authorDisplayName,
             c.role AS authorRole, cp.title AS postTitle, cp.body AS postBody,
             cp.status AS postStatus, cp.author_id AS postAuthorId
      FROM community_comments cm
      LEFT JOIN contributors c ON c.id = cm.author_id
      LEFT JOIN community_posts cp ON cp.id = cm.post_id
      WHERE cm.id = ?
    `).bind(commentId).first();
    if (!comment) return json({ error: "Community comment was not found." }, 404);
    const reactions = await env.TPI_DB.prepare(`
      SELECT cr.id, cr.reaction, cr.created_at AS createdAt,
             c.username AS contributorUsername, c.display_name AS contributorDisplayName
      FROM community_reactions cr
      LEFT JOIN contributors c ON c.id = cr.contributor_id
      WHERE cr.target_type = 'comment' AND cr.target_id = ?
      ORDER BY cr.created_at DESC
      LIMIT 100
    `).bind(commentId).all();
    return json({
      comment,
      reactions: reactions.results || [],
      replies: [],
      repliesAvailable: false,
      repliesNote: "Community comments do not have a parent-comment/reply field in the current TPI schema; replies are not represented as a supported administrative relationship.",
      reports: [],
      reportsAvailable: false,
      reportsNote: "No community-comment report table or supported report contract is present; video and private-message reports remain separate."
    }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return json({ error: "Community comment details are unavailable." }, 503);
  }
}

async function handleMarkAllNotificationsRead(request, env, user) {
  const result = await env.TPI_DB.prepare(
    "UPDATE member_notifications SET read_at = datetime('now') WHERE contributor_id = ? AND read_at IS NULL"
  ).bind(user.id).run();
  return json({ ok: true, updated: (result.meta && result.meta.changes) || 0 }, 200, { "Cache-Control": "no-store" });
}

async function handleListNotifications(env, user) {
  const prefs = parseNotificationPrefs(user.notification_prefs);
  const { results } = await env.TPI_DB.prepare(`
    SELECT id, title, body, action_href AS actionHref, type, created_by AS createdBy, read_at AS readAt, created_at AS createdAt
    FROM member_notifications
    WHERE contributor_id = ?
    ORDER BY read_at IS NOT NULL ASC, created_at DESC
    LIMIT 100
  `).bind(user.id).all();
  const notifications = await enrichCommunityNotificationTargets(env, (results || []).map(notification => ({ ...notification, read: Boolean(notification.readAt) })));

  const chatNotifications = prefs.chat ? await getChatNotifications(env, user) : [];
  const allNotifications = notifications.concat(chatNotifications).sort((a, b) => {
    const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (a.read !== b.read) return a.read ? 1 : -1;
    return bTime - aTime;
  }).slice(0, 100);

  return json({ notifications: allNotifications.map(({ createdBy, ...notification }) => notification) }, 200, { "Cache-Control": "no-store" });
}

async function enrichCommunityNotificationTargets(env, notifications) {
  return Promise.all((notifications || []).map(async notification => {
    const title = String(notification.title || "");
    const isCommentNotification = notification.type === "community_comment" || /commented on a community post/i.test(title);
    if (!isCommentNotification || !notification.createdBy || !notification.actionHref || /[?&]comment=/.test(String(notification.actionHref))) return notification;

    const postMatch = String(notification.actionHref).match(/#post-([^&]+)/i);
    if (!postMatch) return notification;
    let postId = "";
    try { postId = decodeURIComponent(postMatch[1]); } catch (error) { postId = postMatch[1]; }
    if (!postId) return notification;

    let comment = null;
    try {
      comment = await env.TPI_DB.prepare(`
        SELECT id
        FROM community_comments
        WHERE post_id = ? AND author_id = ? AND body = ? AND status = 'visible'
        ORDER BY created_at DESC
        LIMIT 1
      `).bind(postId, notification.createdBy, notification.body || "").first();
    } catch (error) {
      return notification;
    }
    if (!comment?.id) return notification;

    const rawHref = String(notification.actionHref);
    const hashIndex = rawHref.indexOf("#");
    const base = hashIndex >= 0 ? rawHref.slice(0, hashIndex) : rawHref;
    const hash = hashIndex >= 0 ? rawHref.slice(hashIndex) : `#post-${encodeURIComponent(postId)}`;
    const separator = base.includes("?") ? "&" : "?";
    return { ...notification, actionHref: `${base}${separator}post=${encodeURIComponent(postId)}&comment=${encodeURIComponent(comment.id)}${hash}` };
  }));
}

async function getChatNotifications(env, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT c.id AS conversationId, c.title, c.direct,
           m.id AS messageId, m.body, m.created_at AS createdAt,
           sender.id AS senderId, sender.username AS senderUsername, sender.display_name AS senderDisplayName,
           rs.last_read_at AS lastReadAt
    FROM conversations c
    JOIN conversation_participants cp ON cp.conversation_id = c.id
    JOIN messages m ON m.conversation_id = c.id AND m.deleted_at IS NULL
    JOIN contributors sender ON sender.id = m.contributor_id
    LEFT JOIN message_read_state rs ON rs.conversation_id = c.id AND rs.contributor_id = ?
    WHERE cp.contributor_id = ?
      AND m.contributor_id != ?
      AND m.created_at > COALESCE(rs.last_read_at, '1970-01-01')
      AND (cp.muted_until IS NULL OR cp.muted_until <= CURRENT_TIMESTAMP)
      AND NOT EXISTS (
        SELECT 1 FROM member_restrictions mr
        WHERE mr.restrictor_id = ? AND mr.restricted_id = m.contributor_id
      )
    ORDER BY m.created_at DESC
  `).bind(user.id, user.id, user.id, user.id).all();

  const seen = new Set();
  const notifications = [];
  for (const row of results || []) {
    const conversationId = row.conversationId;
    if (seen.has(conversationId)) continue;
    seen.add(conversationId);
    const preview = String(row.body || "").slice(0, 120);
    const senderName = row.senderDisplayName || row.senderUsername || "Someone";
    notifications.push({
      id: `chat-${conversationId}`,
      title: `${senderName} sent you a message`,
      body: preview ? `"${preview}"` : "New chat message",
      actionHref: "#messenger",
      type: "chat",
      read: false,
      createdAt: row.createdAt,
      conversationId: conversationId,
      chat: true
    });
  }
  return notifications;
}

async function handleNotificationUnreadCount(env, user) {
  const row = await env.TPI_DB.prepare(`
    SELECT COUNT(*) AS unreadCount
    FROM member_notifications
    WHERE contributor_id = ? AND read_at IS NULL
  `).bind(user.id).first();
  const tableCount = Number(row?.unreadCount || 0);
  const chatCount = await getChatUnreadCount(env, user);
  return json({ unreadCount: tableCount + chatCount });
}

async function getChatUnreadCount(env, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT COUNT(DISTINCT c.id) AS count
    FROM conversations c
    JOIN conversation_participants cp ON cp.conversation_id = c.id
    WHERE cp.contributor_id = ?
      AND (cp.muted_until IS NULL OR cp.muted_until <= CURRENT_TIMESTAMP)
      AND EXISTS (
        SELECT 1 FROM messages m
        WHERE m.conversation_id = c.id AND m.deleted_at IS NULL AND m.contributor_id != ?
          AND m.created_at > COALESCE((SELECT last_read_at FROM message_read_state WHERE conversation_id = c.id AND contributor_id = ?), '1970-01-01')
          AND NOT EXISTS (
            SELECT 1 FROM member_restrictions mr
            WHERE mr.restrictor_id = ? AND mr.restricted_id = m.contributor_id
          )
      )
  `).bind(user.id, user.id, user.id, user.id).all();
  return Number((results && results[0] && results[0].count) || 0);
}

async function handleMarkNotificationRead(path, env, user) {
  const id = clean(decodeURIComponent(path.match(/^\/notifications\/([^/]+)\/read$/)?.[1] || ""));
  if (!id) return json({ error: "Notification id is required." }, 400);

  if (String(id).startsWith("chat-")) {
    const conversationId = id.slice(5);
    const access = await requireConversationAccess(env, conversationId, user);
    if (!access) return json({ error: "Conversation not found." }, 404);
    const latest = await env.TPI_DB.prepare(`
      SELECT id FROM messages WHERE conversation_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1
    `).bind(conversationId).first();
    const now = new Date().toISOString();
    await env.TPI_DB.prepare(`
      INSERT INTO message_read_state (conversation_id, contributor_id, last_read_message_id, last_read_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(conversation_id, contributor_id) DO UPDATE SET
        last_read_message_id = excluded.last_read_message_id,
        last_read_at = excluded.last_read_at
    `).bind(conversationId, user.id, latest ? latest.id : null, now).run();
    // Clear hidden state so conversation reappears in CHATS when notification is opened
    await env.TPI_DB.prepare(`
      UPDATE conversation_participants SET hidden_at = NULL, archived_at = NULL
      WHERE conversation_id = ? AND contributor_id = ?
    `).bind(conversationId, user.id).run();
    return json({ ok: true, id });
  }

  await env.TPI_DB.prepare(`
    UPDATE member_notifications
    SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
    WHERE id = ? AND contributor_id = ?
  `).bind(id, user.id).run();
  return json({ ok: true, id });
}

async function handleAdminGetSettings(env) {
  return json({ settings: await getSiteSettings(env) });
}

async function handleAdminUpdateSettings(request, env, user) {
  const data = await readJson(request);
  const allowed = [
    "autoRestrictUnverifiedEmail",
    "requireVerifiedEmailToPost",
    "requireVerifiedEmailToComment",
    "requireVerifiedEmailToMessage"
  ];
  const pairs = {
    autoRestrictUnverifiedEmail: "auto_restrict_unverified_email",
    requireVerifiedEmailToPost: "require_verified_email_to_post",
    requireVerifiedEmailToComment: "require_verified_email_to_comment",
    requireVerifiedEmailToMessage: "require_verified_email_to_message"
  };
  for (const key of allowed) {
    if (!(key in data)) continue;
    await env.TPI_DB.prepare(`
      INSERT INTO site_settings (key, value, updated_by, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP
    `).bind(pairs[key], data[key] ? "1" : "0", user.id).run();
  }
  await writeAdminAuditLog(env, user, "site.settings_updated", "site_settings", "general", {
    keys: allowed.filter(key => key in data)
  });
  return json({ settings: await getSiteSettings(env) });
}

async function handleAdminMemberActivity(path, request, env) {
  const username = clean(decodeURIComponent(path.match(/^\/admin\/members\/([^/]+)\/activity$/)?.[1] || ""));
  if (!username) return json({ error: "Member username is required." }, 400);
  const member = await getUserByUsername(env, username);
  if (!member) return json({ error: "Member was not found." }, 404);
  const activityUrl = new URL(request.url);
  const activityPage = Math.max(1, Math.min(parseInt(activityUrl.searchParams.get("page") || "1", 10) || 1, 10000));
  const activityPageSize = Math.max(1, Math.min(parseInt(activityUrl.searchParams.get("pageSize") || "25", 10) || 25, 100));
  const activityOffset = (activityPage - 1) * activityPageSize;

  const { results: postResults } = await env.TPI_DB.prepare(`
    SELECT
      cp.id,
      cp.body,
      cp.status,
      cp.created_at AS createdAt,
      cc.title AS categoryTitle
    FROM community_posts cp
    LEFT JOIN community_categories cc ON cc.id = cp.category_id
    WHERE cp.author_id = ?
    ORDER BY cp.created_at DESC
    LIMIT ? OFFSET ?
  `).bind(member.id, activityPageSize, activityOffset).all();

  const { results: commentResultsRows } = await env.TPI_DB.prepare(`
    SELECT
      cm.id,
      cm.body,
      cm.status,
      cm.created_at AS createdAt
    FROM community_comments cm
    WHERE cm.author_id = ?
    ORDER BY cm.created_at DESC
    LIMIT ? OFFSET ?
  `).bind(member.id, activityPageSize, activityOffset).all();

  const { results: videoResults } = await env.TPI_DB.prepare(`
    SELECT id, slug, title, category, status, published_at AS publishedAt, created_at AS createdAt, thumbnail, video_url AS videoUrl
    FROM tpi_videos
    WHERE created_by = ?
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `).bind(member.id, activityPageSize, activityOffset).all();

  const { results: articleResults } = await env.TPI_DB.prepare(`
    SELECT id, destination, href, title, subtitle, article_type AS contributionType, author, source, labels, status, created_at AS createdAt, updated_at AS updatedAt
    FROM articles
    WHERE created_by = ? OR lower(author) IN (lower(?), lower(?))
    ORDER BY COALESCE(updated_at, created_at) DESC
    LIMIT ? OFFSET ?
  `).bind(member.id, member.display_name || "", member.username || "", activityPageSize, activityOffset).all();

  const { results: commentResults } = await env.TPI_DB.prepare(`
    SELECT id, page_id AS pageId, parent_id AS parentId, name, author_title AS authorTitle, text, status, created_at AS createdAt
    FROM comments
    WHERE contributor_id = ?
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `).bind(member.id, activityPageSize, activityOffset).all();

  const { results: videoCommentResults } = await env.TPI_DB.prepare(`
    SELECT vc.id, vc.video_id AS videoId, vc.body, vc.status, vc.created_at AS createdAt, tv.slug AS videoSlug, tv.title AS videoTitle
    FROM video_comments vc
    LEFT JOIN tpi_videos tv ON tv.id = vc.video_id
    WHERE vc.contributor_id = ?
    ORDER BY vc.created_at DESC
    LIMIT ? OFFSET ?
  `).bind(member.id, activityPageSize, activityOffset).all();

  const [communityReactionRows, articleReactionRows, videoReactionRows, videoReportRows, messengerReportRows, moderationHistoryRows] = await Promise.all([
    env.TPI_DB.prepare(`
      SELECT cr.id, cr.target_type AS targetType, cr.target_id AS targetId,
             cr.reaction, cr.created_at AS createdAt,
             CASE WHEN cr.target_type = 'post' THEN cp.title ELSE substr(cc.body, 1, 180) END AS label,
             CASE WHEN cr.target_type = 'post' THEN '/member-home?member=1#post-' || cr.target_id
                  ELSE '/member-home?member=1#post-' || cc.post_id END AS contentHref
      FROM community_reactions cr
      LEFT JOIN community_posts cp ON cr.target_type = 'post' AND cp.id = cr.target_id
      LEFT JOIN community_comments cc ON cr.target_type = 'comment' AND cc.id = cr.target_id
      WHERE cr.contributor_id = ?
      ORDER BY cr.created_at DESC
      LIMIT ? OFFSET ?
    `).bind(member.id, activityPageSize, activityOffset).all().catch(() => ({ results: [] })),
    env.TPI_DB.prepare(`
      SELECT ar.id, 'article' AS targetType, ar.page_id AS targetId,
             ar.reaction, ar.created_at AS createdAt, ar.page_id AS label,
             NULL AS contentHref
      FROM article_reactions ar
      WHERE ar.contributor_id = ?
      ORDER BY ar.created_at DESC
      LIMIT ? OFFSET ?
    `).bind(member.id, activityPageSize, activityOffset).all().catch(() => ({ results: [] })),
    env.TPI_DB.prepare(`
      SELECT vr.id, 'video' AS targetType, vr.video_id AS targetId,
             vr.reaction, vr.created_at AS createdAt, tv.title AS label,
             '/tpi-video.html?id=' || vr.video_id AS contentHref
      FROM video_reactions vr
      LEFT JOIN tpi_videos tv ON tv.id = vr.video_id
      WHERE vr.contributor_id = ?
      ORDER BY vr.created_at DESC
      LIMIT ? OFFSET ?
    `).bind(member.id, activityPageSize, activityOffset).all().catch(() => ({ results: [] })),
    env.TPI_DB.prepare(`
      SELECT vr.id, 'video' AS reportType, vr.video_id AS contentId,
             tv.title AS contentLabel, vr.reason, vr.details AS description,
             vr.status, vr.created_at AS createdAt, vr.reviewed_at AS reviewedAt,
             'submitted' AS memberRelation
      FROM video_reports vr
      LEFT JOIN tpi_videos tv ON tv.id = vr.video_id
      WHERE vr.contributor_id = ?
      ORDER BY vr.created_at DESC
      LIMIT ? OFFSET ?
    `).bind(member.id, activityPageSize, activityOffset).all().catch(() => ({ results: [] })),
    env.TPI_DB.prepare(`
      SELECT mr.id, 'messenger' AS reportType, 'private-conversation' AS contentType,
             mr.reason, mr.status, mr.created_at AS createdAt, mr.reviewed_at AS reviewedAt,
             CASE WHEN mr.reporter_id = ? THEN 'submitted' ELSE 'reported' END AS memberRelation,
             'message evidence is report-scoped and not included in member activity' AS evidenceNote
      FROM messenger_reports mr
      WHERE mr.reporter_id = ? OR mr.reported_contributor_id = ?
      ORDER BY mr.created_at DESC
      LIMIT ? OFFSET ?
    `).bind(member.id, member.id, member.id, activityPageSize, activityOffset).all().catch(() => ({ results: [] })),
    env.TPI_DB.prepare(`
      SELECT id, action, actor_username AS actorUsername, actor_role AS actorRole,
             target_type AS targetType, target_id AS targetId,
             metadata_json AS metadata, created_at AS createdAt
      FROM admin_audit_logs
      WHERE target_type IN ('member', 'contributor') AND target_id = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `).bind(member.username, activityPageSize, activityOffset).all().catch(() => ({ results: [] }))
  ]);

  const communityPostRows = (postResults || []).map(row => ({
    ...row,
    topicId: row.id,
    topicTitle: "Community post",
    topicStatus: row.status
  }));
  const communityCommentRows = (commentResultsRows || []).map(row => ({
    ...row,
    topicId: row.id,
    topicTitle: "Community comment",
    topicStatus: row.status,
    categoryTitle: "Comment"
  }));
  await attachCommunityMedia(env, communityPostRows, "post");
  await attachCommunityMedia(env, communityCommentRows, "comment");
  const posts = communityPostRows.concat(communityCommentRows)
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const photos = posts.flatMap(post => (post.attachments || [])
    .filter(item => item.mediaType === "image")
    .map(item => ({ ...item, postId: post.id, topicTitle: post.topicTitle, createdAt: post.createdAt })));
  const communityVideos = posts.flatMap(post => (post.attachments || [])
    .filter(item => item.mediaType === "video")
    .map(item => ({ ...item, postId: post.id, topicTitle: post.topicTitle, createdAt: post.createdAt })));

  return json({
    member: privateMemberUser(member),
    posts,
    photos,
    communityVideos,
    tpiVideos: videoResults || [],
    articles: articleResults || [],
    comments: commentResults || [],
    videoComments: videoCommentResults || [],
    reactionActivity: [...(communityReactionRows.results || []), ...(articleReactionRows.results || []), ...(videoReactionRows.results || [])]
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))),
    reports: [...(videoReportRows.results || []), ...(messengerReportRows.results || [])]
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))),
    moderationHistory: (moderationHistoryRows.results || []).map(row => ({ ...row, metadata: safeJsonParse(row.metadata) || {} })),
    activityPagination: {
      page: activityPage,
      pageSize: activityPageSize,
      hasMore: {
        posts: (postResults || []).length === activityPageSize,
        comments: (commentResultsRows || []).length === activityPageSize,
        videos: (videoResults || []).length === activityPageSize,
        articles: (articleResults || []).length === activityPageSize,
        reactions: (communityReactionRows.results || []).length + (articleReactionRows.results || []).length + (videoReactionRows.results || []).length >= activityPageSize,
        reports: (videoReportRows.results || []).length + (messengerReportRows.results || []).length >= activityPageSize,
        moderationHistory: (moderationHistoryRows.results || []).length === activityPageSize
      }
    }
  });
}

// ===== Admin: member community activity + post status =====

async function handleAdminListComments(request, env) {
  const url = new URL(request.url);
  const status = clean(url.searchParams.get("status") || "pending");
  const allowedStatus = ["pending", "approved"].includes(status) ? status : "pending";
  const paginated = url.searchParams.has("page") || url.searchParams.has("pageSize");
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const limitSql = paginated ? "LIMIT ? OFFSET ?" : "LIMIT 100";
  const { results } = await env.TPI_DB.prepare(`
    SELECT cm.id, cm.page_id AS pageId, cm.parent_id AS parentId, cm.name, cm.author_title AS authorTitle, c.username AS authorUsername, cm.text, cm.status, cm.created_at AS createdAt
    FROM comments cm
    LEFT JOIN contributors c ON c.id = cm.contributor_id
    WHERE cm.status = ?
    ORDER BY cm.created_at DESC
    ${limitSql}
  `).bind(...(paginated ? [allowedStatus, pageSize, (page - 1) * pageSize] : [allowedStatus])).all();
  if (!paginated) return json({ comments: results });
  const count = await env.TPI_DB.prepare("SELECT COUNT(*) AS total FROM comments WHERE status = ?").bind(allowedStatus).first();
  const total = Number(count?.total || 0);
  return json({ comments: results, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
}

async function handleAdminApproveComment(path, env) {
  const id = clean(decodeURIComponent(path.replace(/^\/admin\/comments\//, "").replace(/\/approve$/, "")));
  if (!id) return json({ error: "Comment id is required." }, 400);
  await env.TPI_DB.prepare("UPDATE comments SET status = 'approved' WHERE id = ?").bind(id).run();
  return json({ ok: true, id });
}

async function handleAdminDeleteComment(path, env) {
  const id = clean(decodeURIComponent(path.replace(/^\/admin\/comments\//, "")));
  if (!id) return json({ error: "Comment id is required." }, 400);
  await env.TPI_DB.prepare("DELETE FROM comments WHERE id = ? OR parent_id = ?").bind(id, id).run();
  return json({ deleted: true, id });
}

async function handleCheckInvite(request, env) {
  const data = await readJson(request);
  const invite = await getOpenInvite(env, clean(data.code));
  if (!invite) return json({ error: "Invite code was not found or has already been used." }, 404);
  return json({ invite: { code: invite.code, role: invite.role } });
}

async function handleRegister(request, env) {
  const data = await readJson(request);
  const communityRulesVersion = clean(data.communityRulesVersion);
  const invite = await getOpenInvite(env, clean(data.inviteCode));
  if (!invite) return json({ error: "Invite code was not found or has already been used." }, 404);

  const username = clean(data.username);
  const password = String(data.password || "");
  if (!communityRulesVersion) return json({ error: "You must agree to the Community Rules before creating an account." }, 400);
  if (!username || !password || !clean(data.displayName)) {
    return json({ error: "Display name, username, and password are required." }, 400);
  }
  if (!isValidUsername(username)) return json({ error: "Username cannot contain spaces. Use letters, numbers, dashes, underscores, periods, or symbols." }, 400);
  if (await getUserByUsername(env, username)) return json({ error: "That username already exists." }, 409);
  const email = clean(data.correspondence || data.email).toLowerCase();
  if (!email || !email.includes("@")) return json({ error: "A valid email address is required." }, 400);
  if (email && await getUserByEmail(env, email)) return json({ error: "That email is already connected to an account." }, 409);
  const inviteAssignment = getInviteAssignment(invite.code);
  const assignedTitle = inviteAssignment?.title || clean(data.title);
  if (isProtectedOrgTitle(data.title) && !inviteAssignment && !["owner", "admin"].includes(invite.role)) {
    return json({ error: "That leadership title is assigned by site leadership." }, 403);
  }

  const id = crypto.randomUUID();
  await env.TPI_DB.batch([
    env.TPI_DB.prepare(`
      INSERT INTO contributors (
        id, username, password_hash, display_name, title, role, correspondence,
        contact_name, phone, address_line1, address_line2, city, state, postal_code,
        affiliation, organization, website, bio, photo_url, comment_signature_enabled, community_rules_version, community_rules_accepted_at, active
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).bind(
      id,
      username,
      await hashPassword(password),
      clean(data.displayName),
      assignedTitle,
      inviteAssignment?.role || invite.role,
      email,
      clean(data.contactName || data.displayName),
      clean(data.phone),
      clean(data.addressLine1),
      clean(data.addressLine2),
      clean(data.city),
      clean(data.state),
      clean(data.postalCode),
      clean(data.affiliation),
      clean(data.organization),
      clean(data.website),
      clean(data.bio).slice(0, 175),
      clean(data.photoUrl),
      data.commentSignatureEnabled === false ? 0 : 1,
      communityRulesVersion,
      new Date().toISOString()
    ),
    env.TPI_DB.prepare("UPDATE invite_codes SET used = 1, used_by = ?, used_at = CURRENT_TIMESTAMP WHERE code = ?").bind(username, invite.code)
  ]);

  return json({ ok: true });
}

async function handleUpdateProfile(request, env, user) {
  const data = await readJson(request);
  if (isProtectedOrgTitle(data.title) && !["owner", "admin"].includes(user.role)) {
    return json({ error: "That leadership title is assigned by site leadership." }, 403);
  }
  const currentCorrespondence = clean(user.correspondence).toLowerCase();
  const submittedCorrespondence = clean(data.correspondence).toLowerCase();
  const correspondence = submittedCorrespondence || currentCorrespondence;
  if (submittedCorrespondence && !submittedCorrespondence.includes("@")) {
    return json({ error: "Enter a valid account email address or leave it blank." }, 400);
  }
  const existingEmailUser = await getUserByEmail(env, correspondence);
  if (existingEmailUser && existingEmailUser.id !== user.id) {
    return json({ error: "That email is already connected to another account." }, 409);
  }
  const photoUrl = Object.hasOwn(data, "photoUrl") ? clean(data.photoUrl) : clean(user.photo_url);
  const profileBannerUrl = Object.hasOwn(data, "profileBannerUrl") ? clean(data.profileBannerUrl) : clean(user.profile_banner_url);
  await env.TPI_DB.prepare(`
    UPDATE contributors SET
      display_name = ?,
      title = ?,
      correspondence = ?,
      contact_name = ?,
      phone = ?,
      address_line1 = ?,
      address_line2 = ?,
      city = ?,
      state = ?,
      postal_code = ?,
      affiliation = ?,
      organization = ?,
      website = ?,
      bio = ?,
      photo_url = ?,
      profile_banner_url = ?,
      comment_signature_enabled = ?,
      chat_color = ?
    WHERE id = ?
  `).bind(
    clean(data.displayName || user.display_name),
    clean(data.title).slice(0, 160),
    correspondence,
    clean(data.contactName || data.displayName || user.display_name),
    clean(data.phone),
    clean(data.addressLine1),
    clean(data.addressLine2),
    clean(data.city),
    clean(data.state),
    clean(data.postalCode),
    clean(data.affiliation),
    clean(data.organization),
    clean(data.website),
    clean(data.bio).slice(0, 175),
    photoUrl,
    profileBannerUrl,
    data.commentSignatureEnabled === false ? 0 : 1,
    normalizeChatColor(data.chatColor || user.chat_color),
    user.id
  ).run().catch(async error => {
    if (!String(error.message || "").includes("chat_color")) throw error;
    await env.TPI_DB.prepare(`
      UPDATE contributors SET
        display_name = ?,
        title = ?,
        correspondence = ?,
        contact_name = ?,
        phone = ?,
        address_line1 = ?,
        address_line2 = ?,
        city = ?,
        state = ?,
        postal_code = ?,
        affiliation = ?,
        organization = ?,
        website = ?,
        bio = ?,
        photo_url = ?,
        profile_banner_url = ?,
        comment_signature_enabled = ?
      WHERE id = ?
    `).bind(
      clean(data.displayName || user.display_name),
      clean(data.title).slice(0, 160),
      correspondence,
      clean(data.contactName || data.displayName || user.display_name),
      clean(data.phone),
      clean(data.addressLine1),
      clean(data.addressLine2),
      clean(data.city),
      clean(data.state),
      clean(data.postalCode),
      clean(data.affiliation),
      clean(data.organization),
      clean(data.website),
      clean(data.bio).slice(0, 175),
      photoUrl,
      profileBannerUrl,
      data.commentSignatureEnabled === false ? 0 : 1,
      user.id
    ).run();
  });
  if (correspondence !== currentCorrespondence) {
    await env.TPI_DB.prepare("UPDATE contributors SET email_verified = 0 WHERE id = ?").bind(user.id).run();
  }
  const updated = await env.TPI_DB.prepare("SELECT * FROM contributors WHERE id = ?").bind(user.id).first();
  return json({ user: privateMemberUser(updated) });
}

async function handleUpdateUsername(request, env, user) {
  const data = await readJson(request);
  const username = clean(data.username);
  if (!isValidUsername(username)) {
    return json({ error: "Username cannot contain spaces. Use letters, numbers, dashes, underscores, periods, or symbols." }, 400);
  }
  if (username === user.username) return json({ user: privateMemberUser(user) });
  const existing = await getUserByUsername(env, username);
  if (existing) return json({ error: "That username already exists." }, 409);

  await env.TPI_DB.prepare("UPDATE contributors SET username = ? WHERE id = ?")
    .bind(username, user.id)
    .run();
  await env.TPI_DB.prepare("UPDATE invite_codes SET used_by = ? WHERE used_by = ?")
    .bind(username, user.username)
    .run();

  const updated = await env.TPI_DB.prepare("SELECT * FROM contributors WHERE id = ?").bind(user.id).first();
  return json({ user: privateMemberUser(updated) });
}

async function handleChangePassword(request, env, user) {
  const data = await readJson(request);
  const currentPassword = String(data.currentPassword || "");
  const newPassword = String(data.newPassword || "");
  if (!currentPassword || !newPassword) return json({ error: "Current password and new password are required." }, 400);
  if (newPassword.length < 8) return json({ error: "New password must be at least 8 characters." }, 400);
  if (user.password_hash !== await hashPassword(currentPassword)) return json({ error: "Current password did not match." }, 401);

  await env.TPI_DB.prepare("UPDATE contributors SET password_hash = ? WHERE id = ?")
    .bind(await hashPassword(newPassword), user.id)
    .run();
  return json({ ok: true });
}

async function handleProfilePhotoUpload(request, env, user) {
  if (!env.TPI_MEDIA) return json({ error: "R2 media bucket binding TPI_MEDIA is not configured yet." }, 501);
  const upload = await readUploadFile(request);
  if (!upload) return json({ error: "Choose a profile photo to upload." }, 400);
  upload.type = profileImageContentType(upload);
  if (!upload.type) return json({ error: "Profile photo must be a JPG, PNG, WEBP, GIF, or AVIF image." }, 400);
  if (upload.size > 12 * 1024 * 1024) return json({ error: "Profile photo must be 12 MB or smaller." }, 413);

  const key = makeMediaKey("profiles", user.username, upload.name, upload.type);
  await env.TPI_MEDIA.put(key, upload.body, {
    httpMetadata: { contentType: upload.type },
    customMetadata: { contributorId: user.id, purpose: "profile-photo", originalName: upload.name }
  });
  await recordMemberUpload(env, user, key, upload);
  const url = `/api/media/${key}`;
  await env.TPI_DB.prepare("UPDATE contributors SET photo_url = ? WHERE id = ?").bind(url, user.id).run();
  const updated = await env.TPI_DB.prepare("SELECT * FROM contributors WHERE id = ?").bind(user.id).first();
  return json({ url, key, user: privateMemberUser(updated) });
}

async function handleProfileBannerUpload(request, env, user) {
  if (!env.TPI_MEDIA) return json({ error: "R2 media bucket binding TPI_MEDIA is not configured yet." }, 501);
  const upload = await readUploadFile(request);
  if (!upload) return json({ error: "Choose a profile banner to upload." }, 400);
  upload.type = profileImageContentType(upload);
  if (!upload.type) return json({ error: "Profile banner must be a JPG, PNG, WEBP, GIF, or AVIF image." }, 400);
  if (upload.size > 12 * 1024 * 1024) return json({ error: "Profile banner must be 12 MB or smaller." }, 413);

  const key = makeMediaKey("profile-banners", user.username, upload.name, upload.type);
  await env.TPI_MEDIA.put(key, upload.body, {
    httpMetadata: { contentType: upload.type },
    customMetadata: { contributorId: user.id, purpose: "profile-banner", originalName: upload.name }
  });
  await recordMemberUpload(env, user, key, upload);
  const url = `/api/media/${key}`;
  await env.TPI_DB.prepare("UPDATE contributors SET profile_banner_url = ? WHERE id = ?").bind(url, user.id).run();
  const updated = await env.TPI_DB.prepare("SELECT * FROM contributors WHERE id = ?").bind(user.id).first();
  return json({ url, key, user: privateMemberUser(updated) });
}

async function handleArticleMediaUpload(request, env, user) {
  return handleMediaUpload(request, env, user, "articles", "article-media");
}

async function handleCommunityMediaUpload(request, env, user) {
  return handleMediaUpload(request, env, user, "community", "community-media", [
    "image/",
    "video/",
    "application/pdf",
    "application/json",
    "application/rtf",
    "application/msword",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.oasis.opendocument.text",
    "application/zip",
    "text/plain",
    "text/csv",
    "application/octet-stream"
  ]);
}

async function handleMessengerMediaUpload(request, env, user) {
  return handleMediaUpload(request, env, user, "messenger", "messenger-media", ["image/", "video/", "audio/", "application/pdf", "text/plain", "application/zip", "application/octet-stream"]);
}

async function handleMediaUpload(request, env, user, area, purpose, allowedTypes) {
  if (!env.TPI_MEDIA) return json({ error: "R2 media bucket binding TPI_MEDIA is not configured yet." }, 501);
  const upload = await readUploadFile(request);
  if (!upload) return json({ error: "Choose a media file to upload." }, 400);
  upload.type = normalizeUploadContentType(upload);

  const allowed = allowedTypes || [
    "image/",
    "video/",
    "audio/",
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain"
  ];
  if (!allowed.some(prefix => upload.type === prefix || upload.type.startsWith(prefix))) {
    return json({ error: "That file type is not allowed for this upload." }, 400);
  }
  const maxBytes = upload.type.startsWith("audio/") ? 10 * 1024 * 1024 : 25 * 1024 * 1024;
  if (upload.size > maxBytes) {
    const sizeMessage = upload.type.startsWith("audio/")
      ? "Voice messages must be 10 MB or smaller."
      : purpose === "community-media"
        ? "Community attachments must be 25 MB or smaller."
        : purpose === "messenger-media"
          ? "Messenger attachments must be 25 MB or smaller."
        : "Messenger photos and videos must be 25 MB or smaller.";
    return json({ error: sizeMessage }, 413);
  }

  const key = makeMediaKey(area, user.username, upload.name, upload.type);
  await env.TPI_MEDIA.put(key, upload.body, {
    httpMetadata: { contentType: upload.type },
    customMetadata: { contributorId: user.id, purpose, originalName: upload.name }
  });
  const libraryId = await recordMemberUpload(env, user, key, upload);
  return json({ id: libraryId, url: `/api/media/${key}`, key, contentType: upload.type, name: upload.name });
}

async function hasMessengerMediaAccess(env, url, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT conversation_id AS conversationId, attachments
    FROM messages
    WHERE deleted_at IS NULL AND attachments IS NOT NULL
    ORDER BY created_at DESC
    LIMIT 5000
  `).all();
  // Do the URL comparison after JSON parsing. Besides avoiding wildcard
  // interpretation in SQLite, this keeps a media filename containing `%` or
  // `_` from changing the authorization query or throwing a D1 error.
  for (const row of results || []) {
    const attachments = safeJsonParse(row.attachments);
    if (!Array.isArray(attachments) || !attachments.some(item => item?.url === url)) continue;
    if (await requireConversationAccess(env, row.conversationId, user)) return true;
  }
  return false;
}

// StudioFlow keeps private workspace media in two R2 prefixes. Neither may be
// read through the shared media route by URL knowledge alone: an object key is
// a locator, never a credential. Ownership is proven only from records the
// server wrote — the D1 asset row created with the object, or the object's own
// customMetadata — and every other requester receives the same not-found
// response as a missing object so the prefix cannot be enumerated.
//
// There is no Studio/workspace membership table today: a Studio and its media
// are owner-scoped (`studio_workspaces.owner_id`, `studio_media_assets.owner_id`),
// so "authorized workspace member" currently resolves to the owner only.
const STUDIO_MEDIA_OWNER_TABLES = Object.freeze({
  "studio-media/": "studio_media_assets",
  "studio-notes/": "studio_note_attachments"
});

function studioMediaOwnerTable(key) {
  return Object.keys(STUDIO_MEDIA_OWNER_TABLES).find(prefix => key.startsWith(prefix)) || "";
}

async function hasProtectedStudioMediaAccess(env, key, user) {
  const table = studioMediaOwnerTable(key);
  if (!table || !user) return false;
  try {
    const row = await env.TPI_DB.prepare(
      `SELECT owner_id AS ownerId FROM ${table} WHERE object_key = ? LIMIT 1`
    ).bind(key).first();
    if (row && row.ownerId === user.id) return true;
  } catch (error) {
    // An environment without the additive StudioFlow schema proves nothing
    // from D1; fall through to the object metadata check and otherwise deny.
  }
  try {
    if (!env.TPI_MEDIA || typeof env.TPI_MEDIA.head !== "function") return false;
    const metadata = await env.TPI_MEDIA.head(key);
    return Boolean(metadata) && metadata.customMetadata?.ownerId === user.id;
  } catch (error) {
    return false;
  }
}

async function handleMediaRequest(path, env, request) {
  if (!env.TPI_MEDIA) return json({ error: "R2 media bucket binding TPI_MEDIA is not configured yet." }, 501);
  const key = decodeURIComponent(path.replace(/^\/media\//, ""));
  if (!key || key.includes("..")) return json({ error: "Media key is invalid." }, 400);
  if (key.startsWith("messenger/")) {
    const user = await getSessionUser(request, env);
    if (!user) return json({ error: "Member login required." }, 401, { "Cache-Control": "private, no-store" });
    const url = `/api/media/${key}`;
    if (!await hasMessengerMediaAccess(env, url, user)) {
      return json({ error: "Media file not found." }, 404, { "Cache-Control": "private, no-store" });
    }
  }
  if (key.startsWith("private-library/")) {
    const user = await getSessionUser(request, env);
    if (!user) return json({ error: "Member login required." }, 401, { "Cache-Control": "private, no-store" });
    const metadata = await env.TPI_MEDIA.head(key);
    if (!metadata || metadata.customMetadata?.contributorId !== user.id) return json({ error: "Media file not found." }, 404, { "Cache-Control": "private, no-store" });
  }
  const protectedStudioPrefix = studioMediaOwnerTable(key);
  if (protectedStudioPrefix) {
    const user = await getSessionUser(request, env);
    if (!user) return json({ error: "Member login required." }, 401, { "Cache-Control": "private, no-store" });
    if (!await hasProtectedStudioMediaAccess(env, key, user)) {
      return json({ error: "Media file not found." }, 404, { "Cache-Control": "private, no-store" });
    }
  }
  // Every Studio recovery snapshot is now server-stamped with both ownership
  // fields. Do not fall back to public delivery when either field is absent:
  // the key is a locator, never an authorization credential.
  let ownerStampedSnapshot = false;
  if (key.startsWith(`${STUDIO_RECOVERY_SNAPSHOT_PREFIX}/`)) {
    if (typeof env.TPI_MEDIA.head !== "function") {
      return json({ error: "Recovery snapshot metadata is unavailable." }, 501, { "Cache-Control": "private, no-store" });
    }
    let metadata = null;
    try { metadata = await env.TPI_MEDIA.head(key); } catch (error) { metadata = null; }
    const snapshotOwnerId = metadata?.customMetadata?.ownerId || "";
    const snapshotWorkspaceId = metadata?.customMetadata?.workspaceId || "";
    const user = await getSessionUser(request, env);
    if (!user) return json({ error: "Member login required." }, 401, { "Cache-Control": "private, no-store" });
    if (!snapshotOwnerId || !snapshotWorkspaceId || snapshotOwnerId !== user.id) {
      return json({ error: "Media file not found." }, 404, { "Cache-Control": "private, no-store" });
    }
    ownerStampedSnapshot = true;
  }
  const object = await env.TPI_MEDIA.get(key);
  if (!object) return json({ error: "Media file not found." }, 404);
  const headers = new Headers();
  // A small number of older R2 objects were written with incomplete or
  // browser-specific metadata. Do not let one malformed metadata record turn
  // an otherwise valid private attachment into a Worker 1101 response.
  try { object.writeHttpMetadata(headers); } catch (error) {}
  if (!headers.get("Content-Type")) {
    const inferredType = mediaContentTypeFromKey(key);
    if (inferredType) headers.set("Content-Type", inferredType);
  }
  // Owner-scoped StudioFlow media must never enter a shared cache, or a cached
  // authorized response would become the anonymous bypass this boundary is
  // closing.
  headers.set("Cache-Control", key.startsWith("private-library/") || protectedStudioPrefix || ownerStampedSnapshot ? "private, no-store" : "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'none'");
  return new Response(object.body, { headers });
}

async function handleCreateArticle(request, env, user) {
  const data = await readJson(request);
  const id = clean(data.id || crypto.randomUUID());
  const status = data.status === "published" ? "published" : "draft";
  const href = clean(data.href || `published-article.html?id=${encodeURIComponent(id)}`);
  const destination = clean(data.destination);
  const title = clean(data.title || "Untitled Content");
  if (status === "published" && (!title || title.toLowerCase().startsWith("untitled"))) {
    return json({ error: "A real title is required before publishing." }, 400);
  }
  const subtitle = clean(data.subtitle);
  const contributionType = clean(data.contributionType || data.articleType || "Research Paper");
  const author = clean(data.author);
  const source = clean(data.source);
  const labels = clean(data.labels);
  const existingArticle = await env.TPI_DB.prepare("SELECT status, created_by, editorial_status, destination, article_type FROM articles WHERE id = ?").bind(id).first();
  if (isLeadershipOnlyEducationDestination(destination)
      || isLeadershipOnlyEducationDestination(existingArticle?.destination)
      || contributionType.toLowerCase() === "tpi video"
      || String(existingArticle?.article_type || "").toLowerCase() === "tpi video") {
    if (!await hasEducationLeadershipAccess(env, user)) {
      return json({ error: "Only designated TPI leadership can create or edit Ghostology and TPI Videos content.", code: "education_leadership_required" }, 403);
    }
  }
  // Standard Education contributions belong to the contributor who creates
  // them. A draft is an authoring state, not a pre-publication approval gate.
  // Administrative moderation remains available separately for content that
  // violates TPI standards after it is posted.
  const editorialManager = await hasEditorialContentManagementAccess(env, user);
  // Members keep ownership of their own work. Owner, Executive, Full
  // Administrator, and Administrator appointments may manage another author's
  // content, but ownership is never transferred through this endpoint.
  if (existingArticle && existingArticle.created_by !== user.id && !editorialManager) {
    return json({ error: "This article belongs to another contributor." }, 403);
  }
  // Contributor access includes the ability to publish. Preserve an existing
  // workflow state for historical rows, but do not require a review round or
  // refuse direct publication from the normal contributor path.
  const storedStatus = status;
  const editorialStatus = existingArticle?.editorial_status || "legacy";
  const upsertResult = await env.TPI_DB.prepare(`
    INSERT INTO articles (id, destination, href, title, subtitle, article_type, author, source, body_html, article_html, labels, status, editorial_status, created_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      destination = excluded.destination,
      href = excluded.href,
      title = excluded.title,
      subtitle = excluded.subtitle,
      article_type = excluded.article_type,
      author = excluded.author,
      source = excluded.source,
      body_html = excluded.body_html,
      article_html = excluded.article_html,
      labels = excluded.labels,
      status = excluded.status,
      updated_at = CURRENT_TIMESTAMP
    WHERE articles.created_by = excluded.created_by OR ? = 1
  `).bind(
    id,
    destination,
    href,
    title,
    subtitle,
    contributionType,
    author,
    source,
    String(data.bodyHtml || ""),
    String(data.articleHtml || ""),
    labels,
    storedStatus,
    editorialStatus,
    user.id,
    editorialManager ? 1 : 0
  ).run();
  // The conditional WHERE above blocks a race where another account claims the
  // id between the ownership check and the write.
  if (existingArticle && !Number(upsertResult.meta?.changes || 0)) {
    return json({ error: "This article belongs to another contributor." }, 403);
  }

  if (storedStatus === "published" && existingArticle?.status !== "published") {
    await notifyActiveMembers(env, {
      title: `New educational content: ${title}`,
      body: subtitle || `${contributionType} by ${author || user.display_name || user.username}`,
      actionHref: href,
      type: "education",
      createdBy: user.id,
      excludeContributorId: user.id
    });
  }

  if (editorialManager && existingArticle && existingArticle.created_by !== user.id) {
    await writeAdminAuditLog(env, user, "article.updated_by_manager", "article", id, {
      title,
      ownerId: existingArticle.created_by,
      status: storedStatus,
      editorialHistoryPreserved: true
    });
  }

  return json({ article: { id, href, destination, title, subtitle, contributionType, author, source, labels, status: storedStatus, editorialStatus } });
}

async function handleAdminArticles(request, env, actingUser) {
  const url = new URL(request.url);
  const includeContent = url.searchParams.get("includeContent") === "1";
  const search = clean(url.searchParams.get("search")).slice(0, 120);
  const requestedStatus = clean(url.searchParams.get("status")).toLowerCase();
  const status = ["draft", "published", "deleted", "all"].includes(requestedStatus) ? requestedStatus : "all";
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const where = [];
  const binds = [];
  if (status !== "all") {
    where.push("a.status = ?");
    binds.push(status);
  }
  if (search) {
    const like = `%${search}%`;
    where.push("(a.title LIKE ? OR a.destination LIKE ? OR a.article_type LIKE ? OR a.author LIKE ? OR c.username LIKE ? OR c.display_name LIKE ?)");
    binds.push(like, like, like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM articles a LEFT JOIN contributors c ON c.id = a.created_by ${whereSql}`).bind(...binds).first();
  const { results } = await env.TPI_DB.prepare(`
    SELECT a.id, a.destination, a.href, a.title, a.subtitle,
           a.article_type AS contributionType, a.author,
           c.username AS authorUsername, c.display_name AS authorDisplayName,
           a.created_by AS createdBy, a.source, a.labels, a.status,
           a.nova_item_id AS novaItemId, a.editorial_status AS editorialStatus,
           ${includeContent ? "a.body_html AS bodyHtml, a.article_html AS articleHtml," : ""}
           a.created_at AS createdAt, a.updated_at AS updatedAt
    FROM articles a
    LEFT JOIN contributors c ON c.id = a.created_by
    ${whereSql}
    ORDER BY COALESCE(a.updated_at, a.created_at) DESC
    LIMIT ? OFFSET ?
  `).bind(...binds, pageSize, (page - 1) * pageSize).all();
  const total = Number(count?.total || 0);
  return json({
    articles: results || [],
    search,
    status,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    metadataOnly: !includeContent,
    mutationBoundary: "Article ownership and deletion are server-enforced. Workflow-native public content remains protected by the editorial review boundary."
  }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminArticleDetail(path, env) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/articles\/([^/]+)$/)?.[1] || ""));
  if (!id) return json({ error: "Article id is required." }, 400);
  const article = await env.TPI_DB.prepare(`
    SELECT a.id, a.destination, a.href, a.title, a.subtitle,
           a.article_type AS contributionType, a.author, a.source,
           a.body_html AS bodyHtml, a.article_html AS articleHtml, a.labels,
           a.status, a.nova_item_id AS novaItemId, a.created_at AS createdAt, a.updated_at AS updatedAt,
           c.username AS authorUsername, c.display_name AS authorDisplayName
    FROM articles a
    LEFT JOIN contributors c ON c.id = a.created_by
    WHERE a.id = ?
  `).bind(id).first();
  if (!article) return json({ error: "Article was not found." }, 404);
  const history = await env.TPI_DB.prepare(`
    SELECT id, actor_username AS actorUsername, actor_role AS actorRole,
           action, target_type AS targetType, target_id AS targetId,
           metadata_json AS metadata, created_at AS createdAt
    FROM admin_audit_logs
    WHERE target_type = 'article' AND target_id = ?
    ORDER BY created_at DESC
    LIMIT 50
  `).bind(id).all().catch(() => ({ results: [] }));
  return json({ article, history: (history.results || []).map(row => ({ ...row, metadata: safeJsonParse(row.metadata) || {} })) }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminRemoveArticle(path, env, actingUser) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/articles\/([^/]+)$/)?.[1] || ""));
  if (!id) return json({ error: "Article id is required." }, 400);
  const article = await env.TPI_DB.prepare("SELECT id, title, status, destination, article_type AS contributionType FROM articles WHERE id = ?").bind(id).first();
  if (!article) return json({ error: "Article was not found." }, 404);
  if (article.status === "deleted") return json({ article: { ...article, changed: false } });
  const result = await env.TPI_DB.prepare("UPDATE articles SET status = 'deleted', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status != 'deleted'").bind(id).run();
  if (!Number(result.meta?.changes || 0)) return json({ error: "This article changed before removal completed. Refresh and try again.", code: "ARTICLE_MODERATION_CONFLICT" }, 409);
  await writeAdminAuditLog(env, actingUser, "article.moderation_removed", "article", id, {
    title: article.title,
    previousStatus: article.status,
    destination: article.destination,
    contributionType: article.contributionType,
    editorialHistoryPreserved: true
  });
  return json({ article: { ...article, status: "deleted", changed: true }, removedFromPublic: true, editorialHistoryPreserved: true });
}

async function handleAdminArticleUpdate(path, request, env, actingUser) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/articles\/([^/]+)$/)?.[1] || ""));
  if (!id) return json({ error: "Article id is required." }, 400);
  const current = await env.TPI_DB.prepare("SELECT * FROM articles WHERE id = ?").bind(id).first();
  if (!current) return json({ error: "Article was not found." }, 404);
  if ((isLeadershipOnlyEducationDestination(current.destination) || String(current.article_type || "").toLowerCase() === "tpi video")
      && !await hasEducationLeadershipAccess(env, actingUser)) {
    return json({ error: "Only designated TPI leadership can create or edit Ghostology and TPI Videos content.", code: "education_leadership_required" }, 403);
  }
  // TPI-NOVA-004R6E: an enrolled article may only be published through the
  // approved Publisher workflow. The legacy direct Admin write would otherwise
  // bypass review and replace the public snapshot with unreviewed HTML.
  if ((current.editorial_status || "legacy") !== "legacy") {
    return json({
      error: "This article is in the Nova editorial workflow. Its public content changes only through Administration Center → Editorial Review publication.",
      code: "editorial_workflow_publish_refused"
    }, 409);
  }
  const data = await readJson(request);
  const expectedUpdatedAt = clean(data.expectedUpdatedAt);
  if (expectedUpdatedAt && expectedUpdatedAt !== current.updated_at) {
    return json({ error: "This article changed since it was loaded. Refresh before saving.", code: "ARTICLE_EDIT_CONFLICT", currentUpdatedAt: current.updated_at }, 409);
  }
  const title = clean(Object.prototype.hasOwnProperty.call(data, "title") ? data.title : current.title);
  const destination = clean(Object.prototype.hasOwnProperty.call(data, "destination") ? data.destination : current.destination);
  const bodyHtml = String(Object.prototype.hasOwnProperty.call(data, "bodyHtml") ? data.bodyHtml || "" : current.body_html || "");
  if (!title || title.toLowerCase().startsWith("untitled")) return json({ error: "A real title is required." }, 400);
  if (!destination) return json({ error: "Article destination is required." }, 400);
  if (!bodyHtml.trim()) return json({ error: "Article body is required." }, 400);
  const href = clean(Object.prototype.hasOwnProperty.call(data, "href") ? data.href : current.href);
  const subtitle = clean(Object.prototype.hasOwnProperty.call(data, "subtitle") ? data.subtitle : current.subtitle);
  const contributionType = clean(Object.prototype.hasOwnProperty.call(data, "contributionType") ? data.contributionType : current.article_type);
  if ((isLeadershipOnlyEducationDestination(destination) || contributionType.toLowerCase() === "tpi video")
      && !await hasEducationLeadershipAccess(env, actingUser)) {
    return json({ error: "Only designated TPI leadership can create or edit Ghostology and TPI Videos content.", code: "education_leadership_required" }, 403);
  }
  const author = clean(Object.prototype.hasOwnProperty.call(data, "author") ? data.author : current.author);
  const source = clean(Object.prototype.hasOwnProperty.call(data, "source") ? data.source : current.source);
  const articleHtml = String(Object.prototype.hasOwnProperty.call(data, "articleHtml") ? data.articleHtml || "" : current.article_html || "");
  const labels = clean(Object.prototype.hasOwnProperty.call(data, "labels") ? data.labels : current.labels);
  const updateResult = await env.TPI_DB.prepare(`
    UPDATE articles
    SET destination = ?, href = ?, title = ?, subtitle = ?, article_type = ?,
        author = ?, source = ?, body_html = ?, article_html = ?, labels = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND updated_at = ?
  `).bind(destination, href, title, subtitle, contributionType, author, source, bodyHtml, articleHtml, labels, id, current.updated_at).run();
  if (!Number(updateResult.meta?.changes || 0)) return json({ error: "This article changed before the save completed. Refresh before saving.", code: "ARTICLE_EDIT_CONFLICT" }, 409);
  const updated = await env.TPI_DB.prepare(`
    SELECT id, destination, href, title, subtitle, article_type AS contributionType,
           author, source, body_html AS bodyHtml, article_html AS articleHtml,
           labels, status, created_at AS createdAt, updated_at AS updatedAt
    FROM articles WHERE id = ?
  `).bind(id).first();
  await writeAdminAuditLog(env, actingUser, "article.updated", "article", id, {
    title, previousUpdatedAt: current.updated_at, updatedAt: updated?.updatedAt || null
  });
  return json({ article: updated, changed: true });
}

async function handleAdminArticleStatus(path, request, env, actingUser) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/articles\/([^/]+)\/status$/)?.[1] || ""));
  if (!id) return json({ error: "Article id is required." }, 400);
  const article = await env.TPI_DB.prepare("SELECT id, href, title, subtitle, destination, article_type AS contributionType, author, status, editorial_status AS editorialStatus FROM articles WHERE id = ?").bind(id).first();
  if (!article) return json({ error: "Article was not found." }, 404);
  if ((isLeadershipOnlyEducationDestination(article.destination) || String(article.contributionType || "").toLowerCase() === "tpi video")
      && !await hasEducationLeadershipAccess(env, actingUser)) {
    return json({ error: "Only designated TPI leadership can manage Ghostology and TPI Videos content.", code: "education_leadership_required" }, 403);
  }
  const data = await readJson(request);
  const status = clean(data.status).toLowerCase();
  if (!["draft", "published"].includes(status)) return json({ error: "Article status must be draft or published." }, 400);
  if (article.status === "deleted") return json({ error: "This article was removed by an administrator and cannot be republished through the status control.", code: "article_moderation_removed" }, 409);
  if (status === article.status) return json({ article: { ...article, changed: false } });
  // TPI-NOVA-004R6E: legacy direct status changes are preserved for legacy
  // articles only. An enrolled article's public visibility is changed by the
  // Publisher action, which is the only route that writes its snapshot.
  if ((article.editorialStatus || "legacy") !== "legacy") {
    return json({
      error: "This article is in the Nova editorial workflow. Its publication state changes only through Administration Center → Editorial Review publication.",
      code: "editorial_workflow_publish_refused"
    }, 409);
  }
  if (status === "published" && (!clean(article.title) || clean(article.title).toLowerCase().startsWith("untitled"))) {
    return json({ error: "A real title is required before publishing." }, 400);
  }
  await env.TPI_DB.prepare("UPDATE articles SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(status, id).run();
  await writeAdminAuditLog(env, actingUser, `article.${status}`, "article", id, { previousStatus: article.status, title: article.title });
  if (status === "published") {
    await notifyActiveMembers(env, {
      title: `New educational content: ${article.title}`,
      body: article.subtitle || `${article.contributionType || "Article"} by ${article.author || actingUser.display_name || actingUser.username}`,
      actionHref: article.href || `published-article.html?id=${encodeURIComponent(id)}`,
      type: "education",
      createdBy: actingUser.id,
      excludeContributorId: actingUser.id
    });
  }
  return json({ article: { ...article, status, changed: true } });
}

async function handleListArticles(request, env) {
  const url = new URL(request.url);
  const destination = clean(url.searchParams.get("destination"));
  const destinationAlt = destination.endsWith(".html")
    ? destination.replace(/\.html$/, "")
    : `${destination}.html`;
  const paginated = url.searchParams.has("page") || url.searchParams.has("pageSize");
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const where = destination ? "WHERE a.destination IN (?, ?) AND a.status = 'published'" : "WHERE a.status = 'published'";
  const binds = destination ? [destination, destinationAlt] : [];
  const limitSql = paginated ? "LIMIT ? OFFSET ?" : "";
  const { results } = await env.TPI_DB.prepare(`
    SELECT a.id, a.destination, a.href, a.title, a.subtitle, a.article_type AS contributionType, a.author, c.username AS authorUsername, c.display_name AS authorDisplayName, a.source, a.body_html AS bodyHtml, a.article_html AS articleHtml, a.labels, a.status, a.created_at AS createdAt, a.updated_at AS updatedAt
    FROM articles a
    LEFT JOIN contributors c ON c.id = a.created_by
    ${where}
    ORDER BY COALESCE(a.updated_at, a.created_at) DESC
    ${limitSql}
  `).bind(...(paginated ? [...binds, pageSize, (page - 1) * pageSize] : binds)).all();
  if (!paginated) return json({ articles: results });
  const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM articles a ${where}`).bind(...binds).first();
  const total = Number(count?.total || 0);
  return json({ articles: results, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
}

async function handleContributorArticles(request, env, user) {
  const ownedOnly = new URL(request.url).searchParams.get("scope") === "owned";
  const editorialManager = !ownedOnly && await hasEditorialContentManagementAccess(env, user);
  const ownershipFilter = editorialManager ? "" : "WHERE a.created_by = ?";
  const ownershipBinds = editorialManager ? [] : [user.id];
  const { results } = await env.TPI_DB.prepare(`
    SELECT a.id, a.destination, a.href, a.title, a.subtitle, a.article_type AS contributionType, a.author,
      a.affiliation, a.organization, a.correspondence, a.website, c.username AS authorUsername,
      c.display_name AS authorDisplayName, a.created_by AS createdBy, a.source,
      a.body_html AS bodyHtml, a.article_html AS articleHtml, a.labels, a.status,
      a.nova_item_id AS novaItemId, a.created_at AS createdAt, a.updated_at AS updatedAt,
      a.editorial_status AS editorialStatus
    FROM articles a
    LEFT JOIN contributors c ON c.id = a.created_by
    ${ownershipFilter}
    ORDER BY COALESCE(a.updated_at, a.created_at) DESC
  `).bind(...ownershipBinds).all();
  // TPI-NOVA-004R6C: a Contributor-safe workflow read model. It carries the state
  // and their own submission timing only; reviewer identity and notes stay private.
  const { results: workflow } = await env.TPI_DB.prepare(`
    SELECT a.id AS id, a.editorial_status AS editorialStatus,
      (SELECT s.submitted_at FROM article_editorial_submissions s WHERE s.article_id = a.id ORDER BY s.created_at DESC LIMIT 1) AS submittedAt,
      (SELECT s.submitted_nova_version FROM article_editorial_submissions s WHERE s.article_id = a.id ORDER BY s.created_at DESC LIMIT 1) AS submittedNovaVersion,
      (SELECT s.published_at FROM article_editorial_submissions s WHERE s.article_id = a.id AND s.published_at IS NOT NULL ORDER BY s.published_at DESC LIMIT 1) AS publishedAt,
      (SELECT s.approved_nova_version FROM article_editorial_submissions s WHERE s.article_id = a.id AND s.published_at IS NOT NULL ORDER BY s.published_at DESC LIMIT 1) AS publishedNovaVersion,
      (SELECT COUNT(*) FROM article_editorial_submissions s WHERE s.article_id = a.id AND s.outcome = 'open') AS openSubmissions,
      (SELECT n.version FROM nova_items n WHERE n.id = a.nova_item_id AND n.owner_id = a.created_by AND n.deleted_at IS NULL AND n.status <> 'deleted') AS currentNovaVersion,
      (SELECT e.note FROM article_editorial_events e WHERE e.article_id = a.id AND e.event_type = 'changes_requested' AND e.visible_to_contributor = 1 ORDER BY e.created_at DESC, e.rowid DESC LIMIT 1) AS reviewFeedback,
      (SELECT e.created_at FROM article_editorial_events e WHERE e.article_id = a.id AND e.event_type = 'changes_requested' AND e.visible_to_contributor = 1 ORDER BY e.created_at DESC, e.rowid DESC LIMIT 1) AS reviewFeedbackAt
    FROM articles a ${ownershipFilter}
  `).bind(...ownershipBinds).all();
  const byId = new Map(workflow.map(row => [row.id, row]));
  const articles = results.map(article => {
    const flow = byId.get(article.id) || {};
    // TPI-NOVA-004R6D: reviewer feedback is shown only while changes are requested.
    // Reviewer identity, permissions and other administrative metadata stay private.
    const showFeedback = flow.editorialStatus === "changes_requested";
    // TPI-NOVA-004R6F: the same rule the start-revision operation enforces, so the
    // UI never offers an action the server would refuse. The server re-checks it.
    const revisionCheck = canStartRevision({
      articleStatus: article.status,
      editorialStatus: flow.editorialStatus,
      publishedNovaVersion: flow.publishedNovaVersion == null ? null : Number(flow.publishedNovaVersion),
      currentNovaVersion: flow.currentNovaVersion == null ? null : Number(flow.currentNovaVersion),
      openSubmissions: Number(flow.openSubmissions || 0)
    });
    return {
      ...article,
      // Publication (public snapshot) and workflow (editorial_status) are separate.
      publicationStatus: article.status === "published" ? "published" : "not_published",
      publishedNovaVersion: flow.publishedNovaVersion ?? null,
      canStartRevision: revisionCheck.ok === true,
      editorialStatus: flow.editorialStatus || "legacy",
      submittedAt: flow.submittedAt || null,
      submittedNovaVersion: flow.submittedNovaVersion ?? null,
      // TPI-NOVA-004R6E: publication is a separate axis from editorial_status.
      // The Contributor sees when their approved version went live, while the
      // editorial state stays 'approved' until R6F opens the next round.
      publishedAt: flow.publishedAt || null,
      reviewFeedback: showFeedback ? flow.reviewFeedback || null : null,
      reviewFeedbackAt: showFeedback ? flow.reviewFeedbackAt || null : null,
      locked: isNovaLocked(flow.editorialStatus),
      canManage: editorialManager || article.createdBy === user.id,
      isEditorialManager: editorialManager
    };
  });
  return json({ articles });
}

// TPI-NOVA-004R5: attach a Nova working document to an article the caller owns.
// The server creates the Nova item for the article owner, so the client never
// supplies a Nova item id and a foreign item cannot be attached. An article keeps
// at most one link; a repeated call returns the existing link without a duplicate.
async function handleArticleNovaLink(path, request, env, user) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/articles\//, "").replace(/\/nova$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const article = await env.TPI_DB.prepare("SELECT id, title, created_by, nova_item_id, body_html, article_html FROM articles WHERE id = ?").bind(articleId).first();
  if (!article) return json({ error: "Article not found." }, 404);
  if (article.created_by !== user.id) return json({ error: "This article belongs to another contributor." }, 403);
  if (article.nova_item_id) return json({ novaItemId: article.nova_item_id, linked: true });
  // A legacy article is converted from its existing body. The client converts that body
  // with the approved HTML-to-Nova converter (browser-only) and sends the document here.
  // An empty document is refused when the stored article has text, so conversion can
  // never silently produce a blank working copy.
  let body = null;
  try { body = await request.json(); } catch { body = null; }
  const content = body && body.content ? body.content : null;
  const storedText = `${article.body_html || ""} ${article.article_html || ""}`.replace(/<[^>]*>/g, " ").trim();
  if (content) {
    const check = validateNovaEnvelope(content);
    if (!check.ok) return json({ error: check.error, code: check.code }, check.status);
    if (storedText && !novaDocHasText(content.doc)) {
      return json({ error: "The article text could not be converted. The article was not linked.", code: "nova_conversion_empty" }, 422);
    }
  } else if (storedText) {
    return json({ error: "Convert this article from its body before linking it to Nova.", code: "nova_conversion_required" }, 422);
  }
  const created = await novaCreateDocument(env, user, { title: article.title, content });
  if (!created) return json({ error: "Could not create the Nova document for this article.", code: "nova_create_failed" }, 500);
  const linked = await env.TPI_DB.prepare("UPDATE articles SET nova_item_id = ? WHERE id = ? AND created_by = ? AND nova_item_id IS NULL")
    .bind(created, articleId, user.id).run();
  if (!Number(linked.meta?.changes || 0)) {
    // Another request linked first; remove the Nova item this request created.
    await novaPurgeDocument(env, created, user.id);
    return json({ error: "This article was linked by another request. Refresh and try again.", code: "nova_link_conflict" }, 409);
  }
  return json({ novaItemId: created, linked: true }, 201);
}

// Resolves a linked article's Nova document for its owner. The article must be owned by
// the caller and linked to a Nova item owned by the same caller; any mismatch is refused
// and reveals nothing about the other account's item.
async function resolveArticleNovaItem(path, env, user) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/articles\//, "").replace(/\/nova\/item$/, "")));
  if (!articleId) return { response: json({ error: "Article id is required." }, 400) };
  const article = await env.TPI_DB.prepare("SELECT id, created_by, nova_item_id FROM articles WHERE id = ?").bind(articleId).first();
  if (!article) return { response: json({ error: "Article not found." }, 404) };
  const editorialManager = await hasEditorialContentManagementAccess(env, user);
  if (article.created_by !== user.id && !editorialManager) return { response: json({ error: "This article belongs to another contributor." }, 403) };
  if (!article.nova_item_id) return { response: json({ error: "This article is not linked to a Nova document.", code: "nova_not_linked" }, 409) };
  const itemOwnerId = article.created_by;
  const item = await getOwnedNovaItem(env, article.nova_item_id, itemOwnerId);
  if (!item) return { response: json({ error: "The linked Nova document is not available to this contributor.", code: "nova_item_not_found" }, 404) };
  return { article, item, itemOwnerId, editorialManager };
}

async function handleArticleNovaItem(path, env, user) {
  const resolved = await resolveArticleNovaItem(path, env, user);
  if (resolved.response) return resolved.response;
  return json({ item: novaItemPayloadForArticle(resolved.item) }, 200, { "Cache-Control": "no-store" });
}

// Autosave for a linked article. The write goes through Nova Core (expectedVersion,
// 409 conflict, trash guard, revisions); the article body is not written here.
async function handleArticleNovaItemUpdate(path, request, env, user) {
  const resolved = await resolveArticleNovaItem(path, env, user);
  if (resolved.response) return resolved.response;
  let data;
  try { data = await request.json(); } catch { return json({ error: "Invalid Nova document." }, 400); }
  const response = await updateNovaItemForOwner(env, user, resolved.article.nova_item_id, data || {}, { ownerId: resolved.itemOwnerId });
  if (resolved.editorialManager && response.ok) {
    await writeAdminAuditLog(env, user, "article.nova_document_updated_by_manager", "article", resolved.article.id, {
      ownerId: resolved.article.created_by,
      novaItemId: resolved.article.nova_item_id,
      editorialHistoryPreserved: true
    });
  }
  return response;
}

// Compatibility publication for owner-authored documents that predate the
// review workflow. It reads the current linked Nova document server-side and
// uses the same deterministic renderer as reviewed publications; the client
// never supplies HTML. Enrolled documents must use the review/publisher path.
async function handleArticleNovaCompatibilityPublish(path, env, user) {
  const resolved = await resolveArticleNovaItem(path.replace(/\/publish$/, "/item"), env, user);
  if (resolved.response) return resolved.response;
  const article = await env.TPI_DB.prepare(`
    SELECT id, destination, href, title, subtitle, article_type, author, source, labels,
           status, editorial_status, created_by
    FROM articles WHERE id = ?
  `).bind(resolved.article.id).first();
  if (!article) return json({ error: "Article not found." }, 404);
  if ((article.editorial_status || "legacy") !== "legacy") {
    return json({ error: "This document must be published through the editorial review workflow.", code: "editorial_workflow_required" }, 409);
  }
  let envelope;
  try { envelope = JSON.parse(resolved.item.content_json); } catch { envelope = null; }
  const doc = novaDocumentFromContent(envelope);
  if (!novaDocHasPublishableContent(doc)) {
    return json({ error: "The Nova document has no publishable content.", code: "nova_document_empty" }, 422);
  }
  const title = clean(article.title);
  if (!title || /^untitled/i.test(title)) return json({ error: "A real title is required before publishing." }, 400);
  const snapshot = buildPublicationSnapshot({
    doc,
    title,
    subtitle: article.subtitle || "",
    author: article.author || "",
    articleType: article.article_type || "Research Paper",
    source: article.source || "",
    labels: article.labels || "",
    destination: article.destination || ""
  });
  const updated = await env.TPI_DB.prepare(`
    UPDATE articles
    SET body_html = ?, article_html = ?, status = 'published', updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND created_by = ? AND COALESCE(editorial_status, 'legacy') = 'legacy' AND status != 'deleted'
  `).bind(snapshot.bodyHtml, snapshot.articleHtml, article.id, user.id).run();
  if (!Number(updated?.meta?.changes || 0)) {
    return json({ error: "This article changed before publication completed. Refresh and try again.", code: "publication_state_conflict" }, 409);
  }
  if (article.status !== "published") {
    await notifyActiveMembers(env, {
      title: `New educational content: ${title}`,
      body: article.subtitle || `${article.article_type || "Article"} by ${article.author || user.display_name || user.username}`,
      actionHref: article.href || `published-article.html?id=${encodeURIComponent(article.id)}`,
      type: "education",
      createdBy: user.id,
      excludeContributorId: user.id
    });
  }
  return json({
    article: {
      id: article.id,
      href: article.href || `published-article.html?id=${encodeURIComponent(article.id)}`,
      status: "published",
      publicationPath: "nova-renderer"
    }
  });
}

const EDUCATION_LEADERSHIP_ROLE_CODES = Object.freeze([
  "founder-director",
  "chief-executive-officer",
  "chief-ai-operating-officer",
  "chief-ai-technology-information-officer",
  "assistant-director",
]);

function isLeadershipOnlyEducationDestination(value) {
  const normalized = clean(value).toLowerCase().split(/[?#]/, 1)[0].replace(/^\/+/, "").replace(/\.html$/, "");
  return normalized === "ghostology-101" || normalized === "ghostology" || normalized === "tpi-videos";
}

async function hasEducationLeadershipAccess(env, user) {
  if (user?.role === "owner") return true;
  if (!user?.id) return false;
  try {
    const placeholders = EDUCATION_LEADERSHIP_ROLE_CODES.map(() => "?").join(", ");
    const row = await env.TPI_DB.prepare(`
      SELECT 1 AS allowed
      FROM leadership_distinctions
      WHERE subject_type = 'member' AND subject_id = ? AND status = 'active'
        AND role_code IN (${placeholders})
      LIMIT 1
    `).bind(user.id, ...EDUCATION_LEADERSHIP_ROLE_CODES).first();
    return Boolean(row?.allowed);
  } catch {
    return false;
  }
}

// TPI-NOVA-EDITORIAL-CONTENT-CONTROLS: these roles may manage any article or
// paper through the protected editorial surface. The effective appointment is
// resolved server-side; a client-supplied title or base role is never trusted.
const EDITORIAL_CONTENT_MANAGER_ROLES = new Set(["owner", "executive", "full_administrator", "administrator"]);

async function hasEditorialContentManagementAccess(env, user) {
  if (!user?.id) return false;
  try {
    return EDITORIAL_CONTENT_MANAGER_ROLES.has(await effectiveStaffRole(env, user));
  } catch {
    return false;
  }
}

async function requireEditorialWorkspaceAccess(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Contributor login required." }, 401);
  if (await hasEditorialContentManagementAccess(env, user)
      || await memberHasCapability(env, user, CAPABILITY.CONTRIBUTOR)) {
    return handler(user);
  }
  return json({ error: "Contributor or authorized editorial manager access is required." }, 403);
}

async function requireContributorArticleAccess(request, env, path, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Contributor login required." }, 401);
  const editorialManager = await hasEditorialContentManagementAccess(env, user);
  if (!editorialManager && !(await memberHasCapability(env, user, CAPABILITY.CONTRIBUTOR))) {
    return json({ error: "Contributor or authorized editorial manager access is required." }, 403);
  }
  // Existing-content rights are ownership-scoped, not publication-age- or
  // source-label-scoped. Destination/type restrictions remain in creation and
  // metadata-change handlers, while a contributor keeps control of their own
  // previously created document indefinitely.
  return handler(user);
}

async function requireEducationLeadership(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "TPI leadership login required." }, 401);
  if (!await hasEducationLeadershipAccess(env, user)) {
    return json({ error: "Only designated TPI leadership can create or manage TPI Videos content.", code: "education_leadership_required" }, 403);
  }
  return handler(user);
}

// TPI-NOVA-005A6B: narrow metadata route. Only the Education Center article columns below
// may change; body, status, editorial state, ownership and publication fields are refused.
const ARTICLE_METADATA_FIELDS = Object.freeze(["title", "subtitle", "destination", "contributionType", "author", "affiliation", "organization", "correspondence", "website"]);
const ARTICLE_METADATA_COLUMNS = Object.freeze({ title: "title", subtitle: "subtitle", destination: "destination", contributionType: "article_type", author: "author", affiliation: "affiliation", organization: "organization", correspondence: "correspondence", website: "website" });
const ARTICLE_METADATA_MAX_LENGTH = Object.freeze({ title: 300, subtitle: 300, destination: 200, contributionType: 80, author: 200, affiliation: 300, organization: 300, correspondence: 320, website: 500 });

async function handleArticleMetadataUpdate(path, request, env, user) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/articles\//, "").replace(/\/metadata$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const editorialManager = await hasEditorialContentManagementAccess(env, user);
  let article;
  if (editorialManager) {
    article = await env.TPI_DB.prepare("SELECT id, destination, article_type, created_by, nova_item_id, status, editorial_status FROM articles WHERE id = ?").bind(articleId).first();
    if (!article) return json({ error: "Article not found." }, 404);
  } else {
    // Removed articles remain recoverable owner content. They cannot be
    // republished through the editorial workflow, but their author may still
    // edit the Nova document and its attached details.
    article = await env.TPI_DB.prepare("SELECT id, destination, article_type, created_by, nova_item_id, status, editorial_status FROM articles WHERE id = ?").bind(articleId).first();
    if (!article) return json({ error: "Article not found." }, 404);
    if (article.created_by !== user.id) return json({ error: "This article belongs to another contributor." }, 403);
  }
  if (!article.nova_item_id) return json({ error: "Only Nova-linked articles accept metadata through this route.", code: "nova_link_required" }, 409);
  if (isNovaLocked(article.editorial_status)) {
    return json({ error: "Metadata is locked while this article is submitted, in review or approved.", code: "workflow_locked" }, 409);
  }
  let data;
  try { data = await request.json(); } catch { return json({ error: "Invalid metadata." }, 400); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return json({ error: "Invalid metadata." }, 400);
  const refused = Object.keys(data).filter(key => !ARTICLE_METADATA_FIELDS.includes(key));
  if (refused.length) return json({ error: "This route only accepts title, subtitle, destination, contributionType, author, affiliation, organization, correspondence and website.", code: "field_not_allowed", fields: refused }, 400);
  if (("destination" in data && isLeadershipOnlyEducationDestination(data.destination))
      || ("contributionType" in data && String(data.contributionType).trim().toLowerCase() === "tpi video")) {
    if (!await hasEducationLeadershipAccess(env, user)) {
      return json({ error: "Only designated TPI leadership can create or edit Ghostology and TPI Videos content.", code: "education_leadership_required" }, 403);
    }
  }
  const sets = [];
  const values = [];
  for (const key of ARTICLE_METADATA_FIELDS) {
    if (!(key in data)) continue;
    const value = typeof data[key] === "string" ? data[key].trim() : null;
    if (value === null || value.length > ARTICLE_METADATA_MAX_LENGTH[key]) return json({ error: `${key} is invalid.`, code: "field_invalid" }, 400);
    if (key === "title" && !value) return json({ error: "Title is required.", code: "field_invalid" }, 400);
    sets.push(`${ARTICLE_METADATA_COLUMNS[key]} = ?`);
    values.push(value);
  }
  if (!sets.length) return json({ error: "No metadata fields were provided.", code: "field_invalid" }, 400);
  await env.TPI_DB.prepare(`UPDATE articles SET ${sets.join(", ")}, updated_at = ? WHERE id = ? AND (created_by = ? OR ? = 1)`)
    .bind(...values, new Date().toISOString(), articleId, user.id, editorialManager ? 1 : 0).run();
  const row = await env.TPI_DB.prepare("SELECT id, title, subtitle, destination, article_type AS contributionType, author FROM articles WHERE id = ?").bind(articleId).first();
  if (editorialManager && article.created_by !== user.id) {
    await writeAdminAuditLog(env, user, "article.metadata_updated_by_manager", "article", articleId, {
      ownerId: article.created_by,
      fields: Object.keys(data),
      editorialHistoryPreserved: true
    });
  }
  return json({ article: row });
}

// Empty Nova document envelope (format version 1), matching lib/nova.js validation.
const EMPTY_NOVA_CONTENT = Object.freeze({ format: "nova-document", version: 1, doc: { type: "doc", content: [{ type: "paragraph" }] } });

// Creates an empty Nova document owned by `user` through the shared Nova Core create
// path (no product entitlement gate; the Editorial Workspace is Contributor-gated).
// True when a TipTap document contains any non-empty text node.
function novaDocHasText(node) {
  if (!node || typeof node !== "object") return false;
  if (node.type === "text" && typeof node.text === "string" && node.text.trim()) return true;
  return Array.isArray(node.content) && node.content.some(novaDocHasText);
}

async function novaCreateDocument(env, user, { title, content }) {
  const response = await createNovaItemForOwner(env, user, { title: title || "Untitled document", content: content || EMPTY_NOVA_CONTENT });
  if (!response || response.status !== 201) return null;
  const data = await response.json();
  return data?.item?.id || null;
}

// Removes a Nova document created by this request and never linked to an article.
async function novaPurgeDocument(env, itemId, ownerId) {
  await env.TPI_DB.batch([
    env.TPI_DB.prepare("DELETE FROM nova_revisions WHERE item_id = ? AND owner_id = ?").bind(itemId, ownerId),
    env.TPI_DB.prepare("DELETE FROM nova_items WHERE id = ? AND owner_id = ?").bind(itemId, ownerId)
  ]);
}

async function handleDeleteArticle(path, env, user) {
  const id = clean(decodeURIComponent(path.replace(/^\/articles\//, "")));
  if (!id) return json({ error: "Article id is required." }, 400);
  const article = await env.TPI_DB.prepare("SELECT id, title, status, destination, article_type AS contributionType, created_by, nova_item_id AS novaItemId FROM articles WHERE id = ?").bind(id).first();
  if (!article) return json({ deleted: false });
  const editorialManager = await hasEditorialContentManagementAccess(env, user);
  if (article.created_by !== user.id && !editorialManager) {
    return json({ error: "You can only delete your own articles." }, 403);
  }
  // Nova workspace removal is intentionally different from Administration
  // Center moderation. A published Education Center article is the public
  // snapshot; removing its editable Nova working document must never remove
  // that snapshot from the Education Center.
  if (article.status === "published") {
    if (!article.novaItemId) {
      return json({
        deleted: false,
        changed: false,
        id,
        articlePublished: true,
        documentAvailable: false,
        removedFromPublic: false,
        publicEducationCenterPreserved: true,
        message: "The published Education Center article remains live. This imported item has no separate Nova working document to remove."
      });
    }
    const novaItem = await env.TPI_DB.prepare("SELECT id, owner_id AS ownerId, status, version FROM nova_items WHERE id = ? AND owner_id = ?").bind(article.novaItemId, article.created_by).first();
    if (!novaItem) {
      return json({
        deleted: false,
        changed: false,
        id,
        articlePublished: true,
        documentAvailable: false,
        removedFromPublic: false,
        publicEducationCenterPreserved: true,
        message: "The published Education Center article remains live. Its Nova working document is not available."
      });
    }
    const archived = await env.TPI_DB.prepare(`
      UPDATE nova_items
      SET status = 'archived', deleted_at = NULL, trash_collection_id = NULL,
          version = version + 1, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND owner_id = ? AND status != 'trash'
    `).bind(article.novaItemId, article.created_by).run();
    const changed = Number(archived.meta?.changes || 0) > 0;
    await writeAdminAuditLog(env, user, editorialManager ? "article.document_removed_by_manager" : "article.document_removed", "article", id, {
      title: article.title,
      articleStatus: article.status,
      novaItemId: article.novaItemId,
      previousNovaStatus: novaItem.status,
      documentStatus: novaItem.status === "trash" ? novaItem.status : "archived",
      documentOnly: true,
      publicEducationCenterPreserved: true,
      editorialHistoryPreserved: true
    });
    return json({
      deleted: changed,
      changed,
      id,
      articlePublished: true,
      documentRemoved: true,
      documentStatus: novaItem.status === "trash" ? novaItem.status : "archived",
      removedFromPublic: false,
      publicEducationCenterPreserved: true,
      editorialHistoryPreserved: true
    });
  }
  if (article.status === "deleted") return json({ deleted: true, changed: false, id, removedFromPublic: true, editorialHistoryPreserved: true });
  const update = await env.TPI_DB.prepare("UPDATE articles SET status = 'deleted', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status != 'deleted'").bind(id).run();
  if (!Number(update.meta?.changes || 0)) return json({ error: "This article changed before removal completed. Refresh and try again.", code: "ARTICLE_DELETE_CONFLICT" }, 409);
  await writeAdminAuditLog(env, user, editorialManager ? "article.moderation_removed" : "article.author_removed", "article", id, {
    title: article.title,
    previousStatus: article.status,
    destination: article.destination,
    contributionType: article.contributionType,
    editorialHistoryPreserved: true
  });
  return json({ deleted: true, changed: true, id, documentRemoved: true, removedFromPublic: true, publicEducationCenterPreserved: false, editorialHistoryPreserved: true });
}

// Removes the article/publication itself while preserving the Nova item and
// audit history for recovery and accountability. This explicit route keeps the
// older document-only DELETE behavior available to existing clients, but gives
// the standalone Nova editor a clear, age-independent publication removal.
async function handleRemoveArticle(path, env, user) {
  const id = clean(decodeURIComponent(path.replace(/^\/articles\//, "").replace(/\/publication$/, "")));
  if (!id) return json({ error: "Article id is required." }, 400);
  const article = await env.TPI_DB.prepare("SELECT id, title, status, destination, article_type AS contributionType, created_by, nova_item_id AS novaItemId FROM articles WHERE id = ?").bind(id).first();
  if (!article) return json({ deleted: false, changed: false, id });
  const editorialManager = await hasEditorialContentManagementAccess(env, user);
  if (article.created_by !== user.id && !editorialManager) {
    return json({ error: "You can only remove your own articles." }, 403);
  }
  if (article.status === "deleted") {
    return json({ deleted: true, changed: false, id, removedFromPublic: true, editorialHistoryPreserved: true });
  }

  const update = await env.TPI_DB.prepare("UPDATE articles SET status = 'deleted', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status != 'deleted'").bind(id).run();
  if (!Number(update.meta?.changes || 0)) {
    return json({ error: "This article changed before removal completed. Refresh before trying again.", code: "ARTICLE_DELETE_CONFLICT" }, 409);
  }

  // Keep the structured document recoverable, but remove it from active Nova
  // lists when the associated public article is removed.
  if (article.novaItemId) {
    await env.TPI_DB.prepare(`
      UPDATE nova_items
      SET status = 'trash',
          deleted_at = COALESCE(deleted_at, CURRENT_TIMESTAMP),
          trash_collection_id = COALESCE(trash_collection_id, collection_id),
          version = version + 1,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND owner_id = ? AND status != 'deleted'
    `).bind(article.novaItemId, article.created_by).run();
  }

  await writeAdminAuditLog(env, user, editorialManager && article.created_by !== user.id ? "article.moderation_removed" : "article.author_removed", "article", id, {
    title: article.title,
    previousStatus: article.status,
    destination: article.destination,
    contributionType: article.contributionType,
    novaItemId: article.novaItemId,
    removedFromPublic: true,
    editorialHistoryPreserved: true
  });
  return json({
    deleted: true,
    changed: true,
    id,
    documentRemoved: Boolean(article.novaItemId),
    removedFromPublic: true,
    publicEducationCenterPreserved: false,
    editorialHistoryPreserved: true
  });
}

// TPI-NOVA-004R6C: Contributor submission workflow. Transition rules live in
// lib/editorial-workflow.js; these handlers load rows, call that module and persist
// its result in one D1 batch. The Nova version is read from the owned linked item,
// never from the request body.
async function loadOwnedArticleForWorkflow(env, articleId, user) {
  const article = await env.TPI_DB.prepare("SELECT id, destination, article_type, created_by, nova_item_id, status, editorial_status FROM articles WHERE id = ?").bind(articleId).first();
  if (!article) return { response: json({ error: "Article not found." }, 404) };
  if (article.created_by !== user.id) return { response: json({ error: "This article belongs to another contributor." }, 403) };
  if (article.status === "deleted") return { response: json({ error: "This article was removed by an administrator and cannot re-enter the editorial workflow.", code: "article_moderation_removed" }, 409) };
  return { article };
}

async function currentOpenSubmission(env, articleId) {
  return env.TPI_DB.prepare("SELECT * FROM article_editorial_submissions WHERE article_id = ? AND outcome = 'open' ORDER BY created_at DESC LIMIT 1").bind(articleId).first();
}

async function contributorCapabilities(env, user) {
  const resolved = await resolveMemberEntitlements(env, user);
  return resolved?.capabilities || [];
}

function insertEditorialEvent(env, row) {
  return env.TPI_DB.prepare("INSERT INTO article_editorial_events (id, article_id, submission_id, actor_id, event_type, from_state, to_state, nova_version, note, visible_to_contributor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(row.id, row.article_id, row.submission_id, row.actor_id, row.event_type, row.from_state, row.to_state, row.nova_version, row.note, row.visible_to_contributor, row.created_at);
}

async function workflowPayload(env, articleId) {
  const row = await env.TPI_DB.prepare("SELECT editorial_status, status FROM articles WHERE id = ?").bind(articleId).first();
  const submission = await env.TPI_DB.prepare("SELECT submitted_at, submitted_nova_version, outcome FROM article_editorial_submissions WHERE article_id = ? ORDER BY created_at DESC LIMIT 1").bind(articleId).first();
  return {
    editorialStatus: row?.editorial_status || "legacy",
    // TPI-NOVA-004R6F: publication and workflow state stay separate dimensions.
    publicationStatus: row?.status || "draft",
    locked: isNovaLocked(row?.editorial_status),
    submission: submission ? { submittedAt: submission.submitted_at, submittedNovaVersion: submission.submitted_nova_version, outcome: submission.outcome } : null
  };
}

// Standalone Nova needs the same contributor-safe workflow read model as the
// legacy article list, but keyed by the linked Nova item. Reviewer identity,
// private notes and publisher-only facts never leave the existing protected
// Administration Center routes.
async function handleNovaEditorialStatus(path, env, user) {
  const match = path.match(/^\/nova\/items\/([^/]+)\/editorial$/);
  const itemId = match ? clean(decodeURIComponent(match[1])) : "";
  if (!itemId) return json({ error: "Nova item id is required." }, 400);

  const article = await env.TPI_DB.prepare(`
    SELECT a.id AS articleId, a.title, a.subtitle, a.destination,
           a.article_type AS articleType, a.author, a.affiliation, a.organization,
           a.correspondence, a.website, a.href, a.status AS publicationStatus,
           a.editorial_status AS editorialStatus, a.created_by AS contributorId,
           a.nova_item_id AS novaItemId
    FROM articles a
    JOIN nova_items n ON n.id = a.nova_item_id AND n.owner_id = a.created_by
    WHERE a.nova_item_id = ? AND a.created_by = ?
    LIMIT 1
  `).bind(itemId, user.id).first();

  if (!article) return json({ linked: false, itemId }, 200);
  if (article.articleType === "TPI Video" || article.destination === "tpi-videos.html") {
    return json({ linked: true, applicable: false, itemId, article: { articleId: article.articleId, title: article.title, articleType: article.articleType } }, 200);
  }

  const latestSubmission = await env.TPI_DB.prepare(`
    SELECT submitted_at, submitted_nova_version, published_at, approved_nova_version, outcome
    FROM article_editorial_submissions
    WHERE article_id = ?
    ORDER BY created_at DESC
    LIMIT 1
  `).bind(article.articleId).first();
  const openSubmission = await currentOpenSubmission(env, article.articleId);
  const currentNova = await env.TPI_DB.prepare("SELECT version, status, deleted_at FROM nova_items WHERE id = ? AND owner_id = ? LIMIT 1").bind(itemId, user.id).first();
  const revisionCheck = canStartRevision({
    articleStatus: article.publicationStatus,
    editorialStatus: article.editorialStatus || "legacy",
    publishedNovaVersion: latestSubmission?.approved_nova_version == null ? null : Number(latestSubmission.approved_nova_version),
    currentNovaVersion: currentNova && currentNova.deleted_at == null && currentNova.status !== "deleted" ? Number(currentNova.version) : null,
    openSubmissions: openSubmission ? 1 : 0
  });
  const feedback = await env.TPI_DB.prepare(`
    SELECT note, created_at
    FROM article_editorial_events
    WHERE article_id = ? AND event_type = 'changes_requested' AND visible_to_contributor = 1
    ORDER BY created_at DESC, rowid DESC
    LIMIT 1
  `).bind(article.articleId).first();
  const status = article.editorialStatus || "legacy";
  return json({
    linked: true,
    applicable: true,
    itemId,
    article: {
      articleId: article.articleId,
      title: article.title,
      subtitle: article.subtitle || "",
      destination: article.destination || "",
      articleType: article.articleType || "",
      author: article.author || "",
      affiliation: article.affiliation || "",
      organization: article.organization || "",
      correspondence: article.correspondence || "",
      website: article.website || "",
      href: article.href || null,
      editorialStatus: status,
      publicationStatus: article.publicationStatus || "draft"
    },
    workflow: {
      locked: isNovaLocked(status),
      canSubmit: status === "legacy" || status === "draft",
      canWithdraw: status === "submitted" && !openSubmission?.review_started_at,
      canResubmit: status === "changes_requested",
      canStartRevision: revisionCheck.ok === true,
      submittedAt: latestSubmission?.submitted_at || null,
      submittedNovaVersion: latestSubmission?.submitted_nova_version == null ? null : Number(latestSubmission.submitted_nova_version),
      publishedAt: latestSubmission?.published_at || null,
      publishedNovaVersion: latestSubmission?.approved_nova_version == null ? null : Number(latestSubmission.approved_nova_version),
      reviewFeedback: status === "changes_requested" ? feedback?.note || null : null,
      reviewFeedbackAt: status === "changes_requested" ? feedback?.created_at || null : null,
      canDeleteArticle: true
    }
  }, 200);
}

async function handleArticleSubmission(path, env, user) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/articles\//, "").replace(/\/submission$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const loaded = await loadOwnedArticleForWorkflow(env, articleId, user);
  if (loaded.response) return loaded.response;
  const { article } = loaded;
  // TPI Video keeps its specialized publish path and never enters the article editorial workflow.
  if (article.article_type === "TPI Video" || article.destination === "tpi-videos.html") {
    return json({ error: "TPI Video items use their specialized publish path and cannot be submitted for editorial review.", code: "editorial_workflow_not_applicable" }, 409);
  }
  const capabilities = await contributorCapabilities(env, user);

  // Legacy enrollment: legacy -> draft -> submitted, recorded as two events.
  const enrolling = article.editorial_status === "legacy";
  const startState = enrolling ? "draft" : article.editorial_status;
  const transition = validateTransition({ from: startState, to: "submitted", actorId: user.id, capabilities, isOwner: true });
  if (!transition.ok) return json({ error: `This article cannot be submitted from its current state (${article.editorial_status}).`, code: transition.code }, transition.status);

  // The Nova version is resolved server-side from the owned linked item.
  const novaItem = article.nova_item_id
    ? await env.TPI_DB.prepare("SELECT id, owner_id, version, status, deleted_at FROM nova_items WHERE id = ? AND owner_id = ?").bind(article.nova_item_id, user.id).first()
    : null;
  const nova = verifyNovaItemForSubmission({ novaItem, articleOwnerId: user.id, articleNovaItemId: article.nova_item_id });
  if (!nova.ok) return json({ error: "The article's Nova document must be linked and usable before submission.", code: nova.code }, nova.status);

  if (await currentOpenSubmission(env, articleId)) {
    return json({ error: "This article already has an open submission.", code: "submission_already_open" }, 409);
  }

  const now = new Date().toISOString();
  const submissionId = crypto.randomUUID();
  const statements = [];
  if (enrolling) {
    statements.push(env.TPI_DB.prepare("UPDATE articles SET editorial_status = 'draft' WHERE id = ? AND editorial_status = 'legacy'").bind(articleId));
    statements.push(insertEditorialEvent(env, buildEvent({ id: crypto.randomUUID(), articleId, actorId: user.id, transition: { event: "entered_workflow", from: "legacy", to: "draft" }, createdAt: now })));
  }
  statements.push(env.TPI_DB.prepare("UPDATE articles SET editorial_status = 'submitted', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND editorial_status = ?").bind(articleId, startState));
  statements.push(env.TPI_DB.prepare("INSERT INTO article_editorial_submissions (id, article_id, nova_item_id, submitted_by, submitted_at, submitted_nova_version, submitted_destination, submitted_article_type, outcome, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)")
    .bind(submissionId, articleId, article.nova_item_id, user.id, now, nova.version, article.destination || "", article.article_type || "", now, now));
  statements.push(insertEditorialEvent(env, buildEvent({ id: crypto.randomUUID(), articleId, submissionId, actorId: user.id, transition, novaVersion: nova.version, createdAt: now })));
  await env.TPI_DB.batch(statements);

  return json(await workflowPayload(env, articleId), 201);
}

async function handleArticleWithdrawal(path, env, user) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/articles\//, "").replace(/\/submission\/withdraw$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const loaded = await loadOwnedArticleForWorkflow(env, articleId, user);
  if (loaded.response) return loaded.response;
  const capabilities = await contributorCapabilities(env, user);
  const transition = validateTransition({ from: loaded.article.editorial_status, to: "draft", actorId: user.id, capabilities, isOwner: true });
  if (!transition.ok || transition.event !== "withdrawn") {
    return json({ error: "Only a submission that has not started review can be withdrawn.", code: "withdrawal_refused" }, 409);
  }
  const submission = await currentOpenSubmission(env, articleId);
  if (!submission) return json({ error: "No open submission to withdraw.", code: "no_open_submission" }, 409);
  const now = new Date().toISOString();
  // Guarded UPDATEs: if an in_review transition landed first, the state guard
  // matches no row and the withdrawal is refused with no partial change.
  const statements = [
    env.TPI_DB.prepare("UPDATE articles SET editorial_status = 'draft', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND editorial_status = 'submitted'").bind(articleId),
    env.TPI_DB.prepare("UPDATE article_editorial_submissions SET outcome = 'withdrawn', updated_at = ? WHERE id = ? AND outcome = 'open' AND review_started_at IS NULL").bind(now, submission.id),
    insertEditorialEvent(env, buildEvent({ id: crypto.randomUUID(), articleId, submissionId: submission.id, actorId: user.id, transition, novaVersion: submission.submitted_nova_version, createdAt: now }))
  ];
  await env.TPI_DB.batch(statements);
  return json(await workflowPayload(env, articleId));
}

// TPI-NOVA-004R6F: Start New Revision. Owner-only, server-authoritative. Reopens
// the linked Nova working document for a published article without touching the
// public snapshot (status, body_html, article_html, URL, destination).
async function handleStartRevision(path, env, user) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/articles\//, "").replace(/\/revision\/start$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const loaded = await loadOwnedArticleForWorkflow(env, articleId, user);
  if (loaded.response) return loaded.response;
  const { article } = loaded;
  if (editorialNotApplicable(article)) return json({ error: "TPI Video items are not part of the editorial workflow.", code: "editorial_workflow_not_applicable" }, 409);
  const capabilities = await contributorCapabilities(env, user);
  const transition = validateTransition({ from: article.editorial_status, to: "draft", actorId: user.id, capabilities, isOwner: true });
  if (!transition.ok || transition.event !== "revision_started") {
    return json({ error: "A new revision can start only from an approved, published article.", code: "revision_refused" }, 409);
  }
  const latestPublished = await env.TPI_DB.prepare("SELECT id, approved_nova_version, published_at FROM article_editorial_submissions WHERE article_id = ? AND published_at IS NOT NULL ORDER BY published_at DESC LIMIT 1").bind(articleId).first();
  const openRound = await currentOpenSubmission(env, articleId);
  const novaItem = article.nova_item_id
    ? await env.TPI_DB.prepare("SELECT id, owner_id, version, status, deleted_at FROM nova_items WHERE id = ? AND owner_id = ?").bind(article.nova_item_id, user.id).first()
    : null;
  const currentNovaVersion = novaItem && novaItem.deleted_at == null && novaItem.status !== "deleted" ? Number(novaItem.version) : null;
  const eligibility = canStartRevision({
    articleStatus: article.status,
    editorialStatus: article.editorial_status,
    publishedNovaVersion: latestPublished ? Number(latestPublished.approved_nova_version) : null,
    currentNovaVersion,
    openSubmissions: openRound ? 1 : 0
  });
  if (!eligibility.ok) return json({ error: "A new revision cannot start for this article right now.", code: eligibility.code }, eligibility.status);
  const now = new Date().toISOString();
  // Guarded UPDATE: the state and publication guards must still hold in the same
  // batch, so a concurrent publish or review change refuses with no partial write.
  const statements = [
    env.TPI_DB.prepare("UPDATE articles SET editorial_status = 'draft', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'published' AND editorial_status = 'approved'").bind(articleId),
    insertEditorialEventGuarded(env, buildEvent({ id: crypto.randomUUID(), articleId, submissionId: latestPublished.id, actorId: user.id, transition, novaVersion: latestPublished.approved_nova_version, createdAt: now }), "EXISTS (SELECT 1 FROM articles WHERE id = ? AND status = 'published' AND editorial_status = 'draft')", [articleId])
  ];
  const results = await env.TPI_DB.batch(statements);
  if (!Number(results?.[0]?.meta?.changes || 0)) return json({ error: "The article changed before the revision could start. Refresh and try again.", code: "revision_state_conflict" }, 409);
  return json(await workflowPayload(env, articleId));
}

async function handleArticleResubmission(path, env, user) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/articles\//, "").replace(/\/submission\/resubmit$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const loaded = await loadOwnedArticleForWorkflow(env, articleId, user);
  if (loaded.response) return loaded.response;
  const { article } = loaded;
  const capabilities = await contributorCapabilities(env, user);
  const transition = validateTransition({ from: article.editorial_status, to: "submitted", actorId: user.id, capabilities, isOwner: true });
  if (!transition.ok || article.editorial_status !== "changes_requested") {
    return json({ error: "Only an article with requested changes can be resubmitted.", code: "resubmission_refused" }, 409);
  }
  const novaItem = article.nova_item_id
    ? await env.TPI_DB.prepare("SELECT id, owner_id, version, status, deleted_at FROM nova_items WHERE id = ? AND owner_id = ?").bind(article.nova_item_id, user.id).first()
    : null;
  const nova = verifyNovaItemForSubmission({ novaItem, articleOwnerId: user.id, articleNovaItemId: article.nova_item_id });
  if (!nova.ok) return json({ error: "The article's Nova document must be linked and usable before resubmission.", code: nova.code }, nova.status);

  const prior = await env.TPI_DB.prepare("SELECT id FROM article_editorial_submissions WHERE article_id = ? AND outcome = 'open' ORDER BY created_at DESC LIMIT 1").bind(articleId).first();
  const now = new Date().toISOString();
  const submissionId = crypto.randomUUID();
  const statements = [
    env.TPI_DB.prepare("UPDATE articles SET editorial_status = 'submitted', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND editorial_status = 'changes_requested'").bind(articleId),
    env.TPI_DB.prepare("INSERT INTO article_editorial_submissions (id, article_id, nova_item_id, submitted_by, submitted_at, submitted_nova_version, submitted_destination, submitted_article_type, outcome, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)")
      .bind(submissionId, articleId, article.nova_item_id, user.id, now, nova.version, article.destination || "", article.article_type || "", now, now)
  ];
  if (prior) {
    statements.push(env.TPI_DB.prepare("UPDATE article_editorial_submissions SET outcome = 'superseded', superseded_by = ?, updated_at = ? WHERE id = ? AND outcome = 'open'").bind(submissionId, now, prior.id));
  }
  statements.push(insertEditorialEvent(env, buildEvent({ id: crypto.randomUUID(), articleId, submissionId, actorId: user.id, transition, novaVersion: nova.version, createdAt: now })));
  await env.TPI_DB.batch(statements);
  return json(await workflowPayload(env, articleId), 201);
}

// TPI-NOVA-004R6D: the reviewer side of the Nova Editorial Workspace. The
// Editorial Review Queue and the review detail live inside the existing
// Administration Center and require EDITORIAL_REVIEW. Ordinary Admin is not
// equivalent, and EDITORIAL_PUBLISH is never required to review. Transition
// rules stay in lib/editorial-workflow.js; these handlers load rows, call that
// module and persist its result. Reviewing never publishes.
async function requireEditorial(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Editorial review requires an authenticated account.", code: "auth_required" }, 401);
  const capabilities = await contributorCapabilities(env, user);
  const denied = requireEditorialReview(capabilities);
  if (denied) return json({ error: "Editorial review authority is required.", code: denied.code }, denied.status);
  return handler(user, capabilities);
}

// Tells the Administration Center what this signed-in account may open, so a
// reviewer without the admin role still gets the review workspace and no other
// Administration Center navigation.
async function handleEditorialAccess(env, user) {
  const capabilities = await contributorCapabilities(env, user);
  const staffRole = await effectiveStaffRole(env, user);
  const educationLeadershipAccess = await hasEducationLeadershipAccess(env, user);
  return json({
    role: staffRole,
    editorialReview: hasEditorialReview(capabilities),
    editorialPublish: hasEditorialPublish(capabilities),
    adminAccess: hasAdministrationCenterRole(staffRole),
    educationLeadershipAccess,
    adminAreas: staffDirectoryRole(staffRole).areas
  }, 200, { "Cache-Control": "no-store" });
}

const EDITORIAL_QUEUE_FILTERS = Object.freeze({
  active: ["submitted", "in_review"],
  changes_requested: ["changes_requested"],
  approved: ["approved"]
});

function editorialReviewRefusal(transition) {
  return json({ error: transition.code === "note_required" ? "Review feedback is required when requesting changes." : "This review action is not allowed from the current state.", code: transition.code, detail: transition.detail || null }, transition.status);
}

// Workers are serialized per database, so guarded UPDATEs that carry the same
// per-request token can never partially apply: the event row is only inserted
// when the token reached the submission row.
function insertEditorialEventGuarded(env, row, guardSql, guardBinds) {
  return env.TPI_DB.prepare(`
    INSERT INTO article_editorial_events (id, article_id, submission_id, actor_id, event_type, from_state, to_state, nova_version, note, visible_to_contributor, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${guardSql}
  `).bind(row.id, row.article_id, row.submission_id, row.actor_id, row.event_type, row.from_state, row.to_state, row.nova_version, row.note, row.visible_to_contributor, row.created_at, ...guardBinds);
}

function parseNovaContentJson(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return null; }
}

// Resolves the document as it existed at the pinned submitted version. The
// newest revision at or below the version is authoritative because revisions are
// only written when content changed; the live item is used only when its version
// equals the pinned version exactly. Anything else fails closed.
async function readPinnedNovaDocument(env, novaItemId, submittedVersion) {
  const version = Number(submittedVersion);
  if (!novaItemId || !Number.isInteger(version) || version < 1) return { ok: false, code: "submitted_version_unavailable" };
  const item = await env.TPI_DB.prepare("SELECT id, version, title, format_version, content_json, deleted_at, status FROM nova_items WHERE id = ?").bind(novaItemId).first();
  if (!item) return { ok: false, code: "submitted_version_unavailable" };
  const revision = await env.TPI_DB.prepare("SELECT revision_number, title, format_version, content_json FROM nova_revisions WHERE item_id = ? AND revision_number <= ? ORDER BY revision_number DESC LIMIT 1").bind(novaItemId, version).first();
  if (revision) {
    return {
      ok: true,
      version,
      title: revision.title || item.title,
      formatVersion: revision.format_version,
      content: parseNovaContentJson(revision.content_json),
      source: "revision"
    };
  }
  if (Number(item.version) === version) {
    return { ok: true, version, title: item.title, formatVersion: item.format_version, content: parseNovaContentJson(item.content_json), source: "item" };
  }
  return { ok: false, code: "submitted_version_unavailable" };
}

function editorialNotApplicable(article) {
  return article.article_type === "TPI Video" || article.destination === "tpi-videos.html";
}

async function handleEditorialQueue(request, env) {
  const url = new URL(request.url);
  const filter = clean(url.searchParams.get("status")) || "active";
  const statuses = EDITORIAL_QUEUE_FILTERS[filter];
  if (!statuses) return json({ error: "Unknown review queue filter.", code: "invalid_filter" }, 400);
  const placeholders = statuses.map(() => "?").join(", ");
  const { results } = await env.TPI_DB.prepare(`
    SELECT a.id AS articleId, a.title AS title, a.destination AS destination,
      a.article_type AS articleType, a.editorial_status AS editorialStatus,
      a.created_by AS contributorId, a.author AS authorName,
      c.display_name AS contributorName, c.username AS contributorUsername,
      s.id AS submissionId, s.submitted_at AS submittedAt,
      s.submitted_nova_version AS submittedNovaVersion,
      s.reviewer_id AS reviewerId, s.review_started_at AS reviewStartedAt,
      rv.display_name AS reviewerName,
      (SELECT COUNT(*) FROM article_editorial_submissions r WHERE r.article_id = a.id AND r.rowid <= s.rowid) AS round
    FROM articles a
    JOIN article_editorial_submissions s ON s.article_id = a.id AND s.outcome = 'open'
    LEFT JOIN contributors c ON c.id = a.created_by
    LEFT JOIN contributors rv ON rv.id = s.reviewer_id
    WHERE a.editorial_status IN (${placeholders})
      AND COALESCE(a.status, '') NOT IN ('published', 'deleted')
      AND COALESCE(a.article_type, '') != 'TPI Video'
      AND COALESCE(a.destination, '') != 'tpi-videos.html'
    ORDER BY s.submitted_at ASC, a.title ASC
  `).bind(...statuses).all();
  return json({ filter, submissions: results }, 200, { "Cache-Control": "no-store" });
}

async function handleEditorialSubmission(path, env) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/editorial\/submissions\//, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const article = await env.TPI_DB.prepare(`
    SELECT a.id AS articleId, a.title AS title, a.subtitle AS subtitle, a.destination AS destination,
      a.article_type AS articleType, a.author AS authorName, a.created_by AS contributorId,
      a.nova_item_id AS novaItemId, a.editorial_status AS editorialStatus, a.status AS publicationStatus,
      a.updated_at AS updatedAt, c.display_name AS contributorName, c.username AS contributorUsername
    FROM articles a LEFT JOIN contributors c ON c.id = a.created_by
    WHERE a.id = ?
  `).bind(articleId).first();
  if (!article) return json({ error: "Article not found." }, 404);
  if (editorialNotApplicable(article)) {
    return json({ error: "TPI Video items are not part of the editorial workflow.", code: "editorial_workflow_not_applicable" }, 409);
  }
  const { results: submissions } = await env.TPI_DB.prepare(`
    SELECT s.id AS id, s.submitted_by AS submittedBy, s.submitted_at AS submittedAt,
      s.submitted_nova_version AS submittedNovaVersion, s.submitted_destination AS submittedDestination,
      s.submitted_article_type AS submittedArticleType, s.reviewer_id AS reviewerId,
      s.review_started_at AS reviewStartedAt, s.approved_by AS approvedBy, s.approved_at AS approvedAt,
      s.approved_nova_version AS approvedNovaVersion, s.outcome AS outcome, s.superseded_by AS supersededBy,
      s.created_at AS createdAt, rv.display_name AS reviewerName, ab.display_name AS approverName
    FROM article_editorial_submissions s
    LEFT JOIN contributors rv ON rv.id = s.reviewer_id
    LEFT JOIN contributors ab ON ab.id = s.approved_by
    WHERE s.article_id = ? ORDER BY s.created_at ASC, s.rowid ASC
  `).bind(articleId).all();
  const { results: events } = await env.TPI_DB.prepare(`
    SELECT e.id AS id, e.submission_id AS submissionId, e.actor_id AS actorId, e.event_type AS eventType,
      e.from_state AS fromState, e.to_state AS toState, e.nova_version AS novaVersion, e.note AS note,
      e.visible_to_contributor AS visibleToContributor, e.created_at AS createdAt, ac.display_name AS actorName
    FROM article_editorial_events e LEFT JOIN contributors ac ON ac.id = e.actor_id
    WHERE e.article_id = ? ORDER BY e.created_at ASC, e.rowid ASC
  `).bind(articleId).all();
  const open = await currentOpenSubmission(env, articleId);
  const current = open || submissions[submissions.length - 1] || null;
  const pinned = current
    ? await readPinnedNovaDocument(env, current.nova_item_id || article.novaItemId, current.submitted_nova_version)
    : { ok: false, code: "no_submission" };
  const history = submissions.map((row, index) => ({
    ...row,
    round: index + 1,
    feedback: events.filter(event => event.submissionId === row.id && event.eventType === "changes_requested")
  }));
  const currentRound = current ? history.find(row => row.id === current.id) || null : null;
  return json({
    article,
    currentSubmission: currentRound ? { ...currentRound } : null,
    history,
    events,
    pinned: pinned.ok
      ? { version: pinned.version, title: pinned.title, formatVersion: pinned.formatVersion, content: pinned.content, source: pinned.source }
      : { version: null, content: null, unavailable: true, code: pinned.code }
  }, 200, { "Cache-Control": "no-store" });
}

// Reviewer claim. One active reviewer per submission round: a reviewer who did
// not start the review cannot take it over. Reassignment is deferred.
async function handleEditorialStartReview(path, env, user, capabilities) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/editorial\/submissions\//, "").replace(/\/start-review$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const article = await env.TPI_DB.prepare("SELECT id, destination, article_type, created_by, nova_item_id, editorial_status FROM articles WHERE id = ?").bind(articleId).first();
  if (!article) return json({ error: "Article not found." }, 404);
  if (editorialNotApplicable(article)) return json({ error: "TPI Video items are not part of the editorial workflow.", code: "editorial_workflow_not_applicable" }, 409);
  const submission = await currentOpenSubmission(env, articleId);
  if (!submission) return json({ error: "This article has no open submission.", code: "no_open_submission" }, 409);
  // Ownership is checked before the transition so a second reviewer gets the
  // accurate refusal instead of a generic state conflict.
  if (submission.reviewer_id && submission.reviewer_id !== user.id) {
    return json({ error: "Another reviewer already started this review.", code: "review_owned_by_another_reviewer" }, 409);
  }
  const transition = validateTransition({ from: article.editorial_status, to: "in_review", actorId: user.id, capabilities, submitterId: submission.submitted_by });
  if (!transition.ok) return editorialReviewRefusal(transition);
  const pinned = await readPinnedNovaDocument(env, submission.nova_item_id || article.nova_item_id, submission.submitted_nova_version);
  if (!pinned.ok) return json({ error: "The submitted Nova version is no longer available for review.", code: pinned.code }, 409);
  const token = new Date().toISOString();
  const claimed = env.TPI_DB.prepare("UPDATE article_editorial_submissions SET reviewer_id = ?, review_started_at = ?, updated_at = ? WHERE id = ? AND outcome = 'open' AND review_started_at IS NULL AND (reviewer_id IS NULL OR reviewer_id = ?) AND EXISTS (SELECT 1 FROM articles WHERE id = ? AND editorial_status = 'submitted')")
    .bind(user.id, token, token, submission.id, user.id, articleId);
  const moved = env.TPI_DB.prepare("UPDATE articles SET editorial_status = 'in_review', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND editorial_status = 'submitted' AND EXISTS (SELECT 1 FROM article_editorial_submissions WHERE id = ? AND review_started_at = ?)")
    .bind(articleId, submission.id, token);
  const event = insertEditorialEventGuarded(env, buildEvent({ id: crypto.randomUUID(), articleId, submissionId: submission.id, actorId: user.id, transition, novaVersion: submission.submitted_nova_version, createdAt: token }), "EXISTS (SELECT 1 FROM article_editorial_submissions WHERE id = ? AND review_started_at = ?)", [submission.id, token]);
  const results = await env.TPI_DB.batch([claimed, moved, event]);
  if (!Number(results?.[0]?.meta?.changes || 0) || !Number(results?.[1]?.meta?.changes || 0)) {
    return json({ error: "This review could not be started. Refresh the queue and try again.", code: "review_claim_conflict" }, 409);
  }
  return json(await editorialReviewPayload(env, articleId));
}

async function handleEditorialRequestChanges(path, request, env, user, capabilities) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/editorial\/submissions\//, "").replace(/\/request-changes$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const data = await readJson(request);
  const note = clean(data.note).slice(0, 4000);
  const article = await env.TPI_DB.prepare("SELECT id, destination, article_type, created_by, nova_item_id, editorial_status FROM articles WHERE id = ?").bind(articleId).first();
  if (!article) return json({ error: "Article not found." }, 404);
  if (editorialNotApplicable(article)) return json({ error: "TPI Video items are not part of the editorial workflow.", code: "editorial_workflow_not_applicable" }, 409);
  const submission = await currentOpenSubmission(env, articleId);
  if (!submission) return json({ error: "This article has no open submission.", code: "no_open_submission" }, 409);
  const transition = validateTransition({ from: article.editorial_status, to: "changes_requested", actorId: user.id, capabilities, submitterId: submission.submitted_by, note });
  if (!transition.ok) return editorialReviewRefusal(transition);
  if (submission.reviewer_id && submission.reviewer_id !== user.id) {
    return json({ error: "Another reviewer owns this review.", code: "review_owned_by_another_reviewer" }, 409);
  }
  const token = new Date().toISOString();
  const touched = env.TPI_DB.prepare("UPDATE article_editorial_submissions SET updated_at = ? WHERE id = ? AND outcome = 'open' AND reviewer_id = ? AND review_started_at IS NOT NULL AND EXISTS (SELECT 1 FROM articles WHERE id = ? AND editorial_status = 'in_review')")
    .bind(token, submission.id, user.id, articleId);
  const moved = env.TPI_DB.prepare("UPDATE articles SET editorial_status = 'changes_requested', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND editorial_status = 'in_review' AND EXISTS (SELECT 1 FROM article_editorial_submissions WHERE id = ? AND updated_at = ?)")
    .bind(articleId, submission.id, token);
  const event = insertEditorialEventGuarded(env, buildEvent({ id: crypto.randomUUID(), articleId, submissionId: submission.id, actorId: user.id, transition, novaVersion: submission.submitted_nova_version, note, createdAt: token }), "EXISTS (SELECT 1 FROM article_editorial_submissions WHERE id = ? AND updated_at = ?)", [submission.id, token]);
  const results = await env.TPI_DB.batch([touched, moved, event]);
  if (!Number(results?.[0]?.meta?.changes || 0) || !Number(results?.[1]?.meta?.changes || 0)) {
    return json({ error: "Changes could not be requested. Refresh the queue and try again.", code: "review_state_conflict" }, 409);
  }
  return json(await editorialReviewPayload(env, articleId));
}

// Approval always refers to the exact version reviewed. The approved version is
// the submission's pinned version, never the current working version, and the
// reviewed metadata must still match or corrective resubmission is required.
async function handleEditorialApprove(path, env, user, capabilities) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/editorial\/submissions\//, "").replace(/\/approve$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const article = await env.TPI_DB.prepare("SELECT id, destination, article_type, created_by, nova_item_id, editorial_status FROM articles WHERE id = ?").bind(articleId).first();
  if (!article) return json({ error: "Article not found." }, 404);
  if (editorialNotApplicable(article)) return json({ error: "TPI Video items are not part of the editorial workflow.", code: "editorial_workflow_not_applicable" }, 409);
  const submission = await currentOpenSubmission(env, articleId);
  if (!submission) return json({ error: "This article has no open submission.", code: "no_open_submission" }, 409);
  const transition = validateTransition({ from: article.editorial_status, to: "approved", actorId: user.id, capabilities, submitterId: submission.submitted_by });
  if (!transition.ok) return editorialReviewRefusal(transition);
  if (submission.reviewer_id && submission.reviewer_id !== user.id) {
    return json({ error: "Another reviewer owns this review.", code: "review_owned_by_another_reviewer" }, 409);
  }
  const approval = checkApprovalMatchesSubmission({ submission, approvedNovaVersion: submission.submitted_nova_version });
  if (!approval.ok) return json({ error: "Approval must reference the reviewed submission version.", code: approval.code }, approval.status);
  const item = await env.TPI_DB.prepare("SELECT id, version FROM nova_items WHERE id = ?").bind(submission.nova_item_id || article.nova_item_id).first();
  const versionCheck = checkVersionCurrent({ recordedVersion: Number(submission.submitted_nova_version), currentVersion: Number(item?.version) });
  if (!versionCheck.ok) return json({ error: "The Nova document changed after submission. Request changes and have the contributor resubmit.", code: versionCheck.code }, versionCheck.status);
  const metadata = detectReviewedMetadataChange({ submission, destination: article.destination || "", articleType: article.article_type || "" });
  if (metadata.changed) return json({ error: "The reviewed destination or article type changed after submission. Request changes and have the contributor resubmit.", code: "reviewed_metadata_changed", fields: metadata.fields }, 409);
  const pinned = await readPinnedNovaDocument(env, submission.nova_item_id || article.nova_item_id, submission.submitted_nova_version);
  if (!pinned.ok) return json({ error: "The reviewed Nova version is no longer available. Approval is refused.", code: pinned.code }, 409);
  const token = new Date().toISOString();
  const approved = env.TPI_DB.prepare("UPDATE article_editorial_submissions SET approved_by = ?, approved_at = ?, approved_nova_version = ?, updated_at = ? WHERE id = ? AND outcome = 'open' AND approved_nova_version IS NULL AND review_started_at IS NOT NULL AND (reviewer_id IS NULL OR reviewer_id = ?) AND submitted_nova_version = ? AND EXISTS (SELECT 1 FROM articles WHERE id = ? AND editorial_status = 'in_review')")
    .bind(user.id, token, submission.submitted_nova_version, token, submission.id, user.id, submission.submitted_nova_version, articleId);
  const moved = env.TPI_DB.prepare("UPDATE articles SET editorial_status = 'approved', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND editorial_status = 'in_review' AND EXISTS (SELECT 1 FROM article_editorial_submissions WHERE id = ? AND approved_at = ?)")
    .bind(articleId, submission.id, token);
  const event = insertEditorialEventGuarded(env, buildEvent({ id: crypto.randomUUID(), articleId, submissionId: submission.id, actorId: user.id, transition, novaVersion: submission.submitted_nova_version, createdAt: token }), "EXISTS (SELECT 1 FROM article_editorial_submissions WHERE id = ? AND approved_at = ?)", [submission.id, token]);
  const results = await env.TPI_DB.batch([approved, moved, event]);
  if (!Number(results?.[0]?.meta?.changes || 0) || !Number(results?.[1]?.meta?.changes || 0)) {
    return json({ error: "This submission could not be approved. Refresh the queue and try again.", code: "review_state_conflict" }, 409);
  }
  return json(await editorialReviewPayload(env, articleId));
}

// Reviewer confirmation payload; it never includes the article body and never
// touches articles.status, so review and approval cannot publish.
async function editorialReviewPayload(env, articleId) {
  const row = await env.TPI_DB.prepare("SELECT editorial_status, status FROM articles WHERE id = ?").bind(articleId).first();
  const submission = await currentOpenSubmission(env, articleId);
  return {
    articleId,
    editorialStatus: row?.editorial_status || "legacy",
    published: row?.status === "published",
    submission: submission ? {
      id: submission.id,
      submittedAt: submission.submitted_at,
      submittedNovaVersion: submission.submitted_nova_version,
      reviewerId: submission.reviewer_id,
      reviewStartedAt: submission.review_started_at,
      approvedBy: submission.approved_by,
      approvedAt: submission.approved_at,
      approvedNovaVersion: submission.approved_nova_version,
      outcome: submission.outcome
    } : null
  };
}

// TPI-NOVA-004R6E: the Publisher side of the Nova Editorial Workspace, inside
// the same Administration Center. Every route below requires EDITORIAL_PUBLISH,
// which the admin role, Contributor, Creator and EDITORIAL_REVIEW each fail to
// imply. Publication is the only action in the whole editorial workflow that
// changes the public Education Center snapshot, and it publishes the exact Nova
// version that was approved — never the current working document.
const PUBLISHER_REFUSALS = Object.freeze({
  editorial_publish_required: "Editorial publication authority is required.",
  self_publication_refused: "A Publisher cannot publish a submission they submitted.",
  not_approved: "Publication requires an article in the approved editorial state.",
  no_approved_submission: "Publication requires an approved submission round.",
  stale_version: "The Nova document changed after approval, so the approved version can no longer be published.",
  reviewed_metadata_changed: "The reviewed destination or article type changed after approval, so publication is refused.",
  nova_item_unavailable: "The approved Nova document is no longer available.",
  approved_version_unavailable: "The approved Nova version is no longer reconstructable, so publication is refused.",
  approved_document_empty: "The approved Nova version has no publishable content.",
  no_open_submission: "This article has no open submission to publish."
});

function publicationRefusal(refusal) {
  // validatePublication reports the drifted reviewed fields as its detail, so a
  // metadata refusal names them instead of hiding which reviewed value changed.
  const fields = refusal.code === "reviewed_metadata_changed" && typeof refusal.detail === "string"
    ? refusal.detail.split(",").map(field => field.trim()).filter(Boolean)
    : undefined;
  return json({
    error: PUBLISHER_REFUSALS[refusal.code] || "This article cannot be published.",
    code: refusal.code,
    fields
  }, refusal.status);
}

async function requirePublisher(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Editorial publication requires an authenticated account.", code: "auth_required" }, 401);
  const capabilities = await contributorCapabilities(env, user);
  const denied = requireEditorialPublish(capabilities);
  if (denied) return json({ error: "Editorial publication authority is required.", code: denied.code }, denied.status);
  return handler(user, capabilities);
}

function readPublicationArticle(env, articleId) {
  return env.TPI_DB.prepare(`
    SELECT a.id AS articleId, a.title AS title, a.subtitle AS subtitle, a.destination AS destination,
      a.article_type AS articleType, a.author AS authorName, a.source AS source, a.labels AS labels,
      a.href AS href, a.status AS publicationStatus, a.created_by AS contributorId,
      a.nova_item_id AS novaItemId, a.editorial_status AS editorialStatus,
      a.updated_at AS updatedAt, LENGTH(COALESCE(a.body_html, '')) AS publicBodyBytes,
      c.display_name AS contributorName, c.username AS contributorUsername
    FROM articles a LEFT JOIN contributors c ON c.id = a.created_by
    WHERE a.id = ?
  `).bind(articleId).first();
}

// Resolves the exact approved Nova version and the article's current Nova item in
// one place so the Publisher queue, the read-only preview and the publish route
// can never disagree about what would be published. Any gap fails closed: there
// is no fallback to the current Nova document.
async function resolveApprovedPublication(env, article, submission) {
  if (!submission) return { ok: false, code: "no_open_submission" };
  if (!Number.isInteger(submission.approved_nova_version)) return { ok: false, code: "no_approved_submission" };
  const novaItemId = submission.nova_item_id || article.novaItemId;
  const item = await env.TPI_DB.prepare("SELECT id, version, owner_id, deleted_at, status FROM nova_items WHERE id = ?").bind(novaItemId).first();
  const verification = verifyNovaItemForSubmission({ novaItem: item, articleOwnerId: article.contributorId, articleNovaItemId: novaItemId });
  if (!verification.ok) return { ok: false, code: verification.code === "nova_item_missing" ? "nova_item_unavailable" : verification.code };
  const pinned = await readPinnedNovaDocument(env, novaItemId, submission.approved_nova_version);
  if (!pinned.ok) return { ok: false, code: "approved_version_unavailable" };
  const doc = novaDocumentFromContent(pinned.content);
  if (!doc || !novaDocHasPublishableContent(doc)) return { ok: false, code: "approved_document_empty" };
  return { ok: true, currentNovaVersion: verification.version, pinned, doc };
}

// Approved content awaiting publication. Only the open submission that actually
// carries an approved version is listed, so an article that is merely approved
// in state without an approved round cannot appear here.
async function handleEditorialPublications(env) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT a.id AS articleId, a.title AS title, a.destination AS destination,
      a.article_type AS articleType, a.editorial_status AS editorialStatus,
      a.status AS publicationStatus, a.updated_at AS publishedAt,
      a.created_by AS contributorId, c.display_name AS contributorName,
      c.username AS contributorUsername,
      s.id AS submissionId, s.submitted_at AS submittedAt,
      s.submitted_nova_version AS submittedNovaVersion,
      s.approved_nova_version AS approvedNovaVersion,
      s.approved_by AS approvedBy, s.approved_at AS approvedAt,
      ab.display_name AS approverName,
      (SELECT COUNT(*) FROM article_editorial_submissions r WHERE r.article_id = a.id AND r.rowid <= s.rowid) AS round
    FROM articles a
    JOIN article_editorial_submissions s ON s.article_id = a.id AND s.outcome = 'open' AND s.approved_nova_version IS NOT NULL
    LEFT JOIN contributors c ON c.id = a.created_by
    LEFT JOIN contributors ab ON ab.id = s.approved_by
    WHERE a.editorial_status = 'approved' AND a.status != 'deleted'
      AND COALESCE(a.article_type, '') != 'TPI Video'
      AND COALESCE(a.destination, '') != 'tpi-videos.html'
    ORDER BY s.approved_at ASC, a.title ASC
  `).all();
  return json({ submissions: results || [] }, 200, { "Cache-Control": "no-store" });
}

// Read-only Publisher detail. It returns the pinned approved document for the
// existing exact-version renderer and never the article body, so the preview
// cannot show anything other than what publication would write.
async function handleEditorialPublication(path, env, user) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/editorial\/articles\//, "").replace(/\/publication$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  const article = await readPublicationArticle(env, articleId);
  if (!article) return json({ error: "Article not found." }, 404);
  if (article.publicationStatus === "deleted") return json({ error: "This article was removed by an administrator and cannot be published.", code: "article_moderation_removed" }, 409);
  if (editorialNotApplicable(article)) return json({ error: "TPI Video items are not part of the editorial workflow.", code: "editorial_workflow_not_applicable" }, 409);
  const submission = await env.TPI_DB.prepare(`
    SELECT s.*, (SELECT COUNT(*) FROM article_editorial_submissions r WHERE r.article_id = s.article_id AND r.rowid <= s.rowid) AS round,
      ab.display_name AS approverName
    FROM article_editorial_submissions s LEFT JOIN contributors ab ON ab.id = s.approved_by
    WHERE s.article_id = ? AND s.outcome = 'open'
    ORDER BY s.created_at DESC LIMIT 1
  `).bind(articleId).first();
  const resolved = await resolveApprovedPublication(env, article, submission);
  const validation = validatePublication({
    capabilities: await contributorCapabilities(env, user),
    actorId: user.id,
    submitterId: submission?.submitted_by,
    editorialStatus: article.editorialStatus,
    submission,
    currentNovaVersion: resolved.ok ? resolved.currentNovaVersion : null,
    destination: article.destination || "",
    articleType: article.articleType || ""
  });
  const metadata = submission ? detectReviewedMetadataChange({ submission, destination: article.destination || "", articleType: article.articleType || "" }) : null;
  // An approved version that can no longer be reconstructed is reported as such:
  // the Publisher must see "unavailable", not a generic validation failure.
  const validationFields = validation.code === "reviewed_metadata_changed" && typeof validation.detail === "string"
    ? validation.detail.split(",").map(field => field.trim()).filter(Boolean)
    : null;
  const blocked = validation.ok
    ? (resolved.ok ? null : { code: resolved.code, fields: null })
    : { code: validation.code, fields: validationFields };
  return json({
    article: {
      articleId: article.articleId,
      title: article.title,
      subtitle: article.subtitle,
      destination: article.destination,
      articleType: article.articleType,
      authorName: article.authorName,
      source: article.source,
      labels: article.labels,
      href: article.href,
      editorialStatus: article.editorialStatus,
      publicationStatus: article.publicationStatus || "draft",
      publishedAt: article.publicationStatus === "published" ? article.updatedAt : null,
      publicBodyBytes: Number(article.publicBodyBytes || 0),
      contributorId: article.contributorId,
      contributorName: article.contributorName,
      contributorUsername: article.contributorUsername
    },
    submission: submission ? {
      id: submission.id,
      round: Number(submission.round || 1),
      submittedBy: submission.submitted_by,
      submittedAt: submission.submitted_at,
      submittedNovaVersion: submission.submitted_nova_version,
      submittedDestination: submission.submitted_destination,
      submittedArticleType: submission.submitted_article_type,
      approvedBy: submission.approved_by,
      approvedAt: submission.approved_at,
      approvedNovaVersion: submission.approved_nova_version,
      approverName: submission.approverName || null
    } : null,
    pinned: resolved.ok
      ? { version: resolved.pinned.version, title: resolved.pinned.title, formatVersion: resolved.pinned.formatVersion, content: resolved.pinned.content, source: resolved.pinned.source }
      : { version: null, content: null, unavailable: true, code: resolved.code },
    currentNovaVersion: resolved.ok ? resolved.currentNovaVersion : null,
    destinationMatches: metadata ? !metadata.fields.includes("destination") : false,
    articleTypeMatches: metadata ? !metadata.fields.includes("article_type") : false,
    publishable: validation.ok && resolved.ok,
    blocked
  }, 200, { "Cache-Control": "no-store" });
}

// The single publication action. The public snapshot is generated here from the
// approved Nova version and written together with the submission metadata and
// the publication event in one D1 batch, so no visible state can be half-written.
async function handleEditorialPublish(path, request, env, user, capabilities) {
  const articleId = clean(decodeURIComponent(path.replace(/^\/editorial\/articles\//, "").replace(/\/publish$/, "")));
  if (!articleId) return json({ error: "Article id is required." }, 400);
  // Publication HTML and publication state are server-derived. A request that
  // tries to supply them is refused rather than partly honored.
  const data = await readJson(request);
  const refusedKeys = ["bodyHtml", "body_html", "articleHtml", "article_html", "status", "novaVersion", "approvedNovaVersion", "submittedNovaVersion", "publishedBy", "publishedAt"]
    .filter(key => data && typeof data === "object" && Object.prototype.hasOwnProperty.call(data, key));
  if (refusedKeys.length) {
    return json({ error: "Publication HTML and publication state are generated by the server and cannot be supplied by the client.", code: "publication_payload_refused", fields: refusedKeys }, 422);
  }
  const article = await readPublicationArticle(env, articleId);
  if (!article) return json({ error: "Article not found." }, 404);
  if (article.publicationStatus === "deleted") return json({ error: "This article was removed by an administrator and cannot be published.", code: "article_moderation_removed" }, 409);
  if (editorialNotApplicable(article)) return json({ error: "TPI Video items are not part of the editorial workflow.", code: "editorial_workflow_not_applicable" }, 409);
  const title = clean(article.title);
  if (!title || /^untitled/i.test(title)) return json({ error: "A titled article is required before publication.", code: "title_required" }, 422);
  // Checked before version resolution so the Publisher gets the real reason: an
  // article still under review has no approved submission to publish yet.
  if (article.editorialStatus !== "approved") return json({ error: PUBLISHER_REFUSALS.not_approved, code: "not_approved" }, 409);
  const submission = await currentOpenSubmission(env, articleId);
  if (!submission) return json({ error: PUBLISHER_REFUSALS.no_open_submission, code: "no_open_submission" }, 409);
  const resolved = await resolveApprovedPublication(env, article, submission);
  if (!resolved.ok) return json({ error: PUBLISHER_REFUSALS[resolved.code] || "The approved Nova version cannot be published.", code: resolved.code }, 409);
  const destination = article.destination || "";
  const articleType = article.articleType || "";
  const validation = validatePublication({
    capabilities,
    actorId: user.id,
    submitterId: submission.submitted_by,
    editorialStatus: article.editorialStatus,
    submission,
    currentNovaVersion: resolved.currentNovaVersion,
    destination,
    articleType
  });
  if (!validation.ok) return publicationRefusal(validation);
  // The snapshot is built from the approved document only. Metadata comes from
  // the article row, which was just verified to still match the submission.
  // One publication timestamp drives every DATE/TIME field in this snapshot.
  const snapshot = buildPublicationSnapshot({
    doc: resolved.doc,
    title,
    subtitle: article.subtitle || "",
    author: article.authorName || "",
    articleType,
    source: article.source || "",
    labels: article.labels || "",
    destination,
    now: new Date()
  });
  const token = new Date().toISOString();
  const claimed = env.TPI_DB.prepare(`
    UPDATE article_editorial_submissions
    SET published_by = ?, published_at = ?, outcome = 'published', updated_at = ?
    WHERE id = ? AND outcome = 'open' AND approved_nova_version = ? AND approved_by IS NOT NULL
      AND submitted_by != ? AND submitted_destination = ? AND submitted_article_type = ?
      AND EXISTS (SELECT 1 FROM articles WHERE id = ? AND editorial_status = 'approved'
        AND status != 'deleted' AND COALESCE(destination, '') = ? AND COALESCE(article_type, '') = ?)
  `).bind(user.id, token, token, submission.id, submission.approved_nova_version, user.id, destination, articleType, articleId, destination, articleType);
  const published = env.TPI_DB.prepare(`
    UPDATE articles SET body_html = ?, article_html = ?, status = 'published', updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND status != 'deleted' AND EXISTS (SELECT 1 FROM article_editorial_submissions WHERE id = ? AND published_at = ?)
  `).bind(snapshot.bodyHtml, snapshot.articleHtml, articleId, submission.id, token);
  const transition = { event: "published", from: "approved", to: "approved" };
  const event = insertEditorialEventGuarded(
    env,
    buildEvent({ id: crypto.randomUUID(), articleId, submissionId: submission.id, actorId: user.id, transition, novaVersion: submission.approved_nova_version, createdAt: token }),
    "EXISTS (SELECT 1 FROM article_editorial_submissions WHERE id = ? AND published_at = ?)",
    [submission.id, token]
  );
  const results = await env.TPI_DB.batch([claimed, published, event]);
  if (!Number(results?.[0]?.meta?.changes || 0) || !Number(results?.[1]?.meta?.changes || 0)) {
    return json({ error: "This article could not be published. Refresh and try again.", code: "publication_state_conflict" }, 409);
  }
  // Notification semantics are unchanged from every existing publication path:
  // one "education" notification, only when the article was not already public,
  // and never to the Contributor who submitted it.
  if (article.publicationStatus !== "published") {
    try {
      await notifyActiveMembers(env, {
        title: `New educational content: ${title}`,
        body: article.subtitle || `${articleType} by ${article.authorName || article.contributorName || article.contributorUsername || "a contributor"}`,
        actionHref: article.href || "/education-center.html",
        type: "education",
        createdBy: user.id,
        excludeContributorId: submission.submitted_by
      });
    } catch (error) {
      // The publication is already committed; a notification failure must not
      // report the publication as failed.
    }
  }
  return json(await editorialPublicationPayload(env, articleId));
}

async function editorialPublicationPayload(env, articleId) {
  const row = await env.TPI_DB.prepare(`
    SELECT a.id AS articleId, a.status AS publicationStatus, a.editorial_status AS editorialStatus,
      a.updated_at AS updatedAt, LENGTH(COALESCE(a.body_html, '')) AS publicationBodyBytes,
      s.id AS submissionId, s.approved_nova_version AS approvedNovaVersion,
      s.published_by AS publishedBy, s.published_at AS publishedAt
    FROM articles a
    LEFT JOIN article_editorial_submissions s ON s.article_id = a.id AND s.published_at IS NOT NULL
    WHERE a.id = ?
    ORDER BY s.published_at DESC LIMIT 1
  `).bind(articleId).first();
  return {
    articleId,
    editorialStatus: row?.editorialStatus || "legacy",
    publicationStatus: row?.publicationStatus || "draft",
    published: row?.publicationStatus === "published",
    publishedAt: row?.publishedAt || null,
    publicationBodyBytes: Number(row?.publicationBodyBytes || 0),
    submissionId: row?.submissionId || null,
    approvedNovaVersion: row?.approvedNovaVersion ?? null,
    publishedBy: row?.publishedBy || null
  };
}

async function handleArticleReactions(request, env) {
  const pageId = clean(new URL(request.url).searchParams.get("pageId")).slice(0, 300);
  if (!pageId) return json({ error: "pageId is required." }, 400);

  try {
    const user = await getSessionUser(request, env);
    const reactionCounts = await getArticleReactionSummary(env, pageId);
    let userReaction = null;
    if (user) {
      const row = await env.TPI_DB.prepare(`
        SELECT reaction
        FROM article_reactions
        WHERE page_id = ? AND contributor_id = ?
        LIMIT 1
      `).bind(pageId, user.id).first();
      userReaction = row?.reaction || null;
    }
    return json({ pageId, reactionCounts, userReaction, signedIn: Boolean(user) });
  } catch (error) {
    return json({ pageId, reactionCounts: {}, userReaction: null, signedIn: false, migrationRequired: true });
  }
}

async function handleSetArticleReaction(request, env, user) {
  const data = await readJson(request);
  const pageId = clean(data.pageId).slice(0, 300);
  const reaction = clean(data.reaction).toLowerCase();
  if (!pageId) return json({ error: "pageId is required." }, 400);
  if (!isAllowedArticleReaction(reaction)) return json({ error: "Reaction was not recognized." }, 400);

  try {
    const existing = await env.TPI_DB.prepare(`
      SELECT reaction
      FROM article_reactions
      WHERE page_id = ? AND contributor_id = ?
      LIMIT 1
    `).bind(pageId, user.id).first();

    await env.TPI_DB.prepare("DELETE FROM article_reactions WHERE page_id = ? AND contributor_id = ?")
      .bind(pageId, user.id)
      .run();

    let userReaction = null;
    if (existing?.reaction !== reaction) {
      userReaction = reaction;
      await env.TPI_DB.prepare(`
        INSERT INTO article_reactions (id, page_id, contributor_id, reaction)
        VALUES (?, ?, ?, ?)
      `).bind(crypto.randomUUID(), pageId, user.id, reaction).run();
    }

    const reactionCounts = await getArticleReactionSummary(env, pageId);
    return json({ pageId, reactionCounts, userReaction, signedIn: true });
  } catch (error) {
    return json({ error: "Article reactions are not ready yet. Apply migrations/0011_article_reactions.sql in Cloudflare D1." }, 500);
  }
}

async function handleCommunityFeed(request, env) {
  const url = new URL(request.url);
  const limit = Math.min(Number(url.searchParams.get("limit")) || 20, 50);
  const offset = Number(url.searchParams.get("offset")) || 0;
  const requestedPostId = clean(url.searchParams.get("postId") || "");
  const socialOnly = url.searchParams.get("scope") === "community";
  const user = await getSessionUser(request, env);

  // Community Feed posts (dedicated community_posts model — the Forum's
  // forum_topics/forum_posts were retired; see FORUM_DEPENDENCY_AUDIT.md).
  const { results: postItems } = await env.TPI_DB.prepare(`
    SELECT
      'community_post' AS type,
      cp.id,
      cp.title,
      cp.body,
      cp.status,
      cp.created_at AS createdAt,
      cp.edited_at AS editedAt,
      cc.id AS categoryId,
      cc.title AS categoryTitle,
      c.username AS authorUsername,
      c.display_name AS authorName,
      c.title AS authorTitle,
      c.photo_url AS authorPhotoUrl,
      c.chat_color AS authorChatColor,
      (SELECT COUNT(*) FROM community_comments cm WHERE cm.post_id = cp.id AND cm.status = 'visible') AS commentCount
    FROM community_posts cp
    LEFT JOIN community_categories cc ON cc.id = cp.category_id
    LEFT JOIN contributors c ON c.id = cp.author_id
    WHERE cp.status = 'visible'
    ORDER BY cp.created_at DESC
    LIMIT 200
  `).all().catch(function () { return { results: [] }; });

  let videoItems = [];
  let articleItems = [];
  if (!socialOnly) {
    const videoResult = await env.TPI_DB.prepare(`
      SELECT
        'video' AS type,
        id,
        slug,
        title,
        description,
        thumbnail,
        published_at AS publishedAt,
        is_live AS isLive,
        category
      FROM tpi_videos
      WHERE status = 'published'
      ORDER BY published_at DESC
      LIMIT 50
    `).all().catch(function () { return { results: [] }; });
    videoItems = videoResult.results || [];

    const articleResult = await env.TPI_DB.prepare(`
      SELECT
        'article' AS type,
        a.id,
        a.title,
        a.subtitle AS description,
        a.href,
        a.article_type AS contributionType,
        COALESCE(a.updated_at, a.created_at) AS createdAt,
        c.username AS authorUsername,
        c.display_name AS authorName,
        c.photo_url AS authorPhotoUrl
      FROM articles a
      LEFT JOIN contributors c ON c.id = a.created_by
      WHERE a.status = 'published'
        -- Ghostology 101 remains published and editable, but its individual
        -- lesson records are reached through the single course overview so
        -- the shared discovery feed does not become 20 duplicate course cards.
        AND NOT (
          LOWER(COALESCE(a.source, '')) LIKE 'ghostology-101-lesson-%'
          OR (
            LOWER(COALESCE(a.article_type, '')) = 'course lesson'
            AND LOWER(COALESCE(a.title, '')) LIKE 'ghostology 101 lesson %'
          )
        )
      ORDER BY a.created_at DESC
      LIMIT 50
    `).all().catch(function () { return { results: [] }; });
    articleItems = articleResult.results || [];
  }

  const communityMapped = (postItems || []).map(function(item) {
    var commentCount = Number(item.commentCount || 0);
    return {
      type: "community_post",
      id: item.id,
      postId: item.id,
      title: item.title || "",
      body: item.body,
      categoryId: item.categoryId,
      categoryTitle: item.categoryTitle,
      authorUsername: item.authorUsername,
      authorName: item.authorName,
      authorTitle: item.authorTitle,
      authorPhotoUrl: item.authorPhotoUrl,
      authorChatColor: item.authorChatColor || "#a855f7",
      commentCount: commentCount,
      replyCount: commentCount,
      createdAt: item.createdAt,
      editedAt: item.editedAt || null,
      attachments: [],
      reactionCounts: {},
      userReaction: null
    };
  });

  // Batched attachment + reaction hydration (no N+1 per post).
  await attachCommunityMedia(env, communityMapped, "post");
  await attachCommunityReactions(env, communityMapped, "post", user?.id);

  const videoMapped = (videoItems || []).map(function(item) {
    return {
      type: "video",
      id: item.id,
      slug: item.slug,
      title: item.title,
      description: item.description,
      thumbnail: item.thumbnail,
      publishedAt: item.publishedAt,
      isLive: Boolean(Number(item.isLive)),
      category: item.category
    };
  });

  const articleMapped = (articleItems || []).map(function(item) {
    return {
      type: "article",
      id: item.id,
      title: item.title,
      description: item.description,
      href: item.href,
      contributionType: item.contributionType,
      authorUsername: item.authorUsername,
      authorName: item.authorName,
      authorPhotoUrl: item.authorPhotoUrl,
      createdAt: item.createdAt
    };
  });

  var all = [].concat(communityMapped).concat(videoMapped).concat(articleMapped);
  all.sort(function(a, b) {
    var dateA = a.createdAt || a.publishedAt || "";
    var dateB = b.createdAt || b.publishedAt || "";
    return dateB.localeCompare(dateA);
  });

  var page = all.slice(offset, offset + limit);
  // A shared/open-post link must still resolve when the target has moved past
  // the first feed page. Keep the normal ordering and pagination, but inject
  // the requested visible post into this response when it is not already on
  // the requested page. The post remains subject to the same visibility query.
  if (requestedPostId && !page.some(function(item) { return item.type === "community_post" && item.postId === requestedPostId; })) {
    var requestedPost = all.find(function(item) { return item.type === "community_post" && item.postId === requestedPostId; });
    if (requestedPost) page = [requestedPost].concat(page).slice(0, limit);
  }
  return json({ items: page, total: all.length });
}

async function handleUserFeed(request, env) {
  const url = new URL(request.url);
  const username = clean(url.searchParams.get("username") || "");
  const limit = Math.min(Number(url.searchParams.get("limit")) || 20, 50);
  const offset = Number(url.searchParams.get("offset")) || 0;
  const requestedPostId = clean(url.searchParams.get("postId") || "");
  const socialOnly = url.searchParams.get("scope") === "community";
  if (!username) return json({ error: "Username is required." }, 400);

  const contributor = await env.TPI_DB.prepare(
    "SELECT id, username FROM contributors WHERE username = ? AND active = 1"
  ).bind(username).first();
  if (!contributor) return json({ error: "Member not found." }, 404);

  const { results: postItems } = await env.TPI_DB.prepare(`
    SELECT
      'community_post' AS type,
      cp.id,
      cp.title,
      cp.body,
      cp.created_at AS createdAt,
      cp.edited_at AS editedAt,
      cc.id AS categoryId,
      cc.title AS categoryTitle,
      c.username AS authorUsername,
      c.display_name AS authorName,
      c.title AS authorTitle,
      c.photo_url AS authorPhotoUrl,
      c.chat_color AS authorChatColor,
      (SELECT COUNT(*) FROM community_comments cm WHERE cm.post_id = cp.id AND cm.status = 'visible') AS commentCount
    FROM community_posts cp
    LEFT JOIN community_categories cc ON cc.id = cp.category_id
    LEFT JOIN contributors c ON c.id = cp.author_id
    WHERE cp.author_id = ? AND cp.status = 'visible'
    ORDER BY cp.created_at DESC
    LIMIT 200
  `).bind(contributor.id).all().catch(function () { return { results: [] }; });

  let articleItems = [];
  if (!socialOnly) {
    const articleResult = await env.TPI_DB.prepare(`
      SELECT
        'article' AS type,
        a.id,
        a.title,
        a.subtitle AS description,
        a.href,
        a.article_type AS contributionType,
        COALESCE(a.updated_at, a.created_at) AS createdAt,
        c.username AS authorUsername,
        c.display_name AS authorName,
        c.photo_url AS authorPhotoUrl
      FROM articles a
      LEFT JOIN contributors c ON c.id = a.created_by
      WHERE a.created_by = ? AND a.status = 'published'
        -- Keep the course lessons available from Ghostology 101, but do not
        -- repeat every lesson as a separate item in the member profile feed.
        AND NOT (
          LOWER(COALESCE(a.source, '')) LIKE 'ghostology-101-lesson-%'
          OR (
            LOWER(COALESCE(a.article_type, '')) = 'course lesson'
            AND LOWER(COALESCE(a.title, '')) LIKE 'ghostology 101 lesson %'
          )
        )
      ORDER BY a.created_at DESC
      LIMIT 50
    `).bind(contributor.id).all().catch(function () { return { results: [] }; });
    articleItems = articleResult.results || [];
  }

  const communityMapped = (postItems || []).map(function(item) {
    var commentCount = Number(item.commentCount || 0);
    return {
      type: "community_post",
      id: item.id,
      postId: item.id,
      title: item.title || "",
      body: item.body,
      categoryId: item.categoryId,
      categoryTitle: item.categoryTitle,
      authorUsername: item.authorUsername,
      authorName: item.authorName,
      authorTitle: item.authorTitle,
      authorPhotoUrl: item.authorPhotoUrl,
      authorChatColor: item.authorChatColor || "#a855f7",
      commentCount: commentCount,
      replyCount: commentCount,
      createdAt: item.createdAt,
      editedAt: item.editedAt || null,
      attachments: [],
      reactionCounts: {},
      userReaction: null
    };
  });

  await attachCommunityMedia(env, communityMapped, "post");
  await attachCommunityReactions(env, communityMapped, "post", null);

  const articleMapped = (articleItems || []).map(function(item) {
    return {
      type: "article",
      id: item.id,
      title: item.title,
      description: item.description,
      href: item.href,
      contributionType: item.contributionType,
      authorUsername: item.authorUsername,
      authorName: item.authorName,
      authorPhotoUrl: item.authorPhotoUrl,
      createdAt: item.createdAt
    };
  });

  var all = [].concat(communityMapped).concat(articleMapped);
  all.sort(function(a, b) {
    var dateA = a.createdAt || "";
    var dateB = b.createdAt || "";
    return dateB.localeCompare(dateA);
  });

  var page = all.slice(offset, offset + limit);
  if (requestedPostId && !page.some(function(item) { return item.type === "community_post" && item.postId === requestedPostId; })) {
    var requestedPost = all.find(function(item) { return item.type === "community_post" && item.postId === requestedPostId; });
    if (requestedPost) page = [requestedPost].concat(page).slice(0, limit);
  }
  return json({ items: page, total: all.length });
}

// ===== Community Feed mutations (dedicated community data model) =====
// The retired Forum's topic/post model was replaced by community_posts +
// community_comments (see FORUM_DEPENDENCY_AUDIT.md, migrations 0032-0034).

async function handleListCommunityCategories(env) {
  try {
    const { results } = await env.TPI_DB.prepare(`
      SELECT id, title, description, sort_order AS sortOrder, active
      FROM community_categories
      WHERE active = 1
      ORDER BY sort_order ASC, title COLLATE NOCASE
    `).all();
    const categories = results || [];
    const counts = new Map();
    try {
      const { results: countRows } = await env.TPI_DB.prepare(`
        SELECT category_id AS categoryId, COUNT(*) AS n
        FROM community_posts
        WHERE status = 'visible'
        GROUP BY category_id
      `).all();
      (countRows || []).forEach(row => counts.set(row.categoryId, Number(row.n || 0)));
    } catch (e) { /* counts optional */ }
    return json({
      categories: categories.map(category => ({
        ...category,
        topicCount: counts.get(category.id) || 0,
        postCount: counts.get(category.id) || 0
      }))
    });
  } catch (error) {
    return json({ categories: [] });
  }
}

async function handleListCommunityPosts(request, env) {
  const url = new URL(request.url);
  const limit = Math.min(Number(url.searchParams.get("limit")) || 20, 50);
  const offset = Number(url.searchParams.get("offset")) || 0;
  const user = await getSessionUser(request, env);

  const { results: rows } = await env.TPI_DB.prepare(`
    SELECT
      cp.id,
      cp.title,
      cp.body,
      cp.status,
      cp.created_at AS createdAt,
      cp.edited_at AS editedAt,
      cc.id AS categoryId,
      cc.title AS categoryTitle,
      c.username AS authorUsername,
      c.display_name AS authorName,
      c.title AS authorTitle,
      c.photo_url AS authorPhotoUrl,
      c.chat_color AS authorChatColor
    FROM community_posts cp
    LEFT JOIN community_categories cc ON cc.id = cp.category_id
    LEFT JOIN contributors c ON c.id = cp.author_id
    WHERE cp.status = 'visible'
    ORDER BY cp.created_at DESC
    LIMIT ? OFFSET ?
  `).bind(limit, offset).all().catch(function () { return { results: [] }; });

  const posts = (rows || []).map(function(item) {
    return {
      id: item.id,
      postId: item.id,
      title: item.title || "",
      body: item.body,
      categoryId: item.categoryId,
      categoryTitle: item.categoryTitle,
      authorUsername: item.authorUsername,
      authorName: item.authorName,
      authorTitle: item.authorTitle,
      authorPhotoUrl: item.authorPhotoUrl,
      authorChatColor: item.authorChatColor || "#a855f7",
      commentCount: 0,
      createdAt: item.createdAt,
      editedAt: item.editedAt || null,
      attachments: [],
      reactionCounts: {},
      userReaction: null
    };
  });

  try {
    if (posts.length) {
      const placeholders = posts.map(() => "?").join(",");
      const { results: countRows } = await env.TPI_DB.prepare(`
        SELECT post_id AS postId, COUNT(*) AS n
        FROM community_comments
        WHERE status = 'visible' AND post_id IN (${placeholders})
        GROUP BY post_id
      `).bind(...posts.map(p => p.id)).all();
      (countRows || []).forEach(row => {
        const post = posts.find(p => p.id === row.postId);
        if (post) post.commentCount = Number(row.n || 0);
      });
    }
  } catch (e) { /* counts optional */ }

  await attachCommunityMedia(env, posts, "post");
  await attachCommunityReactions(env, posts, "post", user?.id);
  return json({ posts, total: posts.length });
}

function sharedFileKindClause(kind) {
  const content = "LOWER(COALESCE(a.content_type, ''))";
  const name = "LOWER(COALESCE(a.name, ''))";
  const groups = {
    pdf: `(${content} = 'application/pdf' OR ${name} LIKE '%.pdf')`,
    document: `(${content} IN ('application/msword', 'application/rtf', 'application/vnd.oasis.opendocument.text', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') OR ${name} LIKE '%.doc' OR ${name} LIKE '%.docx' OR ${name} LIKE '%.odt' OR ${name} LIKE '%.rtf')`,
    spreadsheet: `(${content} IN ('application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv') OR ${name} LIKE '%.xls' OR ${name} LIKE '%.xlsx' OR ${name} LIKE '%.csv')`,
    text: `(${content} = 'text/plain' OR ${name} LIKE '%.txt' OR ${name} LIKE '%.json')`,
    archive: `(${content} IN ('application/zip', 'application/octet-stream') OR ${name} LIKE '%.zip')`
  };
  if (groups[kind]) return groups[kind];
  if (kind === "other") return `NOT (${Object.values(groups).join(" OR ")})`;
  return "1 = 1";
}

function sharedFileKind(row) {
  const content = String(row.contentType || "").toLowerCase();
  const name = String(row.name || "").toLowerCase();
  if (content === "application/pdf" || name.endsWith(".pdf")) return "PDF";
  if (/(word|rtf|opendocument.text)/.test(content) || /\.(doc|docx|odt|rtf)$/.test(name)) return "Document";
  if (/(excel|spreadsheet|csv)/.test(content) || /\.(xls|xlsx|csv)$/.test(name)) return "Spreadsheet";
  if (content === "text/plain" || /\.(txt|json)$/.test(name)) return "Text file";
  if (content === "application/zip" || /\.zip$/.test(name)) return "Archive";
  return "File";
}

async function handleListSharedCommunityFiles(request, env, user) {
  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 30, 1), 60);
  const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0);
  const kind = clean(url.searchParams.get("kind")).toLowerCase();
  const sort = url.searchParams.get("sort") === "oldest" ? "ASC" : "DESC";
  const kindClause = sharedFileKindClause(kind);
  const cte = `
    WITH shared_files AS (
      SELECT a.id, a.url, a.media_key AS mediaKey, a.name, a.content_type AS contentType,
        a.created_at AS createdAt, p.id AS postId, p.title AS postTitle,
        c.username AS uploaderUsername, c.display_name AS uploaderName, 'post' AS sourceType
      FROM community_attachments a
      JOIN community_posts p ON a.target_type = 'post' AND a.target_id = p.id
      LEFT JOIN contributors c ON c.id = p.author_id
      WHERE a.media_type = 'file' AND a.media_key LIKE 'community/%' AND p.status = 'visible' AND ${kindClause}
      UNION ALL
      SELECT a.id, a.url, a.media_key AS mediaKey, a.name, a.content_type AS contentType,
        a.created_at AS createdAt, p.id AS postId, p.title AS postTitle,
        c.username AS uploaderUsername, c.display_name AS uploaderName, 'comment' AS sourceType
      FROM community_attachments a
      JOIN community_comments cm ON a.target_type = 'comment' AND a.target_id = cm.id
      JOIN community_posts p ON p.id = cm.post_id
      LEFT JOIN contributors c ON c.id = cm.author_id
      WHERE a.media_type = 'file' AND a.media_key LIKE 'community/%' AND cm.status = 'visible' AND p.status = 'visible' AND ${kindClause}
    )`;
  try {
    const { results } = await env.TPI_DB.prepare(`${cte}
      SELECT id, url, mediaKey, name, contentType, createdAt, postId, postTitle, uploaderUsername, uploaderName, sourceType
      FROM shared_files ORDER BY createdAt ${sort}, id ${sort} LIMIT ? OFFSET ?`).bind(limit, offset).all();
    const count = await env.TPI_DB.prepare(`${cte} SELECT COUNT(*) AS total FROM shared_files`).first();
    const items = (results || []).map(item => ({ ...item, kind: sharedFileKind(item) }));
    return json({ items, total: Number(count?.total || 0), viewer: user.username });
  } catch (error) {
    return json({ error: "The Shared Files repository is not available yet." }, 503);
  }
}

async function handleCreateCommunityPost(request, env, user) {
  const accessError = await getMemberActionAccessError(env, user, "post");
  if (accessError) return json({ error: accessError }, 403);
  const data = await readJson(request);
  const categoryId = clean(data.categoryId) || "general";
  const title = clean(data.title).slice(0, 160);
  const body = normalizeCommunityText(data.body).slice(0, 6000).trim();
  const attachments = sanitizeCommunityAttachments(data.attachments);
  if (!title || !body) return json({ error: "Post title and message are required." }, 400);

  const category = await env.TPI_DB.prepare("SELECT id FROM community_categories WHERE id = ? AND active = 1").bind(categoryId).first();
  if (!category) return json({ error: "Community category was not found." }, 404);

  const postId = crypto.randomUUID();
  try {
    await env.TPI_DB.prepare(`
      INSERT INTO community_posts (id, category_id, author_id, title, body, status, updated_at)
      VALUES (?, ?, ?, ?, ?, 'visible', CURRENT_TIMESTAMP)
    `).bind(postId, categoryId, user.id, title, body).run();
  } catch (error) {
    return json({ error: "Community data model is not ready yet. Apply migrations 0032 and 0033 in Cloudflare D1." }, 500);
  }
  await insertCommunityAttachments(env, postId, "post", attachments);
  await createCommunityContentNotifications(env, user, { postId, postTitle: title, body, attachments });

  return json({ post: { id: postId, categoryId, title, status: "visible" }, postId });
}

async function handleUpdateCommunityPost(path, request, env, user) {
  const postId = clean(decodeURIComponent(path.match(/^\/community\/posts\/([^/]+)$/)?.[1] || ""));
  if (!postId) return json({ error: "Post id is required." }, 400);
  const data = await readJson(request);
  const title = clean(data.title).slice(0, 160);
  const body = normalizeCommunityText(data.body).slice(0, 6000).trim();
  if (!title && !body) return json({ error: "Nothing to update." }, 400);

  // Owner or admin only. The author's ownership remains valid regardless of
  // when the post was created; a hidden post can still be edited by its author
  // without becoming visible again.
  const post = await env.TPI_DB.prepare(`
    SELECT id, author_id AS authorId, title, status
    FROM community_posts
    WHERE id = ? AND status != 'deleted'
  `).bind(postId).first();
  if (!post) return json({ error: "Post was not found." }, 404);
  if (post.authorId !== user.id && !["owner", "admin"].includes(user.role)) {
    return json({ error: "You can only edit your own posts." }, 403);
  }

  if (body) {
    await env.TPI_DB.prepare(`
      UPDATE community_posts
      SET body = ?, edited_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(body, postId).run();
  }
  if (title) {
    await env.TPI_DB.prepare(`
      UPDATE community_posts
      SET title = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(title, postId).run();
  }
  return json({ ok: true, postId, title: title || post.title, body });
}

async function handleDeleteCommunityPost(path, env, user) {
  const postId = clean(decodeURIComponent(path.match(/^\/community\/posts\/([^/]+)$/)?.[1] || ""));
  if (!postId) return json({ error: "Post id is required." }, 400);

  const post = await env.TPI_DB.prepare("SELECT id, author_id AS authorId FROM community_posts WHERE id = ? AND status != 'deleted'").bind(postId).first();
  if (!post) return json({ deleted: false });
  if (post.authorId !== user.id && !["owner", "admin"].includes(user.role)) {
    return json({ error: "You can only delete your own posts." }, 403);
  }
  await env.TPI_DB.prepare("UPDATE community_posts SET status = 'deleted', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(postId).run();
  return json({ deleted: true, id: postId });
}

async function handleListCommunityComments(path, request, env) {
  const postId = clean(decodeURIComponent(path.match(/^\/community\/posts\/([^/]+)\/comments$/)?.[1] || ""));
  if (!postId) return json({ error: "Post id is required." }, 400);
  const user = await getSessionUser(request, env);

  const post = await env.TPI_DB.prepare(`
    SELECT
      cp.id, cp.title, cp.body, cp.status, cp.created_at AS createdAt,
      cc.id AS categoryId, cc.title AS categoryTitle,
      c.username AS authorUsername, c.display_name AS authorName,
      c.title AS authorTitle, c.photo_url AS authorPhotoUrl, c.chat_color AS authorChatColor
    FROM community_posts cp
    LEFT JOIN community_categories cc ON cc.id = cp.category_id
    LEFT JOIN contributors c ON c.id = cp.author_id
    WHERE cp.id = ? AND cp.status = 'visible'
  `).bind(postId).first();
  if (!post) return json({ error: "Post was not found." }, 404);

  let results = [];
  try {
    ({ results } = await env.TPI_DB.prepare(`
      SELECT
        cm.id,
        cm.post_id AS postId,
        cm.body,
        cm.status,
        cm.created_at AS createdAt,
        cm.updated_at AS updatedAt,
        cm.edited_at AS editedAt,
        c.username AS authorUsername,
        c.display_name AS authorName,
        c.title AS authorTitle,
        c.role AS authorRole,
        c.photo_url AS authorPhotoUrl,
        c.chat_color AS authorChatColor
      FROM community_comments cm
      LEFT JOIN contributors c ON c.id = cm.author_id
      WHERE cm.post_id = ? AND cm.status = 'visible'
      ORDER BY cm.created_at ASC
    `).bind(postId).all());
  } catch (error) {
    results = [];
  }

  const comments = results.map(row => ({
    ...row,
    editedAt: row.editedAt || null,
    attachments: [],
    reactionCounts: {},
    userReaction: null
  }));
  await attachCommunityMedia(env, comments, "comment");
  await attachCommunityReactions(env, comments, "comment", user?.id);
  return json({ post, comments });
}

async function handleCreateCommunityComment(path, request, env, user) {
  const accessError = await getMemberActionAccessError(env, user, "comment");
  if (accessError) return json({ error: accessError }, 403);
  const postId = clean(decodeURIComponent(path.match(/^\/community\/posts\/([^/]+)\/comments$/)?.[1] || ""));
  const data = await readJson(request);
  const body = normalizeCommunityText(data.body).slice(0, 6000).trim();
  const attachments = sanitizeCommunityAttachments(data.attachments);
  if (!postId || !body) return json({ error: "Post id and message are required." }, 400);

  const post = await env.TPI_DB.prepare("SELECT id, author_id AS authorId, title, status FROM community_posts WHERE id = ? AND status NOT IN ('deleted', 'hidden')").bind(postId).first();
  if (!post) return json({ error: "Post was not found." }, 404);

  const commentId = crypto.randomUUID();
  try {
    await env.TPI_DB.prepare(`
      INSERT INTO community_comments (id, post_id, author_id, body, status, updated_at)
      VALUES (?, ?, ?, ?, 'visible', CURRENT_TIMESTAMP)
    `).bind(commentId, postId, user.id, body).run();
  } catch (error) {
    return json({ error: "Community data model is not ready yet. Apply migrations 0032 and 0033 in Cloudflare D1." }, 500);
  }
  await insertCommunityAttachments(env, commentId, "comment", attachments);
  await createCommunityContentNotifications(env, user, { postId, postTitle: post.title, body, attachments, isComment: true, commentId });

  return json({ comment: { id: commentId, postId, body, attachments }, post: { id: commentId, topicId: postId, body, attachments } });
}

async function handleDeleteCommunityComment(path, env, user) {
  const commentId = clean(decodeURIComponent(path.match(/^\/community\/comments\/([^/]+)$/)?.[1] || ""));
  if (!commentId) return json({ error: "Comment id is required." }, 400);
  // A member may remove their own comment at any age, including one already
  // hidden by moderation. Owner/admin moderation can remove any comment.
  const comment = await env.TPI_DB.prepare("SELECT id, author_id AS authorId FROM community_comments WHERE id = ? AND status != 'deleted'").bind(commentId).first();
  if (!comment) return json({ deleted: false });
  if (comment.authorId !== user.id && !["owner", "admin"].includes(user.role)) {
    return json({ error: "You can only delete your own comments." }, 403);
  }
  await env.TPI_DB.prepare("UPDATE community_comments SET status = 'deleted', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(commentId).run();
  return json({ deleted: true, id: commentId });
}

async function handleUpdateCommunityComment(path, request, env, user) {
  const commentId = clean(decodeURIComponent(path.match(/^\/community\/comments\/([^/]+)$/)?.[1] || ""));
  if (!commentId) return json({ error: "Comment id is required." }, 400);
  const data = await readJson(request);
  const body = normalizeCommunityText(data.body).slice(0, 6000).trim();
  if (!body) return json({ error: "Comment text is required." }, 400);
  const comment = await env.TPI_DB.prepare("SELECT id, author_id AS authorId, status FROM community_comments WHERE id = ? AND status != 'deleted'").bind(commentId).first();
  if (!comment) return json({ error: "Comment was not found." }, 404);
  if (comment.authorId !== user.id && !["owner", "admin"].includes(user.role)) {
    return json({ error: "You can only edit your own comments." }, 403);
  }
  await env.TPI_DB.prepare("UPDATE community_comments SET body = ?, edited_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(body, commentId).run();
  return json({ ok: true, id: commentId, body, status: comment.status });
}

async function handleSetCommunityReaction(path, request, env, user, targetType) {
  const pattern = targetType === "post"
    ? /^\/community\/posts\/([^/]+)\/reactions$/
    : /^\/community\/comments\/([^/]+)\/reactions$/;
  const targetId = clean(decodeURIComponent(path.match(pattern)?.[1] || ""));
  const data = await readJson(request);
  const reaction = clean(data.reaction).toLowerCase();
  if (!targetId) return json({ error: "Target id is required." }, 400);
  if (!isAllowedCommunityReaction(reaction)) return json({ error: "Reaction was not recognized." }, 400);

  let table = communityTableName(targetType);
  if (!table) return json({ error: "Reaction target type was not recognized." }, 400);
  const target = await env.TPI_DB.prepare(`SELECT id FROM ${table} WHERE id = ? AND status = 'visible'`).bind(targetId).first();
  if (!target) return json({ error: targetType === "post" ? "Community post was not found." : "Community comment was not found." }, 404);

  try {
    const existing = await env.TPI_DB.prepare(`
      SELECT reaction
      FROM community_reactions
      WHERE target_type = ? AND target_id = ? AND contributor_id = ?
      LIMIT 1
    `).bind(targetType, targetId, user.id).first();

    await env.TPI_DB.prepare("DELETE FROM community_reactions WHERE target_type = ? AND target_id = ? AND contributor_id = ?")
      .bind(targetType, targetId, user.id)
      .run();

    let userReaction = null;
    if (existing?.reaction !== reaction) {
      userReaction = reaction;
      await env.TPI_DB.prepare("INSERT INTO community_reactions (id, target_type, target_id, contributor_id, reaction) VALUES (?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), targetType, targetId, user.id, reaction)
        .run();
    }

    const reactionCounts = await getCommunityReactionSummary(env, targetType, targetId);
    return json({ targetId, reactionCounts, userReaction });
  } catch (error) {
    return json({ error: "Community reactions are not ready yet. Apply migrations 0032 and 0033 in Cloudflare D1." }, 500);
  }
}

async function handlePublicContributorProfile(request, env) {
  const username = clean(new URL(request.url).searchParams.get("username"));
  const user = await getUserByUsername(env, username);
  if (!user || !user.active) return json({ error: "Contributor profile not found." }, 404);
  const { results } = await env.TPI_DB.prepare(`
    SELECT id, href, title, subtitle, article_type AS contributionType, destination, source, status, created_at AS createdAt
    FROM articles
    WHERE created_by = ? AND status = 'published'
    ORDER BY created_at DESC
  `).bind(user.id).all();
  return json({
    profile: publicUser(user),
    // Public-safe Founding identity only: no email, session, or administrative
    // notes. A suspended or revoked membership reports its state rather than
    // presenting an active badge.
    foundingMembership: await publicMembershipIdentity(env, user.id),
    leadershipDistinctions: await listLeadershipDistinctions(env, "member", user.id),
    boardMembership: await getBoardMembership(env, user.id),
    articles: results,
  });
}

async function handleLeadershipProfiles(env) {
  return json({ profiles: await listLeadershipProfiles(env) }, 200, { "Cache-Control": "public, max-age=60" });
}

async function handleLeadershipProfile(path, env) {
  const slug = clean(decodeURIComponent(path.match(/^\/leadership\/profiles\/([^/]+)$/)?.[1] || ""));
  if (!slug) return json({ error: "Leadership profile was not specified." }, 400);
  const profiles = await listLeadershipProfiles(env);
  const profile = profiles.find(item => item.slug.toLowerCase() === slug.toLowerCase());
  if (!profile) return json({ error: "Leadership profile not found." }, 404);
  return json({ profile }, 200, { "Cache-Control": "public, max-age=60" });
}

async function handleListPublicContributors(env) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT
      c.username,
      c.display_name AS displayName,
      c.title,
      c.role,
      c.affiliation,
      c.organization,
      c.website,
      c.bio,
      COUNT(a.id) AS publishedCount
    FROM contributors c
    LEFT JOIN articles a ON a.created_by = c.id AND a.status = 'published'
    WHERE c.active = 1
    GROUP BY c.id
    ORDER BY publishedCount DESC, c.display_name COLLATE NOCASE, c.username COLLATE NOCASE
    LIMIT 200
  `).all();
  return json({ contributors: results.map(profile => ({ ...profile, publishedCount: Number(profile.publishedCount || 0) })) });
}

async function handleListComments(request, env) {
  const pageId = new URL(request.url).searchParams.get("pageId");
  if (!pageId) return json({ error: "pageId is required." }, 400);

  const { results } = await env.TPI_DB.prepare(`
    SELECT cm.id, cm.parent_id AS parentId, cm.name, cm.author_title AS authorTitle, c.username AS authorUsername, cm.text, cm.created_at AS createdAt
    FROM comments cm
    LEFT JOIN contributors c ON c.id = cm.contributor_id
    WHERE cm.page_id = ? AND cm.status = 'approved'
    ORDER BY cm.created_at ASC
  `)
    .bind(pageId)
    .all();
  const comments = results.filter(row => !row.parentId).map(row => ({ ...row, replies: results.filter(reply => reply.parentId === row.id) }));
  return json({ comments });
}

async function handleCreateComment(request, env) {
  const data = await readJson(request);
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Member login required to comment as yourself.", code: "auth_required" }, 401);
  const accessError = await getMemberActionAccessError(env, user, "comment");
  if (accessError) return json({ error: accessError }, 403);
  const id = crypto.randomUUID();
  const pageId = clean(data.pageId);
  const text = clean(data.text);
  if (!pageId || !text) return json({ error: "pageId and text are required." }, 400);

  // Comments are always attributed to the authenticated member.  Ignore legacy
  // client-provided identity fields so stale pages cannot post anonymously or
  // impersonate another contributor.
  const status = "approved";
  await env.TPI_DB.prepare(`
    INSERT INTO comments (id, page_id, parent_id, name, author_title, text, status, contributor_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id,
    pageId,
    clean(data.parentId),
    user.display_name,
    user.title || user.role,
    text,
    status,
    user.id
  ).run();

  return json({
    ok: true,
    id,
    status,
    author: {
      username: user.username,
      displayName: user.display_name,
      title: user.title || user.role
    }
  });
}

const LIVE_REACTIONS = new Set(["like", "love", "care", "haha", "wow", "sad", "angry"]);

function liveBroadcastIdentifierFromPath(path) {
  const match = String(path || "").match(/^\/live-broadcasts\/([^/]+)/);
  return match ? clean(decodeURIComponent(match[1])) : "";
}

async function getLiveBroadcast(env, identifier) {
  const key = clean(identifier);
  if (!key) return null;
  return env.TPI_DB.prepare(`
    SELECT lb.*, tv.slug AS videoSlug
    FROM live_broadcasts lb
    LEFT JOIN tpi_videos tv ON tv.id = lb.video_id
    WHERE lb.id = ? OR lb.video_id = ? OR tv.slug = ?
    ORDER BY lb.created_at DESC
    LIMIT 1
  `).bind(key, key, key).first();
}

function liveBroadcastPayload(row) {
  if (!row) return null;
  return {
    id: row.id,
    creatorId: row.creator_id,
    videoId: row.video_id || null,
    videoSlug: row.videoSlug || null,
    studioWorkspaceId: row.studio_workspace_id || null,
    title: row.title,
    status: row.status,
    scheduledAt: row.scheduled_at || null,
    scheduledTimezone: row.scheduled_timezone || null,
    visibility: row.visibility || "private",
    playbackProvider: row.playback_provider || null,
    playbackUrl: row.playback_verified ? (row.playback_url || null) : null,
    playbackVerified: Boolean(row.playback_verified),
    replayUrl: row.replay_url || null,
    replayPublished: Boolean(row.replay_published),
    moderationStatus: row.moderation_status || "approved",
    syncVersion: Number(row.sync_version || 1),
    lastSyncAt: row.last_sync_at || null,
    startedAt: row.started_at || null,
    endedAt: row.ended_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function liveCommentPayload(row) {
  return {
    id: row.id,
    broadcastId: row.broadcast_id,
    memberId: row.member_id,
    parentId: row.parent_id || null,
    displayName: row.display_name,
    avatarUrl: row.avatar_url || "",
    body: row.body,
    status: row.status,
    starred: Boolean(row.starred),
    displayed: Boolean(row.displayed),
    source: row.source || "tpi-live",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    moderatedBy: row.moderated_by || null,
    moderatedAt: row.moderated_at || null
  };
}

function liveModerator(user, broadcast) {
  return Boolean(user && broadcast && (
    broadcast.creator_id === user.id || ["owner", "admin"].includes(user.role)
  ));
}

async function syncTpiVideoFromLiveBroadcast(env, broadcastId, statusOverride = null) {
  const broadcast = await getLiveBroadcast(env, broadcastId);
  if (!broadcast) return null;
  const now = new Date().toISOString();
  const broadcastStatus = statusOverride || broadcast.status;
  const actualStartedAt = broadcastStatus === "live" ? (broadcast.started_at || now) : (broadcast.actual_started_at || null);
  const actualEndedAt = ["ended", "cancelled"].includes(broadcastStatus) ? (broadcast.ended_at || now) : (broadcast.actual_ended_at || null);
  await env.TPI_DB.prepare(`
    UPDATE tpi_videos
    SET broadcast_status = ?, is_live = CASE WHEN ? = 'live' AND playback_verified = 1 AND status = 'published' THEN 1 ELSE 0 END,
        live_started_at = CASE WHEN ? = 'live' AND playback_verified = 1 THEN COALESCE(live_started_at, ?) ELSE live_started_at END,
        actual_started_at = COALESCE(actual_started_at, ?),
        actual_ended_at = CASE WHEN ? IN ('ended', 'cancelled') THEN COALESCE(actual_ended_at, ?) ELSE actual_ended_at END,
        scheduled_at = COALESCE(?, scheduled_at), scheduled_timezone = COALESCE(?, scheduled_timezone),
        playback_provider = COALESCE(?, playback_provider), playback_url = COALESCE(?, playback_url),
        playback_verified = COALESCE(?, playback_verified), replay_url = COALESCE(?, replay_url),
        replay_published = COALESCE(?, replay_published), updated_at = ?, sync_version = sync_version + 1,
        last_sync_at = ?
    WHERE broadcast_id = ? OR id = ?
  `).bind(
    broadcastStatus, broadcastStatus, broadcastStatus, actualStartedAt, actualStartedAt,
    broadcastStatus, actualEndedAt, broadcast.scheduled_at || null, broadcast.scheduled_timezone || null,
    broadcast.playback_provider || null, broadcast.playback_url || null, Number(broadcast.playback_verified || 0),
    broadcast.replay_url || null, Number(broadcast.replay_published || 0), now, now, broadcast.id, broadcast.video_id || ""
  ).run();
  return broadcast;
}

async function listLiveCommentsForBroadcast(env, broadcast, user, options = {}) {
  const canModerate = liveModerator(user, broadcast);
  const after = clean(options.after) || "";
  const afterId = clean(options.afterId) || "";
  const limit = Math.min(Math.max(Number(options.limit) || 200, 1), 200);
  const params = [broadcast.id];
  let query = `
    SELECT id, broadcast_id, member_id, parent_id, display_name, avatar_url,
           body, status, starred, displayed, source, created_at, updated_at,
           moderated_by, moderated_at
    FROM live_comments
    WHERE broadcast_id = ?
  `;
  if (!canModerate) query += " AND status = 'visible'";
  if (after) {
    query += " AND (created_at > ? OR (created_at = ? AND id > ?))";
    params.push(after, after, afterId);
  }
  query += " ORDER BY created_at ASC, id ASC LIMIT ?";
  params.push(limit + 1);
  const { results } = await env.TPI_DB.prepare(query).bind(...params).all();
  const rows = results || [];
  const hasMore = rows.length > limit;
  const comments = rows.slice(0, limit);
  const last = comments[comments.length - 1];
  return {
    comments: comments.map(liveCommentPayload),
    hasMore,
    nextAfter: last?.created_at || after || null,
    nextAfterId: last?.id || afterId || null,
    canModerate
  };
}

async function getLiveReactionPayload(env, broadcastId, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT reaction, COUNT(*) AS count
    FROM live_reactions
    WHERE broadcast_id = ?
    GROUP BY reaction
  `).bind(broadcastId).all();
  const reactionCounts = {};
  (results || []).forEach(row => {
    if (LIVE_REACTIONS.has(row.reaction)) reactionCounts[row.reaction] = Number(row.count || 0);
  });
  let userReactions = [];
  if (user) {
    const mine = await env.TPI_DB.prepare(`
      SELECT reaction FROM live_reactions WHERE broadcast_id = ? AND member_id = ? ORDER BY reaction
    `).bind(broadcastId, user.id).all();
    userReactions = (mine.results || []).map(row => row.reaction).filter(reaction => LIVE_REACTIONS.has(reaction));
  }
  return { reactionCounts, userReactions, userReaction: userReactions[0] || null, signedIn: Boolean(user) };
}

async function handleRegisterLiveBroadcast(request, env, user) {
  const data = await readJson(request);
  const id = clean(data.broadcastId || data.id);
  const title = clean(data.title || "Live broadcast").slice(0, 240);
  const videoId = clean(data.videoId) || null;
  const requestedStatus = clean(data.status).toLowerCase();
  if (!id) return json({ error: "broadcastId is required." }, 400);
  if (!title) return json({ error: "Broadcast title is required." }, 400);

  const existing = await env.TPI_DB.prepare("SELECT * FROM live_broadcasts WHERE id = ?").bind(id).first();
  if (existing && existing.creator_id !== user.id && !["owner", "admin"].includes(user.role)) {
    return json({ error: "You cannot modify this broadcast." }, 403);
  }
  const status = ["ready", "live", "ended", "cancelled"].includes(requestedStatus)
    ? requestedStatus
    : (existing?.status || "ready");
  if (existing && requestedStatus && existing.status !== requestedStatus) {
    const allowed = (existing.status === "ready" && ["live", "cancelled"].includes(requestedStatus))
      || (existing.status === "live" && requestedStatus === "ended")
      || (existing.status === requestedStatus);
    if (!allowed) return json({ error: `Invalid broadcast transition from ${existing.status} to ${requestedStatus}.` }, 409);
  }
  const ownerId = existing?.creator_id || user.id;
  const studioWorkspaceId = clean(data.studioWorkspaceId || existing?.studio_workspace_id) || null;
  let productionReservation = null;
  const productionSessionId = clean(data.productionSessionId || existing?.production_session_id) || `broadcast-${id}`;
  if (status === "live") {
    const workspace = await getProductionWorkspace(env, ownerId, studioWorkspaceId, id);
    if (!workspace) return json({ error: "A saved Studio is required before starting production.", code: "workspace_required" }, 409, { "Cache-Control": "no-store" });
    try {
      productionReservation = await reserveCreatorProduction(env, {
        creatorId: ownerId,
        studioWorkspaceId: workspace.id,
        sessionId: productionSessionId,
        mode: "live",
        metadata: { source: "studioflow-broadcast", broadcastId: id }
      });
    } catch (error) {
      return productionLockStorageError(error);
    }
    if (!productionReservation.ok) return json(studioProductionConflict(productionReservation.conflict), 409, { "Cache-Control": "no-store" });
  }
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO live_broadcasts (id, creator_id, video_id, title, status, started_at, ended_at, studio_workspace_id, production_session_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      video_id = excluded.video_id,
      title = excluded.title,
      status = excluded.status,
      studio_workspace_id = COALESCE(excluded.studio_workspace_id, live_broadcasts.studio_workspace_id),
      production_session_id = CASE WHEN excluded.status = 'live' THEN excluded.production_session_id ELSE live_broadcasts.production_session_id END,
      started_at = CASE WHEN excluded.status = 'live' THEN COALESCE(live_broadcasts.started_at, excluded.started_at) ELSE live_broadcasts.started_at END,
      ended_at = CASE WHEN excluded.status IN ('ended', 'cancelled') THEN COALESCE(live_broadcasts.ended_at, excluded.ended_at) ELSE live_broadcasts.ended_at END,
      updated_at = excluded.updated_at
  `).bind(
    id,
    existing?.creator_id || user.id,
    videoId,
    title,
    status,
    status === "live" ? now : null,
    ["ended", "cancelled"].includes(status) ? now : null,
    studioWorkspaceId,
    status === "live" ? productionSessionId : null,
    existing?.created_at || now,
    now
  ).run();
  if (["ended", "cancelled"].includes(status) && existing?.production_session_id) {
    try { await releaseCreatorProduction(env, { creatorId: ownerId, sessionId: existing.production_session_id }); } catch (error) { return productionLockStorageError(error); }
  }
  const broadcast = await env.TPI_DB.prepare("SELECT lb.*, tv.slug AS videoSlug FROM live_broadcasts lb LEFT JOIN tpi_videos tv ON tv.id = lb.video_id WHERE lb.id = ?").bind(id).first();
  await syncTpiVideoFromLiveBroadcast(env, id, status);
  const syncedBroadcast = await env.TPI_DB.prepare("SELECT lb.*, tv.slug AS videoSlug FROM live_broadcasts lb LEFT JOIN tpi_videos tv ON tv.id = lb.video_id WHERE lb.id = ?").bind(id).first();
  return json({ ok: true, broadcast: liveBroadcastPayload(syncedBroadcast || broadcast) }, 200, { "Cache-Control": "no-store" });
}

async function handleSetLiveBroadcastStatus(path, request, env, user) {
  const identifier = path.split("/")[3] || "";
  const action = path.split("/")[4] || "";
  const broadcast = await getLiveBroadcast(env, decodeURIComponent(identifier));
  if (!broadcast) return json({ error: "Broadcast not found." }, 404);
  if (!liveModerator(user, broadcast)) return json({ error: "You cannot modify this broadcast." }, 403);
  const status = action === "start" ? "live" : action === "stop" ? "ended" : "";
  if (!status) return json({ error: "Unsupported broadcast status action." }, 400);
  if ((broadcast.status === "ready" && status !== "live") || (broadcast.status === "live" && status !== "ended") || ["ended", "cancelled"].includes(broadcast.status)) {
    if (broadcast.status !== status) return json({ error: `Invalid broadcast transition from ${broadcast.status} to ${status}.` }, 409);
  }
  const productionSessionId = clean(broadcast.production_session_id || `broadcast-${broadcast.id}`);
  if (status === "live") {
    const workspace = await getProductionWorkspace(env, broadcast.creator_id, broadcast.studio_workspace_id, broadcast.id);
    if (!workspace) return json({ error: "A saved Studio is required before starting production.", code: "workspace_required" }, 409, { "Cache-Control": "no-store" });
    try {
      const reservation = await reserveCreatorProduction(env, {
        creatorId: broadcast.creator_id,
        studioWorkspaceId: workspace.id,
        sessionId: productionSessionId,
        mode: "live",
        metadata: { source: "studioflow-broadcast", broadcastId: broadcast.id }
      });
      if (!reservation.ok) return json(studioProductionConflict(reservation.conflict), 409, { "Cache-Control": "no-store" });
    } catch (error) {
      return productionLockStorageError(error);
    }
    await env.TPI_DB.prepare("UPDATE live_broadcasts SET production_session_id = ? WHERE id = ?").bind(productionSessionId, broadcast.id).run();
  }
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    UPDATE live_broadcasts
    SET status = ?, started_at = CASE WHEN ? = 'live' THEN COALESCE(started_at, ?) ELSE started_at END,
        ended_at = CASE WHEN ? = 'ended' THEN COALESCE(ended_at, ?) ELSE ended_at END,
        updated_at = ?
    WHERE id = ?
  `).bind(status, status, now, status, now, now, broadcast.id).run();
  await syncTpiVideoFromLiveBroadcast(env, broadcast.id, status);
  if (status === "ended" && broadcast.production_session_id) {
    try { await releaseCreatorProduction(env, { creatorId: broadcast.creator_id, sessionId: broadcast.production_session_id }); } catch (error) { return productionLockStorageError(error); }
  }
  const updated = await getLiveBroadcast(env, broadcast.id);
  return json({ ok: true, broadcast: liveBroadcastPayload(updated) }, 200, { "Cache-Control": "no-store" });
}

async function handleListLiveComments(path, request, env, user) {
  const broadcast = await getLiveBroadcast(env, liveBroadcastIdentifierFromPath(path));
  if (!broadcast || broadcast.status === "cancelled") return json({ error: "Broadcast not found." }, 404);
  const url = new URL(request.url);
  const data = await listLiveCommentsForBroadcast(env, broadcast, user, {
    after: url.searchParams.get("after"),
    afterId: url.searchParams.get("afterId"),
    limit: url.searchParams.get("limit")
  });
  return json({ broadcast: liveBroadcastPayload(broadcast), ...data }, 200, { "Cache-Control": "no-store" });
}

async function handleLiveBroadcastEvents(path, request, env, user) {
  const broadcast = await getLiveBroadcast(env, liveBroadcastIdentifierFromPath(path));
  if (!broadcast || broadcast.status === "cancelled") return json({ error: "Broadcast not found." }, 404);
  const url = new URL(request.url);
  const data = await listLiveCommentsForBroadcast(env, broadcast, user, {
    after: url.searchParams.get("after"),
    afterId: url.searchParams.get("afterId"),
    limit: url.searchParams.get("limit") || 100
  });
  const reactions = await getLiveReactionPayload(env, broadcast.id, user);
  return json({ broadcast: liveBroadcastPayload(broadcast), ...data, reactions }, 200, { "Cache-Control": "no-store" });
}

async function createLiveCommentForBroadcast(request, env, user, broadcast) {
  const accessError = await getMemberActionAccessError(env, user, "comment");
  if (accessError) return json({ error: accessError }, 403);
  if (["ended", "cancelled"].includes(broadcast.status)) return json({ error: "This broadcast is no longer accepting comments." }, 409);
  const data = await readJson(request);
  const body = clean(data.body).slice(0, 2000);
  const parentId = clean(data.parentId) || null;
  if (!body) return json({ error: "Comment body is required." }, 400);
  const recent = await env.TPI_DB.prepare(`
    SELECT COUNT(*) AS count FROM live_comments
    WHERE broadcast_id = ? AND member_id = ? AND created_at >= datetime('now', '-1 minute')
  `).bind(broadcast.id, user.id).first();
  if (Number(recent?.count || 0) >= 30) return json({ error: "Comment rate limit reached. Please wait a moment." }, 429);
  if (parentId) {
    const parent = await env.TPI_DB.prepare("SELECT id FROM live_comments WHERE id = ? AND broadcast_id = ? AND status = 'visible'").bind(parentId, broadcast.id).first();
    if (!parent) return json({ error: "Reply target was not found." }, 400);
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO live_comments (id, broadcast_id, member_id, parent_id, display_name, avatar_url, body, status, source, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'visible', 'tpi-live', ?, ?)
  `).bind(
    id, broadcast.id, user.id, parentId,
    clean(user.display_name || user.username || "A member").slice(0, 160),
    clean(user.photo_url || "").slice(0, 1000), body, now, now
  ).run();
  const comment = await env.TPI_DB.prepare("SELECT * FROM live_comments WHERE id = ?").bind(id).first();
  return json({ ok: true, comment: liveCommentPayload(comment) }, 201, { "Cache-Control": "no-store" });
}

async function handleCreateLiveComment(path, request, env, user) {
  const broadcast = await getLiveBroadcast(env, liveBroadcastIdentifierFromPath(path));
  if (!broadcast || broadcast.status === "cancelled") return json({ error: "Broadcast not found." }, 404);
  return createLiveCommentForBroadcast(request, env, user, broadcast);
}

async function handleLiveCommentControl(path, request, env, user) {
  const broadcast = await getLiveBroadcast(env, liveBroadcastIdentifierFromPath(path));
  if (!broadcast) return json({ error: "Broadcast not found." }, 404);
  if (!liveModerator(user, broadcast)) return json({ error: "Moderator access is required." }, 403);
  const parts = path.split("/");
  const commentId = parts[parts.length - 2] || "";
  const action = parts[parts.length - 1] || "";
  const comment = await env.TPI_DB.prepare("SELECT * FROM live_comments WHERE id = ? AND broadcast_id = ?").bind(commentId, broadcast.id).first();
  if (!comment) return json({ error: "Comment not found." }, 404);
  const now = new Date().toISOString();
  if (action === "reply") {
    const data = await readJson(request);
    const body = clean(data.body).slice(0, 2000);
    if (!body) return json({ error: "Reply body is required." }, 400);
    const id = crypto.randomUUID();
    await env.TPI_DB.prepare(`
      INSERT INTO live_comments (id, broadcast_id, member_id, parent_id, display_name, avatar_url, body, status, source, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'visible', 'tpi-live-host', ?, ?)
    `).bind(id, broadcast.id, user.id, comment.id, clean(user.display_name || user.username || "Host").slice(0, 160), clean(user.photo_url || "").slice(0, 1000), body, now, now).run();
    const reply = await env.TPI_DB.prepare("SELECT * FROM live_comments WHERE id = ?").bind(id).first();
    return json({ ok: true, comment: liveCommentPayload(reply) }, 201, { "Cache-Control": "no-store" });
  }
  if (action === "star") {
    await env.TPI_DB.prepare("UPDATE live_comments SET starred = CASE WHEN starred = 1 THEN 0 ELSE 1 END, updated_at = ? WHERE id = ?").bind(now, comment.id).run();
  } else if (action === "display") {
    await env.TPI_DB.batch([
      env.TPI_DB.prepare("UPDATE live_comments SET displayed = 0, updated_at = ? WHERE broadcast_id = ?").bind(now, broadcast.id),
      env.TPI_DB.prepare("UPDATE live_comments SET displayed = 1, updated_at = ? WHERE id = ?").bind(now, comment.id)
    ]);
  } else if (action === "hide") {
    await env.TPI_DB.prepare("UPDATE live_comments SET status = 'hidden', displayed = 0, updated_at = ? WHERE id = ?").bind(now, comment.id).run();
  } else if (action === "moderate") {
    await env.TPI_DB.prepare("UPDATE live_comments SET status = 'moderated', displayed = 0, moderated_by = ?, moderated_at = ?, updated_at = ? WHERE id = ?").bind(user.id, now, now, comment.id).run();
  } else {
    return json({ error: "Unsupported comment action." }, 400);
  }
  const updated = await env.TPI_DB.prepare("SELECT * FROM live_comments WHERE id = ?").bind(comment.id).first();
  return json({ ok: true, comment: liveCommentPayload(updated) }, 200, { "Cache-Control": "no-store" });
}

async function setLiveReactionForBroadcast(request, env, user, broadcast) {
  if (["ended", "cancelled"].includes(broadcast.status)) return json({ error: "This broadcast is no longer accepting reactions." }, 409);
  const data = await readJson(request);
  const reaction = clean(data.reaction).toLowerCase();
  if (!LIVE_REACTIONS.has(reaction)) return json({ error: "Reaction was not recognized." }, 400);
  const recent = await env.TPI_DB.prepare(`
    SELECT COUNT(*) AS count FROM live_reactions WHERE broadcast_id = ? AND member_id = ? AND created_at >= datetime('now', '-1 minute')
  `).bind(broadcast.id, user.id).first();
  if (Number(recent?.count || 0) >= 60) return json({ error: "Reaction rate limit reached. Please wait a moment." }, 429);
  const existing = await env.TPI_DB.prepare("SELECT id FROM live_reactions WHERE broadcast_id = ? AND member_id = ? AND reaction = ?").bind(broadcast.id, user.id, reaction).first();
  if (existing) {
    await env.TPI_DB.prepare("DELETE FROM live_reactions WHERE id = ?").bind(existing.id).run();
  } else {
    await env.TPI_DB.prepare("INSERT INTO live_reactions (id, broadcast_id, member_id, reaction) VALUES (?, ?, ?, ?)").bind(crypto.randomUUID(), broadcast.id, user.id, reaction).run();
  }
  return json({ broadcastId: broadcast.id, ...(await getLiveReactionPayload(env, broadcast.id, user)) }, 200, { "Cache-Control": "no-store" });
}

async function handleSetLiveReaction(path, request, env, user) {
  const broadcast = await getLiveBroadcast(env, liveBroadcastIdentifierFromPath(path));
  if (!broadcast || broadcast.status === "cancelled") return json({ error: "Broadcast not found." }, 404);
  return setLiveReactionForBroadcast(request, env, user, broadcast);
}

async function handleGetLiveReactions(path, env, user) {
  const broadcast = await getLiveBroadcast(env, liveBroadcastIdentifierFromPath(path));
  if (!broadcast || broadcast.status === "cancelled") return json({ error: "Broadcast not found." }, 404);
  return json({ broadcastId: broadcast.id, ...(await getLiveReactionPayload(env, broadcast.id, user)) }, 200, { "Cache-Control": "no-store" });
}

async function handleListVideoComments(request, env) {
  const url = new URL(request.url);
  const videoId = clean(url.searchParams.get("videoId"));
  if (!videoId) return json({ error: "videoId is required." }, 400);

  const liveBroadcast = await getLiveBroadcast(env, videoId);
  if (liveBroadcast && liveBroadcast.status !== "cancelled") {
    const user = await getSessionUser(request, env);
    const data = await listLiveCommentsForBroadcast(env, liveBroadcast, user, { limit: 200 });
    return json({ comments: data.comments, liveBroadcast: liveBroadcastPayload(liveBroadcast) }, 200, { "Cache-Control": "no-store" });
  }

  const video = await env.TPI_DB.prepare(tpiVideoSelectSql() + " WHERE (tv.slug = ? OR tv.id = ?) LIMIT 1").bind(videoId, videoId).first();
  const viewer = await getSessionUser(request, env);
  if (video && !canReadTpiVideo(video, viewer)) return json({ error: "Video not found." }, 404, { "Cache-Control": "no-store" });
  if (!video) return json({ comments: [] }, 200, { "Cache-Control": "no-store" });

  const { results } = await env.TPI_DB.prepare(`
    SELECT vc.id, vc.video_id AS videoId, vc.parent_id AS parentId, vc.body, vc.status, vc.created_at AS createdAt,
           c.username, c.display_name AS displayName, c.role
    FROM video_comments vc
    JOIN contributors c ON c.id = vc.contributor_id
    WHERE vc.video_id = ? AND vc.status = 'visible'
    ORDER BY COALESCE(vc.parent_id, vc.id), vc.created_at ASC
    LIMIT 200
  `).bind(videoId).all();

  return json({ comments: results || [] });
}

async function handleCreateVideoComment(request, env, user) {
  const accessError = await getMemberActionAccessError(env, user, "comment");
  if (accessError) return json({ error: accessError }, 403);
  const data = await readJson(request);
  const videoId = clean(data.videoId);
  const body = clean(data.body);
  const parentId = clean(data.parentId);

  if (!videoId) return json({ error: "videoId is required." }, 400);
  if (!body) return json({ error: "Comment body is required." }, 400);
  if (body.length > 2000) return json({ error: "Comment must be 2000 characters or fewer." }, 400);

  const authoredVideo = await env.TPI_DB.prepare(tpiVideoSelectSql() + " WHERE (tv.slug = ? OR tv.id = ?) LIMIT 1").bind(videoId, videoId).first();
  if (authoredVideo && !canReadTpiVideo(authoredVideo, user)) return json({ error: "Video not found." }, 404);

  if (parentId) {
    const parent = await env.TPI_DB.prepare("SELECT id FROM video_comments WHERE id = ? AND video_id = ? AND status = 'visible'").bind(parentId, videoId).first();
    if (!parent) return json({ error: "The comment being replied to was not found." }, 404);
  }

  const liveBroadcast = await getLiveBroadcast(env, videoId);
  if (!authoredVideo && !(liveBroadcast && liveBroadcast.status !== "cancelled")) return json({ error: "Video not found." }, 404);
  if (liveBroadcast && liveBroadcast.status !== "cancelled") {
    return createLiveCommentForBroadcast(new Request(request.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body })
    }), env, user, liveBroadcast);
  }

  const id = crypto.randomUUID();
  await env.TPI_DB.prepare(`
    INSERT INTO video_comments (id, video_id, contributor_id, parent_id, body, status)
    VALUES (?, ?, ?, ?, ?, 'visible')
  `).bind(id, videoId, user.id, parentId || null, body).run();

  return json({ ok: true, id, parentId: parentId || null });
}

const TPI_VIDEO_CATEGORIES = new Set([
  "Applied Paranormal Research and Studies", "Live Streams", "EVP & ITC", "Visual ITC & Scrying",
  "Paranormal Investigation", "Equipment & Technology", "Research Discussion", "Education", "Special Presentation"
]);

function tpiVideoSelectSql() {
  return `SELECT tv.*, ch.slug AS channelSlug, ch.display_name AS channelName, ch.description AS channelDescription,
    ch.artwork_url AS channelArtwork, c.username AS creatorUsername, c.display_name AS creatorDisplayName,
    c.title AS creatorTitle, c.photo_url AS creatorPhoto
    FROM tpi_videos tv
    LEFT JOIN tpi_video_channels ch ON ch.id = tv.channel_id
    LEFT JOIN contributors c ON c.id = tv.created_by`;
}

function tpiVideoPayload(row) {
  return {
    id: row.id, slug: row.slug, title: row.title, description: row.description,
    publishedAt: row.published_at, category: row.category,
    tags: row.tags ? row.tags.split(",").map(t => t.trim()).filter(Boolean) : [],
    platform: row.platform, videoUrl: row.video_url, embedUrl: row.embed_url,
    thumbnail: row.thumbnail, featured: Boolean(row.featured), isLive: Boolean(row.is_live),
    liveStartedAt: row.live_started_at, series: row.series, episode: row.episode,
    duration: row.duration, durationUnit: "formatted", viewingAccess: row.viewing_access || "members", status: row.status,
    channelId: row.channel_id || null, channelSlug: row.channelSlug || null,
    channelName: row.channelName || null,
    broadcastId: row.broadcast_id || null,
    broadcastStatus: row.broadcast_status || null,
    scheduledAt: row.scheduled_at || null,
    scheduledTimezone: row.scheduled_timezone || null,
    playbackProvider: row.playback_provider || null,
    playbackUrl: row.playback_verified ? (row.playback_url || "") : "",
    playbackVerified: Boolean(row.playback_verified),
    replayUrl: row.replay_url || null,
    replayPublished: Boolean(row.replay_published),
    actualStartedAt: row.actual_started_at || null,
    actualEndedAt: row.actual_ended_at || null,
    sourceType: row.sourceType || (row.created_by ? "creator" : "discovered"),
    format: row.format === "shorts" || row.format === "reel" || row.format === "reels" ? "shorts" : "regular",
    sourceName: row.sourceName || row.platform || null,
    creator: row.created_by ? { id: row.created_by, username: row.creatorUsername || "", displayName: row.creatorDisplayName || "", title: row.creatorTitle || "", photoUrl: row.creatorPhoto || "" } : null,
    createdAt: row.created_at, updatedAt: row.updated_at
  };
}

function canReadTpiVideo(row, user) {
  const owner = Boolean(user && (row.created_by === user.id || ["owner", "admin"].includes(user.role)));
  if (owner) return true;
  if (!["published", "unlisted"].includes(row.status)) return false;
  return row.viewing_access === "public" || Boolean(user);
}

function tpiVideoOwnerOrAdmin(row, user) {
  return Boolean(user && (row.created_by === user.id || ["owner", "admin"].includes(user.role)));
}

function cleanVideoText(value, max) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

function normalizeVideoTags(value) {
  const values = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(values.map(tag => cleanVideoText(tag, 40)).filter(Boolean))].slice(0, 20).join(", ");
}

async function ensureTpiChannel(env, user) {
  let channel = await env.TPI_DB.prepare("SELECT * FROM tpi_video_channels WHERE owner_id = ?").bind(user.id).first();
  if (channel) return channel;
  const base = slugify(user.username || user.display_name || "creator");
  let slug = base;
  const taken = await env.TPI_DB.prepare("SELECT id FROM tpi_video_channels WHERE slug = ?").bind(slug).first();
  if (taken) slug = `${base}-${user.id.slice(0, 8).toLowerCase()}`;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`INSERT INTO tpi_video_channels (id, owner_id, slug, display_name, description, artwork_url, visibility, created_at, updated_at)
    VALUES (?, ?, ?, ?, '', '', 'public', ?, ?)`).bind(id, user.id, slug, cleanVideoText(user.display_name || user.username, 120), now, now).run();
  channel = await env.TPI_DB.prepare("SELECT * FROM tpi_video_channels WHERE id = ?").bind(id).first();
  return channel;
}

function tpiBroadcastListingSql() {
  return `SELECT tv.*, lb.id AS liveBroadcastId, lb.creator_id AS liveCreatorId,
    lb.video_id AS liveVideoId, lb.title AS liveTitle, lb.status AS liveStatus,
    lb.scheduled_at AS liveScheduledAt, lb.scheduled_timezone AS liveScheduledTimezone,
    lb.visibility AS liveVisibility, lb.playback_provider AS livePlaybackProvider,
    lb.playback_url AS livePlaybackUrl, lb.playback_verified AS livePlaybackVerified,
    lb.replay_url AS liveReplayUrl, lb.replay_published AS liveReplayPublished,
    lb.moderation_status AS liveModerationStatus, lb.started_at AS liveStartedAt,
    lb.ended_at AS liveEndedAt, lb.sync_version AS liveSyncVersion, lb.last_sync_at AS liveLastSyncAt,
    lb.created_at AS liveCreatedAt, lb.updated_at AS liveUpdatedAt,
    ch.slug AS channelSlug, ch.display_name AS channelName, ch.description AS channelDescription,
    ch.artwork_url AS channelArtwork, c.username AS creatorUsername, c.display_name AS creatorDisplayName,
    c.title AS creatorTitle, c.photo_url AS creatorPhoto
    FROM live_broadcasts lb
    JOIN tpi_videos tv ON tv.broadcast_id = lb.id
    LEFT JOIN tpi_video_channels ch ON ch.id = tv.channel_id
    LEFT JOIN contributors c ON c.id = tv.created_by`;
}

function tpiBroadcastPayload(row, includePrivate = false) {
  if (!row) return null;
  const isJoined = Boolean(row.liveBroadcastId);
  const broadcast = isJoined ? {
    id: row.liveBroadcastId, creator_id: row.liveCreatorId, video_id: row.liveVideoId,
    title: row.liveTitle, status: row.liveStatus, scheduled_at: row.liveScheduledAt,
    scheduled_timezone: row.liveScheduledTimezone, visibility: row.liveVisibility,
    playback_provider: row.livePlaybackProvider, playback_url: row.livePlaybackUrl,
    playback_verified: row.livePlaybackVerified, replay_url: row.liveReplayUrl,
    replay_published: row.liveReplayPublished, moderation_status: row.liveModerationStatus,
    started_at: row.liveStartedAt, ended_at: row.liveEndedAt, created_at: row.liveCreatedAt,
    updated_at: row.liveUpdatedAt, sync_version: row.liveSyncVersion, last_sync_at: row.liveLastSyncAt
  } : row.broadcast;
  const video = isJoined ? row : row.video;
  if (!broadcast || !video) return null;
  const playbackVerified = Boolean(broadcast.playback_verified || video.playback_verified);
  const replayPublished = Boolean(broadcast.replay_published || video.replay_published);
  const playbackUrl = playbackVerified ? (broadcast.playback_url || video.video_url || "") : "";
  const replayUrl = replayPublished ? (broadcast.replay_url || video.replay_url || "") : "";
  const revision = Math.max(Number(broadcast.sync_version || 1), Number(video.sync_version || 1));
  const lifecycle = broadcast.status || "ready";
  const availability = lifecycle === "live" ? (playbackVerified ? "live" : "live_unverified")
    : lifecycle === "ended" ? (replayPublished ? "replay" : "ended")
      : lifecycle === "cancelled" ? "cancelled"
        : (broadcast.scheduled_at ? "upcoming" : "ready");
  return {
    id: broadcast.id,
    listingId: video.id,
    slug: video.slug,
    creatorId: broadcast.creator_id || video.created_by,
    channelId: video.channel_id || null,
    channelSlug: video.channelSlug || null,
    channelName: video.channelName || null,
    title: video.title || broadcast.title,
    description: video.description || "",
    category: video.category || "Live Streams",
    tags: video.tags ? video.tags.split(",").map(tag => tag.trim()).filter(Boolean) : [],
    listingStatus: video.status,
    status: lifecycle,
    availability,
    scheduledAt: broadcast.scheduled_at || video.scheduled_at || null,
    scheduledTimezone: broadcast.scheduled_timezone || video.scheduled_timezone || null,
    visibility: broadcast.visibility || (video.viewing_access === "public" ? "public" : "members"),
    playbackProvider: broadcast.playback_provider || video.playback_provider || video.platform || null,
    playbackUrl: includePrivate || playbackVerified ? playbackUrl : "",
    playbackVerified,
    replayUrl: includePrivate || replayPublished ? replayUrl : "",
    replayPublished,
    moderationStatus: broadcast.moderation_status || "approved",
    startedAt: broadcast.started_at || video.actual_started_at || null,
    endedAt: broadcast.ended_at || video.actual_ended_at || null,
    video: tpiVideoPayload(video),
    revision,
    syncVersion: revision,
    lastSyncAt: broadcast.last_sync_at || video.last_sync_at || null,
    creator: video.created_by ? { id: video.created_by, username: video.creatorUsername || "", displayName: video.creatorDisplayName || "", title: video.creatorTitle || "", photoUrl: video.creatorPhoto || "" } : null,
    createdAt: broadcast.created_at || video.created_at,
    updatedAt: broadcast.updated_at || video.updated_at
  };
}

function tpiBroadcastRevision(record) {
  return Math.max(Number(record?.broadcast?.sync_version || 1), Number(record?.video?.sync_version || 1));
}

function expectedBroadcastRevision(data) {
  if (data?.expectedRevision === undefined || data?.expectedRevision === null || data?.expectedRevision === "") return null;
  const revision = Number(data.expectedRevision);
  return Number.isInteger(revision) && revision > 0 ? revision : NaN;
}

function sameOriginMutationAllowed(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

// TPI-STUDIOFLOW-122: private, owner-scoped Notes API. Notes deliberately do
// not use studio_workspaces so the same research library is available from
// Home and from any recording Studio without duplicating documents.
const NOTE_MAX_BODY_BYTES = 512 * 1024;
const NOTE_ATTACHMENT_LIMITS = Object.freeze({ image: 32 * 1024 * 1024, document: 50 * 1024 * 1024, audio: 50 * 1024 * 1024, text: 10 * 1024 * 1024 });
const NOTE_TITLE_LIMIT = 80;
const NOTE_ALLOWED_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain", "text/markdown", "text/csv", "application/rtf",
  "audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/ogg", "audio/webm", "audio/aac", "audio/flac"
]);

function notePathId(path, suffix = "") {
  const match = path.match(new RegExp(`^/notes/([^/]+)${suffix.replaceAll("/", "\\/")}$`));
  return match ? decodeURIComponent(match[1]) : "";
}

function noteCollectionPayload(row) {
  return {
    id: row.id,
    parentId: row.parent_id || null,
    name: row.name,
    collectionType: row.collection_type || "folder",
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function noteAttachmentPayload(row) {
  return {
    id: row.id,
    noteId: row.note_id,
    fileName: row.original_name,
    contentType: row.content_type,
    size: Number(row.size_bytes || 0),
    uploadedAt: row.created_at,
    url: `/api/notes/attachments/${encodeURIComponent(row.id)}`
  };
}

function notePayload(row, attachments = []) {
  return {
    id: row.id,
    collectionId: row.collection_id || null,
    trashCollectionId: row.trash_collection_id || null,
    title: row.title,
    titleMode: row.title_mode === "automatic" ? "automatic" : "manual",
    bodyHtml: row.body_html || "",
    bodyText: row.body_text || "",
    status: row.status || "active",
    favorite: Boolean(row.is_favorite),
    pinned: Boolean(row.is_pinned),
    version: Number(row.version || 1),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at || null,
    attachments
  };
}

function stripNoteMarkup(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>|<\/div>|<\/li>|<\/h[1-6]>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function automaticNoteTitle(value) {
  const firstMeaningfulLine = stripNoteMarkup(value).split(/\r?\n/).map(line => line.trim()).find(Boolean) || "";
  return firstMeaningfulLine.replace(/\s+/g, " ").slice(0, NOTE_TITLE_LIMIT).trim() || "New Note";
}

function sanitizeNoteHtml(value) {
  let html = String(value || "").slice(0, NOTE_MAX_BODY_BYTES);
  html = html
    .replace(/<\/?(script|style|iframe|object|embed|form|textarea|select|button|meta|link)[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(href|src)\s*=\s*("|')\s*javascript:[^"']*("|')/gi, " $1=\"#\"")
    .replace(/\s+(href|src)\s*=\s*javascript:[^\s>]+/gi, " $1=\"#\"")
    .replace(/\s+(href|src)\s*=\s*("|')\s*(?!(?:https?:\/\/|\/api\/notes\/attachments\/))[^"']*\2/gi, " $1=\"#\"");
  return html;
}

function noteSchemaFailure(error) {
  const detail = String(error?.message || error || "").toLowerCase();
  const schemaUnavailable = /no such table|no such column|unknown table|does not exist/.test(detail);
  return json({
    error: schemaUnavailable ? "Notes storage is not available in this environment yet. Apply the additive Notes schema." : "Notes storage is temporarily unavailable.",
    code: schemaUnavailable ? "notes_schema_unsupported" : "notes_backend_unavailable"
  }, 503, { "Cache-Control": "no-store" });
}

async function getOwnedNote(env, id, ownerId) {
  return env.TPI_DB.prepare(`
    SELECT id, owner_id, collection_id, trash_collection_id, title, title_mode, body_html, body_text, status, is_favorite, is_pinned, version, created_at, updated_at, deleted_at
    FROM studio_notes WHERE id = ? AND owner_id = ? LIMIT 1
  `).bind(id, ownerId).first();
}

async function getOwnedNoteAttachments(env, noteIds, ownerId) {
  const map = new Map((noteIds || []).map(id => [id, []]));
  if (!noteIds.length) return map;
  // D1 limits the number of bound SQL variables. Notes list responses are
  // bounded to 500 records, so chunk the owner-scoped attachment lookup rather
  // than allowing a large existing Notes library to turn the whole list into a
  // 503. This is read-only and does not change attachment ownership or storage.
  const chunkSize = 80;
  for (let start = 0; start < noteIds.length; start += chunkSize) {
    const chunk = noteIds.slice(start, start + chunkSize);
    const placeholders = chunk.map(() => "?").join(",");
    const { results } = await env.TPI_DB.prepare(`
      SELECT id, note_id, original_name, content_type, size_bytes, created_at
      FROM studio_note_attachments
      WHERE owner_id = ? AND deleted_at IS NULL AND note_id IN (${placeholders})
      ORDER BY created_at ASC, id ASC
    `).bind(ownerId, ...chunk).all();
    (results || []).forEach(row => map.get(row.note_id)?.push(noteAttachmentPayload(row)));
  }
  return map;
}

async function handleListNotes(request, env, user) {
  try {
    const url = new URL(request.url);
    const search = clean(url.searchParams.get("search") || "").slice(0, 120);
    const status = ["active", "archived", "trash", "all"].includes(url.searchParams.get("status")) ? url.searchParams.get("status") : "active";
    const filters = ["owner_id = ?"];
    const binds = [user.id];
    if (status !== "all") { filters.push("status = ?"); binds.push(status); }
    if (search) {
      filters.push("(title LIKE ? OR body_text LIKE ? OR EXISTS (SELECT 1 FROM studio_note_collections c WHERE c.id = studio_notes.collection_id AND c.owner_id = studio_notes.owner_id AND c.name LIKE ?))");
      binds.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    const { results: noteRows } = await env.TPI_DB.prepare(`
      SELECT id, owner_id, collection_id, trash_collection_id, title, title_mode, body_html, body_text, status, is_favorite, is_pinned, version, created_at, updated_at, deleted_at
      FROM studio_notes WHERE ${filters.join(" AND ")}
      ORDER BY is_pinned DESC, updated_at DESC, created_at DESC, id ASC LIMIT 500
    `).bind(...binds).all();
    const { results: collectionRows } = await env.TPI_DB.prepare(`
      SELECT id, parent_id, name, collection_type, created_at, updated_at
      FROM studio_note_collections WHERE owner_id = ? ORDER BY name COLLATE NOCASE, created_at ASC
    `).bind(user.id).all();
    const attachments = await getOwnedNoteAttachments(env, (noteRows || []).map(row => row.id), user.id);
    return json({
      notes: (noteRows || []).map(row => notePayload(row, attachments.get(row.id) || [])),
      collections: (collectionRows || []).map(noteCollectionPayload),
      limits: { maxBodyBytes: NOTE_MAX_BODY_BYTES, attachmentBytes: NOTE_ATTACHMENT_LIMITS }
    }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return noteSchemaFailure(error);
  }
}

async function createNoteRevision(env, note, title, bodyHtml, bodyText, attachmentIds = []) {
  const revisionNumber = Number(note.version || 1);
  await env.TPI_DB.prepare(`
    INSERT INTO studio_note_revisions (id, note_id, owner_id, revision_number, title, body_html, body_text, attachment_ids_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(crypto.randomUUID(), note.id, note.owner_id, revisionNumber, title, bodyHtml, bodyText, JSON.stringify(attachmentIds), new Date().toISOString()).run();
  // Bound autosave history while retaining the latest 100 recoverable
  // revisions. Original attachment objects remain independently recoverable.
  if (revisionNumber > 100) {
    await env.TPI_DB.prepare("DELETE FROM studio_note_revisions WHERE note_id = ? AND owner_id = ? AND revision_number <= ?").bind(note.id, note.owner_id, revisionNumber - 100).run();
  }
}

async function validateNoteCollectionParent(env, parentId, ownerId, collectionId = "") {
  let currentId = parentId || null;
  const visited = new Set();
  while (currentId) {
    if (currentId === collectionId) return "A folder cannot be nested inside itself or one of its descendants.";
    if (visited.has(currentId) || visited.size >= 1000) return "The folder hierarchy contains a cycle.";
    visited.add(currentId);
    const parent = await env.TPI_DB.prepare("SELECT id, parent_id FROM studio_note_collections WHERE id = ? AND owner_id = ? LIMIT 1").bind(currentId, ownerId).first();
    if (!parent) return "Parent folder not found.";
    currentId = parent.parent_id || null;
  }
  return "";
}

async function handleCreateNoteResource(request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin Notes mutations are not allowed." }, 403);
  try {
    const data = await readJson(request);
    if (data.kind === "collection") {
      const name = clean(data.name).slice(0, 160) || "Untitled folder";
      const parentId = clean(data.parentId) || null;
      const parentError = await validateNoteCollectionParent(env, parentId, user.id);
      if (parentError) return json({ error: parentError, code: "invalid_folder_parent" }, 400);
      const collection = { id: crypto.randomUUID(), parent_id: parentId, name, collection_type: ["folder", "podcast", "episode", "research"].includes(clean(data.collectionType)) ? clean(data.collectionType) : "folder" };
      const now = new Date().toISOString();
      await env.TPI_DB.prepare(`INSERT INTO studio_note_collections (id, owner_id, parent_id, name, collection_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(collection.id, user.id, collection.parent_id, collection.name, collection.collection_type, now, now).run();
      const row = await env.TPI_DB.prepare("SELECT id, parent_id, name, collection_type, created_at, updated_at FROM studio_note_collections WHERE id = ? AND owner_id = ?").bind(collection.id, user.id).first();
      return json({ collection: noteCollectionPayload(row) }, 201, { "Cache-Control": "private, no-store" });
    }
    const titleMode = data.titleMode === "manual" ? "manual" : "automatic";
    const bodyHtml = sanitizeNoteHtml(data.bodyHtml || "");
    const bodyText = stripNoteMarkup(bodyHtml).slice(0, NOTE_MAX_BODY_BYTES);
    const title = titleMode === "automatic" ? automaticNoteTitle(bodyHtml) : clean(data.title).slice(0, 240) || "New Note";
    const now = new Date().toISOString();
    const note = { id: crypto.randomUUID(), owner_id: user.id, collection_id: clean(data.collectionId) || null, trash_collection_id: null, title, title_mode: titleMode, body_html: bodyHtml, body_text: bodyText, status: "active", is_favorite: 0, is_pinned: 0, version: 1, created_at: now, updated_at: now, deleted_at: null };
    await env.TPI_DB.prepare(`INSERT INTO studio_notes (id, owner_id, collection_id, trash_collection_id, title, title_mode, body_html, body_text, status, is_favorite, is_pinned, version, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(note.id, user.id, note.collection_id, null, title, titleMode, bodyHtml, bodyText, "active", 0, 0, 1, now, now, null).run();
    await createNoteRevision(env, note, title, bodyHtml, bodyText);
    return json({ note: notePayload(note) }, 201, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return noteSchemaFailure(error);
  }
}

async function handleUpdateNoteResource(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin Notes mutations are not allowed." }, 403);
  const id = notePathId(path);
  if (!id) return json({ error: "Invalid note path." }, 400);
  try {
    const data = await readJson(request);
    if (data.kind === "collection") {
      const name = clean(data.name).slice(0, 160);
      if (!name) return json({ error: "Folder name is required." }, 400);
      const parentId = clean(data.parentId) || null;
      const parentError = await validateNoteCollectionParent(env, parentId, user.id, id);
      if (parentError) return json({ error: parentError, code: "invalid_folder_parent" }, 400);
      const result = await env.TPI_DB.prepare(`UPDATE studio_note_collections SET name = ?, parent_id = ?, updated_at = ? WHERE id = ? AND owner_id = ?`).bind(name, parentId, new Date().toISOString(), id, user.id).run();
      if (!result.meta?.changes) return json({ error: "Folder not found." }, 404);
      const row = await env.TPI_DB.prepare("SELECT id, parent_id, name, collection_type, created_at, updated_at FROM studio_note_collections WHERE id = ? AND owner_id = ?").bind(id, user.id).first();
      return json({ collection: noteCollectionPayload(row) }, 200, { "Cache-Control": "private, no-store" });
    }
    const existing = await getOwnedNote(env, id, user.id);
    if (!existing) return json({ error: "Note not found." }, 404);
    if (existing.status === "trash") return json({ error: "Notes in Trash are read-only. Restore the note before editing it.", code: "note_in_trash" }, 409, { "Cache-Control": "no-store" });
    const expected = data.expectedVersion == null ? Number(existing.version) : Number(data.expectedVersion);
    if (!Number.isInteger(expected) || expected !== Number(existing.version)) return json({ error: "This note changed elsewhere. Refresh before saving again.", code: "note_conflict", note: notePayload(existing) }, 409, { "Cache-Control": "no-store" });
    const bodyHtml = sanitizeNoteHtml(data.bodyHtml ?? existing.body_html);
    const bodyText = stripNoteMarkup(bodyHtml).slice(0, NOTE_MAX_BODY_BYTES);
    const titleMode = data.titleMode === "automatic" ? "automatic" : data.titleMode === "manual" ? "manual" : (existing.title_mode === "automatic" ? "automatic" : "manual");
    const title = titleMode === "automatic" ? automaticNoteTitle(bodyHtml) : clean(data.title ?? existing.title).slice(0, 240) || "New Note";
    const nextVersion = Number(existing.version) + 1;
    const now = new Date().toISOString();
    await createNoteRevision(env, { ...existing, version: nextVersion }, title, bodyHtml, bodyText, Array.isArray(data.attachmentIds) ? data.attachmentIds.slice(0, 100) : []);
    const result = await env.TPI_DB.prepare(`UPDATE studio_notes SET collection_id = ?, title = ?, title_mode = ?, body_html = ?, body_text = ?, is_favorite = ?, is_pinned = ?, version = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND version = ?`)
      .bind(clean(data.collectionId ?? existing.collection_id) || null, title, titleMode, bodyHtml, bodyText, data.favorite === undefined ? existing.is_favorite : (data.favorite ? 1 : 0), data.pinned === undefined ? existing.is_pinned : (data.pinned ? 1 : 0), nextVersion, now, id, user.id, expected).run();
    if (!result.meta?.changes) return json({ error: "This note changed elsewhere. Refresh before saving again.", code: "note_conflict" }, 409, { "Cache-Control": "no-store" });
    const updated = await getOwnedNote(env, id, user.id);
    const attachments = await getOwnedNoteAttachments(env, [id], user.id);
    return json({ note: notePayload(updated, attachments.get(id) || []) }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return noteSchemaFailure(error);
  }
}

async function handleDeleteNoteCollection(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin Notes mutations are not allowed." }, 403);
  const id = path.replace(/^\/notes\/collections\//, "").replace(/\/delete$/, "");
  if (!id) return json({ error: "Folder not found." }, 404);
  try {
    const existing = await env.TPI_DB.prepare("SELECT id FROM studio_note_collections WHERE id = ? AND owner_id = ? LIMIT 1").bind(id, user.id).first();
    if (!existing) return json({ error: "Folder not found." }, 404);
    // Deleting organization must never delete notes or their private media.
    await env.TPI_DB.prepare("UPDATE studio_notes SET collection_id = NULL WHERE collection_id = ? AND owner_id = ?").bind(id, user.id).run();
    await env.TPI_DB.prepare("UPDATE studio_note_collections SET parent_id = NULL, updated_at = ? WHERE parent_id = ? AND owner_id = ?").bind(new Date().toISOString(), id, user.id).run();
    await env.TPI_DB.prepare("DELETE FROM studio_note_collections WHERE id = ? AND owner_id = ?").bind(id, user.id).run();
    return json({ ok: true, notesPreserved: true }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) { return noteSchemaFailure(error); }
}

async function handleNoteAction(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin Notes mutations are not allowed." }, 403);
  const match = path.match(/^\/notes\/([^/]+)\/(duplicate|archive|trash|restore)$/);
  const id = match ? decodeURIComponent(match[1]) : "";
  const action = match?.[2] || "";
  const existing = await getOwnedNote(env, id, user.id);
  if (!existing) return json({ error: "Note not found." }, 404);
  try {
    if (action === "duplicate" && existing.status === "trash") return json({ error: "Restore the note before duplicating it.", code: "note_in_trash" }, 409);
    if (action === "duplicate") {
      const now = new Date().toISOString();
      const newId = crypto.randomUUID();
      const copy = { ...existing, id: newId, title: `${existing.title} copy`, title_mode: "manual", version: 1, created_at: now, updated_at: now };
      await env.TPI_DB.prepare(`INSERT INTO studio_notes (id, owner_id, collection_id, trash_collection_id, title, title_mode, body_html, body_text, status, is_favorite, is_pinned, version, created_at, updated_at, deleted_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'active', 0, 0, 1, ?, ?, NULL)`)
        .bind(newId, user.id, existing.collection_id, copy.title, "manual", existing.body_html, existing.body_text, now, now).run();
      await createNoteRevision(env, copy, copy.title, existing.body_html, existing.body_text);
      const note = await getOwnedNote(env, newId, user.id);
      return json({ note: notePayload(note) }, 201, { "Cache-Control": "private, no-store" });
    }
    const now = new Date().toISOString();
    let restoreNotice = "";
    let restoredToAllNotes = false;
    if (action === "trash") {
      await env.TPI_DB.prepare("UPDATE studio_notes SET status = 'trash', deleted_at = COALESCE(deleted_at, ?), trash_collection_id = COALESCE(trash_collection_id, collection_id), updated_at = ? WHERE id = ? AND owner_id = ?")
        .bind(now, now, id, user.id).run();
    } else if (action === "restore") {
      const candidate = existing.trash_collection_id || existing.collection_id || null;
      let restoredCollection = null;
      if (candidate) restoredCollection = await env.TPI_DB.prepare("SELECT id FROM studio_note_collections WHERE id = ? AND owner_id = ? LIMIT 1").bind(candidate, user.id).first();
      if (candidate && !restoredCollection) { restoreNotice = "Note restored to All Notes because its original folder no longer exists."; restoredToAllNotes = true; }
      await env.TPI_DB.prepare("UPDATE studio_notes SET status = 'active', collection_id = ?, deleted_at = NULL, trash_collection_id = NULL, updated_at = ? WHERE id = ? AND owner_id = ?")
        .bind(restoredCollection?.id || null, now, id, user.id).run();
    } else {
      const status = action === "archive" ? "archived" : "active";
      await env.TPI_DB.prepare("UPDATE studio_notes SET status = ?, deleted_at = NULL, trash_collection_id = NULL, updated_at = ? WHERE id = ? AND owner_id = ?").bind(status, now, id, user.id).run();
    }
    const note = await getOwnedNote(env, id, user.id);
    const attachments = await getOwnedNoteAttachments(env, [id], user.id);
    return json({ note: notePayload(note, attachments.get(id) || []), restoreNotice: restoreNotice || undefined, restoredToAllNotes }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return noteSchemaFailure(error);
  }
}

async function handlePermanentlyDeleteNote(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin Notes mutations are not allowed." }, 403);
  const id = notePathId(path, "/permanent-delete");
  if (!id) return json({ error: "Invalid note path." }, 400);
  try {
    const data = await readJson(request);
    if (clean(data.confirmation) !== "DELETE PERMANENTLY") return json({ error: "Explicit permanent-delete confirmation is required.", code: "confirmation_required" }, 400);
    const existing = await getOwnedNote(env, id, user.id);
    if (!existing) return json({ error: "Note not found." }, 404);
    if (existing.status !== "trash") return json({ error: "Only notes already in Trash can be permanently deleted.", code: "note_not_in_trash" }, 409);
    const expected = data.expectedVersion == null ? Number(existing.version) : Number(data.expectedVersion);
    if (!Number.isInteger(expected) || expected !== Number(existing.version)) return json({ error: "This note changed elsewhere. Refresh Trash before deleting it.", code: "note_conflict" }, 409, { "Cache-Control": "no-store" });
    const { results: attachments } = await env.TPI_DB.prepare(`
      SELECT id, object_key, deleted_at
      FROM studio_note_attachments
      WHERE note_id = ? AND owner_id = ?
      ORDER BY created_at ASC, id ASC
    `).bind(id, user.id).all();
    const attachmentRows = attachments || [];
    // A note attachment is normally owned by exactly one note because
    // object_key is unique. Still, inspect both the object key and every
    // revision reference before removing the database row. If an older or
    // manually imported record is shared, fail closed and preserve the note.
    for (const attachment of attachmentRows) {
      const sharedObject = await env.TPI_DB.prepare(`
        SELECT id, note_id
        FROM studio_note_attachments
        WHERE owner_id = ? AND object_key = ? AND note_id <> ?
        LIMIT 1
      `).bind(user.id, attachment.object_key, id).first();
      if (sharedObject) {
        return json({ error: "This note cannot be permanently deleted because one of its private attachments is referenced by another note.", code: "note_shared_attachment_reference" }, 409, { "Cache-Control": "no-store" });
      }
      const referencePattern = `%${attachment.id}%`;
      const sharedRevision = await env.TPI_DB.prepare(`
        SELECT note_id, revision_number
        FROM studio_note_revisions
        WHERE owner_id = ? AND note_id <> ?
          AND (attachment_ids_json LIKE ? OR body_html LIKE ?)
        LIMIT 1
      `).bind(user.id, id, referencePattern, referencePattern).first();
      if (sharedRevision) {
        return json({ error: "This note cannot be permanently deleted because one of its private attachments is referenced by another note revision.", code: "note_shared_attachment_reference" }, 409, { "Cache-Control": "no-store" });
      }
    }
    const results = await env.TPI_DB.batch([
      env.TPI_DB.prepare("DELETE FROM studio_note_attachments WHERE note_id = ? AND owner_id = ?").bind(id, user.id),
      env.TPI_DB.prepare("DELETE FROM studio_note_revisions WHERE note_id = ? AND owner_id = ?").bind(id, user.id),
      env.TPI_DB.prepare("DELETE FROM studio_notes WHERE id = ? AND owner_id = ? AND status = 'trash' AND version = ?").bind(id, user.id, expected),
    ]);
    const deleted = results?.[2]?.meta?.changes || 0;
    if (!deleted) return json({ error: "This note changed elsewhere. Refresh Trash and try again.", code: "note_conflict" }, 409, { "Cache-Control": "no-store" });
    // R2 objects are deliberately retained. The current Notes schema has no
    // reference-counted cleanup ledger or atomic D1/R2 transaction, so
    // deleting bytes here could destroy recoverable revision material if a
    // concurrent or historical reference is discovered later. The database
    // records are gone, but the private object remains inaccessible through
    // the Notes API until a separately approved retention/GC system exists.
    return json({ ok: true, deletedId: id, attachmentsPreserved: attachmentRows.length, storageCleanup: "retained_for_safe_recovery" }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return noteSchemaFailure(error);
  }
}

async function handleListNoteRevisions(path, env, user) {
  const id = notePathId(path, "/revisions");
  if (!id || !(await getOwnedNote(env, id, user.id))) return json({ error: "Note not found." }, 404);
  try {
    const { results } = await env.TPI_DB.prepare(`SELECT id, revision_number, title, body_html, body_text, created_at FROM studio_note_revisions WHERE note_id = ? AND owner_id = ? ORDER BY revision_number DESC LIMIT 100`).bind(id, user.id).all();
    return json({ revisions: (results || []).map(row => ({ id: row.id, version: Number(row.revision_number), title: row.title, bodyHtml: row.body_html, bodyText: row.body_text, createdAt: row.created_at })) }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) { return noteSchemaFailure(error); }
}

async function handleRestoreNoteRevision(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin Notes mutations are not allowed." }, 403);
  const match = path.match(/^\/notes\/([^/]+)\/revisions\/([^/]+)\/restore$/);
  const noteId = match ? decodeURIComponent(match[1]) : "";
  const revisionId = match ? decodeURIComponent(match[2]) : "";
  const current = await getOwnedNote(env, noteId, user.id);
  if (!current) return json({ error: "Note not found." }, 404);
  try {
    const revision = await env.TPI_DB.prepare("SELECT * FROM studio_note_revisions WHERE id = ? AND note_id = ? AND owner_id = ? LIMIT 1").bind(revisionId, noteId, user.id).first();
    if (!revision) return json({ error: "Revision not found." }, 404);
    const nextVersion = Number(current.version) + 1;
    const bodyHtml = sanitizeNoteHtml(revision.body_html);
    const bodyText = stripNoteMarkup(bodyHtml).slice(0, NOTE_MAX_BODY_BYTES);
    const title = current.title_mode === "automatic" ? automaticNoteTitle(bodyHtml) : revision.title;
    const now = new Date().toISOString();
    await createNoteRevision(env, { ...current, version: nextVersion }, title, bodyHtml, bodyText);
    await env.TPI_DB.prepare("UPDATE studio_notes SET title = ?, body_html = ?, body_text = ?, version = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND version = ?")
      .bind(title, bodyHtml, bodyText, nextVersion, now, noteId, user.id, current.version).run();
    const note = await getOwnedNote(env, noteId, user.id);
    const attachments = await getOwnedNoteAttachments(env, [noteId], user.id);
    return json({ note: notePayload(note, attachments.get(noteId) || []) }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) { return noteSchemaFailure(error); }
}

function noteAttachmentKind(contentType) {
  if (contentType.startsWith("image/")) return "image";
  if (contentType.startsWith("audio/")) return "audio";
  if (contentType.startsWith("text/")) return "text";
  return "document";
}

async function handleUploadNoteAttachment(request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin Notes uploads are not allowed." }, 403);
  if (!env.TPI_MEDIA || typeof env.TPI_MEDIA.put !== "function") return json({ error: "Private Notes storage is not configured in this environment." }, 503);
  let objectKey = "";
  try {
    const formData = await request.formData();
    const noteId = clean(formData.get("noteId"));
    const file = formData.get("file");
    if (!noteId || !file || typeof file === "string") return json({ error: "Choose a file for an existing note." }, 400);
    if (!(await getOwnedNote(env, noteId, user.id))) return json({ error: "Note not found." }, 404);
    const contentType = clean(file.type || "application/octet-stream").toLowerCase();
    if (!NOTE_ALLOWED_TYPES.has(contentType)) return json({ error: "This file type is not supported in Notes." }, 415);
    const kind = noteAttachmentKind(contentType);
    const maxBytes = NOTE_ATTACHMENT_LIMITS[kind];
    if (!Number.isFinite(file.size) || file.size < 1 || file.size > maxBytes) return json({ error: `This ${kind} file exceeds the Notes limit.` }, 413);
    const id = crypto.randomUUID();
    objectKey = `studio-notes/${user.id}/${noteId}/${id}`;
    const originalName = clean(file.name || "attachment").split(/[\\/]/).pop().slice(0, 180) || "attachment";
    await env.TPI_MEDIA.put(objectKey, await file.arrayBuffer(), { httpMetadata: { contentType, cacheControl: "private, no-store" }, customMetadata: { ownerId: user.id, noteId, attachmentId: id, purpose: "studio-notes" } });
    const now = new Date().toISOString();
    await env.TPI_DB.prepare(`INSERT INTO studio_note_attachments (id, note_id, owner_id, object_key, original_name, content_type, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, noteId, user.id, objectKey, originalName, contentType, file.size, now).run();
    const row = await env.TPI_DB.prepare("SELECT id, note_id, original_name, content_type, size_bytes, created_at FROM studio_note_attachments WHERE id = ? AND owner_id = ?").bind(id, user.id).first();
    return json({ attachment: noteAttachmentPayload(row) }, 201, { "Cache-Control": "private, no-store" });
  } catch (error) {
    if (objectKey) { try { await env.TPI_MEDIA.delete(objectKey); } catch { /* best effort */ } }
    return noteSchemaFailure(error);
  }
}

async function handleGetNoteAttachment(path, env, user) {
  const id = path.replace(/^\/notes\/attachments\//, "");
  if (!id || !env.TPI_MEDIA || typeof env.TPI_MEDIA.get !== "function") return json({ error: "Attachment not found." }, 404, { "Cache-Control": "private, no-store" });
  try {
    const row = await env.TPI_DB.prepare("SELECT id, object_key, original_name, content_type FROM studio_note_attachments WHERE id = ? AND owner_id = ? AND deleted_at IS NULL LIMIT 1").bind(id, user.id).first();
    if (!row) return json({ error: "Attachment not found." }, 404, { "Cache-Control": "private, no-store" });
    const object = await env.TPI_MEDIA.get(row.object_key);
    if (!object) return json({ error: "Attachment not found." }, 404, { "Cache-Control": "private, no-store" });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("Content-Type", row.content_type);
    headers.set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(row.original_name)}`);
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'none'; frame-src 'none'");
    return new Response(object.body, { headers });
  } catch (error) { return noteSchemaFailure(error); }
}

async function handleDeleteNoteAttachment(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin Notes mutations are not allowed." }, 403);
  const id = path.replace(/^\/notes\/attachments\//, "");
  try {
    const row = await env.TPI_DB.prepare("SELECT object_key FROM studio_note_attachments WHERE id = ? AND owner_id = ? AND deleted_at IS NULL LIMIT 1").bind(id, user.id).first();
    if (!row) return json({ error: "Attachment not found." }, 404);
    await env.TPI_DB.prepare("UPDATE studio_note_attachments SET deleted_at = ? WHERE id = ? AND owner_id = ?").bind(new Date().toISOString(), id, user.id).run();
    // Keep the original available to historical recovery until retention
    // cleanup is introduced; hiding its metadata is the safe current action.
    return json({ ok: true }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) { return noteSchemaFailure(error); }
}

function broadcastConflictResponse(record) {
  return json({
    error: "This broadcast changed elsewhere. Refresh the server copy before retrying.",
    code: "conflict",
    broadcast: tpiBroadcastPayload({ broadcast: record.broadcast, video: record.video }, true)
  }, 409, { "Cache-Control": "no-store" });
}

async function findTpiBroadcast(env, identifier) {
  const broadcast = await getLiveBroadcast(env, identifier);
  if (!broadcast) return null;
  const video = await env.TPI_DB.prepare(tpiVideoSelectSql() + " WHERE tv.broadcast_id = ? OR tv.id = ? LIMIT 1")
    .bind(broadcast.id, broadcast.video_id || "").first();
  return { broadcast, video };
}

function cleanBroadcastId(value) {
  const id = clean(value);
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(id) ? id : "";
}

// StudioFlow workspaces may retain several normalized Nova presentation
// snapshots so the compositor can preview them without a second fetch. Keep
// the bound finite while allowing a realistic Studio to hold a working library
// of editable presentations alongside its existing scene configuration. Nova
// snapshots remain normalized and individually capped below; this workspace
// bound prevents unbounded payloads without making My Scenes fail after only a
// handful of presentations.
const STUDIO_WORKSPACE_MAX_STATE_BYTES = 256 * 1024;

function workspacePathId(path, suffix = "") {
  const prefix = "/studio/workspaces/";
  const raw = path.slice(prefix.length, suffix ? -suffix.length : undefined);
  return clean(decodeURIComponent(raw));
}

function normalizeNovaPresentation(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : null;
  if (!source) return null;
  const id = clean(source.id).slice(0, 160);
  const title = cleanVideoText(source.title || "Nova Presentation", 160);
  const width = Number(source.width);
  const height = Number(source.height);
  if (!id || !title || !Number.isFinite(width) || !Number.isFinite(height) || !Array.isArray(source.slides)) return null;
  const number = (candidate, fallback = 0) => Number.isFinite(Number(candidate)) ? Number(candidate) : fallback;
  const text = (candidate, max = 1000) => cleanVideoText(candidate, max);
  const slides = source.slides.slice(0, 100).map((slide) => {
    if (!slide || typeof slide !== "object" || Array.isArray(slide)) return null;
    const slideId = clean(slide.id).slice(0, 160);
    if (!slideId || !Array.isArray(slide.elements)) return null;
    const elements = slide.elements.slice(0, 250).map((element) => {
      if (!element || typeof element !== "object" || Array.isArray(element)) return null;
      const kind = clean(element.kind);
      if (!["text", "rect", "line", "image", "table", "chart"].includes(kind)) return null;
      const elementId = clean(element.id).slice(0, 160);
      if (!elementId || !["x", "y", "width", "height"].every((key) => Number.isFinite(Number(element[key])))) return null;
      const normalized = {
        id: elementId,
        kind,
        x: number(element.x),
        y: number(element.y),
        width: Math.max(0, number(element.width)),
        height: Math.max(0, number(element.height))
      };
      if (kind === "text") Object.assign(normalized, {
        text: text(element.text, 4000),
        fontSize: Math.max(1, number(element.fontSize, 16)),
        fill: text(element.fill, 80),
        fontFamily: text(element.fontFamily, 120),
        fontWeight: number(element.fontWeight, 400),
        fontStyle: ["normal", "italic"].includes(clean(element.fontStyle)) ? clean(element.fontStyle) : "normal",
        align: ["left", "center", "right"].includes(clean(element.align)) ? clean(element.align) : "left"
      });
      if (kind === "rect") Object.assign(normalized, {
        fill: text(element.fill, 80),
        shape: ["rect", "roundRect", "ellipse"].includes(clean(element.shape)) ? clean(element.shape) : "rect"
      });
      if (kind === "line") Object.assign(normalized, {
        stroke: text(element.stroke, 80),
        strokeWidth: Math.max(0, number(element.strokeWidth, 1))
      });
      if (kind === "image") Object.assign(normalized, {
        placeholder: text(element.placeholder, 300),
        src: clean(element.src).slice(0, 2000),
        alt: text(element.alt, 300)
      });
      if (kind === "table") Object.assign(normalized, {
        rows: Array.isArray(element.rows) ? element.rows.slice(0, 100).map((row) => Array.isArray(row) ? row.slice(0, 30).map((cell) => text(cell, 500)) : []) : [],
        headerFill: text(element.headerFill, 80),
        cellFill: text(element.cellFill, 80),
        stroke: text(element.stroke, 80)
      });
      if (kind === "chart") Object.assign(normalized, {
        title: text(element.title, 300),
        chartType: ["bar", "line", "pie"].includes(clean(element.chartType)) ? clean(element.chartType) : "bar",
        data: Array.isArray(element.data) ? element.data.slice(0, 100).map((point) => ({ label: text(point?.label, 160), value: number(point?.value) })) : [],
        accent: text(element.accent, 80)
      });
      return normalized;
    }).filter(Boolean);
    return {
      id: slideId,
      background: text(slide.background, 80),
      elements,
      speakerNotes: text(slide.speakerNotes, 4000)
    };
  }).filter(Boolean);
  return slides.length ? { id, title, width: Math.max(1, width), height: Math.max(1, height), slides } : null;
}

// Layout geometry is part of the saved Scene, not a media asset. Keep only
// bounded, known fields so workspace round trips cannot discard an edited
// composition or store arbitrary client data.
function normalizeStudioCustomLayout(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const id = clean(value.id).slice(0, 120);
  const name = cleanVideoText(value.name, 80);
  if (!id || !name || !Array.isArray(value.slots) || value.slots.length > 50) return null;
  const slots = value.slots.map((slot) => {
    if (!slot || typeof slot !== "object" || Array.isArray(slot)) return null;
    const slotId = clean(slot.id).slice(0, 120);
    const kind = clean(slot.kind);
    const label = cleanVideoText(slot.label, 120);
    const { x, y, width, height, zIndex } = slot;
    if (!slotId || !["camera", "guest-grid", "media"].includes(kind) || !label ||
        ![x, y, width, height, zIndex].every((number) => typeof number === "number" && Number.isFinite(number)) ||
        x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 100.000001 || y + height > 100.000001 ||
        zIndex < -1000 || zIndex > 1000) return null;
    return { id: slotId, kind, label, x, y, width, height, zIndex };
  });
  if (!slots.length || slots.some((slot) => !slot) || new Set(slots.map((slot) => slot.id)).size !== slots.length) return null;
  return { id, name, slots };
}

function normalizeStudioConfiguration(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const style = source.styleSettings && typeof source.styleSettings === "object" ? source.styleSettings : {};
  const widgets = source.widgetSettings && typeof source.widgetSettings === "object" ? source.widgetSettings : {};
  const general = source.generalSettings && typeof source.generalSettings === "object" ? source.generalSettings : {};
  const guest = source.guestPermissionSettings && typeof source.guestPermissionSettings === "object" ? source.guestPermissionSettings : {};
  const scenes = Array.isArray(source.studioScenes) ? source.studioScenes.slice(0, 50).map((scene, index) => {
    const normalized = {
      id: clean(scene && scene.id).slice(0, 100) || `scene-${index + 1}`,
      kind: clean(scene && scene.kind).slice(0, 40) || "scene",
      title: cleanVideoText(scene && scene.title || `Scene ${index + 1}`, 120),
      layout: cleanVideoText(scene && scene.layout || "Speaker view", 80)
    };
    const customLayout = normalizeStudioCustomLayout(scene && scene.customLayout);
    if (customLayout) normalized.customLayout = customLayout;
    return normalized;
  }) : [];
  const customLayouts = Array.isArray(source.customLayouts)
    ? source.customLayouts.slice(0, 50).map(normalizeStudioCustomLayout).filter(Boolean)
    : [];
  // TPI-STUDIOFLOW-135 / Nova Edit bridge: the Scenes panel allow-list must
  // match the kinds the released application writes. Every actionable row is
  // normalized here so account-backed saves round-trip exactly as local saves.
  const scenePanelItems = Array.isArray(source.scenePanelItems) ? source.scenePanelItems.slice(0, 100).reduce((items, item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return items;
    const id = clean(item.id).slice(0, 120);
    const kind = clean(item.kind).slice(0, 20);
    if (!id || items.some((candidate) => candidate.id === id) || !["intro", "timer", "scene", "music", "video-clip", "outro", "teleprompter-script", "nova-presentation"].includes(kind)) return items;
    const teleprompterScriptId = clean(item.teleprompterScriptId).slice(0, 160);
    if (kind === "teleprompter-script" && !teleprompterScriptId) return items;
    const novaPresentationId = clean(item.novaPresentationId).slice(0, 160);
    if (kind === "nova-presentation" && !novaPresentationId) return items;
    const novaPresentation = kind === "nova-presentation" ? normalizeNovaPresentation(item.novaPresentation) : null;
    const normalized = {
      id,
      kind,
      title: cleanVideoText(item.title || "Production item", 120),
      skipped: item.skipped === true,
      opening: item.opening === true,
      closing: item.closing === true
    };
    const sceneId = clean(item.sceneId).slice(0, 100);
    const slot = Number(item.slot);
    if (sceneId) normalized.sceneId = sceneId;
    if (Number.isInteger(slot) && slot >= 4 && slot < 50) normalized.slot = slot;
    if (kind === "teleprompter-script") normalized.teleprompterScriptId = teleprompterScriptId;
    if (kind === "nova-presentation") {
      normalized.novaPresentationId = novaPresentationId;
      if (novaPresentation) normalized.novaPresentation = novaPresentation;
    }
    items.push(normalized);
    return items;
  }, []) : [];
  const accentColor = clean(style.accentColor);
  const ticker = source.bannerScrollTicker && typeof source.bannerScrollTicker === "object" ? source.bannerScrollTicker : {};
  const normalizeAsset = (value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return {
      id: clean(value.id).slice(0, 120) || null,
      blobKey: clean(value.blobKey).slice(0, 180) || null,
      serverAssetId: clean(value.serverAssetId).slice(0, 120) || null,
      fileName: cleanVideoText(value.fileName || "", 180),
      kind: clean(value.kind).slice(0, 40) || null,
      mediaType: clean(value.mediaType).slice(0, 40) || null,
      size: Number.isFinite(Number(value.size)) && Number(value.size) >= 0 ? Math.min(Number(value.size), 250 * 1024 * 1024) : null,
      title: cleanVideoText(value.title || "", 160),
      titleCustomized: value.titleCustomized === true,
      color: /^#[0-9a-f]{6}$/i.test(clean(value.color)) ? clean(value.color).toLowerCase() : null,
      uploadedAt: clean(value.uploadedAt).slice(0, 80) || null
    };
  };
  const normalizeAssetList = (value, limit = 50) => Array.isArray(value) ? value.slice(0, limit).map((item) => {
    const normalized = normalizeAsset(item);
    if (!normalized) return null;
    const slot = Number(item.slot);
    if (Number.isInteger(slot) && slot >= 0 && slot < 50) normalized.slot = slot;
    return normalized;
  }).filter(Boolean) : [];
  const videoClips = source.videoClips && typeof source.videoClips === "object" ? source.videoClips : {};
  const videoClipSlots = normalizeAssetList(source.videoClipSlots, 50);
  const programOrientation = ["landscape", "portrait", "square"].includes(clean(source.programOrientation))
    ? clean(source.programOrientation)
    : "landscape";
  const videoTimerTheme = ["classic", "stargate", "alien", "haunted", "spirit", "evp", "itc", "vortex", "ghost"].includes(clean(source.videoTimerTheme))
    ? clean(source.videoTimerTheme)
    : "classic";
  const videoTimerDuration = [10, 20, 30, 60].includes(Number(source.videoTimerDuration))
    ? Number(source.videoTimerDuration)
    : 20;
  const backgroundMusic = normalizeAsset(source.backgroundMusic);
  // TPI-STUDIOFLOW-031: the multi-slot Background Music board, its loop
  // preference, and the scene music assignments (including Sol's After Intro
  // handoff) are part of the per-Studio configuration and must round-trip
  // through the workspace save like the sound slots already do.
  const backgroundMusicSlots = normalizeAssetList(source.backgroundMusicSlots, 50);
  const rawSceneMusic = source.sceneMusicAssignments && typeof source.sceneMusicAssignments === "object" && !Array.isArray(source.sceneMusicAssignments) ? source.sceneMusicAssignments : {};
  const sceneMusicAssignments = {};
  Object.keys(rawSceneMusic).slice(0, 50).forEach((key) => {
    const assignment = rawSceneMusic[key];
    const sceneKey = clean(key).slice(0, 100);
    const blobKey = assignment && typeof assignment === "object" && !Array.isArray(assignment) ? clean(assignment.blobKey).slice(0, 180) : "";
    if (!sceneKey || !blobKey) return;
    sceneMusicAssignments[sceneKey] = {
      blobKey,
      assetId: clean(assignment.assetId).slice(0, 120) || null,
      title: cleanVideoText(assignment.title || "", 160),
      assignedAt: clean(assignment.assignedAt).slice(0, 80) || null
    };
  });
  const customSounds = normalizeAssetList(source.customSounds, 50);
  return {
    selectedBackground: clean(source.selectedBackground).slice(0, 100) || "default",
    activeSceneId: clean(source.activeSceneId).slice(0, 100) || null,
    showLogo: source.showLogo !== false,
    logoPlacement: ["top-left", "top-right", "bottom-left", "bottom-right"].includes(clean(source.logoPlacement)) ? clean(source.logoPlacement) : "top-right",
    styleSettings: {
      accentColor: /^#[0-9a-f]{6}$/i.test(accentColor) ? accentColor : "#1266e3",
      brandPreset: clean(style.brandPreset).slice(0, 40) || "studioflow",
      cameraFallbackStyle: clean(style.cameraFallbackStyle).slice(0, 40) || "standard",
      fontFamily: clean(style.fontFamily).slice(0, 80) || "theme",
      nameplateStyle: clean(style.nameplateStyle).slice(0, 40) || "rounded",
      roundedCorners: style.roundedCorners !== false,
      showDisplayNames: style.showDisplayNames !== false,
      showHeadlines: style.showHeadlines !== false,
      textSize: clean(style.textSize).slice(0, 30) || "default",
      theme: clean(style.theme).slice(0, 30) || "bubble"
    },
    widgetSettings: {
      showClock: widgets.showClock === true,
      showElapsed: widgets.showElapsed === true,
      showCountdown: widgets.showCountdown === true,
      placement: clean(widgets.placement).slice(0, 30) || "bottom-right"
    },
    generalSettings: {
      resolution: ["720p", "1080p", "2160p"].includes(clean(general.resolution)) ? clean(general.resolution) : "1080p",
      orientation: ["landscape", "portrait", "square"].includes(clean(general.orientation)) ? clean(general.orientation) : "landscape"
    },
    guestPermissionSettings: {
      canStreamToOwnDestination: guest.canStreamToOwnDestination === true,
      canSeeViewerComments: guest.canSeeViewerComments !== false,
      playEntrySound: guest.playEntrySound !== false,
      mustAuthenticate: guest.mustAuthenticate === true,
      canControlSlides: guest.canControlSlides === true
    },
    customBackground: normalizeAsset(source.customBackground),
    customLogo: normalizeAsset(source.customLogo),
    overlayAssets: normalizeAssetList(source.overlayAssets, 50),
    activeOverlayId: clean(source.activeOverlayId).slice(0, 120) || null,
    videoClips: {
      intro: normalizeAsset(videoClips.intro),
      outro: normalizeAsset(videoClips.outro)
    },
    // TPI-STUDIOFLOW-033: preserve the Video Clips board and the legacy
    // configuration copy of the program orientation during server round trips.
    // The settings.programOrientation field remains authoritative for the
    // workspace state contract; this configuration copy is retained because
    // the client serializes it with the rest of its per-studio configuration.
    videoClipSlots,
    programOrientation,
    videoTimerTheme,
    videoTimerDuration,
    backgroundMusic,
    backgroundMusicSlots,
    backgroundMusicLoop: source.backgroundMusicLoop !== false,
    backgroundMusicVolume: Number.isFinite(Number(source.backgroundMusicVolume)) ? Math.max(0, Math.min(1, Number(source.backgroundMusicVolume))) : 0.42,
    customSounds,
    customSound: normalizeAsset(source.customSound),
    soundVolume: Number.isFinite(Number(source.soundVolume)) ? Math.max(0, Math.min(1, Number(source.soundVolume))) : 0.72,
    studioScenes: scenes,
    customLayouts,
    scenePanelItems,
    sceneMusicAssignments,
    bannerScrollTicker: {
      enabled: ticker.enabled === true,
      text: cleanVideoText(ticker.text || "", 300),
      position: clean(ticker.position).slice(0, 30) || "bottom"
    }
  };
}

function normalizeStudioWorkspaceState(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const rawBroadcast = source.broadcast && typeof source.broadcast === "object" ? source.broadcast : {};
  const rawSettings = source.settings && typeof source.settings === "object" ? source.settings : {};
  const rawRecording = source.recording && typeof source.recording === "object" ? source.recording : {};
  const scheduled = parseBroadcastSchedule(rawBroadcast.scheduledAt);
  const broadcast = {
    id: cleanBroadcastId(rawBroadcast.id),
    title: cleanVideoText(rawBroadcast.title || "", 180),
    description: cleanVideoText(rawBroadcast.description || "", 1000),
    scheduledAt: scheduled.error ? null : scheduled.value,
    visibility: normalizeBroadcastVisibility(clean(rawBroadcast.visibility), "private"),
    status: ["draft", "ready", "upcoming", "live", "recording", "stopping", "finalizing", "recovery", "ended", "cancelled"].includes(clean(rawBroadcast.status)) ? clean(rawBroadcast.status) : "draft",
    tpiSync: rawBroadcast.tpiSync && typeof rawBroadcast.tpiSync === "object" ? {
      broadcastId: cleanBroadcastId(rawBroadcast.tpiSync.broadcastId),
      revision: Number.isInteger(Number(rawBroadcast.tpiSync.revision)) && Number(rawBroadcast.tpiSync.revision) > 0 ? Number(rawBroadcast.tpiSync.revision) : null,
      visibility: normalizeBroadcastVisibility(clean(rawBroadcast.tpiSync.visibility), "private"),
      syncState: clean(rawBroadcast.tpiSync.syncState).slice(0, 40),
      lastSyncedAt: clean(rawBroadcast.tpiSync.lastSyncedAt).slice(0, 80) || null
    } : null
  };
  const settings = {
    programOrientation: ["landscape", "portrait", "square"].includes(clean(rawSettings.programOrientation)) ? clean(rawSettings.programOrientation) : "landscape",
    recordingDestination: ["browser", "folder"].includes(clean(rawSettings.recordingDestination)) ? clean(rawSettings.recordingDestination) : "browser",
    keepLocalBackup: rawSettings.keepLocalBackup !== false,
    saveAutomatically: rawSettings.saveAutomatically === true,
    recordBackstageAutomatically: rawSettings.recordBackstageAutomatically === true,
    resumeBackstageAfterShow: rawSettings.resumeBackstageAfterShow === true
  };
  const recording = {
    localLibraryCount: Number.isInteger(Number(rawRecording.localLibraryCount)) && Number(rawRecording.localLibraryCount) >= 0 ? Math.min(Number(rawRecording.localLibraryCount), 100000) : 0,
    incompleteSessionCount: Number.isInteger(Number(rawRecording.incompleteSessionCount)) && Number(rawRecording.incompleteSessionCount) >= 0 ? Math.min(Number(rawRecording.incompleteSessionCount), 10000) : 0,
    storageMode: ["browser", "folder"].includes(clean(rawRecording.storageMode)) ? clean(rawRecording.storageMode) : "browser"
  };
  const normalized = { broadcast, settings, recording, configuration: normalizeStudioConfiguration(source.configuration) };
  const serialized = JSON.stringify(normalized);
  const bytes = typeof TextEncoder === "function" ? new TextEncoder().encode(serialized).length : serialized.length;
  if (bytes > STUDIO_WORKSPACE_MAX_STATE_BYTES) return { error: "Workspace state is too large to save." };
  return { value: normalized, serialized };
}

function studioWorkspaceStateWithMediaUrls(state, workspaceId) {
  const next = JSON.parse(JSON.stringify(state && typeof state === "object" ? state : {}));
  const configuration = next.configuration && typeof next.configuration === "object" ? next.configuration : {};
  const mediaUrl = (asset) => {
    if (!asset || typeof asset !== "object" || Array.isArray(asset) || !clean(asset.serverAssetId)) return asset;
    return {
      ...asset,
      serverUrl: `/api/studio/workspaces/${encodeURIComponent(workspaceId)}/media/${encodeURIComponent(clean(asset.serverAssetId))}`
    };
  };
  configuration.customBackground = mediaUrl(configuration.customBackground);
  configuration.customLogo = mediaUrl(configuration.customLogo);
  configuration.overlayAssets = Array.isArray(configuration.overlayAssets) ? configuration.overlayAssets.map(mediaUrl) : configuration.overlayAssets;
  configuration.videoClips = configuration.videoClips && typeof configuration.videoClips === "object"
    ? { ...configuration.videoClips, intro: mediaUrl(configuration.videoClips.intro), outro: mediaUrl(configuration.videoClips.outro) }
    : configuration.videoClips;
  configuration.videoClipSlots = Array.isArray(configuration.videoClipSlots) ? configuration.videoClipSlots.map(mediaUrl) : configuration.videoClipSlots;
  configuration.backgroundMusic = mediaUrl(configuration.backgroundMusic);
  configuration.backgroundMusicSlots = Array.isArray(configuration.backgroundMusicSlots) ? configuration.backgroundMusicSlots.map(mediaUrl) : configuration.backgroundMusicSlots;
  configuration.customSound = mediaUrl(configuration.customSound);
  configuration.customSounds = Array.isArray(configuration.customSounds) ? configuration.customSounds.map(mediaUrl) : configuration.customSounds;
  next.configuration = configuration;
  return next;
}

function studioWorkspaceStorageFailure(error) {
  const detail = String(error?.message || error || "").toLowerCase();
  const schemaUnavailable = /no such table|no such column|unknown table|schema.*not.*available|table.*does not exist/.test(detail);
  return json({
    error: schemaUnavailable
      ? "Saved workspace storage is not available in this environment yet. Export the workspace configuration to keep a local copy."
      : "Saved workspace storage is temporarily unavailable. Export the workspace configuration to keep a local copy and try again later.",
    code: schemaUnavailable ? "workspace_schema_unsupported" : "workspace_backend_unavailable"
  }, 503, { "Cache-Control": "no-store" });
}

const STUDIO_MEDIA_MAX_BYTES = Object.freeze({ image: 32 * 1024 * 1024, video: 200 * 1024 * 1024, audio: 10 * 1024 * 1024 });

function studioMediaPath(path, includeAsset = false) {
  const match = path.match(includeAsset
    ? /^\/studio\/workspaces\/([^/]+)\/media\/([^/]+)$/
    : /^\/studio\/workspaces\/([^/]+)\/media$/);
  if (!match) return { workspaceId: "", assetId: "" };
  return {
    workspaceId: snapshotSegment(match[1]),
    assetId: includeAsset ? snapshotSegment(match[2]) : ""
  };
}

function studioMediaKind(contentType) {
  if (contentType.startsWith("image/")) return "image";
  if (contentType.startsWith("video/")) return "video";
  if (contentType.startsWith("audio/")) return "audio";
  return "";
}

function studioMediaPayload(row, workspaceId) {
  return {
    id: row.id,
    workspaceId: workspaceId || row.workspace_id,
    fileName: row.original_name,
    contentType: row.content_type,
    mediaKind: row.media_kind,
    size: Number(row.size_bytes || 0),
    uploadedAt: row.created_at,
    serverAssetId: row.id,
    serverUrl: `/api/studio/workspaces/${encodeURIComponent(workspaceId || row.workspace_id)}/media/${encodeURIComponent(row.id)}`
  };
}

function studioMediaStorageFailure(error) {
  const detail = String(error?.message || error || "").toLowerCase();
  const schemaUnavailable = /no such table|no such column|unknown table|schema.*not.*available|table.*does not exist/.test(detail);
  return json({
    error: schemaUnavailable
      ? "Studio media storage is not available in this environment yet. Apply the additive StudioFlow media schema before uploading custom media."
      : "Studio media storage is temporarily unavailable. Keep the browser-local copy and try again later.",
    code: schemaUnavailable ? "studio_media_schema_unsupported" : "studio_media_backend_unavailable"
  }, 503, { "Cache-Control": "no-store" });
}

async function handleListStudioMedia(path, env, user) {
  const { workspaceId } = studioMediaPath(path);
  if (!workspaceId) return json({ error: "Invalid Studio media path." }, 400);
  try {
    const workspace = await getOwnedStudioWorkspace(env, workspaceId, user.id);
    if (!workspace || workspace.deleted_at) return json({ error: "Workspace not found.", code: "workspace_not_found" }, 404, { "Cache-Control": "no-store" });
    const { results } = await env.TPI_DB.prepare(`
      SELECT id, workspace_id, original_name, content_type, media_kind, size_bytes, created_at
      FROM studio_media_assets
      WHERE workspace_id = ? AND owner_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT 200
    `).bind(workspaceId, user.id).all();
    return json({ assets: (results || []).map(row => studioMediaPayload(row, workspaceId)), available: true }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioMediaStorageFailure(error);
  }
}

async function handleUploadStudioMedia(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin Studio media mutations are not allowed." }, 403);
  const { workspaceId } = studioMediaPath(path);
  if (!workspaceId) return json({ error: "Invalid Studio media path." }, 400);
  if (!env.TPI_MEDIA || typeof env.TPI_MEDIA.put !== "function") return json({ error: "Persistent Studio media storage is not configured in this environment.", code: "studio_media_unavailable" }, 503, { "Cache-Control": "no-store" });
  let objectKey = "";
  try {
    const workspace = await getOwnedStudioWorkspace(env, workspaceId, user.id);
    if (!workspace || workspace.deleted_at) return json({ error: "Workspace not found.", code: "workspace_not_found" }, 404, { "Cache-Control": "no-store" });
    const upload = await readUploadFile(request);
    if (!upload) return json({ error: "Choose an image, video, or audio file to upload." }, 400);
    const contentType = clean(upload.type).toLowerCase();
    const mediaKind = studioMediaKind(contentType);
    if (!mediaKind) return json({ error: "Studio media must be an image, video, or audio file." }, 400);
    const maxBytes = STUDIO_MEDIA_MAX_BYTES[mediaKind];
    if (!Number.isFinite(upload.size) || upload.size < 1 || upload.size > maxBytes) {
      return json({ error: `This ${mediaKind} file exceeds the StudioFlow limit.` }, 413);
    }
    const assetId = crypto.randomUUID();
    objectKey = `studio-media/${user.id}/${workspaceId}/${assetId}`;
    const originalName = clean(upload.name || "studio-media").slice(0, 180) || "studio-media";
    await env.TPI_MEDIA.put(objectKey, upload.body, {
      httpMetadata: { contentType, cacheControl: "private, no-store" },
      customMetadata: { ownerId: user.id, workspaceId, assetId, purpose: "studio-custom-media", originalName, mediaKind }
    });
    const now = new Date().toISOString();
    try {
      await env.TPI_DB.prepare(`
        INSERT INTO studio_media_assets
          (id, workspace_id, owner_id, object_key, original_name, content_type, media_kind, size_bytes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(assetId, workspaceId, user.id, objectKey, originalName, contentType, mediaKind, upload.size, now, now).run();
    } catch (error) {
      try { await env.TPI_MEDIA.delete(objectKey); } catch (cleanupError) { /* best effort; never hide the DB failure */ }
      objectKey = "";
      throw error;
    }
    const row = await env.TPI_DB.prepare(`
      SELECT id, workspace_id, original_name, content_type, media_kind, size_bytes, created_at
      FROM studio_media_assets WHERE id = ? AND workspace_id = ? AND owner_id = ? LIMIT 1
    `).bind(assetId, workspaceId, user.id).first();
    return json({ ok: true, asset: studioMediaPayload(row, workspaceId) }, 201, { "Cache-Control": "private, no-store" });
  } catch (error) {
    if (objectKey) {
      try { await env.TPI_MEDIA.delete(objectKey); } catch (cleanupError) { /* best effort */ }
    }
    return studioMediaStorageFailure(error);
  }
}

async function handleGetStudioMedia(path, env, user) {
  const { workspaceId, assetId } = studioMediaPath(path, true);
  if (!workspaceId || !assetId) return json({ error: "Invalid Studio media path." }, 400);
  if (!env.TPI_MEDIA || typeof env.TPI_MEDIA.get !== "function") return json({ error: "Persistent Studio media storage is not configured in this environment.", code: "studio_media_unavailable" }, 503, { "Cache-Control": "no-store" });
  try {
    const workspace = await getOwnedStudioWorkspace(env, workspaceId, user.id);
    if (!workspace) return json({ error: "Media file not found." }, 404, { "Cache-Control": "private, no-store" });
    const row = await env.TPI_DB.prepare(`
      SELECT id, workspace_id, object_key, original_name, content_type, media_kind, size_bytes, created_at
      FROM studio_media_assets
      WHERE id = ? AND workspace_id = ? AND owner_id = ?
      LIMIT 1
    `).bind(assetId, workspaceId, user.id).first();
    if (!row) return json({ error: "Media file not found." }, 404, { "Cache-Control": "private, no-store" });
    // TPI-STUDIOFLOW-089 preservation model: media retained by "Delete Studio
    // only" (and shared media retained by "Delete Studio and its contents")
    // keeps its asset row after the Studio is deleted, and that row — id +
    // workspace_id + owner_id — is the ownership proof. The owner's saved URL
    // keeps working for preserved media; a deleted Studio still never lists or
    // recreates anything above.
    const object = await env.TPI_MEDIA.get(row.object_key);
    if (!object) return json({ error: "Media file not found." }, 404, { "Cache-Control": "private, no-store" });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("Content-Type", row.content_type);
    headers.set("Cache-Control", "private, no-store");
    headers.set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(row.original_name)}`);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'none'");
    return new Response(object.body, { headers });
  } catch (error) {
    return studioMediaStorageFailure(error);
  }
}

function studioWorkspacePayload(row) {
  if (!row) return null;
  const state = studioWorkspaceStateWithMediaUrls(safeJsonParse(row.state_json) || {}, row.id);
  return {
    id: row.id,
    channelId: row.channel_id || null,
    roomId: row.room_id || null,
    localBroadcastId: row.local_broadcast_id,
    title: row.title,
    description: row.description || "",
    workspaceType: row.workspace_type,
    status: row.status,
    studioNumber: Number(row.studio_number || 0) || null,
    deletedAt: row.deleted_at || null,
    state,
    version: Number(row.version || 1),
    lastOpenedAt: row.last_opened_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function getOwnedStudioWorkspace(env, id, userId) {
  return env.TPI_DB.prepare(`
    SELECT id, owner_id, channel_id, room_id, local_broadcast_id, title, description,
           workspace_type, status, studio_number, deleted_at, state_json, version, last_opened_at, created_at, updated_at
    FROM studio_workspaces
    WHERE id = ? AND owner_id = ?
    LIMIT 1
  `).bind(id, userId).first();
}

async function handleListStudioWorkspaces(request, env, user) {
  try {
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "1" || url.searchParams.get("includeArchived") === "true";
    const includeDeleted = url.searchParams.get("includeDeleted") === "1" || url.searchParams.get("includeDeleted") === "true";
    const statusFilter = includeDeleted ? "AND deleted_at IS NOT NULL AND title != ''" : includeArchived ? "AND deleted_at IS NULL AND status = 'archived'" : "AND deleted_at IS NULL AND status = 'active'";
    const { results } = await env.TPI_DB.prepare(`
    SELECT id, owner_id, channel_id, room_id, local_broadcast_id, title, description,
           workspace_type, status, studio_number, deleted_at, state_json, version, last_opened_at, created_at, updated_at
    FROM studio_workspaces
    WHERE owner_id = ? ${statusFilter}
    ORDER BY updated_at DESC
    LIMIT 50
    `).bind(user.id).all();
    return json({ workspaces: (results || []).map(studioWorkspacePayload) }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioWorkspaceStorageFailure(error);
  }
}

const STUDIO_RECOVERY_SNAPSHOT_LIMIT = 20;
const STUDIO_RECOVERY_SNAPSHOT_PREFIX = "studioflow-project-snapshots";

function snapshotSegment(value) {
  const segment = clean(decodeURIComponent(String(value || "")));
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(segment) ? segment : "";
}

function studioSnapshotPath(path, includeSnapshot = false) {
  const match = path.match(includeSnapshot
    ? /^\/studio\/workspaces\/([^/]+)\/snapshots\/([^/]+)$/
    : /^\/studio\/workspaces\/([^/]+)\/snapshots$/);
  if (!match) return { workspaceId: "", snapshotId: "" };
  return { workspaceId: snapshotSegment(match[1]), snapshotId: includeSnapshot ? snapshotSegment(match[2]) : "" };
}

function studioSnapshotKey(userId, workspaceId, snapshotId) {
  return `${STUDIO_RECOVERY_SNAPSHOT_PREFIX}/${snapshotSegment(userId)}/${snapshotSegment(workspaceId)}/${snapshotSegment(snapshotId)}.json`;
}

function studioSnapshotPayload(object, snapshotId) {
  const metadata = object?.customMetadata || {};
  return {
    snapshotId,
    title: cleanVideoText(metadata.title || "Untitled Studio", 180),
    version: Number(metadata.version || 0) || null,
    createdAt: metadata.createdAt || object?.uploaded?.toISOString?.() || null,
    size: Number(object?.size || 0) || null
  };
}

async function handleListStudioWorkspaceSnapshots(path, env, user) {
  const { workspaceId } = studioSnapshotPath(path);
  if (!workspaceId) return json({ error: "Invalid workspace snapshot path." }, 400);
  const workspace = await getOwnedStudioWorkspace(env, workspaceId, user.id);
  if (!workspace) return json({ error: "Workspace not found.", code: "workspace_not_found" }, 404, { "Cache-Control": "no-store" });
  if (!env.TPI_MEDIA || typeof env.TPI_MEDIA.list !== "function") {
    return json({ snapshots: [], available: false, error: "Recovery snapshots are unavailable in this environment." }, 200, { "Cache-Control": "private, no-store" });
  }
  try {
    const listed = await env.TPI_MEDIA.list({ prefix: `${STUDIO_RECOVERY_SNAPSHOT_PREFIX}/${snapshotSegment(user.id)}/${workspaceId}/`, limit: STUDIO_RECOVERY_SNAPSHOT_LIMIT });
    const snapshots = (listed.objects || []).map(object => {
      const name = String(object.key || "").split("/").pop() || "";
      return studioSnapshotPayload(object, name.endsWith(".json") ? name.slice(0, -5) : name);
    }).filter(snapshot => snapshot.snapshotId).sort((left, right) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")));
    return json({ snapshots, available: true }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return json({ snapshots: [], available: false, error: "Recovery snapshots could not be listed." }, 200, { "Cache-Control": "private, no-store" });
  }
}

async function handleCreateStudioWorkspaceSnapshot(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin workspace mutations are not allowed." }, 403);
  const { workspaceId } = studioSnapshotPath(path);
  if (!workspaceId) return json({ error: "Invalid workspace snapshot path." }, 400);
  if (!env.TPI_MEDIA || typeof env.TPI_MEDIA.put !== "function") {
    return json({ error: "Recovery snapshots are unavailable in this environment.", code: "workspace_snapshot_unavailable" }, 503, { "Cache-Control": "no-store" });
  }
  try {
    const workspace = await getOwnedStudioWorkspace(env, workspaceId, user.id);
    if (!workspace || workspace.deleted_at) return json({ error: "Workspace not found.", code: "workspace_not_found" }, 404, { "Cache-Control": "no-store" });
    const data = await readJson(request);
    const expectedVersion = data.expectedVersion === undefined || data.expectedVersion === null || data.expectedVersion === "" ? null : Number(data.expectedVersion);
    if (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) return json({ error: "expectedVersion must be a positive integer.", code: "workspace_invalid" }, 400);
    if (expectedVersion !== null && expectedVersion !== Number(workspace.version)) {
      return json({ error: "This workspace changed elsewhere. Refresh before creating a recovery snapshot.", code: "workspace_conflict", workspace: studioWorkspacePayload(workspace) }, 409, { "Cache-Control": "no-store" });
    }
    const createdAt = new Date().toISOString();
    const snapshotId = `${Date.now()}-${crypto.randomUUID()}`;
    const snapshot = {
      applicationId: "tpi-studioflow",
      snapshotFormatVersion: 1,
      snapshotId,
      createdAt,
      workspace: studioWorkspacePayload(workspace)
    };
    const body = JSON.stringify(snapshot);
    if (body.length > 128 * 1024) return json({ error: "Recovery snapshot is too large.", code: "workspace_too_large" }, 413);
    const key = studioSnapshotKey(user.id, workspaceId, snapshotId);
    // Every recovery snapshot is stamped with the server-resolved owner. The
    // media route authorizes these objects from this record alone; the object
    // key is a locator and is never treated as an ownership signal. Objects
    // written before this stamp carry no ownerId and keep their previous
    // behavior until an approved legacy policy exists.
    await env.TPI_MEDIA.put(key, body, {
      httpMetadata: { contentType: "application/json", cacheControl: "no-store" },
      customMetadata: { title: workspace.title, version: String(workspace.version), createdAt, ownerId: user.id, workspaceId }
    });
    const listed = await env.TPI_MEDIA.list({ prefix: `${STUDIO_RECOVERY_SNAPSHOT_PREFIX}/${snapshotSegment(user.id)}/${workspaceId}/`, limit: 1000 });
    const objects = (listed.objects || []).sort((left, right) => String(right.uploaded || "").localeCompare(String(left.uploaded || "")));
    await Promise.all(objects.slice(STUDIO_RECOVERY_SNAPSHOT_LIMIT).map(object => env.TPI_MEDIA.delete(object.key)));
    return json({ ok: true, snapshot: { snapshotId, title: workspace.title, version: Number(workspace.version), createdAt } }, 201, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioWorkspaceStorageFailure(error);
  }
}

async function handleGetStudioWorkspaceSnapshot(path, env, user) {
  const { workspaceId, snapshotId } = studioSnapshotPath(path, true);
  if (!workspaceId || !snapshotId) return json({ error: "Invalid workspace snapshot path." }, 400);
  const workspace = await getOwnedStudioWorkspace(env, workspaceId, user.id);
  if (!workspace) return json({ error: "Workspace not found.", code: "workspace_not_found" }, 404, { "Cache-Control": "no-store" });
  if (!env.TPI_MEDIA || typeof env.TPI_MEDIA.get !== "function") return json({ error: "Recovery snapshots are unavailable in this environment.", code: "workspace_snapshot_unavailable" }, 503, { "Cache-Control": "no-store" });
  try {
    const object = await env.TPI_MEDIA.get(studioSnapshotKey(user.id, workspaceId, snapshotId));
    if (!object) return json({ error: "Recovery snapshot not found.", code: "snapshot_not_found" }, 404, { "Cache-Control": "no-store" });
    const snapshot = await object.json();
    if (!snapshot || snapshot.applicationId !== "tpi-studioflow" || snapshot.snapshotFormatVersion !== 1 || snapshot.snapshotId !== snapshotId || snapshot.workspace?.id !== workspaceId) {
      return json({ error: "Recovery snapshot is invalid.", code: "snapshot_invalid" }, 422, { "Cache-Control": "no-store" });
    }
    return json({ snapshot }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return json({ error: "Recovery snapshot could not be read.", code: "snapshot_invalid" }, 422, { "Cache-Control": "no-store" });
  }
}

async function handleCreateStudioWorkspace(request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin workspace mutations are not allowed." }, 403);
  try {
  const data = await readJson(request);
  const localBroadcastId = cleanBroadcastId(data.localBroadcastId || data.broadcast?.id) || `local-${crypto.randomUUID()}`;
  const title = cleanVideoText(data.title || data.broadcast?.title || "", 180);
  if (!title) return json({ error: "Workspace title is required.", code: "workspace_invalid" }, 400);
  const description = cleanVideoText(data.description || data.broadcast?.description || "", 1000);
  const state = normalizeStudioWorkspaceState(data.state || {});
  if (state.error) return json({ error: state.error, code: "workspace_too_large" }, 413);
  const existing = await env.TPI_DB.prepare("SELECT id FROM studio_workspaces WHERE owner_id = ? AND local_broadcast_id = ? LIMIT 1")
    .bind(user.id, localBroadcastId).first();
  if (existing) {
    const current = await getOwnedStudioWorkspace(env, existing.id, user.id);
    // TPI-STUDIOFLOW-088: a stale browser must never recreate a permanently
    // deleted Studio through the create-by-host path (empty purge marker).
    if (current && !clean(current.title)) return json({ error: "This Studio was permanently deleted and cannot be recreated.", code: "workspace_purged" }, 409, { "Cache-Control": "no-store" });
    return json({ error: "A workspace already exists for this broadcast.", code: "workspace_exists", workspace: studioWorkspacePayload(current) }, 409, { "Cache-Control": "no-store" });
  }
  const channel = await env.TPI_DB.prepare("SELECT id FROM tpi_video_channels WHERE owner_id = ? LIMIT 1").bind(user.id).first();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const studioNumber = await allocateStudioNumber(env, user.id);
  await env.TPI_DB.prepare(`
    INSERT INTO studio_workspaces
      (id, owner_id, channel_id, local_broadcast_id, title, description, workspace_type, status, studio_number, deleted_at, state_json, version, last_opened_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'broadcast', 'active', ?, NULL, ?, 1, ?, ?, ?)
  `).bind(id, user.id, channel?.id || null, localBroadcastId, title, description, studioNumber, state.serialized, now, now, now).run();
  const workspace = await getOwnedStudioWorkspace(env, id, user.id);
  return json({ ok: true, workspace: studioWorkspacePayload(workspace) }, 201, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioWorkspaceStorageFailure(error);
  }
}

const STUDIO_ACTIVE_PRODUCTION_STATUSES = new Set(["recording", "live", "stopping", "finalizing", "recovery"]);
const STUDIO_PRODUCTION_CONFLICT_MESSAGE = "Another studio is currently in production.\n\nFinish your active session before starting a production in this studio.";

function studioProductionGuard(row, deleteOnly = false) {
  const state = safeJsonParse(row?.state_json) || {};
  const broadcast = state.broadcast && typeof state.broadcast === "object" ? state.broadcast : {};
  const status = clean(broadcast.status).toLowerCase();
  if (STUDIO_ACTIVE_PRODUCTION_STATUSES.has(status)) {
    return { code: "studio_production_active", error: "Studio changes are unavailable while a recording or livestream is active. Finish the production before switching Studios." };
  }
  if (deleteOnly && broadcast.scheduledAt && Number.isFinite(Date.parse(broadcast.scheduledAt)) && Date.parse(broadcast.scheduledAt) > Date.now() && ["draft", "ready", "upcoming"].includes(status)) {
    return { code: "studio_scheduled_production", error: "This Studio has a scheduled production. Reassign or cancel it before deleting the Studio." };
  }
  return null;
}

function studioProductionConflict(active) {
  const title = clean(active?.studio_title || active?.workspace_title);
  return {
    code: "studio_production_conflict",
    error: title ? `${STUDIO_PRODUCTION_CONFLICT_MESSAGE}\n\nActive Studio: ${title}` : STUDIO_PRODUCTION_CONFLICT_MESSAGE,
    activeStudioId: active?.studio_workspace_id || null,
    activeStudioTitle: title || null,
    sessionId: active?.session_id || null
  };
}

// The browser bridge heartbeats every 5 seconds while it holds a production
// session. A session whose heartbeat stopped (closed tab, sleeping laptop,
// wedged request) must not block Studio switching, recording starts, or
// Studio deletion forever: after 30 seconds without a heartbeat it is treated
// as abandoned and free to take over.
const STUDIO_PRODUCTION_HEARTBEAT_STALE_SECONDS = 30;

async function getCreatorProductionSessionRow(env, creatorId) {
  return env.TPI_DB.prepare(`
    SELECT s.*, w.title AS studio_title, w.studio_number
    FROM studio_production_sessions s
    LEFT JOIN studio_workspaces w ON w.id = s.studio_workspace_id
    WHERE s.creator_id = ? AND s.status = 'active'
    LIMIT 1
  `).bind(creatorId).first();
}

async function getCreatorProductionSession(env, creatorId) {
  return env.TPI_DB.prepare(`
    SELECT s.*, w.title AS studio_title, w.studio_number
    FROM studio_production_sessions s
    LEFT JOIN studio_workspaces w ON w.id = s.studio_workspace_id
    WHERE s.creator_id = ? AND s.status = 'active'
      AND julianday(s.last_heartbeat_at) >= julianday('now', '-${STUDIO_PRODUCTION_HEARTBEAT_STALE_SECONDS} seconds')
    LIMIT 1
  `).bind(creatorId).first();
}

async function getProductionWorkspace(env, creatorId, workspaceId, localBroadcastId) {
  const id = clean(workspaceId);
  const localId = cleanBroadcastId(localBroadcastId);
  if (id) {
    return env.TPI_DB.prepare(`
      SELECT * FROM studio_workspaces
      WHERE id = ? AND owner_id = ? AND deleted_at IS NULL
      LIMIT 1
    `).bind(id, creatorId).first();
  }
  if (localId) {
    return env.TPI_DB.prepare(`
      SELECT * FROM studio_workspaces
      WHERE local_broadcast_id = ? AND owner_id = ? AND deleted_at IS NULL
      LIMIT 1
    `).bind(localId, creatorId).first();
  }
  return null;
}

async function reserveCreatorProduction(env, { creatorId, studioWorkspaceId, sessionId, mode = "live", metadata = {} }) {
  const creator = clean(creatorId);
  const workspace = clean(studioWorkspaceId);
  const session = clean(sessionId);
  if (!creator || !workspace || !session || !["recording", "live", "combined"].includes(mode)) {
    throw new Error("Production lock requires a creator, Studio, session, and valid mode.");
  }
  const existing = await getCreatorProductionSession(env, creator);
  if (existing && existing.session_id !== session) return { ok: false, conflict: existing };
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO studio_production_sessions
      (creator_id, studio_workspace_id, session_id, mode, status, started_at, last_heartbeat_at, ended_at, metadata_json)
    VALUES (?, ?, ?, ?, 'active', ?, ?, NULL, ?)
    ON CONFLICT(creator_id) DO UPDATE SET
      studio_workspace_id = excluded.studio_workspace_id,
      session_id = excluded.session_id,
      mode = excluded.mode,
      status = 'active',
      started_at = CASE WHEN studio_production_sessions.session_id = excluded.session_id THEN studio_production_sessions.started_at ELSE excluded.started_at END,
      last_heartbeat_at = excluded.last_heartbeat_at,
      ended_at = NULL,
      metadata_json = excluded.metadata_json
    WHERE studio_production_sessions.status <> 'active'
       OR studio_production_sessions.session_id = excluded.session_id
       OR julianday(studio_production_sessions.last_heartbeat_at) < julianday('now', '-${STUDIO_PRODUCTION_HEARTBEAT_STALE_SECONDS} seconds')
  `).bind(creator, workspace, session, mode, now, now, JSON.stringify(metadata || {})).run();
  const current = await getCreatorProductionSession(env, creator);
  if (current && current.session_id !== session) return { ok: false, conflict: current };
  return { ok: true, session: current || { creator_id: creator, studio_workspace_id: workspace, session_id: session, mode, status: "active" } };
}

async function releaseCreatorProduction(env, { creatorId, sessionId, status = "ended" }) {
  const result = await env.TPI_DB.prepare(`
    UPDATE studio_production_sessions
    SET status = ?, ended_at = CURRENT_TIMESTAMP, last_heartbeat_at = CURRENT_TIMESTAMP
    WHERE creator_id = ? AND session_id = ? AND status = 'active'
  `).bind(["ended", "abandoned"].includes(status) ? status : "ended", clean(creatorId), clean(sessionId)).run();
  return Number(result.meta?.changes || 0) > 0;
}

async function heartbeatCreatorProduction(env, { creatorId, sessionId }) {
  const result = await env.TPI_DB.prepare(`
    UPDATE studio_production_sessions
    SET last_heartbeat_at = CURRENT_TIMESTAMP
    WHERE creator_id = ? AND session_id = ? AND status = 'active'
  `).bind(clean(creatorId), clean(sessionId)).run();
  return Number(result.meta?.changes || 0) > 0;
}

function productionLockStorageError(error) {
  const detail = String(error?.message || error || "").toLowerCase();
  const unavailable = /no such table|no such column|unknown table|schema.*not.*available|table.*does not exist/.test(detail);
  return json({
    code: unavailable ? "production_lock_schema_unsupported" : "production_lock_unavailable",
    error: unavailable
      ? "Creator production locking is not available in this environment yet. Apply the additive StudioFlow production-lock migration before starting production."
      : "Creator production locking is temporarily unavailable. Production cannot start until the lock can be verified."
  }, 503, { "Cache-Control": "no-store" });
}

async function handleStartStudioProduction(request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin production mutations are not allowed." }, 403);
  try {
    const data = await readJson(request);
    const workspace = await getProductionWorkspace(env, user.id, data.studioWorkspaceId, data.localBroadcastId || data.broadcastId);
    if (!workspace) return json({ error: "Studio not found.", code: "workspace_not_found" }, 404);
    const mode = ["recording", "live", "combined"].includes(clean(data.mode)) ? clean(data.mode) : "recording";
    const sessionId = clean(data.sessionId) || `browser-${crypto.randomUUID()}`;
    const reservation = await reserveCreatorProduction(env, {
      creatorId: user.id,
      studioWorkspaceId: workspace.id,
      sessionId,
      mode,
      metadata: { source: "studioflow-browser", requestedAt: new Date().toISOString() }
    });
    if (!reservation.ok) return json(studioProductionConflict(reservation.conflict), 409, { "Cache-Control": "no-store" });
    return json({ ok: true, sessionId, studioWorkspaceId: workspace.id, mode: reservation.session.mode }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return productionLockStorageError(error);
  }
}

async function handleHeartbeatStudioProduction(request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin production mutations are not allowed." }, 403);
  try {
    const data = await readJson(request);
    if (!clean(data.sessionId)) return json({ error: "sessionId is required.", code: "production_session_invalid" }, 400);
    // A heartbeat revives its own session even after a stall; it only conflicts
    // when the session is gone or another session has taken over.
    const active = await getCreatorProductionSessionRow(env, user.id);
    if (!active || active.session_id !== clean(data.sessionId)) return json({ error: STUDIO_PRODUCTION_CONFLICT_MESSAGE, code: "studio_production_conflict" }, 409, { "Cache-Control": "no-store" });
    await heartbeatCreatorProduction(env, { creatorId: user.id, sessionId: data.sessionId });
    return json({ ok: true, sessionId: data.sessionId, studioWorkspaceId: active.studio_workspace_id }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return productionLockStorageError(error);
  }
}

async function handleStopStudioProduction(request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin production mutations are not allowed." }, 403);
  try {
    const data = await readJson(request);
    if (!clean(data.sessionId)) return json({ error: "sessionId is required.", code: "production_session_invalid" }, 400);
    const released = await releaseCreatorProduction(env, { creatorId: user.id, sessionId: data.sessionId });
    return json({ ok: true, released, sessionId: data.sessionId }, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return productionLockStorageError(error);
  }
}

async function handleGetActiveStudioProduction(env, user) {
  try {
    const active = await getCreatorProductionSession(env, user.id);
    return json({ active: active ? {
      studioWorkspaceId: active.studio_workspace_id,
      studioTitle: active.studio_title || null,
      studioNumber: Number(active.studio_number || 0) || null,
      sessionId: active.session_id,
      mode: active.mode,
      startedAt: active.started_at,
      lastHeartbeatAt: active.last_heartbeat_at
    } : null }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return productionLockStorageError(error);
  }
}

async function allocateStudioNumber(env, userId) {
  const now = new Date().toISOString();
  await env.TPI_DB.prepare("INSERT OR IGNORE INTO studio_number_allocations(owner_id, next_number, updated_at) VALUES (?, 1, ?)")
    .bind(userId, now).run();
  const allocated = await env.TPI_DB.prepare("UPDATE studio_number_allocations SET next_number = next_number + 1, updated_at = ? WHERE owner_id = ? RETURNING next_number - 1 AS studio_number")
    .bind(now, userId).first();
  const number = Number(allocated?.studio_number);
  if (!Number.isInteger(number) || number < 1) throw new Error("Studio number allocation failed");
  return number;
}

function duplicateStudioState(row, newLocalBroadcastId) {
  const state = safeJsonParse(row?.state_json) || {};
  const duplicate = JSON.parse(JSON.stringify(state));
  duplicate.broadcast = duplicate.broadcast && typeof duplicate.broadcast === "object" ? duplicate.broadcast : {};
  duplicate.broadcast.id = newLocalBroadcastId;
  duplicate.broadcast.status = "draft";
  duplicate.broadcast.scheduledAt = null;
  duplicate.broadcast.tpiSync = null;
  return normalizeStudioWorkspaceState(duplicate);
}

async function handleDuplicateStudioWorkspace(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin workspace mutations are not allowed." }, 403);
  try {
    const id = workspacePathId(path, "/duplicate");
    const existing = await getOwnedStudioWorkspace(env, id, user.id);
    if (!existing || existing.deleted_at) return json({ error: "Studio not found.", code: "workspace_not_found" }, 404);
    const guard = studioProductionGuard(existing);
    if (guard) return json(guard, 409, { "Cache-Control": "no-store" });
    const data = await readJson(request);
    const localBroadcastId = `studio-${crypto.randomUUID()}`;
    const state = duplicateStudioState(existing, localBroadcastId);
    if (state.error) return json({ error: state.error, code: "workspace_too_large" }, 413);
    const title = cleanVideoText(data.title || `${existing.title} Copy`, 180) || `${existing.title} Copy`;
    const description = cleanVideoText(data.description === undefined ? existing.description || "" : data.description, 1000);
    const channel = await env.TPI_DB.prepare("SELECT id FROM tpi_video_channels WHERE owner_id = ? LIMIT 1").bind(user.id).first();
    const newId = crypto.randomUUID();
    const now = new Date().toISOString();
    const studioNumber = await allocateStudioNumber(env, user.id);
    await env.TPI_DB.prepare(`
      INSERT INTO studio_workspaces
        (id, owner_id, channel_id, local_broadcast_id, title, description, workspace_type, status, studio_number, deleted_at, state_json, version, last_opened_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'broadcast', 'active', ?, NULL, ?, 1, ?, ?, ?)
    `).bind(newId, user.id, channel?.id || null, localBroadcastId, title, description, studioNumber, state.serialized, now, now, now).run();
    const workspace = await getOwnedStudioWorkspace(env, newId, user.id);
    return json({ ok: true, workspace: studioWorkspacePayload(workspace) }, 201, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioWorkspaceStorageFailure(error);
  }
}

async function handleDeleteStudioWorkspace(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin workspace mutations are not allowed." }, 403);
  try {
    const id = workspacePathId(path, "/delete");
    const existing = await getOwnedStudioWorkspace(env, id, user.id);
    if (!existing || existing.deleted_at) return json({ error: "Studio not found.", code: "workspace_not_found" }, 404);
    const guard = studioProductionGuard(existing, true);
    if (guard) return json(guard, 409, { "Cache-Control": "no-store" });
    const data = await readJson(request);
    const expectedVersion = data.expectedVersion === undefined || data.expectedVersion === null || data.expectedVersion === "" ? null : Number(data.expectedVersion);
    if (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) return json({ error: "expectedVersion must be a positive integer.", code: "workspace_invalid" }, 400);
    if (expectedVersion !== null && expectedVersion !== Number(existing.version)) return json({ error: "This Studio changed elsewhere. Refresh before deleting again.", code: "workspace_conflict", workspace: studioWorkspacePayload(existing) }, 409, { "Cache-Control": "no-store" });
    const now = new Date().toISOString();
    await env.TPI_DB.prepare("UPDATE studio_workspaces SET status = 'archived', deleted_at = ?, version = version + 1, updated_at = ? WHERE id = ? AND owner_id = ? AND version = ?")
      .bind(now, now, id, user.id, Number(existing.version)).run();
    const deleted = await getOwnedStudioWorkspace(env, id, user.id);
    return json({ ok: true, workspace: studioWorkspacePayload(deleted) }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioWorkspaceStorageFailure(error);
  }
}

async function handleRestoreStudioWorkspace(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin workspace mutations are not allowed." }, 403);
  try {
    const id = workspacePathId(path, "/restore");
    const existing = await getOwnedStudioWorkspace(env, id, user.id);
    // Restore returns a hidden Studio to the active listing: both Recently
    // Deleted Studios (deleted_at set) and archived Studios (status archived)
    // are restored here. An active Studio is not restorable, and a permanently
    // deleted Studio (empty purge marker) can never be restored (TPI-STUDIOFLOW-088).
    if (!existing || !clean(existing.title) || (!existing.deleted_at && existing.status !== "archived")) return json({ error: "Deleted Studio not found.", code: "workspace_not_found" }, 404);
    const data = await readJson(request);
    const expectedVersion = data.expectedVersion === undefined || data.expectedVersion === null || data.expectedVersion === "" ? null : Number(data.expectedVersion);
    if (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) return json({ error: "expectedVersion must be a positive integer.", code: "workspace_invalid" }, 400);
    if (expectedVersion !== null && expectedVersion !== Number(existing.version)) return json({ error: "This deleted Studio changed elsewhere. Refresh before restoring again.", code: "workspace_conflict", workspace: studioWorkspacePayload(existing) }, 409, { "Cache-Control": "no-store" });
    const now = new Date().toISOString();
    await env.TPI_DB.prepare("UPDATE studio_workspaces SET status = 'active', deleted_at = NULL, version = version + 1, updated_at = ? WHERE id = ? AND owner_id = ? AND version = ?")
      .bind(now, id, user.id, Number(existing.version)).run();
    const restored = await getOwnedStudioWorkspace(env, id, user.id);
    return json({ ok: true, workspace: studioWorkspacePayload(restored) }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioWorkspaceStorageFailure(error);
  }
}

// TPI-STUDIOFLOW-088/089: permanent Studio deletion. The Studio's identity
// content, saved configuration, and its own recovery snapshots are removed
// permanently. The workspace row survives as a stripped purge marker (empty
// title and state; the schema's status CHECK allows only 'active'/'archived')
// so a stale browser cannot recreate the deleted Studio through the
// create-by-host path. Every handler that must not see a purged Studio detects
// the empty title.
// TPI-STUDIOFLOW-089 makes deletion a controlled two-mode operation:
//   mode "studio-only"   (default) permanently removes the Studio identity,
//     scenes, saved configuration and its own recovery snapshots while its
//     productions, recordings and media are preserved (detached and retained);
//   mode "with-contents" additionally removes the Studio's EXCLUSIVELY owned
//     productions and media. Anything shared — a public listing, member
//     engagement, media referenced by another Studio — is retained and
//     reported; ownership that cannot be proven is never deleted.
// Commit-point ordering (TPI-STUDIOFLOW-089 §7): the version-checked tombstone
// UPDATE commits the deletion first, before any other mutation, so a failed or
// concurrent request leaves the Studio fully intact. The cleanup steps that
// follow the commit are idempotent and re-runnable: an interrupted or duplicate
// request finds the tombstone and finishes the remaining cleanup instead of
// leaving partial state or claiming false success.
// TPI-103 legacy response helper. The route now uses the guarded purge handler
// below (TPI-STUDIOFLOW-130); this remains only for historical evidence and is
// intentionally not reachable from the API router.
function unavailablePermanentStudioDeletion(request) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin workspace mutations are not allowed." }, 403);
  return json({ ok: false, code: "studio_permanent_deletion_unavailable", error: "Permanent Studio deletion is temporarily unavailable pending recording safety verification. No Studio, recording or shared media was deleted. Archive and Restore remain available." }, 503, { "Cache-Control": "no-store" });
}

async function handlePurgeStudioWorkspace(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin workspace mutations are not allowed." }, 403);
  let committed = false;
  try {
    const id = workspacePathId(path, "/purge");
    const existing = await getOwnedStudioWorkspace(env, id, user.id);
    if (!existing) return json({ error: "That Studio is no longer available.", code: "workspace_not_found" }, 404, { "Cache-Control": "no-store" });
    const data = await readJson(request) || {};
    const mode = data.mode === "with-contents" ? "with-contents" : "studio-only";
    // Older tombstones did not record the authorized scope. Never infer it
    // from a retry: a previous studio-only deletion must not become a content
    // deletion. Those legacy operations require explicit reconciliation.
    if (!clean(existing.title)) {
      const marker = safeJsonParse(existing.state_json);
      if (!marker || marker.purgeVersion !== 1 || !["studio-only", "with-contents"].includes(marker.mode)) {
        return json({ error: "This earlier deletion has no recorded cleanup scope and requires reconciliation. No additional data was deleted.", code: "purge_scope_unknown" }, 409, { "Cache-Control": "no-store" });
      }
      if (marker.mode !== mode) return json({ error: "The deletion scope cannot be changed on a retry.", code: "purge_scope_conflict" }, 409, { "Cache-Control": "no-store" });
      committed = true;
      const cleanup = await cleanupPurgedStudio(env, user, existing, marker.mode);
      return json({ ok: true, purged: true, alreadyDeleted: true, mode, id, ...cleanup }, 200, { "Cache-Control": "private, no-store" });
    }
    // An active recording or livestream that cannot be safely finalized blocks
    // both modes. A scheduled production only blocks "studio-only" deletion:
    // under "with-contents" it is removed with the Studio's contents (or
    // retained when shared), so neither option orphans it.
    const guard = studioProductionGuard(existing, mode === "with-contents" ? false : true);
    if (guard) return json(guard, 409, { "Cache-Control": "no-store" });
    const expectedVersion = data.expectedVersion === undefined || data.expectedVersion === null || data.expectedVersion === "" ? null : Number(data.expectedVersion);
    if (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) return json({ error: "expectedVersion must be a positive integer.", code: "workspace_invalid" }, 400);
    if (expectedVersion !== null && expectedVersion !== Number(existing.version)) return json({ error: "This Studio changed elsewhere. Review the updated Studio and confirm deletion again.", code: "workspace_conflict", workspace: studioWorkspacePayload(existing) }, 409, { "Cache-Control": "no-store" });
    const now = new Date().toISOString();
    // Commit point. Nothing else has run before this version-checked purge
    // marker; on a concurrent change zero rows update and the Studio — and all
    // of its data — is untouched.
    const marker = JSON.stringify({ purgeVersion: 1, mode });
    const purgeResult = await env.TPI_DB.prepare("UPDATE studio_workspaces SET status = 'archived', deleted_at = ?, title = '', description = '', state_json = ?, studio_number = NULL, version = version + 1, updated_at = ? WHERE id = ? AND owner_id = ? AND version = ?")
      .bind(now, marker, now, id, user.id, Number(existing.version)).run();
    if (!Number(purgeResult.meta?.changes || 0)) {
      // A concurrent save landed between the read and the marker update. The
      // Studio is untouched; the client may refresh and retry.
      const current = await getOwnedStudioWorkspace(env, id, user.id);
      return json({ error: "This Studio changed elsewhere. Review the updated Studio and confirm deletion again.", code: "workspace_conflict", workspace: studioWorkspacePayload(current) }, 409, { "Cache-Control": "no-store" });
    }
    committed = true;
    const cleanup = await cleanupPurgedStudio(env, user, existing, mode);
    return json({ ok: true, purged: true, alreadyDeleted: false, mode, id, ...cleanup }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    if (committed) return json({ error: "Studio deletion began but cleanup could not be verified. Reconciliation is required; do not assume all data was removed.", code: "purge_reconciliation_required" }, 503, { "Cache-Control": "no-store" });
    return studioWorkspaceStorageFailure(error);
  }
}

// TPI-STUDIOFLOW-089: idempotent post-commit cleanup for a purged Studio. Every
// step is identity-scoped (studio_workspace_id / workspace_id / the Studio's own
// snapshot prefix) and safe to run repeatedly, so a duplicate request after an
// interruption completes the remaining work. Returns what was deleted and what
// was retained — shared data is preserved with a stated reason and never
// cascade-deleted — so the interface can report the real outcome.
async function cleanupPurgedStudio(env, user, workspace, mode) {
  // studio_workspaces.id is the immutable TEXT UUID; never coerce it to a
  // number (Number(uuid) is NaN and would silently skip every cleanup below).
  const id = workspace.id;
  const now = new Date().toISOString();
  const summary = {
    deleted: { productions: 0, media: 0, snapshots: 0 },
    retained: { productions: 0, media: 0, reasons: [], productionIds: [] }
  };
  // 1. Productions owned through this Studio. Exclusive rows (no public
  // listing, no member engagement) are deleted only in "with-contents" mode;
  // every other row is detached and retained with its stated reason.
  try {
    const { results } = await env.TPI_DB.prepare(`
      SELECT lb.id, lb.title, lb.video_id,
        (SELECT COUNT(*) FROM tpi_videos tv WHERE tv.broadcast_id = lb.id) AS listing_count,
        (SELECT COUNT(*) FROM live_comments lc WHERE lc.broadcast_id = lb.id) AS comment_count,
        (SELECT COUNT(*) FROM live_reactions lr WHERE lr.broadcast_id = lb.id) AS reaction_count
      FROM live_broadcasts lb
      WHERE lb.studio_workspace_id = ? AND lb.creator_id = ?
    `).bind(id, user.id).all();
    for (const row of results || []) {
      const shared = [];
      if (row.video_id || Number(row.listing_count)) shared.push("a public listing");
      if (Number(row.comment_count)) shared.push("member comments");
      if (Number(row.reaction_count)) shared.push("member reactions");
      if (mode === "with-contents" && !shared.length) {
        await env.TPI_DB.prepare("DELETE FROM live_broadcasts WHERE id = ? AND creator_id = ? AND studio_workspace_id = ?").bind(row.id, user.id, id).run();
        summary.deleted.productions += 1;
      } else {
        await env.TPI_DB.prepare("UPDATE live_broadcasts SET studio_workspace_id = NULL, updated_at = ? WHERE id = ? AND creator_id = ? AND studio_workspace_id = ?").bind(now, row.id, user.id, id).run();
        summary.retained.productions += 1;
        summary.retained.productionIds.push(row.id);
        if (mode === "with-contents") {
          summary.retained.reasons.push(`Production "${row.title}" is retained because it shares ${shared.join(" and ")} with data outside this Studio.`);
        }
      }
    }
  } catch (error) {
    console.error("Studio production cleanup failed", error);
    throw new Error("Studio production cleanup did not finish; reconciliation is required before reporting success.", { cause: error });
  }
  // 2. Production session history is detached in both modes (it is operational
  // history, not a production or media asset, and is never cascade-deleted).
  try {
    await env.TPI_DB.prepare("UPDATE studio_production_sessions SET studio_workspace_id = NULL WHERE studio_workspace_id = ? AND creator_id = ?").bind(id, user.id).run();
  } catch (error) {
    console.error("Studio session detach failed", error);
    throw new Error("Studio session cleanup did not finish; reconciliation is required before reporting success.", { cause: error });
  }
  // 3. Studio-specific media. The asset row's (id, workspace_id, owner_id) is
  // the ownership proof; "with-contents" deletes only assets no other Studio's
  // saved configuration still references. Ownership that cannot be proven is
  // preserved (TPI-STUDIOFLOW-089 §3: never delete unproven media).
  try {
    const assets = await env.TPI_DB.prepare("SELECT id, object_key FROM studio_media_assets WHERE workspace_id = ? AND owner_id = ?").bind(id, user.id).all();
    const others = await env.TPI_DB.prepare("SELECT id, title, state_json FROM studio_workspaces WHERE owner_id = ? AND id != ? AND title != ''").bind(user.id, id).all();
    for (const asset of assets.results || []) {
      const referenced = (others.results || []).filter((other) => (other.state_json || "").includes(String(asset.id)));
      if (mode === "with-contents" && !referenced.length) {
        // Keep the row until the object is removed, so failed object cleanup
        // retains the identity required for a retry.
        if (asset.object_key) {
          if (!env.TPI_MEDIA || typeof env.TPI_MEDIA.delete !== "function" || typeof env.TPI_MEDIA.head !== "function") throw new Error("Studio media storage is unavailable for verified deletion.");
          await env.TPI_MEDIA.delete(asset.object_key);
          if (await env.TPI_MEDIA.head(asset.object_key)) throw new Error("Studio media object remains after deletion.");
        }
        await env.TPI_DB.prepare("DELETE FROM studio_media_assets WHERE id = ? AND workspace_id = ? AND owner_id = ?").bind(asset.id, id, user.id).run();
        summary.deleted.media += 1;
      } else if (mode === "with-contents") {
        summary.retained.media += 1;
        summary.retained.reasons.push(`Media asset ${asset.id} is retained because ${referenced.map((other) => other.title || other.id).join(", ")} still references it.`);
      }
    }
  } catch (error) {
    console.error("Studio media cleanup failed", error);
    throw new Error("Studio media cleanup did not finish; reconciliation is required before reporting success.", { cause: error });
  }
  // 4. The Studio's own recovery snapshots are exclusive to it and go with its
  // configuration in both modes. Unrelated Studios' snapshot prefixes are never
  // touched. Cleanup is idempotent — an already-removed object is a no-op.
  try {
    if (!env.TPI_MEDIA || typeof env.TPI_MEDIA.list !== "function" || typeof env.TPI_MEDIA.delete !== "function") throw new Error("Recovery snapshot storage is unavailable for verified deletion.");
    const prefix = `${STUDIO_RECOVERY_SNAPSHOT_PREFIX}/${snapshotSegment(user.id)}/${snapshotSegment(id)}/`;
    let cursor;
    do {
      const listed = await env.TPI_MEDIA.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
      await Promise.all((listed.objects || []).map(object => env.TPI_MEDIA.delete(object.key)));
      summary.deleted.snapshots += (listed.objects || []).length;
      cursor = listed.truncated ? listed.cursor : undefined;
      if (listed.truncated && !cursor) throw new Error("Recovery snapshot listing could not be continued.");
    } while (cursor);
    const remaining = await env.TPI_MEDIA.list({ prefix, limit: 1 });
    if ((remaining.objects || []).length) throw new Error("Recovery snapshots remain after deletion.");
  } catch (error) {
    console.error("Studio recovery snapshot cleanup failed", error);
    throw new Error("Studio recovery snapshot cleanup did not finish; reconciliation is required before reporting success.", { cause: error });
  }
  return summary;
}

// TPI-STUDIOFLOW-089 §2: pre-deletion inventory. Identifies everything the
// permanent-deletion confirmation must disclose before the owner confirms: the
// Studio's immutable identity, its Studio-owned productions (and which of those
// share data with the public site or member engagement), its Studio-specific
// media (and which assets other Studios still reference), scheduled
// productions, and existing recovery snapshots. Read-only.
async function handleStudioDeletionInventory(path, env, user) {
  try {
    const id = workspacePathId(path, "/deletion-inventory");
    const existing = await getOwnedStudioWorkspace(env, id, user.id);
    if (!existing || !clean(existing.title)) return json({ error: "That Studio is no longer available.", code: "workspace_not_found" }, 404, { "Cache-Control": "no-store" });
    const inventory = {
      ok: true,
      workspace: studioWorkspacePayload(existing),
      guardStudioOnly: studioProductionGuard(existing, true),
      guardWithContents: studioProductionGuard(existing, false),
      productions: [],
      media: [],
      recoverySnapshots: 0
    };
    try {
      const { results } = await env.TPI_DB.prepare(`
        SELECT lb.id, lb.title, lb.status, lb.scheduled_at, lb.video_id,
          (SELECT COUNT(*) FROM tpi_videos tv WHERE tv.broadcast_id = lb.id) AS listing_count,
          (SELECT COUNT(*) FROM live_comments lc WHERE lc.broadcast_id = lb.id) AS comment_count,
          (SELECT COUNT(*) FROM live_reactions lr WHERE lr.broadcast_id = lb.id) AS reaction_count
        FROM live_broadcasts lb
        WHERE lb.studio_workspace_id = ? AND lb.creator_id = ?
      `).bind(id, user.id).all();
      inventory.productions = (results || []).map((row) => {
        const shared = [];
        if (row.video_id || Number(row.listing_count)) shared.push("public listing");
        if (Number(row.comment_count)) shared.push("member comments");
        if (Number(row.reaction_count)) shared.push("member reactions");
        return {
          id: row.id,
          title: row.title,
          status: row.status,
          scheduledAt: row.scheduled_at || null,
          exclusive: !shared.length,
          sharedWith: shared
        };
      });
    } catch (error) {
      console.error("Studio deletion inventory productions failed", error);
      inventory.productionsUnavailable = true;
    }
    try {
      const assets = await env.TPI_DB.prepare("SELECT id, original_name, media_kind, size_bytes, created_at FROM studio_media_assets WHERE workspace_id = ? AND owner_id = ?").bind(id, user.id).all();
      const others = await env.TPI_DB.prepare("SELECT id, title, state_json FROM studio_workspaces WHERE owner_id = ? AND id != ? AND title != ''").bind(user.id, id).all();
      inventory.media = (assets.results || []).map((row) => {
        const referenced = (others.results || []).filter((other) => (other.state_json || "").includes(String(row.id)));
        return {
          id: row.id,
          name: row.original_name,
          kind: row.media_kind,
          sizeBytes: Number(row.size_bytes || 0),
          createdAt: row.created_at,
          exclusive: !referenced.length,
          referencedBy: referenced.map((other) => ({ workspaceId: other.id, title: other.title }))
        };
      });
    } catch (error) {
      console.error("Studio deletion inventory media failed", error);
      inventory.mediaUnavailable = true;
    }
    try {
      if (env.TPI_MEDIA && typeof env.TPI_MEDIA.list === "function") {
        const prefix = `${STUDIO_RECOVERY_SNAPSHOT_PREFIX}/${snapshotSegment(user.id)}/${snapshotSegment(id)}/`;
        const listed = await env.TPI_MEDIA.list({ prefix, limit: 1000 });
        inventory.recoverySnapshots = (listed.objects || []).length;
      }
    } catch (error) {
      console.error("Studio deletion inventory snapshots failed", error);
      inventory.snapshotsUnavailable = true;
    }
    return json(inventory, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    console.error("Studio deletion inventory failed", error);
    return json({ error: "The deletion inventory could not be prepared.", code: "inventory_failed" }, 500, { "Cache-Control": "no-store" });
  }
}

async function handleGetStudioWorkspace(path, request, env, user) {
  try {
  const id = workspacePathId(path);
  const workspace = await getOwnedStudioWorkspace(env, id, user.id);
  if (!workspace || !clean(workspace.title)) return json({ error: "Workspace not found.", code: "workspace_not_found" }, 404, { "Cache-Control": "no-store" });
  const now = new Date().toISOString();
  await env.TPI_DB.prepare("UPDATE studio_workspaces SET last_opened_at = ?, updated_at = updated_at WHERE id = ? AND owner_id = ?")
    .bind(now, id, user.id).run();
  workspace.last_opened_at = now;
  return json({ workspace: studioWorkspacePayload(workspace) }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioWorkspaceStorageFailure(error);
  }
}

async function handleUpdateStudioWorkspace(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin workspace mutations are not allowed." }, 403);
  try {
  const id = workspacePathId(path);
  const existing = await getOwnedStudioWorkspace(env, id, user.id);
  if (!existing) return json({ error: "Workspace not found.", code: "workspace_not_found" }, 404);
  if (existing.deleted_at) return json({ error: "Deleted Studios must be restored before they can be changed.", code: "workspace_deleted" }, 409);
  const data = await readJson(request);
  const expectedVersion = data.expectedVersion === undefined || data.expectedVersion === null || data.expectedVersion === "" ? null : Number(data.expectedVersion);
  if (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) return json({ error: "expectedVersion must be a positive integer.", code: "workspace_invalid" }, 400);
  if (expectedVersion !== null && expectedVersion !== Number(existing.version)) {
    return json({ error: "This workspace changed elsewhere. Refresh before saving again.", code: "workspace_conflict", workspace: studioWorkspacePayload(existing) }, 409, { "Cache-Control": "no-store" });
  }
  const title = data.title !== undefined ? cleanVideoText(data.title, 180) : existing.title;
  if (!title) return json({ error: "Workspace title is required.", code: "workspace_invalid" }, 400);
  const description = data.description !== undefined ? cleanVideoText(data.description, 1000) : existing.description || "";
  const state = data.state === undefined ? { serialized: existing.state_json } : normalizeStudioWorkspaceState(data.state);
  if (state.error) return json({ error: state.error, code: "workspace_too_large" }, 413);
  const now = new Date().toISOString();
  const updateResult = await env.TPI_DB.prepare(`
    UPDATE studio_workspaces
    SET title = ?, description = ?, state_json = ?, version = version + 1, updated_at = ?, last_opened_at = ?
    WHERE id = ? AND owner_id = ? AND version = ?
  `).bind(title, description, state.serialized, now, now, id, user.id, Number(existing.version)).run();
  if (!Number(updateResult.meta?.changes || 0)) {
    const current = await getOwnedStudioWorkspace(env, id, user.id);
    return json({ error: "This workspace changed elsewhere. Refresh before saving again.", code: "workspace_conflict", workspace: studioWorkspacePayload(current) }, 409, { "Cache-Control": "no-store" });
  }
  const updated = await getOwnedStudioWorkspace(env, id, user.id);
  return json({ ok: true, workspace: studioWorkspacePayload(updated) }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioWorkspaceStorageFailure(error);
  }
}

async function handleArchiveStudioWorkspace(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin workspace mutations are not allowed." }, 403);
  try {
  const id = workspacePathId(path, "/archive");
  const existing = await getOwnedStudioWorkspace(env, id, user.id);
  // Deleted or permanently deleted Studios cannot be archived (TPI-STUDIOFLOW-088):
  // archiving a purge marker would put it back into a recoverable listing.
  if (!existing || existing.deleted_at) return json({ error: "Workspace not found.", code: "workspace_not_found" }, 404);
  const data = await readJson(request);
  const expectedVersion = data.expectedVersion === undefined || data.expectedVersion === null || data.expectedVersion === "" ? null : Number(data.expectedVersion);
  if (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) return json({ error: "expectedVersion must be a positive integer.", code: "workspace_invalid" }, 400);
  if (expectedVersion !== null && expectedVersion !== Number(existing.version)) return json({ error: "This workspace changed elsewhere. Refresh before archiving again.", code: "workspace_conflict", workspace: studioWorkspacePayload(existing) }, 409, { "Cache-Control": "no-store" });
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`UPDATE studio_workspaces SET status = 'archived', version = version + 1, updated_at = ? WHERE id = ? AND owner_id = ? AND version = ?`)
    .bind(now, id, user.id, Number(existing.version)).run();
  const archived = await getOwnedStudioWorkspace(env, id, user.id);
  return json({ ok: true, workspace: studioWorkspacePayload(archived) }, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    return studioWorkspaceStorageFailure(error);
  }
}

function parseBroadcastSchedule(value) {
  const raw = clean(value);
  if (!raw) return { value: null };
  const time = Date.parse(raw);
  if (!Number.isFinite(time)) return { error: "scheduledAt must be a valid date and time." };
  return { value: new Date(time).toISOString() };
}

function normalizeBroadcastVisibility(value, fallback = "private") {
  return ["private", "members", "public"].includes(value) ? value : fallback;
}

function validateBroadcastPlayback(value) {
  const raw = clean(value);
  if (!raw) return { ok: true, url: "", provider: "" };
  const source = validateVideoSource(raw, "");
  if (!source.ok) return { ok: false, error: source.error };
  return { ok: true, url: source.videoUrl, provider: source.provider };
}

function broadcastOwnerOrAdmin(record, user) {
  return Boolean(record && user && (record.broadcast.creator_id === user.id || ["owner", "admin"].includes(user.role)));
}

async function handleListTpiBroadcasts(request, env) {
  const url = new URL(request.url);
  const user = await getSessionUser(request, env);
  const requestedStatus = clean(url.searchParams.get("status")).toLowerCase() || "all";
  const mine = url.searchParams.get("mine") === "true" || url.searchParams.get("mine") === "1";
  const page = Math.max(parseInt(url.searchParams.get("page") || "1", 10) || 1, 1);
  const pageSize = Math.min(Math.max(parseInt(url.searchParams.get("pageSize") || "24", 10) || 24, 1), 48);
  const offset = (page - 1) * pageSize;
  if (mine && (!user || !["owner", "admin", "contributor"].includes(user.role))) return json({ error: "Contributor login required." }, 401);
  const params = [];
  let query = tpiBroadcastListingSql() + " WHERE 1=1";
  if (mine) {
    query += " AND tv.created_by = ?";
    params.push(user.id);
  } else {
    query += " AND tv.status = 'published' AND lb.moderation_status = 'approved' AND (lb.visibility = 'public'";
    if (user) { query += " OR lb.visibility = 'members'"; }
    query += ")";
  }
  const now = new Date().toISOString();
  if (requestedStatus === "upcoming") query += " AND lb.status = 'ready' AND lb.scheduled_at IS NOT NULL AND lb.scheduled_at > ?", params.push(now);
  else if (requestedStatus === "live") query += " AND lb.status = 'live' AND COALESCE(lb.playback_verified, 0) = 1";
  else if (requestedStatus === "ended") query += " AND lb.status = 'ended' AND COALESCE(lb.replay_published, 0) = 0";
  else if (requestedStatus === "replay") query += " AND lb.status = 'ended' AND COALESCE(lb.replay_published, 0) = 1";
  else if (requestedStatus !== "all") return json({ error: "Unsupported broadcast status filter." }, 400);
  query += " ORDER BY CASE WHEN lb.status = 'live' THEN 0 WHEN lb.status = 'ready' THEN 1 ELSE 2 END, COALESCE(lb.scheduled_at, lb.updated_at) ASC LIMIT ? OFFSET ?";
  params.push(pageSize + 1, offset);
  const { results } = await env.TPI_DB.prepare(query).bind(...params).all();
  const rows = results || [];
  const hasMore = rows.length > pageSize;
  return json({ broadcasts: rows.slice(0, pageSize).map(row => tpiBroadcastPayload(row, mine)), page, pageSize, hasMore, nextPage: hasMore ? page + 1 : null }, 200, { "Cache-Control": mine ? "private, no-store" : "no-store" });
}

async function handleGetTpiBroadcast(path, request, env) {
  const identifier = clean(decodeURIComponent(path.replace(/^\/tpi-broadcasts\//, "")));
  const record = await findTpiBroadcast(env, identifier);
  if (!record || !record.video) return json({ error: "Broadcast not found." }, 404, { "Cache-Control": "no-store" });
  const user = await getSessionUser(request, env);
  const owner = broadcastOwnerOrAdmin(record, user);
  const publicReadable = record.video.status === "published" && record.broadcast.moderation_status === "approved"
    && (record.broadcast.visibility === "public" || Boolean(user));
  if (!owner && !publicReadable) return json({ error: "Broadcast not found." }, 404, { "Cache-Control": "no-store" });
  return json({ broadcast: tpiBroadcastPayload({ broadcast: record.broadcast, video: record.video }, owner) }, 200, { "Cache-Control": "no-store" });
}

async function handleCreateTpiBroadcast(request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin broadcast mutations are not allowed." }, 403);
  const data = await readJson(request);
  const id = cleanBroadcastId(data.broadcastId || data.id);
  const title = cleanVideoText(data.title || "", 180);
  if (!id) return json({ error: "broadcastId must contain only letters, numbers, dots, underscores, colons, or hyphens." }, 400);
  if (!title) return json({ error: "Broadcast title is required." }, 400);
  const schedule = parseBroadcastSchedule(data.scheduledAt);
  if (schedule.error) return json({ error: schedule.error }, 400);
  const channel = await ensureTpiChannel(env, user);
  const existing = await findTpiBroadcast(env, id);
  if (existing) {
    if (!broadcastOwnerOrAdmin(existing, user)) return json({ error: "You cannot modify this broadcast." }, 403);
    return json({ ok: true, existing: true, broadcast: tpiBroadcastPayload({ broadcast: existing.broadcast, video: existing.video }, true) }, 200, { "Cache-Control": "no-store" });
  }
  const visibility = normalizeBroadcastVisibility(clean(data.visibility), "private");
  const category = cleanVideoText(data.category || "Live Streams", 120);
  if (!TPI_VIDEO_CATEGORIES.has(category)) return json({ error: "Choose a supported TPI video category." }, 400);
  const playback = validateBroadcastPlayback(data.playbackUrl);
  if (!playback.ok) return json({ error: playback.error }, 400);
  const thumbnail = validateThumbnailUrl(clean(data.thumbnail));
  if (!thumbnail.ok) return json({ error: thumbnail.error }, 400);
  const now = new Date().toISOString();
  const videoId = crypto.randomUUID();
  const slugBase = slugify(data.slug || title);
  const slugTaken = await env.TPI_DB.prepare("SELECT id FROM tpi_videos WHERE slug = ?").bind(slugBase).first();
  const slug = slugTaken ? `${slugBase}-${Date.now()}` : slugBase;
  const status = schedule.value ? "upcoming" : "ready";
  await env.TPI_DB.batch([
    env.TPI_DB.prepare(`INSERT INTO live_broadcasts
      (id, creator_id, video_id, title, status, scheduled_at, scheduled_timezone, visibility, playback_provider, playback_url, playback_verified, replay_published, moderation_status, sync_version, last_sync_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'ready', ?, ?, ?, ?, ?, 0, 0, 'approved', 1, ?, ?, ?)`)
      .bind(id, user.id, videoId, title, schedule.value, clean(data.scheduledTimezone).slice(0, 120) || null, visibility, playback.provider || null, playback.url || null, now, now, now),
    env.TPI_DB.prepare(`INSERT INTO tpi_videos
      (id, slug, title, description, published_at, category, tags, platform, video_url, embed_url, thumbnail, featured, is_live, live_started_at, series, episode, duration, viewing_access, status, created_by, created_at, updated_at, channel_id, broadcast_id, broadcast_status, scheduled_at, scheduled_timezone, playback_provider, playback_url, playback_verified, replay_published, sync_version, last_sync_at)
      VALUES (?, ?, ?, ?, NULL, ?, ?, ?, '', '', ?, 0, 0, NULL, '', '', '', ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, ?)`)
      .bind(videoId, slug, title, cleanVideoText(data.description, 10000), category, normalizeVideoTags(data.tags), playback.provider ? (playback.provider === "youtube" ? "YouTube" : playback.provider) : "", thumbnail.value, visibility === "public" ? "public" : "members", user.id, now, now, channel.id, id, status, schedule.value, clean(data.scheduledTimezone).slice(0, 120) || null, playback.provider || null, playback.url || null, now)
  ]);
  const record = await findTpiBroadcast(env, id);
  return json({ ok: true, existing: false, broadcast: tpiBroadcastPayload({ broadcast: record.broadcast, video: record.video }, true) }, 201, { "Cache-Control": "no-store" });
}

async function handleUpdateTpiBroadcast(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin broadcast mutations are not allowed." }, 403);
  const identifier = clean(decodeURIComponent(path.replace(/^\/tpi-broadcasts\//, "")));
  const record = await findTpiBroadcast(env, identifier);
  if (!record || !record.video) return json({ error: "Broadcast not found." }, 404);
  if (!broadcastOwnerOrAdmin(record, user)) return json({ error: "You can only edit your own broadcasts." }, 403);
  const data = await readJson(request);
  const expectedRevision = expectedBroadcastRevision(data);
  if (Number.isNaN(expectedRevision)) return json({ error: "expectedRevision must be a positive integer." }, 400);
  if (expectedRevision !== null && expectedRevision !== tpiBroadcastRevision(record)) return broadcastConflictResponse(record);
  const title = data.title !== undefined ? cleanVideoText(data.title, 180) : record.video.title;
  if (!title) return json({ error: "Broadcast title is required." }, 400);
  const schedule = data.scheduledAt !== undefined ? parseBroadcastSchedule(data.scheduledAt) : { value: record.broadcast.scheduled_at || null };
  if (schedule.error) return json({ error: schedule.error }, 400);
  const category = data.category !== undefined ? cleanVideoText(data.category, 120) : record.video.category;
  if (!TPI_VIDEO_CATEGORIES.has(category)) return json({ error: "Choose a supported TPI video category." }, 400);
  const visibility = data.visibility !== undefined ? normalizeBroadcastVisibility(clean(data.visibility), record.broadcast.visibility || "private") : (record.broadcast.visibility || "private");
  const playback = data.playbackUrl !== undefined ? validateBroadcastPlayback(data.playbackUrl) : { ok: true, url: record.broadcast.playback_url || "", provider: record.broadcast.playback_provider || "" };
  if (!playback.ok) return json({ error: playback.error }, 400);
  const now = new Date().toISOString();
  const nextStatus = ["ready"].includes(record.broadcast.status) ? (schedule.value ? "upcoming" : "ready") : (record.video.broadcast_status || record.broadcast.status);
  await env.TPI_DB.batch([
    env.TPI_DB.prepare(`UPDATE live_broadcasts SET title=?, scheduled_at=?, scheduled_timezone=?, visibility=?, playback_provider=?, playback_url=?, playback_verified=CASE WHEN ? != COALESCE(playback_url, '') THEN 0 ELSE playback_verified END, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?`)
      .bind(title, schedule.value, data.scheduledTimezone !== undefined ? clean(data.scheduledTimezone).slice(0, 120) || null : record.broadcast.scheduled_timezone || null, visibility, playback.provider || null, playback.url || null, playback.url || "", now, now, record.broadcast.id),
    env.TPI_DB.prepare(`UPDATE tpi_videos SET title=?, description=?, category=?, tags=?, viewing_access=?, scheduled_at=?, scheduled_timezone=?, playback_provider=?, playback_url=?, playback_verified=CASE WHEN ? != COALESCE(playback_url, '') THEN 0 ELSE playback_verified END, broadcast_status=?, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?`)
      .bind(title, data.description !== undefined ? cleanVideoText(data.description, 10000) : record.video.description || "", category, data.tags !== undefined ? normalizeVideoTags(data.tags) : record.video.tags || "", visibility === "public" ? "public" : "members", schedule.value, data.scheduledTimezone !== undefined ? clean(data.scheduledTimezone).slice(0, 120) || null : record.video.scheduled_timezone || null, playback.provider || null, playback.url || null, playback.url || "", nextStatus, now, now, record.video.id)
  ]);
  const updated = await findTpiBroadcast(env, record.broadcast.id);
  return json({ ok: true, broadcast: tpiBroadcastPayload({ broadcast: updated.broadcast, video: updated.video }, true) }, 200, { "Cache-Control": "no-store" });
}

async function handleTpiBroadcastAction(path, request, env, user) {
  if (!sameOriginMutationAllowed(request)) return json({ error: "Cross-origin broadcast mutations are not allowed." }, 403);
  const match = path.match(/^\/tpi-broadcasts\/([^/]+)\/(publish|unpublish|cancel|status|playback|replay)$/);
  const identifier = clean(decodeURIComponent(match?.[1] || ""));
  const action = match?.[2] || "";
  const record = await findTpiBroadcast(env, identifier);
  if (!record || !record.video) return json({ error: "Broadcast not found." }, 404);
  if (!broadcastOwnerOrAdmin(record, user)) return json({ error: "You can only manage your own broadcasts." }, 403);
  const now = new Date().toISOString();
  const data = await readJson(request);
  const expectedRevision = expectedBroadcastRevision(data);
  if (Number.isNaN(expectedRevision)) return json({ error: "expectedRevision must be a positive integer." }, 400);
  if (expectedRevision !== null && expectedRevision !== tpiBroadcastRevision(record)) return broadcastConflictResponse(record);
  const wasPublished = record.video.status === "published";
  const hadReplay = Boolean(record.broadcast.replay_published || record.video.replay_published);
  if (action === "publish") {
    if (record.broadcast.status === "cancelled") return json({ error: "Cancelled broadcasts cannot be published." }, 409);
    if (record.broadcast.scheduled_at && Date.parse(record.broadcast.scheduled_at) <= Date.now()) return json({ error: "Scheduled time must be in the future before publishing." }, 400);
    const visibility = normalizeBroadcastVisibility(clean(data.visibility), record.broadcast.visibility || "public");
    await env.TPI_DB.batch([
      env.TPI_DB.prepare("UPDATE live_broadcasts SET visibility=?, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?").bind(visibility, now, now, record.broadcast.id),
      env.TPI_DB.prepare("UPDATE tpi_videos SET status='published', published_at=COALESCE(published_at, ?), viewing_access=?, broadcast_status=?, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?").bind(now, visibility === "public" ? "public" : "members", record.broadcast.scheduled_at ? "upcoming" : "ready", now, now, record.video.id)
    ]);
  } else if (action === "unpublish") {
    await env.TPI_DB.batch([
      env.TPI_DB.prepare("UPDATE tpi_videos SET status='draft', is_live=0, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?").bind(now, now, record.video.id),
      env.TPI_DB.prepare("UPDATE live_broadcasts SET updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?").bind(now, now, record.broadcast.id)
    ]);
  } else if (action === "cancel") {
    if (["ended", "cancelled"].includes(record.broadcast.status)) return json({ error: "This broadcast is already finalized." }, 409);
    await env.TPI_DB.prepare("UPDATE live_broadcasts SET status='cancelled', ended_at=COALESCE(ended_at, ?), updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?").bind(now, now, now, record.broadcast.id).run();
    await syncTpiVideoFromLiveBroadcast(env, record.broadcast.id, "cancelled");
  } else if (action === "status") {
    const next = clean(data.status).toLowerCase();
    if (!["ready", "live", "ended", "cancelled"].includes(next)) return json({ error: "Unsupported broadcast status." }, 400);
    const current = record.broadcast.status;
    const allowed = current === next || (current === "ready" && ["live", "cancelled"].includes(next)) || (current === "live" && next === "ended");
    if (!allowed) return json({ error: `Invalid broadcast transition from ${current} to ${next}.` }, 409);
    await env.TPI_DB.prepare(`UPDATE live_broadcasts SET status=?, started_at=CASE WHEN ?='live' THEN COALESCE(started_at, ?) ELSE started_at END, ended_at=CASE WHEN ? IN ('ended','cancelled') THEN COALESCE(ended_at, ?) ELSE ended_at END, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?`).bind(next, next, now, next, now, now, now, record.broadcast.id).run();
    await syncTpiVideoFromLiveBroadcast(env, record.broadcast.id, next);
  } else if (action === "playback") {
    const playback = validateBroadcastPlayback(data.playbackUrl);
    if (!playback.ok || !playback.url) return json({ error: playback.error || "A supported playback URL is required." }, 400);
    await env.TPI_DB.batch([
      env.TPI_DB.prepare("UPDATE live_broadcasts SET playback_provider=?, playback_url=?, playback_verified=0, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?").bind(playback.provider, playback.url, now, now, record.broadcast.id),
      env.TPI_DB.prepare("UPDATE tpi_videos SET playback_provider=?, playback_url=?, playback_verified=0, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?").bind(playback.provider, playback.url, now, now, record.video.id)
    ]);
  } else if (action === "replay") {
    const publish = data.publish !== false;
    const replay = validateBroadcastPlayback(data.replayUrl || record.broadcast.replay_url || record.video.replay_url);
    if (publish && (!replay.ok || !replay.url)) return json({ error: replay.error || "A supported replay URL is required." }, 400);
    await env.TPI_DB.batch([
      env.TPI_DB.prepare("UPDATE live_broadcasts SET replay_url=?, replay_published=?, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?").bind(publish ? replay.url : null, publish ? 1 : 0, now, now, record.broadcast.id),
      env.TPI_DB.prepare("UPDATE tpi_videos SET replay_url=?, replay_published=?, updated_at=?, sync_version=sync_version+1, last_sync_at=? WHERE id=?").bind(publish ? replay.url : null, publish ? 1 : 0, now, now, record.video.id)
    ]);
  }
  const updated = await findTpiBroadcast(env, record.broadcast.id);
  if (action === "publish" && !wasPublished && updated?.video?.status === "published") {
    await notifyVideoFollowers(env, updated.video.channel_id, {
      title: updated.video.title,
      description: updated.video.description || "A creator you follow published a live broadcast.",
      slug: updated.video.slug,
      creatorId: updated.video.created_by
    });
  }
  if (action === "replay" && data.publish !== false && !hadReplay && updated?.video?.replay_published) {
    await notifyVideoFollowers(env, updated.video.channel_id, {
      title: `${updated.video.title} replay available`,
      description: "A replay is now available from a creator you follow.",
      slug: updated.video.slug,
      creatorId: updated.video.created_by
    });
  }
  return json({ ok: true, broadcast: tpiBroadcastPayload({ broadcast: updated.broadcast, video: updated.video }, true) }, 200, { "Cache-Control": "no-store" });
}

async function handleListTpiVideos(request, env) {
  const url = new URL(request.url);
  const user = await getSessionUser(request, env);
  const requestedStatus = clean(url.searchParams.get("status"));
  const mine = url.searchParams.get("mine") === "true" || url.searchParams.get("mine") === "1";
  const category = clean(url.searchParams.get("category"));
  const source = clean(url.searchParams.get("source")).toLowerCase() || "all";
  const creator = clean(url.searchParams.get("creator")).slice(0, 120);
  const queryText = clean(url.searchParams.get("q")).slice(0, 120);
  const following = url.searchParams.get("following") === "true" || url.searchParams.get("following") === "1";
  const page = Math.max(parseInt(url.searchParams.get("page") || "1", 10) || 1, 1);
  const pageSize = Math.min(Math.max(parseInt(url.searchParams.get("pageSize") || "24", 10) || 24, 1), 48);
  const offset = (page - 1) * pageSize;
  const sort = ["oldest", "alpha", "relevance"].includes(clean(url.searchParams.get("sort")).toLowerCase())
    ? clean(url.searchParams.get("sort")).toLowerCase() : "newest";
  const liveFilter = url.searchParams.get("live");
  const requestedFormat = clean(url.searchParams.get("format")).toLowerCase();
  const formatFilter = ["regular", "shorts"].includes(requestedFormat) ? requestedFormat : "";

  if (mine && (!user || !["owner", "admin", "contributor"].includes(user.role))) {
    return json({ error: "Contributor login required." }, 401);
  }
  if (following && !user) return json({ error: "Member login required." }, 401);
  if (requestedStatus && !user) return json({ videos: [], page, pageSize, hasMore: false }, 200, { "Cache-Control": "private, no-store" });

  const authoredRows = [];
  const scrapedRows = [];
  const like = `%${queryText}%`;
  const authoredParams = [];
  let authoredQuery = tpiVideoSelectSql() + " WHERE 1=1";
  if (mine) {
    authoredQuery += " AND tv.created_by = ?";
    authoredParams.push(user.id);
    if (requestedStatus && requestedStatus !== "all") {
      authoredQuery += " AND tv.status = ?";
      authoredParams.push(requestedStatus);
    }
  } else if (requestedStatus) {
    authoredQuery += " AND tv.status = ?";
    authoredParams.push(requestedStatus);
    if (!["owner", "admin"].includes(user.role)) {
      authoredQuery += " AND tv.created_by = ?";
      authoredParams.push(user.id);
    }
  } else {
    authoredQuery += " AND tv.status = 'published'";
    if (!user) authoredQuery += " AND tv.viewing_access = 'public'";
  }
  if (category) { authoredQuery += " AND tv.category = ?"; authoredParams.push(category); }
  if (creator) {
    authoredQuery += " AND (ch.slug = ? OR c.username = ? OR c.display_name LIKE ?)";
    authoredParams.push(creator, creator, `%${creator}%`);
  }
  if (queryText) {
    authoredQuery += " AND (tv.title LIKE ? OR tv.description LIKE ? OR tv.tags LIKE ? OR tv.category LIKE ? OR ch.display_name LIKE ? OR c.display_name LIKE ? OR c.username LIKE ?)";
    authoredParams.push(like, like, like, like, like, like, like);
  }
  if (liveFilter === "true" || liveFilter === "1") authoredQuery += " AND tv.is_live = 1";
  if (liveFilter === "false" || liveFilter === "0") authoredQuery += " AND tv.is_live = 0";
  if (url.searchParams.get("featured") === "true") authoredQuery += " AND tv.featured = 1";
  if (following) {
    authoredQuery += " AND tv.viewing_access = 'public' AND EXISTS (SELECT 1 FROM tpi_video_follows vf WHERE vf.channel_id = tv.channel_id AND vf.follower_id = ?)";
    authoredParams.push(user.id);
  }
  if (source !== "discovered") {
    const result = await env.TPI_DB.prepare(authoredQuery + " ORDER BY COALESCE(NULLIF(tv.published_at, ''), tv.updated_at) DESC LIMIT 200")
      .bind(...authoredParams).all();
    authoredRows.push(...(result.results || []).filter(row => mine || canReadTpiVideo(row, user)).map(row => ({ ...row, sourceType: "creator" })));
  }

  if (!mine && !requestedStatus && source !== "creator" && !following && liveFilter !== "true" && liveFilter !== "1") {
    const scrapedParams = [];
    let scrapedQuery = `SELECT id, title, description, thumbnail_url AS thumbnail, source_url AS videoUrl,
      source_name AS platform, source_name AS sourceName, channel_name AS channelName,
      duration_seconds AS duration, category, published_at AS publishedAt, scraped_at AS createdAt
      FROM videos WHERE status = 'approved'`;
    if (category) { scrapedQuery += " AND category = ?"; scrapedParams.push(category.toLowerCase()); }
    if (queryText) {
      scrapedQuery += " AND (title LIKE ? OR description LIKE ? OR category LIKE ? OR source_name LIKE ? OR channel_name LIKE ?)";
      scrapedParams.push(like, like, like, like, like);
    }
    if (creator) { scrapedQuery += " AND channel_name LIKE ?"; scrapedParams.push(`%${creator}%`); }
    const scrapedResult = await env.TPI_DB.prepare(scrapedQuery + " ORDER BY COALESCE(NULLIF(published_at, ''), scraped_at) DESC LIMIT 200")
      .bind(...scrapedParams).all();
    scrapedRows.push(...(scrapedResult.results || []).map(row => ({ ...row, slug: `scraped-${row.id}`, sourceType: "discovered", status: "published", viewingAccess: "public", isLive: false, featured: false, tags: [] })));
  }

  const combined = authoredRows.concat(scrapedRows).filter(row => {
    if (!formatFilter) return true;
    return formatFilter === "shorts" ? ["shorts", "reel", "reels"].includes(String(row.format || "").toLowerCase()) : !["shorts", "reel", "reels"].includes(String(row.format || "").toLowerCase());
  });
  combined.sort((a, b) => {
    if (sort === "alpha") return String(a.title || "").localeCompare(String(b.title || ""));
    if (sort === "relevance" && queryText) {
      const q = queryText.toLowerCase();
      const score = row => (String(row.title || "").toLowerCase().startsWith(q) ? 0 : String(row.title || "").toLowerCase().includes(q) ? 1 : 2);
      return score(a) - score(b) || String(b.publishedAt || b.published_at || "").localeCompare(String(a.publishedAt || a.published_at || ""));
    }
    const left = String(a.publishedAt || a.published_at || a.createdAt || a.created_at || "");
    const right = String(b.publishedAt || b.published_at || b.createdAt || b.created_at || "");
    return sort === "oldest" ? left.localeCompare(right) : right.localeCompare(left);
  });
  const pageRows = combined.slice(offset, offset + pageSize + 1);
  const hasMore = pageRows.length > pageSize;
  const videos = pageRows.slice(0, pageSize).map(row => row.sourceType === "discovered" ? scrapedVideoPayload(row) : tpiVideoPayload(row));
  return json({ videos, page, pageSize, hasMore, nextPage: hasMore ? page + 1 : null }, 200, { "Cache-Control": mine || requestedStatus ? "private, no-store" : "no-store" });
}

function scrapedVideoPayload(row) {
  const durationSeconds = Number.isFinite(Number(row.duration)) && Number(row.duration) > 0 ? Math.floor(Number(row.duration)) : null;
  return {
    id: String(row.id), slug: row.slug || `scraped-${row.id}`, title: row.title, description: row.description || "",
    publishedAt: row.publishedAt || null, category: row.category || "Discovered Video", tags: [], platform: row.platform || "External source",
    sourceName: row.sourceName || row.platform || "External source", sourceType: "discovered", videoUrl: row.videoUrl || "", embedUrl: "",
    thumbnail: row.thumbnail || "", featured: false, isLive: false, liveStartedAt: null, series: "", episode: "",
    duration: durationSeconds === null ? "" : String(durationSeconds), durationSeconds, durationUnit: "seconds", viewingAccess: "public", status: "published", channelId: null,
    channelSlug: null, channelName: row.channelName || row.sourceName || null, creator: null,
    createdAt: row.createdAt || row.publishedAt || null, updatedAt: row.createdAt || row.publishedAt || null
  };
}

async function handleGetTpiVideo(path, env, request) {
  const slug = clean(decodeURIComponent(path.replace(/^\/tpi-videos\//, "")));
  if (!slug) return json({ error: "Video slug is required." }, 400);
  const user = await getSessionUser(request, env);
  const row = await env.TPI_DB.prepare(tpiVideoSelectSql() + " WHERE tv.slug = ? LIMIT 1").bind(slug).first();
  if (row) {
    if (!canReadTpiVideo(row, user)) return json({ error: "Video not found." }, 404, { "Cache-Control": "no-store" });
    return json({ video: tpiVideoPayload({ ...row, sourceType: "creator" }) }, 200, { "Cache-Control": "no-store" });
  }
  const scrapedId = slug.match(/^scraped-(\d+)$/)?.[1];
  if (scrapedId) {
    const scraped = await env.TPI_DB.prepare(`SELECT id, title, description, thumbnail_url AS thumbnail, source_url AS videoUrl,
      source_name AS platform, source_name AS sourceName, channel_name AS channelName,
      duration_seconds AS duration, category, published_at AS publishedAt, scraped_at AS createdAt
      FROM videos WHERE id = ? AND status = 'approved'`).bind(scrapedId).first();
    if (scraped) return json({ video: scrapedVideoPayload({ ...scraped, slug }) }, 200, { "Cache-Control": "no-store" });
  }
  return json({ error: "Video not found." }, 404, { "Cache-Control": "no-store" });
}

async function handleLinkPreview(request, env) {
  const requestUrl = new URL(request.url);
  const raw = requestUrl.searchParams.get("url") || "";
  const safe = isSafePreviewUrl(raw);
  if (!safe.ok) return json({ error: safe.error }, 400, { "Cache-Control": "no-store" });

  const host = safe.url.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "paranormalinitiative.com") {
    const id = safe.url.searchParams.get("id") || safe.url.searchParams.get("slug") || "";
    if (["/tpi-video", "/tpi-video.html"].includes(safe.url.pathname) && id) {
      const row = await env.TPI_DB.prepare(tpiVideoSelectSql() + " WHERE tv.slug = ? LIMIT 1").bind(clean(id)).first();
      if (row && row.status === "published" && row.viewing_access === "public") {
        return json({ url: safe.url.toString(), title: row.title, description: String(row.description || "").slice(0, 320), image: row.thumbnail || "", host, fetched: true }, 200, { "Cache-Control": "public, max-age=300" });
      }
      const scrapedId = id.match(/^scraped-(\d+)$/)?.[1];
      if (scrapedId) {
        const scraped = await env.TPI_DB.prepare("SELECT title, description, thumbnail_url AS thumbnail FROM videos WHERE id = ? AND status = 'approved'").bind(scrapedId).first();
        if (scraped) return json({ url: safe.url.toString(), title: scraped.title, description: String(scraped.description || "").slice(0, 320), image: scraped.thumbnail || "", host, fetched: true }, 200, { "Cache-Control": "public, max-age=300" });
      }
    }
    return json({ url: safe.url.toString(), title: "The Paranormal Initiative", description: "", image: "", host, fetched: false }, 200, { "Cache-Control": "public, max-age=300" });
  }

  const result = await fetchExternalLinkPreview(safe.url.toString(), { env });
  if (!result.ok) return json({ error: result.error }, result.status || 502, { "Cache-Control": "no-store" });
  return json(result.preview || { url: safe.url.toString(), title: safe.url.hostname, description: "", image: "", host, fetched: false }, 200, { "Cache-Control": "public, max-age=300" });
}

function validateTpiVideoFields(data, existing = null) {
  const title = cleanVideoText(data.title !== undefined ? data.title : existing?.title, 180);
  if (!title) return { error: "Title is required." };
  const description = cleanVideoText(data.description !== undefined ? data.description : existing?.description, 10000);
  const category = cleanVideoText(data.category !== undefined ? data.category : existing?.category, 120) || "Applied Paranormal Research and Studies";
  if (!TPI_VIDEO_CATEGORIES.has(category)) return { error: "Choose a supported TPI video category." };
  const videoUrl = clean(data.videoUrl !== undefined ? data.videoUrl : existing?.video_url);
  const embedUrl = clean(data.embedUrl !== undefined ? data.embedUrl : existing?.embed_url);
  const source = validateVideoSource(videoUrl, embedUrl);
  if (!source.ok) return { error: source.error };
  const thumbnail = clean(data.thumbnail !== undefined ? data.thumbnail : existing?.thumbnail);
  const thumb = validateThumbnailUrl(thumbnail);
  if (!thumb.ok) return { error: thumb.error };
  return {
    title, description, category, videoUrl: source.videoUrl, embedUrl: source.embedUrl,
    thumbnail: thumb.value, platform: source.platform, tags: normalizeVideoTags(data.tags !== undefined ? data.tags : existing?.tags),
    featured: data.featured !== undefined ? (data.featured ? 1 : 0) : Number(existing?.featured || 0),
    isLive: data.isLive !== undefined ? (data.isLive ? 1 : 0) : Number(existing?.is_live || 0),
    liveStartedAt: data.isLive ? (clean(data.liveStartedAt) || new Date().toISOString()) : (data.isLive === false ? null : (existing?.live_started_at || null)),
    series: cleanVideoText(data.series !== undefined ? data.series : existing?.series, 180),
    episode: cleanVideoText(data.episode !== undefined ? data.episode : existing?.episode, 40),
    duration: cleanVideoText(data.duration !== undefined ? data.duration : existing?.duration, 30),
    format: ["shorts", "reel", "reels"].includes(String(data.format !== undefined ? data.format : existing?.format || "").toLowerCase()) ? "shorts" : "regular",
    viewingAccess: data.viewingAccess === "public" ? "public" : (data.viewingAccess === "members" ? "members" : (existing?.viewing_access || "members"))
  };
}

async function resolveOwnedChannel(env, user, channelId) {
  if (!channelId) return ensureTpiChannel(env, user);
  const channel = await env.TPI_DB.prepare("SELECT * FROM tpi_video_channels WHERE id = ? AND owner_id = ?").bind(channelId, user.id).first();
  return channel || null;
}

async function handleCreateTpiVideo(request, env, user) {
  const data = await readJson(request);
  const fields = validateTpiVideoFields(data);
  if (fields.error) return json({ error: fields.error }, 400);
  const channel = await resolveOwnedChannel(env, user, clean(data.channelId));
  if (!channel) return json({ error: "Channel was not found or is not owned by this account." }, 403);
  const baseSlug = slugify(data.slug || fields.title);
  const existing = await env.TPI_DB.prepare("SELECT id FROM tpi_videos WHERE slug = ?").bind(baseSlug).first();
  const finalSlug = existing ? `${baseSlug}-${Date.now()}` : baseSlug;
  const id = clean(data.id) || crypto.randomUUID();
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`INSERT INTO tpi_videos
    (id, slug, title, description, published_at, category, tags, platform, video_url, embed_url, thumbnail, featured, is_live, live_started_at, series, episode, duration, format, viewing_access, status, created_by, created_at, updated_at, channel_id)
    VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`)
    .bind(id, finalSlug, fields.title, fields.description, fields.category, fields.tags, fields.platform, fields.videoUrl, fields.embedUrl, fields.thumbnail, fields.featured, fields.isLive, fields.liveStartedAt, fields.series, fields.episode, fields.duration, fields.format, fields.viewingAccess, user.id, now, now, channel.id).run();
  return json({ ok: true, id, slug: finalSlug, status: "draft", channelSlug: channel.slug });
}

async function handleUpdateTpiVideo(path, request, env, user) {
  const slug = clean(decodeURIComponent(path.replace(/^\/tpi-videos\//, "")));
  if (!slug) return json({ error: "Video slug is required." }, 400);
  const existing = await env.TPI_DB.prepare("SELECT * FROM tpi_videos WHERE slug = ?").bind(slug).first();
  if (!existing) return json({ error: "Video not found." }, 404);
  if (!tpiVideoOwnerOrAdmin(existing, user)) return json({ error: "You can only edit your own video listings." }, 403);
  const data = await readJson(request);
  const fields = validateTpiVideoFields(data, existing);
  if (fields.error) return json({ error: fields.error }, 400);
  const channel = await resolveOwnedChannel(env, user, data.channelId !== undefined ? clean(data.channelId) : existing.channel_id);
  if (!channel) return json({ error: "Channel was not found or is not owned by this account." }, 403);
  let newSlug = existing.slug;
  if (data.slug !== undefined) {
    const desired = slugify(data.slug);
    const taken = await env.TPI_DB.prepare("SELECT id FROM tpi_videos WHERE slug = ? AND id != ?").bind(desired, existing.id).first();
    if (taken) return json({ error: "That video slug is already in use." }, 409);
    newSlug = desired;
  }
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`UPDATE tpi_videos SET slug=?, title=?, description=?, category=?, tags=?, platform=?, video_url=?, embed_url=?, thumbnail=?, featured=?, is_live=?, live_started_at=?, series=?, episode=?, duration=?, format=?, viewing_access=?, channel_id=?, updated_at=? WHERE id=?`)
    .bind(newSlug, fields.title, fields.description, fields.category, fields.tags, fields.platform, fields.videoUrl, fields.embedUrl, fields.thumbnail, fields.featured, fields.isLive, fields.liveStartedAt, fields.series, fields.episode, fields.duration, fields.format, fields.viewingAccess, channel.id, now, existing.id).run();
  return json({ ok: true, id: existing.id, slug: newSlug, status: existing.status, channelSlug: channel.slug });
}

async function handleTpiVideoLifecycle(path, env, user) {
  const match = path.match(/^\/tpi-videos\/([^/]+)\/(publish|unpublish|remove)$/);
  const slug = clean(decodeURIComponent(match?.[1] || ""));
  const action = match?.[2];
  const existing = await env.TPI_DB.prepare("SELECT * FROM tpi_videos WHERE slug = ?").bind(slug).first();
  if (!existing) return json({ error: "Video not found." }, 404);
  if (!tpiVideoOwnerOrAdmin(existing, user)) return json({ error: "You can only manage your own video listings." }, 403);
  if (action === "remove") {
    await env.TPI_DB.prepare("UPDATE tpi_videos SET status='removed', is_live=0, updated_at=? WHERE id=?").bind(new Date().toISOString(), existing.id).run();
    return json({ ok: true, id: existing.id, status: "removed" });
  }
  if (action === "unpublish") {
    await env.TPI_DB.prepare("UPDATE tpi_videos SET status='draft', is_live=0, updated_at=? WHERE id=?").bind(new Date().toISOString(), existing.id).run();
    return json({ ok: true, id: existing.id, status: "draft" });
  }
  const fields = validateTpiVideoFields(existing, existing);
  if (fields.error) return json({ error: `Cannot publish: ${fields.error}` }, 400);
  const now = new Date().toISOString();
  await env.TPI_DB.prepare("UPDATE tpi_videos SET status='published', published_at=COALESCE(NULLIF(published_at,''),?), updated_at=? WHERE id=?").bind(now, now, existing.id).run();
  if (existing.status !== "published") await notifyVideoFollowers(env, existing.channel_id, { title: fields.title, description: fields.description || fields.category, slug: existing.slug, creatorId: existing.created_by });
  return json({ ok: true, id: existing.id, status: "published" });
}

async function notifyMember(env, recipientId, notification) {
  const recipient = await env.TPI_DB.prepare("SELECT id, notification_prefs AS notificationPrefs FROM contributors WHERE id = ? AND active = 1").bind(recipientId).first();
  if (!recipient || !categoryEnabledForType(recipient.notificationPrefs, notification.type)) return false;
  await env.TPI_DB.prepare(`
    INSERT INTO member_notifications (id, contributor_id, title, body, action_href, type, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(crypto.randomUUID(), recipient.id, clean(notification.title).slice(0, 160), clean(notification.body).slice(0, 500), clean(notification.actionHref).slice(0, 500), clean(notification.type).slice(0, 60), notification.createdBy || null).run();
  return true;
}

async function notifyVideoFollowers(env, channelId, video) {
  if (!channelId) return 0;
  const { results } = await env.TPI_DB.prepare("SELECT follower_id AS followerId FROM tpi_video_follows WHERE channel_id = ? AND follower_id != ?").bind(channelId, video.creatorId || "").all();
  let sent = 0;
  for (const row of results || []) {
    if (await notifyMember(env, row.followerId, {
      title: `New video from ${video.title}`,
      body: video.description || "A creator you follow published a new video.",
      actionHref: `tpi-video.html?id=${encodeURIComponent(video.slug)}`,
      type: "video",
      createdBy: video.creatorId
    })) sent += 1;
  }
  return sent;
}

async function handleDeleteTpiVideo(path, env, user) {
  const slug = clean(decodeURIComponent(path.replace(/^\/tpi-videos\//, "")));
  const existing = await env.TPI_DB.prepare("SELECT id, created_by FROM tpi_videos WHERE slug = ?").bind(slug).first();
  if (!existing) return json({ error: "Video not found." }, 404);
  if (!tpiVideoOwnerOrAdmin(existing, user)) return json({ error: "You can only remove your own video listings." }, 403);
  await env.TPI_DB.prepare("UPDATE tpi_videos SET status='removed', is_live=0, updated_at=? WHERE id=?").bind(new Date().toISOString(), existing.id).run();
  return json({ ok: true, removed: true, id: existing.id, status: "removed" });
}

async function handleGetMyTpiChannel(env, user) {
  const channel = await ensureTpiChannel(env, user);
  return json({ channel: { id: channel.id, slug: channel.slug, displayName: channel.display_name, description: channel.description, artworkUrl: channel.artwork_url, visibility: channel.visibility, owner: { username: user.username, displayName: user.display_name, photoUrl: user.photo_url || "" } } }, 200, { "Cache-Control": "private, no-store" });
}

async function handleUpdateMyTpiChannel(request, env, user) {
  const data = await readJson(request);
  const existing = await ensureTpiChannel(env, user);
  const displayName = cleanVideoText(data.displayName !== undefined ? data.displayName : existing.display_name, 120);
  if (!displayName) return json({ error: "Channel name is required." }, 400);
  const description = cleanVideoText(data.description !== undefined ? data.description : existing.description, 1200);
  const artwork = validateThumbnailUrl(data.artworkUrl !== undefined ? data.artworkUrl : existing.artwork_url);
  if (!artwork.ok) return json({ error: artwork.error }, 400);
  const desiredSlug = slugify(data.slug !== undefined ? data.slug : existing.slug);
  const taken = await env.TPI_DB.prepare("SELECT id FROM tpi_video_channels WHERE slug=? AND id!=?").bind(desiredSlug, existing.id).first();
  if (taken) return json({ error: "That channel slug is already in use." }, 409);
  const visibility = data.visibility === "private" ? "private" : "public";
  const now = new Date().toISOString();
  await env.TPI_DB.prepare("UPDATE tpi_video_channels SET slug=?, display_name=?, description=?, artwork_url=?, visibility=?, updated_at=? WHERE id=? AND owner_id=?")
    .bind(desiredSlug, displayName, description, artwork.value, visibility, now, existing.id, user.id).run();
  return handleGetMyTpiChannel(env, user);
}

async function handleGetTpiChannel(path, env, request) {
  const slug = clean(decodeURIComponent(path.replace(/^\/tpi-channels\//, "")));
  const channel = await env.TPI_DB.prepare(`SELECT ch.*, c.username, c.display_name AS ownerDisplayName, c.title AS ownerTitle, c.photo_url AS ownerPhoto
    FROM tpi_video_channels ch JOIN contributors c ON c.id=ch.owner_id WHERE ch.slug=? AND ch.visibility='public' AND c.active=1`).bind(slug).first();
  if (!channel) return json({ error: "Channel not found." }, 404);
  const { results } = await env.TPI_DB.prepare(tpiVideoSelectSql() + " WHERE tv.channel_id=? AND tv.status='published' AND tv.viewing_access='public' ORDER BY tv.published_at DESC LIMIT 200").bind(channel.id).all();
  const user = request ? await getSessionUser(request, env) : null;
  const followCount = await env.TPI_DB.prepare("SELECT COUNT(*) AS count FROM tpi_video_follows WHERE channel_id = ?").bind(channel.id).first();
  const following = user ? await env.TPI_DB.prepare("SELECT id FROM tpi_video_follows WHERE channel_id = ? AND follower_id = ?").bind(channel.id, user.id).first() : null;
  return json({ channel: { id: channel.id, slug: channel.slug, displayName: channel.display_name, description: channel.description, artworkUrl: channel.artwork_url,
    followerCount: Number(followCount?.count || 0), following: Boolean(following),
    owner: { username: channel.username, displayName: channel.ownerDisplayName, title: channel.ownerTitle || "", photoUrl: channel.ownerPhoto || "" },
    videos: results.map(row => tpiVideoPayload({ ...row, sourceType: "creator" })) } }, 200, { "Cache-Control": "no-store" });
}

async function handleToggleTpiChannelFollow(path, env, user, shouldFollow) {
  const slug = clean(decodeURIComponent(path.match(/^\/tpi-channels\/([^/]+)\/follow$/)?.[1] || ""));
  const channel = await env.TPI_DB.prepare("SELECT id, owner_id AS ownerId, slug, display_name AS displayName, visibility FROM tpi_video_channels WHERE slug = ? AND visibility = 'public'").bind(slug).first();
  if (!channel) return json({ error: "Channel not found." }, 404);
  if (channel.ownerId === user.id) return json({ error: "You cannot follow your own channel." }, 400);
  if (shouldFollow) {
    const result = await env.TPI_DB.prepare("INSERT OR IGNORE INTO tpi_video_follows (id, channel_id, follower_id) VALUES (?, ?, ?)").bind(crypto.randomUUID(), channel.id, user.id).run();
    if (Number(result.meta?.changes || 0) > 0) {
      await notifyMember(env, channel.ownerId, { title: `${user.display_name || user.username} followed your channel`, body: "A TPI member is now following your creator channel.", actionHref: `tpi-channel.html?slug=${encodeURIComponent(channel.slug)}`, type: "video", createdBy: user.id });
    }
  } else {
    await env.TPI_DB.prepare("DELETE FROM tpi_video_follows WHERE channel_id = ? AND follower_id = ?").bind(channel.id, user.id).run();
  }
  const count = await env.TPI_DB.prepare("SELECT COUNT(*) AS count FROM tpi_video_follows WHERE channel_id = ?").bind(channel.id).first();
  return json({ channelSlug: channel.slug, following: shouldFollow, followerCount: Number(count?.count || 0) }, 200, { "Cache-Control": "no-store" });
}

async function handleShareTpiVideo(path, request, env, user) {
  const slug = clean(decodeURIComponent(path.match(/^\/tpi-videos\/([^/]+)\/share$/)?.[1] || ""));
  let video = await env.TPI_DB.prepare(tpiVideoSelectSql() + " WHERE tv.slug = ? LIMIT 1").bind(slug).first();
  if (video) {
    if (video.viewing_access !== "public" || !canReadTpiVideo(video, user) || video.status !== "published") return json({ error: "Video not found." }, 404);
    video = { ...video, sourceType: "creator" };
  } else {
    const scrapedId = slug.match(/^scraped-(\d+)$/)?.[1];
    if (!scrapedId) return json({ error: "Video not found." }, 404);
    const scraped = await env.TPI_DB.prepare(`SELECT id, title, description, thumbnail_url AS thumbnail, source_url AS videoUrl,
      source_name AS platform, source_name AS sourceName, channel_name AS channelName,
      duration_seconds AS duration, category, published_at AS publishedAt, scraped_at AS createdAt
      FROM videos WHERE id = ? AND status = 'approved'`).bind(scrapedId).first();
    if (!scraped || !validateExternalShareUrl(scraped.videoUrl)) return json({ error: "Video not found." }, 404);
    video = scrapedVideoPayload({ ...scraped, slug });
  }
  const data = await readJson(request);
  const message = clean(data.message).slice(0, 1000);
  const category = await env.TPI_DB.prepare("SELECT id FROM community_categories WHERE id = 'general' AND active = 1").first();
  if (!category) return json({ error: "Community sharing is not available." }, 503);
  const postId = crypto.randomUUID();
  const watchUrl = video.sourceType === "discovered" && video.videoUrl
    ? video.videoUrl
    : new URL(`/tpi-video?id=${encodeURIComponent(video.slug)}`, request.url).toString();
  const body = [message, `Watch: ${watchUrl}`].filter(Boolean).join("\n\n");
  await env.TPI_DB.prepare(`INSERT INTO community_posts (id, category_id, author_id, title, body, status, updated_at) VALUES (?, 'general', ?, ?, ?, 'visible', CURRENT_TIMESTAMP)`)
    .bind(postId, user.id, `Video: ${video.title}`.slice(0, 160), body).run();
  await insertCommunityAttachments(env, postId, "post", [{ url: watchUrl, key: "", name: video.title, contentType: "text/uri-list", mediaType: "link", sortOrder: 0 }]);
  await createCommunityContentNotifications(env, user, { postId, postTitle: video.title, body, attachments: [{ mediaType: "link" }] });
  return json({ ok: true, postId, href: `/member-home?member=1#post-${encodeURIComponent(postId)}` });
}

function validateExternalShareUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

function slugify(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "untitled-video";
}

function detectPlatform(url) {
  const u = String(url || "").toLowerCase();
  if (u.includes("rumble.com")) return "Rumble";
  if (u.includes("youtube.com") || u.includes("youtu.be")) return "YouTube";
  return "";
}

const VIDEO_REACTIONS = new Set(["like", "love", "care", "haha", "wow", "sad", "angry"]);

async function handleGetVideoReactions(request, env) {
  const url = new URL(request.url);
  const videoId = clean(url.searchParams.get("videoId"));
  if (!videoId) return json({ error: "videoId is required." }, 400);

  const user = await getSessionUser(request, env);
  const liveBroadcast = await getLiveBroadcast(env, videoId);
  if (liveBroadcast && liveBroadcast.status !== "cancelled") {
    return json({ videoId, ...(await getLiveReactionPayload(env, liveBroadcast.id, user)) }, 200, { "Cache-Control": "no-store" });
  }

  const { results } = await env.TPI_DB.prepare(`
    SELECT reaction, COUNT(*) AS count
    FROM video_reactions
    WHERE video_id = ?
    GROUP BY reaction
  `).bind(videoId).all();

  const reactionCounts = {};
  (results || []).forEach(row => {
    if (VIDEO_REACTIONS.has(row.reaction)) {
      reactionCounts[row.reaction] = Number(row.count || 0);
    }
  });

  let userReaction = null;
  if (user) {
    const row = await env.TPI_DB.prepare(`
      SELECT reaction FROM video_reactions WHERE video_id = ? AND contributor_id = ? LIMIT 1
    `).bind(videoId, user.id).first();
    userReaction = row?.reaction || null;
  }

  return json({ videoId, reactionCounts, userReaction, signedIn: Boolean(user) });
}

async function handleSetVideoReaction(request, env, user) {
  const data = await readJson(request);
  const videoId = clean(data.videoId);
  const reaction = clean(data.reaction).toLowerCase();
  if (!videoId) return json({ error: "videoId is required." }, 400);
  if (!VIDEO_REACTIONS.has(reaction)) return json({ error: "Reaction was not recognized." }, 400);

  const liveBroadcast = await getLiveBroadcast(env, videoId);
  if (liveBroadcast && liveBroadcast.status !== "cancelled") {
    return setLiveReactionForBroadcast(new Request(request.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reaction })
    }), env, user, liveBroadcast);
  }

  const existing = await env.TPI_DB.prepare(`
    SELECT reaction FROM video_reactions WHERE video_id = ? AND contributor_id = ? LIMIT 1
  `).bind(videoId, user.id).first();

  await env.TPI_DB.prepare("DELETE FROM video_reactions WHERE video_id = ? AND contributor_id = ?")
    .bind(videoId, user.id).run();

  let userReaction = null;
  if (existing?.reaction !== reaction) {
    userReaction = reaction;
    const now = new Date().toISOString();
    await env.TPI_DB.prepare(`
      INSERT INTO video_reactions (id, video_id, contributor_id, reaction, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), videoId, user.id, reaction, now, now).run();
  }

  const { results } = await env.TPI_DB.prepare(`
    SELECT reaction, COUNT(*) AS count FROM video_reactions WHERE video_id = ? GROUP BY reaction
  `).bind(videoId).all();
  const reactionCounts = {};
  (results || []).forEach(row => {
    if (VIDEO_REACTIONS.has(row.reaction)) reactionCounts[row.reaction] = Number(row.count || 0);
  });

  return json({ videoId, reactionCounts, userReaction, signedIn: true });
}

async function handleGetVideoSaves(env, user) {
  const legacy = await env.TPI_DB.prepare(`
    SELECT vs.video_id AS videoId, vs.created_at AS savedAt,
           tv.title, tv.slug, tv.thumbnail, tv.category, tv.duration, tv.published_at AS publishedAt
    FROM video_saves vs
    JOIN tpi_videos tv ON tv.id = vs.video_id
    WHERE vs.contributor_id = ? AND tv.status = 'published'
    ORDER BY vs.created_at DESC
  `).bind(user.id).all();
  const modern = await env.TPI_DB.prepare(`
    SELECT video_key AS videoId, created_at AS savedAt, title, video_key AS slug, thumbnail,
           category, duration, published_at AS publishedAt, source_type AS sourceType,
           destination_url AS destinationUrl, platform, channel_slug AS channelSlug,
           channel_name AS channelName
    FROM tpi_video_saved_items WHERE contributor_id = ? ORDER BY created_at DESC
  `).bind(user.id).all();
  const saves = (legacy.results || []).map(row => ({ ...row, sourceType: "creator", destinationUrl: `tpi-video.html?id=${encodeURIComponent(row.slug || row.videoId)}` }))
    .concat(modern.results || []);
  saves.sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || "")));
  return json({ saves });
}

async function handleToggleVideoSave(request, env, user) {
  const data = await readJson(request);
  const videoId = clean(data.videoId || data.videoKey);
  if (!videoId) return json({ error: "videoId is required." }, 400);

  const modernExisting = await env.TPI_DB.prepare("SELECT id FROM tpi_video_saved_items WHERE video_key = ? AND contributor_id = ? LIMIT 1").bind(videoId, user.id).first();
  if (modernExisting) {
    await env.TPI_DB.prepare("DELETE FROM tpi_video_saved_items WHERE id = ?").bind(modernExisting.id).run();
    return json({ videoId, saved: false });
  }

  const existing = await env.TPI_DB.prepare(`
    SELECT vs.id FROM video_saves vs LEFT JOIN tpi_videos tv ON tv.id = vs.video_id
    WHERE (vs.video_id = ? OR tv.slug = ?) AND vs.contributor_id = ? LIMIT 1
  `).bind(videoId, videoId, user.id).first();

  if (existing) {
    await env.TPI_DB.prepare("DELETE FROM video_saves WHERE id = ?").bind(existing.id).run();
    return json({ videoId, saved: false });
  } else {
    let sourceType = "creator";
    let destinationUrl = `tpi-video.html?id=${encodeURIComponent(videoId)}`;
    let video = await env.TPI_DB.prepare(tpiVideoSelectSql() + " WHERE (tv.slug = ? OR tv.id = ?) AND tv.status = 'published' LIMIT 1").bind(videoId, videoId).first();
    if (!video) {
      sourceType = "discovered";
      const externalUrl = clean(data.destinationUrl || data.videoUrl);
      if (!validateExternalShareUrl(externalUrl)) return json({ error: "An approved external video URL is required." }, 400);
      video = { title: cleanVideoText(data.title, 180) || "TPI Video", description: cleanVideoText(data.description, 320), thumbnail: clean(data.thumbnail), category: clean(data.category), duration: clean(data.duration), publishedAt: clean(data.publishedAt), platform: clean(data.platform), channelSlug: clean(data.channelSlug), channelName: clean(data.channelName) };
      destinationUrl = externalUrl;
    }
    await env.TPI_DB.prepare(`INSERT INTO tpi_video_saved_items
      (id, contributor_id, video_key, source_type, destination_url, title, description, thumbnail, category, duration, published_at, platform, channel_slug, channel_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), user.id, videoId, sourceType, destinationUrl, video.title || "TPI Video", video.description || "", video.thumbnail || "", video.category || "", video.duration || "", video.publishedAt || video.published_at || null, video.platform || video.sourceName || "", video.channelSlug || null, video.channelName || null).run();
    return json({ videoId, saved: true });
  }
}

async function handleGetVideoHistory(env, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT video_key AS videoId, source_type AS sourceType, destination_url AS destinationUrl,
           title, thumbnail, platform, last_position_seconds AS lastPositionSeconds,
           completed, watched_at AS watchedAt
    FROM tpi_video_watch_history WHERE contributor_id = ? ORDER BY watched_at DESC LIMIT 200
  `).bind(user.id).all();
  return json({ history: results || [] });
}

async function handleRecordVideoHistory(request, env, user) {
  const data = await readJson(request);
  const videoId = clean(data.videoId || data.videoKey);
  if (!videoId) return json({ error: "videoId is required." }, 400);
  const isCreator = Boolean(await env.TPI_DB.prepare("SELECT id FROM tpi_videos WHERE (id = ? OR slug = ?) AND status = 'published' LIMIT 1").bind(videoId, videoId).first());
  const sourceType = isCreator ? "creator" : "discovered";
  const destinationUrl = isCreator ? `tpi-video.html?id=${encodeURIComponent(videoId)}` : clean(data.destinationUrl || data.videoUrl);
  if (!isCreator && !validateExternalShareUrl(destinationUrl)) return json({ error: "A valid external destination is required." }, 400);
  const position = Math.max(0, Math.min(86400, Number(data.lastPositionSeconds || 0)));
  const completed = data.completed ? 1 : 0;
  await env.TPI_DB.prepare(`INSERT INTO tpi_video_watch_history
    (id, contributor_id, video_key, source_type, destination_url, title, thumbnail, platform, last_position_seconds, completed, watched_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(contributor_id, video_key) DO UPDATE SET destination_url=excluded.destination_url, title=excluded.title,
      thumbnail=excluded.thumbnail, platform=excluded.platform, last_position_seconds=excluded.last_position_seconds,
      completed=excluded.completed, watched_at=CURRENT_TIMESTAMP`)
    .bind(crypto.randomUUID(), user.id, videoId, sourceType, destinationUrl, cleanVideoText(data.title, 180) || "TPI Video", clean(data.thumbnail), clean(data.platform), position, completed).run();
  return json({ ok: true, videoId });
}

async function handleClearVideoHistory(request, env, user) {
  const url = new URL(request.url);
  const videoId = clean(url.searchParams.get("videoId"));
  if (videoId) {
    await env.TPI_DB.prepare("DELETE FROM tpi_video_watch_history WHERE contributor_id = ? AND video_key = ?").bind(user.id, videoId).run();
  } else {
    await env.TPI_DB.prepare("DELETE FROM tpi_video_watch_history WHERE contributor_id = ?").bind(user.id).run();
  }
  return json({ ok: true });
}

async function handleCreateVideoReport(request, env, user) {
  const data = await readJson(request);
  const videoId = clean(data.videoId);
  const reason = clean(data.reason);
  if (!videoId) return json({ error: "videoId is required." }, 400);
  if (!reason) return json({ error: "Reason is required." }, 400);

  const allowedReasons = ["inappropriate", "wrong-video", "broken", "copyright", "explicit", "spam", "other"];
  if (!allowedReasons.includes(reason)) return json({ error: "Invalid reason." }, 400);

  await env.TPI_DB.prepare(`
    INSERT INTO video_reports (id, video_id, contributor_id, reason, details, status)
    VALUES (?, ?, ?, ?, ?, 'open')
  `).bind(crypto.randomUUID(), videoId, user.id, reason, clean(data.details)).run();

  return json({ ok: true, message: "Report received. A TPI administrator will review it." });
}

// ---- StudioFlow room relay (guest invite links; roomId is the credential) ----

const ROOM_GUEST_TTL_MS = 20000;
const ROOM_SIGNAL_TTL_MS = 120000;

function roomRelayId(path, pattern) {
  return clean(decodeURIComponent(path.match(pattern)?.[1] || ""));
}

function roomRelayGuestRow(row) {
  return {
    id: row.guest_id,
    displayName: row.display_name ?? "",
    headline: row.headline ?? "",
    cameraEnabled: Boolean(row.camera_enabled),
    micEnabled: Boolean(row.mic_enabled),
    screenSharing: Boolean(row.screen_sharing),
    joinedAt: Number(row.joined_at),
    lastSeen: Number(row.last_seen),
    waiting: Boolean(row.waiting)
  };
}

async function handleRoomListGuests(path, env) {
  const roomId = roomRelayId(path, /^\/rooms\/([^/]+)\/guests$/);
  if (!roomId) return json({ error: "Room id is required." }, 400);
  const cutoff = Date.now() - ROOM_GUEST_TTL_MS;
  await env.TPI_DB.prepare("DELETE FROM studio_room_guests WHERE room_id = ? AND last_seen < ?").bind(roomId, cutoff).run();
  const result = await env.TPI_DB.prepare(
    "SELECT * FROM studio_room_guests WHERE room_id = ? AND last_seen >= ? ORDER BY joined_at DESC"
  ).bind(roomId, cutoff).all();
  return json({ guests: (result.results ?? []).map(roomRelayGuestRow) });
}

async function handleRoomUpsertGuest(path, request, env) {
  const roomId = roomRelayId(path, /^\/rooms\/([^/]+)\/guests$/);
  if (!roomId) return json({ error: "Room id is required." }, 400);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }
  const guestId = clean(String(body?.id ?? ""));
  if (!guestId) return json({ error: "Guest id is required." }, 400);
  const now = Date.now();
  await env.TPI_DB.prepare(
    `INSERT INTO studio_room_guests
       (room_id, guest_id, display_name, headline, camera_enabled, mic_enabled, screen_sharing, joined_at, last_seen, waiting)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (room_id, guest_id) DO UPDATE SET
       display_name = excluded.display_name,
       headline = excluded.headline,
       camera_enabled = excluded.camera_enabled,
       mic_enabled = excluded.mic_enabled,
       screen_sharing = excluded.screen_sharing,
       last_seen = excluded.last_seen,
       waiting = excluded.waiting`
  ).bind(
    roomId,
    guestId,
    clean(String(body?.displayName ?? "")),
    clean(String(body?.headline ?? "")),
    body?.cameraEnabled ? 1 : 0,
    body?.micEnabled ? 1 : 0,
    body?.screenSharing ? 1 : 0,
    Number(body?.joinedAt) || now,
    Number(body?.lastSeen) || now,
    body?.waiting === false ? 0 : 1
  ).run();
  return json({ ok: true });
}

async function handleRoomRemoveGuest(path, env) {
  const match = path.match(/^\/rooms\/([^/]+)\/guests\/([^/]+)$/);
  const roomId = match ? clean(decodeURIComponent(match[1])) : "";
  const guestId = match ? clean(decodeURIComponent(match[2])) : "";
  if (!roomId || !guestId) return json({ error: "Room id and guest id are required." }, 400);
  await env.TPI_DB.prepare("DELETE FROM studio_room_guests WHERE room_id = ? AND guest_id = ?").bind(roomId, guestId).run();
  return json({ ok: true });
}

async function handleRoomStatus(path, env) {
  const roomId = roomRelayId(path, /^\/rooms\/([^/]+)\/status$/);
  if (!roomId) return json({ error: "Room id is required." }, 400);
  const guestRows = await env.TPI_DB.prepare(
    "SELECT * FROM studio_room_guests WHERE room_id = ? AND last_seen >= ? ORDER BY joined_at DESC"
  ).bind(roomId, Date.now() - ROOM_GUEST_TTL_MS).all();
  const guests = (guestRows.results ?? []).map(roomRelayGuestRow);
  const signalRows = await env.TPI_DB.prepare(
    "SELECT payload FROM studio_room_signals WHERE room_id = ? AND created_at >= ? ORDER BY id DESC LIMIT 10"
  ).bind(roomId, Date.now() - ROOM_SIGNAL_TTL_MS).all();
  const countRow = await env.TPI_DB.prepare("SELECT COUNT(*) AS count FROM studio_room_signals WHERE room_id = ?").bind(roomId).first();
  const recentSignals = (signalRows.results ?? []).map((row) => {
    try {
      const parsed = JSON.parse(row.payload);
      return { guestId: parsed?.guestId ?? "", type: parsed?.type ?? "" };
    } catch {
      return { guestId: "", type: "" };
    }
  });
  return json({
    roomId,
    clientCount: guests.length,
    guestCount: guests.length,
    guests,
    recentSignals,
    signalCount: Number(countRow?.count ?? 0)
  });
}

// ---- StudioFlow per-show invite codes (guest links expire when the show ends) ----
// Todd schedules several shows a month; every broadcast must get its own guest
// code so links from an earlier show stop working. The code is created (and
// re-created if the previous show ended) the first time the host's invite
// modal opens, stays valid for the whole show, and is closed when the host
// exits. Codes persist in D1 across host refreshes and scheduled shows.

const ROOM_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no i/l/o/0/1 look-alikes

function generateRoomCode(length = 8) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let index = 0; index < length; index += 1) code += ROOM_CODE_ALPHABET[bytes[index] % ROOM_CODE_ALPHABET.length];
  return code;
}

async function ensureActiveRoomCode(env) {
  // Reuse the still-open code for an in-progress show; create a fresh one
  // when the previous show was closed (its links stay expired).
  const existing = await env.TPI_DB.prepare(
    "SELECT * FROM studio_room_codes WHERE status = 'active' ORDER BY created_at DESC LIMIT 1"
  ).first();
  if (existing) return existing;
  const code = generateRoomCode();
  const now = Date.now();
  await env.TPI_DB.prepare(
    "INSERT INTO studio_room_codes (code, room_id, status, created_at) VALUES (?, ?, 'active', ?)"
  ).bind(code, `show-${code}`, now).run();
  return { code, room_id: `show-${code}`, status: "active", created_at: now, activated_at: null, ended_at: null };
}

async function handleRoomCodeCurrent(env) {
  const row = await ensureActiveRoomCode(env);
  return json({ code: row.code, roomId: row.room_id, status: row.status, createdAt: Number(row.created_at) });
}

async function handleRoomCodeValidate(path, env) {
  const code = roomRelayId(path, /^\/room-codes\/([^/]+)$/);
  if (!code) return json({ error: "Code is required." }, 400);
  const row = await env.TPI_DB.prepare("SELECT * FROM studio_room_codes WHERE code = ? LIMIT 1").bind(code).first();
  if (!row || row.status !== "active") {
    return json({ valid: false, reason: row ? "show-ended" : "not-found" });
  }
  return json({ valid: true, code: row.code, roomId: row.room_id });
}

async function handleRoomCodeClose(env) {
  const now = Date.now();
  const result = await env.TPI_DB.prepare(
    "UPDATE studio_room_codes SET status = 'ended', ended_at = ? WHERE status = 'active'"
  ).bind(now).run();
  const closed = Number(result.meta?.changes ?? 0);
  if (closed) {
    // Show is over: tell anyone still polling the room, then sweep presence
    // and signals so the room relay stays clean.
    const rows = await env.TPI_DB.prepare(
      "SELECT room_id FROM studio_room_codes WHERE ended_at = ?"
    ).bind(now).all();
    for (const row of rows.results ?? []) {
      await env.TPI_DB.prepare("INSERT INTO studio_room_signals (room_id, type, payload, created_at) VALUES (?, 'show-ended', ?, ?)")
        .bind(row.room_id, JSON.stringify({ type: "show-ended", roomId: row.room_id }), now).run();
      await env.TPI_DB.prepare("DELETE FROM studio_room_guests WHERE room_id = ?").bind(row.room_id).run();
      await env.TPI_DB.prepare("DELETE FROM studio_room_signals WHERE room_id = ? AND created_at < ?")
        .bind(row.room_id, now).run();
    }
  }
  return json({ ok: true, closed });
}

async function handleRoomPostSignal(path, request, env) {
  const roomId = roomRelayId(path, /^\/rooms\/([^/]+)\/signals$/);
  if (!roomId) return json({ error: "Room id is required." }, 400);
  let message;
  try {
    message = await request.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }
  if (!message || typeof message.type !== "string" || !message.type) {
    return json({ error: "Signal type is required." }, 400);
  }
  const payload = JSON.stringify(message);
  if (payload.length > 65536) return json({ error: "Signal payload is too large." }, 413);
  await env.TPI_DB.prepare("INSERT INTO studio_room_signals (room_id, type, payload, created_at) VALUES (?, ?, ?, ?)")
    .bind(roomId, clean(message.type), payload, Date.now()).run();
  if (Math.random() < 0.08) {
    await env.TPI_DB.prepare("DELETE FROM studio_room_signals WHERE room_id = ? AND created_at < ?")
      .bind(roomId, Date.now() - ROOM_SIGNAL_TTL_MS).run();
  }
  return json({ ok: true });
}

async function handleRoomGetSignals(path, request, env) {
  const roomId = roomRelayId(path, /^\/rooms\/([^/]+)\/signals$/);
  if (!roomId) return json({ error: "Room id is required." }, 400);
  const url = new URL(request.url);
  const since = Math.max(0, Number(url.searchParams.get("since") ?? 0) || 0);
  const result = await env.TPI_DB.prepare(
    "SELECT id, payload FROM studio_room_signals WHERE room_id = ? AND id > ? AND created_at >= ? ORDER BY id ASC LIMIT 100"
  ).bind(roomId, since, Date.now() - ROOM_SIGNAL_TTL_MS).all();
  const rows = result.results ?? [];
  const signals = rows.map((row) => {
    try {
      return JSON.parse(row.payload);
    } catch {
      return null;
    }
  }).filter(Boolean);
  const cursor = rows.length ? Number(rows[rows.length - 1].id) : since;
  return json({ signals, cursor });
}

// ---- StudioFlow Cloudflare RealtimeKit rooms ----

function studioRoomIdFromPath(path) {
  return clean(decodeURIComponent(path.match(/^\/studio\/rooms\/([^/]+)\//)?.[1] || ""));
}

function assertRealtimeKitConfigured(env) {
  const missing = [
    ["CLOUDFLARE_ACCOUNT_ID", env.CLOUDFLARE_ACCOUNT_ID],
    ["REALTIMEKIT_APP_ID", env.REALTIMEKIT_APP_ID],
    ["REALTIMEKIT_API_TOKEN", env.REALTIMEKIT_API_TOKEN],
    ["REALTIMEKIT_HOST_PRESET", env.REALTIMEKIT_HOST_PRESET],
    ["REALTIMEKIT_GUEST_PRESET", env.REALTIMEKIT_GUEST_PRESET]
  ].filter(([, value]) => !clean(value)).map(([name]) => name);
  if (missing.length) throw new Error(`StudioFlow RealtimeKit is not configured. Missing: ${missing.join(", ")}.`);
}

async function realtimeKitRequest(env, apiPath, options = {}) {
  assertRealtimeKitConfigured(env);
  const response = await localFetch(env,
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)}/realtime/kit/${encodeURIComponent(env.REALTIMEKIT_APP_ID)}${apiPath}`,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${env.REALTIMEKIT_API_TOKEN}`,
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    }
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const detail = payload.errors?.[0]?.message || payload.error || payload.message || `RealtimeKit request failed (${response.status}).`;
    throw new Error(detail);
  }
  return payload.data || payload;
}

async function createRealtimeKitParticipant(env, meetingId, { customParticipantId, name, picture, presetName }) {
  return realtimeKitRequest(env, `/meetings/${encodeURIComponent(meetingId)}/participants`, {
    method: "POST",
    body: JSON.stringify({
      custom_participant_id: customParticipantId,
      name,
      picture: picture || undefined,
      preset_name: presetName
    })
  });
}

async function refreshRealtimeKitParticipantToken(env, meetingId, participantId) {
  return realtimeKitRequest(env, `/meetings/${encodeURIComponent(meetingId)}/participants/${encodeURIComponent(participantId)}/token`, {
    method: "POST",
    body: "{}"
  });
}

async function handleCreateStudioRoom(request, env, user) {
  assertRealtimeKitConfigured(env);
  const data = await readJson(request);
  const broadcastKey = clean(data.broadcastId).slice(0, 180);
  const title = clean(data.title || "StudioFlow session").slice(0, 180);
  if (!broadcastKey) return json({ error: "A broadcast ID is required." }, 400);

  let room = await env.TPI_DB.prepare(`
    SELECT * FROM studio_rooms
    WHERE host_id = ? AND broadcast_key = ? AND status = 'open'
    LIMIT 1
  `).bind(user.id, broadcastKey).first();

  if (room) {
    let participant;
    if (room.host_participant_id) {
      participant = await refreshRealtimeKitParticipantToken(env, room.realtimekit_meeting_id, room.host_participant_id);
    } else {
      participant = await createRealtimeKitParticipant(env, room.realtimekit_meeting_id, {
        customParticipantId: `${user.id}:host:${room.id}`,
        name: user.display_name || user.username || "StudioFlow Host",
        picture: user.photo_url,
        presetName: env.REALTIMEKIT_HOST_PRESET
      });
      await env.TPI_DB.prepare("UPDATE studio_rooms SET host_participant_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(participant.id, room.id).run();
    }
    return json({
      authToken: participant.token || participant.authToken,
      inviteToken: room.invite_token,
      meetingId: room.realtimekit_meeting_id,
      roomId: room.id
    }, 200, { "Cache-Control": "no-store" });
  }

  const meeting = await realtimeKitRequest(env, "/meetings", {
    method: "POST",
    body: JSON.stringify({ title, persist_chat: true })
  });
  const roomId = crypto.randomUUID();
  const inviteToken = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll("-", "");
  const participant = await createRealtimeKitParticipant(env, meeting.id, {
    customParticipantId: `${user.id}:host:${roomId}`,
    name: user.display_name || user.username || "StudioFlow Host",
    picture: user.photo_url,
    presetName: env.REALTIMEKIT_HOST_PRESET
  });

  await env.TPI_DB.prepare(`
    INSERT INTO studio_rooms
      (id, broadcast_key, title, host_id, realtimekit_meeting_id, host_participant_id, invite_token)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(roomId, broadcastKey, title, user.id, meeting.id, participant.id, inviteToken).run();

  return json({
    authToken: participant.token || participant.authToken,
    inviteToken,
    meetingId: meeting.id,
    roomId
  }, 201, { "Cache-Control": "no-store" });
}

async function handleListStudioRooms(request, env, user) {
  const url = new URL(request.url);
  const status = clean(url.searchParams.get("status")).toLowerCase();
  const params = [user.id];
  let query = `
    SELECT id, broadcast_key AS broadcastKey, title, status, closed_at AS closedAt,
           created_at AS createdAt, updated_at AS updatedAt
    FROM studio_rooms
    WHERE host_id = ?
  `;
  if (["open", "closed"].includes(status)) {
    query += " AND status = ?";
    params.push(status);
  }
  query += " ORDER BY updated_at DESC LIMIT 50";
  const { results } = await env.TPI_DB.prepare(query).bind(...params).all();
  return json({ rooms: results || [] }, 200, { "Cache-Control": "private, no-store" });
}

async function handleStudioGuestToken(path, request, env, user) {
  assertRealtimeKitConfigured(env);
  const roomId = studioRoomIdFromPath(path);
  const data = await readJson(request);
  const inviteToken = clean(data.inviteToken);
  const name = clean(data.name || "Guest").slice(0, 100);
  if (!roomId || !inviteToken) return json({ error: "This StudioFlow invitation is incomplete." }, 400);
  const room = await env.TPI_DB.prepare(`
    SELECT * FROM studio_rooms
    WHERE id = ? AND invite_token = ? AND status = 'open'
    LIMIT 1
  `).bind(roomId, inviteToken).first();
  if (!room) return json({ error: "This StudioFlow invitation is invalid or the room has closed." }, 403);
  if (room.host_id !== user.id && !["owner", "admin"].includes(user.role)) {
    return json({ error: "Only the StudioFlow room host can issue guest access." }, 403);
  }

  const participant = await createRealtimeKitParticipant(env, room.realtimekit_meeting_id, {
    customParticipantId: `guest:${crypto.randomUUID()}`,
    name,
    presetName: env.REALTIMEKIT_GUEST_PRESET
  });
  return json({
    authToken: participant.token || participant.authToken,
    meetingId: room.realtimekit_meeting_id,
    roomId: room.id
  }, 200, { "Cache-Control": "no-store" });
}

async function getOwnedStudioRoom(env, roomId, user) {
  const room = await env.TPI_DB.prepare("SELECT * FROM studio_rooms WHERE id = ? LIMIT 1").bind(roomId).first();
  if (!room) return null;
  if (room.host_id !== user.id && !["owner", "admin"].includes(user.role)) return false;
  return room;
}

async function handleCloseStudioRoom(path, env, user) {
  const roomId = studioRoomIdFromPath(path);
  const room = await getOwnedStudioRoom(env, roomId, user);
  if (room === false) return json({ error: "Only the room host can close this studio." }, 403);
  if (!room) return json({ error: "Studio room not found." }, 404);
  if (room.production_session_id) {
    try {
      const active = await getCreatorProductionSession(env, user.id);
      if (active?.session_id === room.production_session_id) return json({ error: "Finish the active production before closing this Studio room.", code: "studio_production_active" }, 409, { "Cache-Control": "no-store" });
    } catch (error) {
      return productionLockStorageError(error);
    }
  }
  await env.TPI_DB.prepare(`
    UPDATE studio_rooms
    SET status = 'closed', closed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(roomId).run();
  return json({ ok: true });
}

async function handleStartStudioLivestream(path, request, env, user) {
  assertRealtimeKitConfigured(env);
  const roomId = studioRoomIdFromPath(path);
  const room = await getOwnedStudioRoom(env, roomId, user);
  if (room === false) return json({ error: "Only the room host can start this livestream." }, 403);
  if (!room || room.status !== "open") return json({ error: "Open StudioFlow room not found." }, 404);
  const data = await readJson(request);
  const rtmpUrl = clean(data.rtmpUrl);
  if (rtmpUrl && !/^rtmps?:\/\//i.test(rtmpUrl)) return json({ error: "The RTMP destination must start with rtmp:// or rtmps://." }, 400);
  const workspace = await getProductionWorkspace(env, user.id, data.studioWorkspaceId, room.broadcast_key);
  if (!workspace) return json({ error: "A saved Studio is required before starting production.", code: "workspace_required" }, 409, { "Cache-Control": "no-store" });
  const productionSessionId = clean(room.production_session_id) || `room-${room.id}-livestream`;
  try {
    const reservation = await reserveCreatorProduction(env, {
      creatorId: user.id,
      studioWorkspaceId: workspace.id,
      sessionId: productionSessionId,
      mode: "live",
      metadata: { source: "studioflow-room", roomId: room.id }
    });
    if (!reservation.ok) return json(studioProductionConflict(reservation.conflict), 409, { "Cache-Control": "no-store" });
  } catch (error) {
    return productionLockStorageError(error);
  }
  let livestream;
  try {
    livestream = rtmpUrl
      ? await realtimeKitRequest(env, "/recordings", {
          method: "POST",
          body: JSON.stringify({
            meeting_id: room.realtimekit_meeting_id,
            file_name_prefix: clean(data.name || room.title).replace(/[^a-z0-9_-]+/gi, "-").slice(0, 100),
            max_seconds: 86400,
            video_config: { codec: "H264" },
            audio_config: { codec: "AAC", channel: "stereo" },
            rtmp_out_config: { rtmp_url: rtmpUrl }
          })
        })
      : await realtimeKitRequest(env, `/meetings/${encodeURIComponent(room.realtimekit_meeting_id)}/livestreams`, {
          method: "POST",
          body: JSON.stringify({
            name: clean(data.name || room.title).slice(0, 180),
            video_config: { width: 1280, height: 720 }
          })
        });
  } catch (error) {
    try { await releaseCreatorProduction(env, { creatorId: user.id, sessionId: productionSessionId, status: "abandoned" }); } catch {}
    throw error;
  }
  await env.TPI_DB.prepare(`
    UPDATE studio_rooms
    SET livestream_id = ?, livestream_kind = ?, livestream_playback_url = ?, production_session_id = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(livestream.id || livestream.recording?.id || null, rtmpUrl ? "rtmp" : "cloudflare", livestream.playback_url || null, productionSessionId, room.id).run();
  return json({ livestream, mode: rtmpUrl ? "rtmp" : "cloudflare" }, 201, { "Cache-Control": "no-store" });
}

async function handleStopStudioLivestream(path, env, user) {
  assertRealtimeKitConfigured(env);
  const roomId = studioRoomIdFromPath(path);
  const room = await getOwnedStudioRoom(env, roomId, user);
  if (room === false) return json({ error: "Only the room host can stop this livestream." }, 403);
  if (!room) return json({ error: "Studio room not found." }, 404);
  const result = room.livestream_kind === "rtmp" && room.livestream_id
    ? await realtimeKitRequest(env, `/recordings/${encodeURIComponent(room.livestream_id)}`, {
        method: "PUT",
        body: JSON.stringify({ action: "stop" })
      })
    : await realtimeKitRequest(env, `/meetings/${encodeURIComponent(room.realtimekit_meeting_id)}/active-livestream/stop`, {
        method: "POST",
        body: "{}"
      });
  await env.TPI_DB.prepare(`
    UPDATE studio_rooms
    SET livestream_id = NULL, livestream_kind = NULL, production_session_id = NULL, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(room.id).run();
  if (room.production_session_id) {
    try { await releaseCreatorProduction(env, { creatorId: user.id, sessionId: room.production_session_id }); } catch (error) { return productionLockStorageError(error); }
  }
  return json({ ok: true, result });
}

// ---- Messenger member directory ----

function directoryMember(user) {
  const now = new Date();
  const lastSeen = user.last_seen_at ? new Date(user.last_seen_at) : null;
  const isOnline = Boolean(lastSeen && (now - lastSeen) <= 90 * 1000 && user.status === 'online');
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    title: user.title || "",
    role: user.role,
    photoUrl: user.photo_url || "",
    chatColor: normalizeChatColor(user.chat_color || "#a855f7"),
    canMessage: user.can_message !== 0,
    following: user.following === 1 || user.following === true,
    active: user.active !== 0,
    online: isOnline,
    lastSeenAt: user.last_seen_at || null,
    status: isOnline ? 'online' : 'offline'
  };
}

async function handleMessengerRoster(request, env, user) {
  const search = clean(new URL(request.url).searchParams.get("search")).slice(0, 80).toLowerCase();
  const like = `%${search}%`;
  const friendExpression = `EXISTS (
    SELECT 1 FROM member_friend_requests fr
    WHERE fr.status = 'accepted'
      AND ((fr.requester_id = ? AND fr.recipient_id = c.id)
        OR (fr.requester_id = c.id AND fr.recipient_id = ?))
  )`;
  const searchFilter = search ? `AND (lower(c.username) LIKE ? OR lower(c.display_name) LIKE ?)` : `AND ${friendExpression}`;
  const statement = env.TPI_DB.prepare(`
    SELECT c.id, c.username, c.display_name, c.title, c.role, c.photo_url, c.chat_color,
           c.can_message, c.active,
           ${friendExpression} AS isFriend,
           mp.last_seen_at, mp.status
    FROM contributors c
    LEFT JOIN member_presence mp ON mp.contributor_id = c.id
    WHERE c.active = 1 AND c.id != ?
      ${searchFilter}
    ORDER BY (c.photo_url IS NOT NULL) DESC, c.display_name COLLATE NOCASE, c.username COLLATE NOCASE
    LIMIT 200
  `);
  const binds = [user.id, user.id, user.id];
  if (search) binds.push(like, like);
  else binds.push(user.id, user.id);
  const { results } = await statement.bind(...binds).all();
  return json({
    members: (results || []).map(member => ({
      ...directoryMember(member),
      friendStatus: member.isFriend ? "friends" : "none"
    })),
    mode: search ? "search" : "friends"
  }, 200, { "Cache-Control": "no-store" });
}

async function getMemberRelationship(env, viewer, target) {
  const counts = await env.TPI_DB.prepare(`
    SELECT
      (SELECT COUNT(*) FROM member_follows WHERE following_id = ?) AS followers,
      (SELECT COUNT(*) FROM member_follows WHERE follower_id = ?) AS following,
      (SELECT COUNT(*) FROM community_posts WHERE author_id = ? AND status = 'visible') AS posts
  `).bind(target.id, target.id, target.id).first();
  const follow = await env.TPI_DB.prepare(`
    SELECT 1 FROM member_follows WHERE follower_id = ? AND following_id = ? LIMIT 1
  `).bind(viewer.id, target.id).first();
  const request = await env.TPI_DB.prepare(`
    SELECT id, requester_id, recipient_id, status
    FROM member_friend_requests
    WHERE (requester_id = ? AND recipient_id = ?) OR (requester_id = ? AND recipient_id = ?)
    ORDER BY updated_at DESC
    LIMIT 1
  `).bind(viewer.id, target.id, target.id, viewer.id).first();
  let friendStatus = "none";
  if (request?.status === "accepted") friendStatus = "friends";
  else if (request?.status === "pending") friendStatus = request.requester_id === viewer.id ? "pending_sent" : "pending_received";
  return {
    following: Boolean(follow),
    friendStatus,
    friendRequestId: request?.id || null,
    followers: Number(counts?.followers || 0),
    followingCount: Number(counts?.following || 0),
    posts: Number(counts?.posts || 0),
    reels: 0
  };
}

async function handleMemberProfile(request, env, user) {
  const username = clean(new URL(request.url).searchParams.get("username"));
  const target = await getUserByUsername(env, username);
  if (!target || !target.active) return json({ error: "Member profile not found." }, 404);
  if (target.id !== user.id) {
    await env.TPI_DB.prepare(`
      INSERT INTO member_profile_views (viewer_id, viewed_id, first_viewed_at, last_viewed_at)
      VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT(viewer_id, viewed_id) DO UPDATE SET last_viewed_at = CURRENT_TIMESTAMP
    `).bind(user.id, target.id).run();
  }
  return json({
    profile: { id: target.id, ...publicUser(target) },
    staffIdentity: await publicStaffIdentity(env, target),
    relationship: await getMemberRelationship(env, user, target),
    foundingMembership: await publicMembershipIdentity(env, target.id),
    leadershipDistinctions: await listLeadershipDistinctions(env, "member", target.id),
    boardMembership: await getBoardMembership(env, target.id)
  }, 200, { "Cache-Control": "no-store" });
}

async function handleDiscoverMembers(env, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT c.id, c.username, c.display_name, c.title, c.role, c.photo_url, c.chat_color,
           c.can_message, c.active,
           EXISTS (SELECT 1 FROM member_follows mf WHERE mf.follower_id = ? AND mf.following_id = c.id) AS following,
           mp.last_seen_at, mp.status
    FROM contributors c
    LEFT JOIN member_presence mp ON mp.contributor_id = c.id
    WHERE c.active = 1 AND c.id != ?
      AND (length(trim(COALESCE(c.bio, ''))) > 0 OR c.photo_url IS NOT NULL OR c.title IS NOT NULL)
    ORDER BY (c.photo_url IS NOT NULL) DESC, (length(trim(COALESCE(c.bio, ''))) > 0) DESC,
             c.created_at DESC, c.display_name COLLATE NOCASE
    LIMIT 8
  `).bind(user.id, user.id).all();
  return json({ members: (results || []).map(directoryMember) }, 200, { "Cache-Control": "no-store" });
}

async function handleRecentlyViewedMembers(env, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT c.id, c.username, c.display_name, c.title, c.role, c.photo_url, c.chat_color,
           c.can_message, c.active,
           v.last_viewed_at AS viewedAt,
           EXISTS (SELECT 1 FROM member_follows mf WHERE mf.follower_id = ? AND mf.following_id = c.id) AS following,
           mp.last_seen_at, mp.status
    FROM member_profile_views v
    JOIN contributors c ON c.id = v.viewed_id
    LEFT JOIN member_presence mp ON mp.contributor_id = c.id
    WHERE v.viewer_id = ? AND c.active = 1
    ORDER BY v.last_viewed_at DESC
    LIMIT 8
  `).bind(user.id, user.id).all();
  return json({ members: (results || []).map(member => ({ ...directoryMember(member), viewedAt: member.viewedAt })) }, 200, { "Cache-Control": "no-store" });
}

async function handleMemberDirectory(request, env, user) {
  const url = new URL(request.url);
  const search = clean(url.searchParams.get("search")).slice(0, 80).toLowerCase();
  const like = `%${search}%`;
  const stmt = search
    ? env.TPI_DB.prepare(`
        SELECT c.id, c.username, c.display_name, c.title, c.role, c.photo_url, c.chat_color, c.can_message, c.active,
               EXISTS (SELECT 1 FROM member_follows mf WHERE mf.follower_id = ? AND mf.following_id = c.id) AS following,
               mp.last_seen_at, mp.status
        FROM contributors c
        LEFT JOIN member_presence mp ON mp.contributor_id = c.id
        WHERE c.active = 1
          AND (lower(c.username) LIKE ? OR lower(c.display_name) LIKE ?)
        ORDER BY c.display_name COLLATE NOCASE, c.username COLLATE NOCASE
        LIMIT 200
      `).bind(user.id, like, like)
    : env.TPI_DB.prepare(`
        SELECT c.id, c.username, c.display_name, c.title, c.role, c.photo_url, c.chat_color, c.can_message, c.active,
               EXISTS (SELECT 1 FROM member_follows mf WHERE mf.follower_id = ? AND mf.following_id = c.id) AS following,
               mp.last_seen_at, mp.status
        FROM contributors c
        LEFT JOIN member_presence mp ON mp.contributor_id = c.id
        WHERE c.active = 1
        ORDER BY c.display_name COLLATE NOCASE, c.username COLLATE NOCASE
        LIMIT 200
      `).bind(user.id);
  const { results } = await stmt.all();
  const members = (results || [])
    .map(directoryMember)
    .filter(member => member.username !== user.username);
  return json({ members }, 200, { "Cache-Control": "no-store" });
}

async function resolveActiveMember(env, identifier) {
  const value = clean(identifier || "").replace(/^@+/, "").slice(0, 120);
  if (!value) return null;
  return env.TPI_DB.prepare(`
    SELECT id, username, display_name AS displayName, title, role, photo_url AS photoUrl,
           can_message AS canMessage, active
    FROM contributors
    WHERE active = 1 AND (id = ? OR lower(username) = lower(?) OR lower(display_name) = lower(?))
    LIMIT 1
  `).bind(value, value, value).first();
}

async function handleListFriends(env, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT c.id, c.username, c.display_name AS displayName, c.title, c.role,
           c.photo_url AS photoUrl, c.can_message AS canMessage,
           f.created_at AS followedAt
    FROM member_follows f
    JOIN contributors c ON c.id = f.following_id
    WHERE f.follower_id = ? AND c.active = 1
    ORDER BY lower(c.display_name), lower(c.username)
  `).bind(user.id).all();
  const counts = await env.TPI_DB.prepare(`
    SELECT
      (SELECT COUNT(*) FROM member_follows WHERE follower_id = ?) AS following,
      (SELECT COUNT(*) FROM member_follows WHERE following_id = ?) AS followers
  `).bind(user.id, user.id).first();
  return json({ friends: results || [], counts: { following: Number(counts?.following || 0), followers: Number(counts?.followers || 0) } }, 200, { "Cache-Control": "no-store" });
}

async function handleFollowMember(request, env, user) {
  const data = await readJson(request);
  const target = await resolveActiveMember(env, data.targetId || data.targetUsername || data.username);
  if (!target) return json({ error: "That active member could not be found." }, 404);
  if (target.id === user.id) return json({ error: "You cannot follow your own account." }, 400);
  await env.TPI_DB.prepare(`
    INSERT INTO member_follows (follower_id, following_id)
    VALUES (?, ?)
    ON CONFLICT(follower_id, following_id) DO NOTHING
  `).bind(user.id, target.id).run();
  return json({ ok: true, following: true, member: target }, 200, { "Cache-Control": "no-store" });
}

async function handleUnfollowMember(request, env, user) {
  const data = await readJson(request);
  const target = await resolveActiveMember(env, data.targetId || data.targetUsername || data.username);
  if (!target) return json({ error: "That active member could not be found." }, 404);
  await env.TPI_DB.prepare("DELETE FROM member_follows WHERE follower_id = ? AND following_id = ?").bind(user.id, target.id).run();
  return json({ ok: true, following: false, member: target }, 200, { "Cache-Control": "no-store" });
}

async function resolveFriendTarget(request, env, user) {
  const data = await readJson(request);
  const target = await resolveActiveMember(env, data.targetId || data.targetUsername || data.username);
  if (!target) return { error: json({ error: "That active member could not be found." }, 404) };
  if (target.id === user.id) return { error: json({ error: "You cannot connect your own account." }, 400) };
  return { target };
}

async function handleFriendRequest(request, env, user) {
  const resolved = await resolveFriendTarget(request, env, user);
  if (resolved.error) return resolved.error;
  const target = resolved.target;
  const existing = await env.TPI_DB.prepare(`
    SELECT id, requester_id, recipient_id, status
    FROM member_friend_requests
    WHERE (requester_id = ? AND recipient_id = ?) OR (requester_id = ? AND recipient_id = ?)
    ORDER BY updated_at DESC LIMIT 1
  `).bind(user.id, target.id, target.id, user.id).first();
  if (existing?.status === "accepted") return json({ ok: true, friendStatus: "friends" });
  if (existing?.status === "pending") return json({ ok: true, friendStatus: existing.requester_id === user.id ? "pending_sent" : "pending_received" });
  const requestId = existing?.id || crypto.randomUUID();
  await env.TPI_DB.prepare(`
    INSERT INTO member_friend_requests (id, requester_id, recipient_id, status, created_at, updated_at)
    VALUES (?, ?, ?, 'pending', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(requester_id, recipient_id) DO UPDATE SET status = 'pending', updated_at = CURRENT_TIMESTAMP
  `).bind(requestId, user.id, target.id).run();
  await env.TPI_DB.prepare(`
    INSERT INTO member_notifications (id, contributor_id, title, body, action_href, type, created_by)
    VALUES (?, ?, ?, ?, ?, 'profile_request', ?)
  `).bind(
    crypto.randomUUID(), target.id,
    "New friend request",
    `${user.display_name || user.username} sent you a friend request.`,
    `/member-home?username=${encodeURIComponent(user.username)}`,
    user.id
  ).run().catch(() => {});
  return json({ ok: true, friendStatus: "pending_sent" }, 201, { "Cache-Control": "no-store" });
}

async function handleFriendRequestDecision(request, env, user, decision) {
  const resolved = await resolveFriendTarget(request, env, user);
  if (resolved.error) return resolved.error;
  const target = resolved.target;
  const direction = decision === "accepted" || decision === "declined"
    ? "requester_id = ? AND recipient_id = ?"
    : "requester_id = ? AND recipient_id = ?";
  const binds = decision === "accepted" || decision === "declined"
    ? [target.id, user.id]
    : [user.id, target.id];
  const existing = await env.TPI_DB.prepare(`
    SELECT id FROM member_friend_requests WHERE ${direction} AND status = 'pending' LIMIT 1
  `).bind(...binds).first();
  if (!existing) return json({ error: "No pending friend request was found." }, 404);
  await env.TPI_DB.prepare("UPDATE member_friend_requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .bind(decision, existing.id).run();
  return json({ ok: true, friendStatus: decision === "accepted" ? "friends" : "none" }, 200, { "Cache-Control": "no-store" });
}

async function handleCreateBugReport(request, env, user) {
  const data = await readJson(request);
  const title = clean(data.title || "").slice(0, 160);
  const description = clean(data.description || "").slice(0, 5000);
  if (title.length < 3) return json({ error: "Please provide a short title for the problem." }, 400);
  if (description.length < 10) return json({ error: "Please describe what happened, including the steps to reproduce it." }, 400);
  const id = crypto.randomUUID();
  const pageUrl = clean(data.pageUrl || "").slice(0, 500);
  const userAgent = clean(request.headers.get("user-agent") || "").slice(0, 500);
  await env.TPI_DB.prepare(`
    INSERT INTO member_bug_reports (id, reporter_id, title, description, page_url, user_agent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(id, user.id, title, description, pageUrl, userAgent, new Date().toISOString()).run();
  return json({ ok: true, reportId: id, message: "Bug report submitted to the Administration Center." }, 201, { "Cache-Control": "no-store" });
}

async function handleCreateHauntedLocationSubmission(request, env, user) {
  const data = await readJson(request);
  const fields = {
    locationName: clean(data.locationName || "").slice(0, 180),
    city: clean(data.city || "").slice(0, 100),
    county: clean(data.county || "").slice(0, 100),
    state: clean(data.state || "").slice(0, 60),
    address: clean(data.address || "").slice(0, 240),
    coordinates: clean(data.coordinates || "").slice(0, 120),
    description: clean(data.description || "").slice(0, 4000),
    historicalContext: clean(data.historicalContext || "").slice(0, 4000),
    reportedClaims: clean(data.reportedClaims || "").slice(0, 4000),
    investigationZones: clean(data.investigationZones || "").slice(0, 2000),
    accessDetails: clean(data.accessDetails || "").slice(0, 1000),
    sourceReferences: clean(data.sourceReferences || "").slice(0, 3000),
    submitterNotes: clean(data.submitterNotes || "").slice(0, 2000),
  };
  const required = [
    ["location name", fields.locationName, 3],
    ["city or area", fields.city, 2],
    ["county", fields.county, 2],
    ["state", fields.state, 2],
    ["address or physical reference", fields.address, 5],
    ["location description", fields.description, 20],
    ["historical context", fields.historicalContext, 20],
    ["reported activity", fields.reportedClaims, 20],
    ["investigation zones", fields.investigationZones, 10],
    ["sources", fields.sourceReferences, 10],
    ["access details", fields.accessDetails, 5],
  ];
  const missing = required.find(([, value, minimum]) => value.length < minimum);
  if (missing) return json({ error: `Please provide the required ${missing[0]}.` }, 400);
  if (data.consent !== true) return json({ error: "Please confirm the research-submission guidelines." }, 400);
  const id = crypto.randomUUID();
  try {
    await env.TPI_DB.prepare(`
      INSERT INTO haunted_location_submissions (
        id, submitter_id, location_name, city, county, state, address,
        coordinates, description, historical_context, reported_claims,
        investigation_zones, access_details, source_references, submitter_notes,
        consent, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id, user.id, fields.locationName, fields.city, fields.county, fields.state,
      fields.address, fields.coordinates || null, fields.description,
      fields.historicalContext, fields.reportedClaims, fields.investigationZones,
      fields.accessDetails, fields.sourceReferences, fields.submitterNotes || null,
      1, new Date().toISOString()
    ).run();
  } catch (error) {
    return json({ error: "Location submissions are temporarily unavailable. Please try again later." }, 503);
  }
  return json({ ok: true, submissionId: id, message: "Location submitted to the Administration Center for research review." }, 201, { "Cache-Control": "no-store" });
}

// ---- Messenger conversations and messages ----

async function requireConversationAccess(env, conversationId, user) {
  if (!conversationId) return null;
  const participant = await env.TPI_DB.prepare(`
    SELECT cp.*, c.direct, c.title, c.created_by, c.created_at, c.updated_at
    FROM conversation_participants cp
    JOIN conversations c ON c.id = cp.conversation_id
    WHERE cp.conversation_id = ? AND cp.contributor_id = ?
  `).bind(conversationId, user.id).first();
  return participant || null;
}

async function getConversationMembers(env, conversationId) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT c.id, c.username, c.display_name AS displayName, c.title, c.role, c.photo_url AS photoUrl, c.chat_color AS chatColor, cp.can_message AS canMessage,
           mp.last_seen_at AS lastSeenAt, mp.status AS presenceStatus
    FROM conversation_participants cp
    JOIN contributors c ON c.id = cp.contributor_id
    LEFT JOIN member_presence mp ON mp.contributor_id = c.id
    WHERE cp.conversation_id = ?
    ORDER BY c.display_name COLLATE NOCASE
  `).bind(conversationId).all();
  return (results || []).map(row => {
    const now = new Date();
    const lastSeen = row.lastSeenAt ? new Date(row.lastSeenAt) : null;
    const isOnline = Boolean(lastSeen && (now - lastSeen) <= 90 * 1000 && row.presenceStatus === 'online');
    return {
      id: row.id,
      username: row.username,
      displayName: row.displayName,
      title: row.title || "",
      role: row.role,
      photoUrl: row.photoUrl || "",
      chatColor: normalizeChatColor(row.chatColor || "#a855f7"),
      canMessage: row.canMessage !== 0,
      online: isOnline,
      lastSeenAt: row.lastSeenAt || null,
      status: isOnline ? 'online' : 'offline'
    };
  });
}

async function getDirectConversation(env, userA, userB) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT c.id
    FROM conversations c
    JOIN conversation_participants p ON p.conversation_id = c.id
    WHERE c.direct = 1
    GROUP BY c.id
    HAVING SUM(CASE WHEN p.contributor_id = ? THEN 1 ELSE 0 END) = 1
       AND SUM(CASE WHEN p.contributor_id = ? THEN 1 ELSE 0 END) = 1
       AND COUNT(DISTINCT p.contributor_id) = 2
  `).bind(userA.id, userB.id).all();
  return results && results[0] ? results[0].id : null;
}

async function handleListConversations(request, env, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT c.id, c.title, c.direct, c.created_by AS createdById, c.created_at AS createdAt, c.updated_at AS updatedAt,
           cp.theme, cp.quick_emoji AS quickEmoji, cp.muted_until AS mutedUntil,
           cp.read_receipts_enabled AS readReceiptsEnabled,
           CASE WHEN c.direct = 1 AND EXISTS (
             SELECT 1 FROM member_blocks mb
             JOIN conversation_participants other_cp ON other_cp.conversation_id = c.id AND other_cp.contributor_id = mb.blocked_id
             WHERE mb.blocker_id = ? AND mb.blocked_id != ?
           ) THEN 1 ELSE 0 END AS blocked,
           CASE WHEN c.direct = 1 AND EXISTS (
             SELECT 1 FROM member_restrictions mr
             JOIN conversation_participants other_cp ON other_cp.conversation_id = c.id AND other_cp.contributor_id = mr.restricted_id
             WHERE mr.restrictor_id = ? AND mr.restricted_id != ?
           ) THEN 1 ELSE 0 END AS restricted,
           (SELECT body FROM messages WHERE conversation_id = c.id AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1) AS lastMessageBody,
           (SELECT created_at FROM messages WHERE conversation_id = c.id AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1) AS lastMessageAt,
           (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL AND m.contributor_id != ? AND m.created_at > COALESCE((SELECT last_read_at FROM message_read_state WHERE conversation_id = c.id AND contributor_id = ?), '1970-01-01')) AS unreadCount
    FROM conversations c
    JOIN conversation_participants cp ON cp.conversation_id = c.id
    WHERE cp.contributor_id = ?
      AND cp.hidden_at IS NULL
    ORDER BY c.updated_at DESC
    LIMIT 100
  `).bind(user.id, user.id, user.id, user.id, user.id, user.id, user.id).all();

  const conversations = [];
  for (const row of results || []) {
    const members = await getConversationMembers(env, row.id);
    const nicknames = await getConversationNicknames(env, row.id, user.id);
    conversations.push({
      id: row.id,
      title: row.title,
      direct: Boolean(row.direct),
      createdById: row.createdById,
      canManageMembers: !Boolean(row.direct) && (row.createdById === user.id || ["owner", "admin"].includes(user.role)),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      members,
      nicknames,
      lastMessage: row.lastMessageBody ? { body: row.lastMessageBody, createdAt: row.lastMessageAt } : null,
      unreadCount: Number(row.unreadCount || 0)
      ,theme: row.theme || "default"
      ,quickEmoji: row.quickEmoji || "👍"
      ,mutedUntil: row.mutedUntil || null
      ,readReceiptsEnabled: row.readReceiptsEnabled !== 0
      ,blocked: Boolean(row.blocked)
      ,restricted: Boolean(row.restricted)
    });
  }
  return json({ conversations }, 200, { "Cache-Control": "no-store" });
}

async function handleGetConversation(path, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);
  const members = await getConversationMembers(env, conversationId);
  const preferences = await getConversationParticipantState(env, conversationId, user.id, Boolean(access.direct));
  const nicknames = await getConversationNicknames(env, conversationId, user.id);
  return json({
    conversation: {
      id: access.conversation_id,
      title: access.title,
      direct: Boolean(access.direct),
      createdById: access.created_by,
      canManageMembers: !Boolean(access.direct) && (access.created_by === user.id || ["owner", "admin"].includes(user.role)),
      createdAt: access.created_at,
      updatedAt: access.updated_at,
      members,
      nicknames,
      ...preferences
    }
  }, 200, { "Cache-Control": "no-store" });
}

async function handleCreateConversation(request, env, user) {
  const data = await readJson(request);
  const title = clean(data.title).slice(0, 160);
  const usernames = Array.from(new Set(Array.isArray(data.usernames)
    ? data.usernames.filter(Boolean).map(clean).filter(username => username && username !== user.username)
    : [])).slice(0, 49);
  const isDirect = data.direct === true;

  if (!usernames.length) return json({ error: "Choose at least one member." }, 400);
  if (isDirect && usernames.length !== 1) return json({ error: "A direct chat can include only one other member." }, 400);
  if (!isDirect && !title) return json({ error: "A room name is required." }, 400);

  const accessError = await getMemberActionAccessError(env, user, "message");
  if (accessError) return json({ error: accessError }, 403);

  const members = [];
  for (const username of usernames) {
    const member = await getUserByUsername(env, username);
    if (!member || !member.active) return json({ error: `Member ${username} was not found.` }, 404);
    // Check if the target member has blocked the current user
    const isBlocked = await env.TPI_DB.prepare(`
      SELECT 1 FROM member_blocks WHERE blocker_id = ? AND blocked_id = ?
    `).bind(member.id, user.id).first();
    if (isBlocked) return json({ error: `Cannot start a conversation with ${username}.` }, 403);
    members.push(member);
  }
  members.push(user);

  let conversationId = crypto.randomUUID();
  if (isDirect && members.length === 2) {
    const other = members.find(m => m.id !== user.id);
    const existingId = await getDirectConversation(env, user, other);
    if (existingId) {
      // Clear hidden state for current user so conversation reappears in CHATS
      await env.TPI_DB.prepare(`
        UPDATE conversation_participants SET hidden_at = NULL, archived_at = NULL
        WHERE conversation_id = ? AND contributor_id = ?
      `).bind(existingId, user.id).run();
      const members = await getConversationMembers(env, existingId);
      const preferences = await getConversationParticipantState(env, existingId, user.id, true);
      const nicknames = await getConversationNicknames(env, existingId, user.id);
      return json({ conversation: { id: existingId, direct: true, members, nicknames, ...preferences } }, 200, { "Cache-Control": "no-store" });
    }
  }

  const finalTitle = title || getDefaultConversationTitle(members, user);
  await env.TPI_DB.prepare(`
    INSERT INTO conversations (id, title, created_by, direct, created_at, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `).bind(conversationId, finalTitle, user.id, isDirect ? 1 : 0).run();

  const inserts = members.map(member => env.TPI_DB.prepare(`
    INSERT INTO conversation_participants (conversation_id, contributor_id, can_message)
    VALUES (?, ?, ?)
  `).bind(conversationId, member.id, member.can_message === 0 ? 0 : 1));
  await env.TPI_DB.batch(inserts);

  const responseMembers = await getConversationMembers(env, conversationId);
  return json({ conversation: {
    id: conversationId,
    title: finalTitle,
    direct: isDirect,
    createdById: user.id,
    canManageMembers: !isDirect,
    members: responseMembers
  } }, 201, { "Cache-Control": "no-store" });
}

async function handleReplaceConversationMembers(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/members$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);
  if (Boolean(access.direct)) return json({ error: "Direct-chat membership cannot be changed." }, 400);
  const canManage = access.created_by === user.id || ["owner", "admin"].includes(user.role);
  if (!canManage) return json({ error: "Only the room creator or an administrator can manage its members." }, 403);

  const data = await readJson(request);
  const usernames = Array.from(new Set(Array.isArray(data.usernames)
    ? data.usernames.filter(Boolean).map(clean).filter(Boolean)
    : [])).slice(0, 49);
  const desiredMembers = [];
  for (const username of usernames) {
    const member = await getUserByUsername(env, username);
    if (!member || !member.active) return json({ error: `Member ${username} was not found.` }, 404);
    desiredMembers.push(member);
  }

  const desiredIds = new Set(desiredMembers.map(member => member.id));
  desiredIds.add(access.created_by);
  desiredIds.add(user.id);
  if (desiredIds.size < 2) return json({ error: "A room must keep at least two people." }, 400);
  if (desiredIds.size > 50) return json({ error: "A room can include up to 50 people." }, 400);

  const { results: existingRows } = await env.TPI_DB.prepare(`
    SELECT contributor_id AS contributorId
    FROM conversation_participants
    WHERE conversation_id = ?
  `).bind(conversationId).all();
  const existingIds = new Set((existingRows || []).map(row => row.contributorId));
  const addedMembers = desiredMembers.filter(member => !existingIds.has(member.id));
  const removedIds = Array.from(existingIds).filter(id => !desiredIds.has(id) && id !== access.created_by && id !== user.id);

  for (const member of addedMembers) {
    const isBlocked = await env.TPI_DB.prepare(`
      SELECT 1 FROM member_blocks WHERE blocker_id = ? AND blocked_id = ?
    `).bind(member.id, user.id).first();
    if (isBlocked) return json({ error: `Cannot add ${member.username} to this room.` }, 403);
  }

  const statements = addedMembers.map(member => env.TPI_DB.prepare(`
    INSERT OR IGNORE INTO conversation_participants (conversation_id, contributor_id, can_message)
    VALUES (?, ?, ?)
  `).bind(conversationId, member.id, member.can_message === 0 ? 0 : 1));
  for (const contributorId of removedIds) {
    statements.push(env.TPI_DB.prepare(`
      DELETE FROM conversation_nicknames
      WHERE conversation_id = ? AND (setter_id = ? OR target_id = ?)
    `).bind(conversationId, contributorId, contributorId));
    statements.push(env.TPI_DB.prepare(`
      DELETE FROM message_read_state WHERE conversation_id = ? AND contributor_id = ?
    `).bind(conversationId, contributorId));
    statements.push(env.TPI_DB.prepare(`
      DELETE FROM conversation_participants WHERE conversation_id = ? AND contributor_id = ?
    `).bind(conversationId, contributorId));
  }
  statements.push(env.TPI_DB.prepare(`UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(conversationId));
  await env.TPI_DB.batch(statements);

  if (addedMembers.length) {
    const actorName = user.display_name || user.username || "A member";
    await env.TPI_DB.batch(addedMembers.map(member => env.TPI_DB.prepare(`
      INSERT INTO member_notifications (id, contributor_id, title, body, action_href, type, created_by)
      VALUES (?, ?, ?, ?, ?, 'chat', ?)
    `).bind(
      crypto.randomUUID(),
      member.id,
      `Added to ${access.title || "a Messenger room"}`,
      `${actorName} added you to this Messenger room.`,
      `member-notifications.html?openChat=${encodeURIComponent(conversationId)}#messenger`,
      user.id
    )));
  }

  const members = await getConversationMembers(env, conversationId);
  return json({ conversation: {
    id: conversationId,
    title: access.title,
    direct: false,
    createdById: access.created_by,
    canManageMembers: true,
    createdAt: access.created_at,
    updatedAt: new Date().toISOString(),
    members
  } }, 200, { "Cache-Control": "no-store" });
}

async function handleListMessages(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/messages$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const url = new URL(request.url);
  const before = clean(url.searchParams.get("before"));
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));
  let sql = `
    SELECT m.id, m.body, m.attachments, m.created_at AS createdAt, m.edited_at AS editedAt,
           c.id AS authorId, c.username AS authorUsername, c.display_name AS authorDisplayName,
           c.photo_url AS authorPhotoUrl, c.chat_color AS authorChatColor
    FROM messages m
    LEFT JOIN contributors c ON c.id = m.contributor_id
    WHERE m.conversation_id = ? AND m.deleted_at IS NULL
  `;
  const params = [conversationId];
  if (before) {
    sql += " AND m.created_at < ?";
    params.push(before);
  }
  sql += " ORDER BY m.created_at DESC LIMIT ?";
  params.push(limit);

  const { results } = await env.TPI_DB.prepare(sql).bind(...params).all();
  const { results: readStates } = await env.TPI_DB.prepare(`
    SELECT rs.contributor_id AS contributorId, rs.last_read_at AS lastReadAt,
           c.username, c.display_name AS displayName
    FROM message_read_state rs
    JOIN conversation_participants cp ON cp.conversation_id = rs.conversation_id
      AND cp.contributor_id = rs.contributor_id
    JOIN contributors c ON c.id = rs.contributor_id
    WHERE rs.conversation_id = ? AND cp.read_receipts_enabled = 1
  `).bind(conversationId).all();
  const messages = (results || []).map(row => ({
    id: row.id,
    body: row.body,
    attachments: safeJsonParse(row.attachments),
    createdAt: row.createdAt,
    editedAt: row.editedAt || null,
    readBy: (readStates || []).filter(reader => reader.contributorId !== row.authorId && reader.lastReadAt >= row.createdAt).map(reader => ({
      username: reader.username,
      displayName: reader.displayName || reader.username
    })),
    author: row.authorId ? {
      id: row.authorId,
      username: row.authorUsername,
      displayName: row.authorDisplayName,
      photoUrl: row.authorPhotoUrl || "",
      chatColor: normalizeChatColor(row.authorChatColor || "#a855f7")
    } : null
  })).reverse();

  return json({ messages }, 200, { "Cache-Control": "no-store" });
}

async function handleCreateMessage(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/messages$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);
  if (access.can_message === 0) return json({ error: "Messaging is currently disabled for your account in this conversation." }, 403);

  const accessError = await getMemberActionAccessError(env, user, "message");
  if (accessError) return json({ error: accessError }, 403);

  // A block pauses direct messaging in both directions until the blocker reverses it.
  const isBlocked = access.direct ? await env.TPI_DB.prepare(`
    SELECT 1 FROM member_blocks mb
    JOIN conversation_participants blocker ON blocker.conversation_id = ? AND blocker.contributor_id = mb.blocker_id
    JOIN conversation_participants blocked ON blocked.conversation_id = ? AND blocked.contributor_id = mb.blocked_id
    WHERE mb.blocker_id = ? OR mb.blocked_id = ? LIMIT 1
  `).bind(conversationId, conversationId, user.id, user.id).first() : null;
  if (isBlocked) return json({ error: "You cannot send messages to this conversation." }, 403);

  const data = await readJson(request);
  const body = clean(data.body).slice(0, 4000);
  const attachments = sanitizeMessengerAttachments(data.attachments);
  if (!body && !attachments.length) return json({ error: "Message cannot be empty." }, 400);

  const messageId = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO messages (id, conversation_id, contributor_id, body, attachments, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(messageId, conversationId, user.id, body, JSON.stringify(attachments), now).run();

  await env.TPI_DB.prepare(`
    UPDATE conversations SET updated_at = ? WHERE id = ?
  `).bind(now, conversationId).run();

  // Clear hidden state for other participants so conversation reappears in their CHATS
  await env.TPI_DB.prepare(`
    UPDATE conversation_participants SET hidden_at = NULL, archived_at = NULL
    WHERE conversation_id = ? AND contributor_id != ?
  `).bind(conversationId, user.id).run();

  return json({
    message: {
      id: messageId,
      body,
      attachments,
      createdAt: now,
      author: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        photoUrl: user.photo_url || "",
        chatColor: normalizeChatColor(user.chat_color || "#a855f7")
      }
    }
  }, 201, { "Cache-Control": "no-store" });
}

function getMessageRouteIds(path) {
  const match = path.match(/^\/conversations\/([^/]+)\/messages\/([^/]+)$/);
  return match ? { conversationId: clean(decodeURIComponent(match[1])), messageId: clean(decodeURIComponent(match[2])) } : { conversationId: "", messageId: "" };
}

async function handleUpdateMessage(path, request, env, user) {
  const { conversationId, messageId } = getMessageRouteIds(path);
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);
  const existing = await env.TPI_DB.prepare(`
    SELECT id, contributor_id, created_at FROM messages
    WHERE id = ? AND conversation_id = ? AND deleted_at IS NULL
  `).bind(messageId, conversationId).first();
  if (!existing) return json({ error: "Message not found." }, 404);
  if (existing.contributor_id !== user.id) return json({ error: "You can only edit your own messages." }, 403);

  const data = await readJson(request);
  const body = clean(data.body).slice(0, 4000);
  const attachments = sanitizeMessengerAttachments(data.attachments);
  if (!body && !attachments.length) return json({ error: "A message must contain text or media." }, 400);
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    UPDATE messages SET body = ?, attachments = ?, edited_at = ?
    WHERE id = ? AND conversation_id = ? AND contributor_id = ? AND deleted_at IS NULL
  `).bind(body, JSON.stringify(attachments), now, messageId, conversationId, user.id).run();
  await env.TPI_DB.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").bind(now, conversationId).run();

  return json({ message: {
    id: messageId,
    body,
    attachments,
    createdAt: existing.created_at,
    editedAt: now,
    readBy: [],
    author: {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      photoUrl: user.photo_url || "",
      chatColor: normalizeChatColor(user.chat_color || "#a855f7")
    }
  } }, 200, { "Cache-Control": "no-store" });
}

async function handleRemoveMessage(path, env, user) {
  const { conversationId, messageId } = getMessageRouteIds(path);
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);
  const existing = await env.TPI_DB.prepare(`
    SELECT id, contributor_id FROM messages
    WHERE id = ? AND conversation_id = ? AND deleted_at IS NULL
  `).bind(messageId, conversationId).first();
  if (!existing) return json({ error: "Message not found." }, 404);
  if (existing.contributor_id !== user.id) return json({ error: "You can only remove your own messages." }, 403);

  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    UPDATE messages SET deleted_at = ?
    WHERE id = ? AND conversation_id = ? AND contributor_id = ? AND deleted_at IS NULL
  `).bind(now, messageId, conversationId, user.id).run();
  await env.TPI_DB.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").bind(now, conversationId).run();
  return json({ ok: true, messageId, retained: true }, 200, { "Cache-Control": "no-store" });
}

async function handleMarkConversationRead(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/read$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const latest = await env.TPI_DB.prepare(`
    SELECT id, created_at FROM messages
    WHERE conversation_id = ? AND deleted_at IS NULL
    ORDER BY created_at DESC LIMIT 1
  `).bind(conversationId).first();

  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO message_read_state (conversation_id, contributor_id, last_read_message_id, last_read_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(conversation_id, contributor_id) DO UPDATE SET
      last_read_message_id = excluded.last_read_message_id,
      last_read_at = excluded.last_read_at
  `).bind(conversationId, user.id, latest ? latest.id : null, now).run();

  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

async function handleHideConversation(path, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/hide$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    UPDATE conversation_participants SET hidden_at = ?, archived_at = NULL
    WHERE conversation_id = ? AND contributor_id = ?
  `).bind(now, conversationId, user.id).run();

  return json({ ok: true, hiddenAt: now }, 200, { "Cache-Control": "no-store" });
}

async function handleUnhideConversation(path, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/unhide$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  await env.TPI_DB.prepare(`
    UPDATE conversation_participants SET hidden_at = NULL, archived_at = NULL
    WHERE conversation_id = ? AND contributor_id = ?
  `).bind(conversationId, user.id).run();

  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

async function handleArchiveConversation(path, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/archive$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    UPDATE conversation_participants SET hidden_at = ?, archived_at = NULL
    WHERE conversation_id = ? AND contributor_id = ?
  `).bind(now, conversationId, user.id).run();

  return json({ ok: true, hiddenAt: now }, 200, { "Cache-Control": "no-store" });
}

async function handleUnarchiveConversation(path, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/unarchive$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  await env.TPI_DB.prepare(`
    UPDATE conversation_participants SET hidden_at = NULL, archived_at = NULL
    WHERE conversation_id = ? AND contributor_id = ?
  `).bind(conversationId, user.id).run();

  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

// ===== Conversation Preferences & Controls =====

async function handleUpdateConversationPreferences(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/preferences$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const data = await readJson(request);
  const updates = [];
  const params = [];

  if (data.theme !== undefined) {
    const allowedThemes = ["default", "midnight", "slate", "deep-blue", "purple", "green", "amber", "warm", "flame"];
    const theme = clean(data.theme);
    if (!allowedThemes.includes(theme)) return json({ error: "That Messenger theme is not available." }, 400);
    updates.push("theme = ?");
    params.push(theme);
  }
  if (data.quickEmoji !== undefined) {
    updates.push("quick_emoji = ?");
    params.push(data.quickEmoji);
  }
  if (data.readReceiptsEnabled !== undefined) {
    updates.push("read_receipts_enabled = ?");
    params.push(data.readReceiptsEnabled ? 1 : 0);
  }

  if (updates.length === 0) return json({ error: "No valid preferences provided." }, 400);

  params.push(conversationId, user.id);
  await env.TPI_DB.prepare(`
    UPDATE conversation_participants
    SET ${updates.join(", ")}
    WHERE conversation_id = ? AND contributor_id = ?
  `).bind(...params).run();

  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

async function handleSetNickname(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/nickname$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const data = await readJson(request);
  const { targetUsername, nickname } = data;
  if (!targetUsername || !nickname) return json({ error: "Target username and nickname are required." }, 400);

  const target = await env.TPI_DB.prepare("SELECT id FROM contributors WHERE username = ?").bind(targetUsername).first();
  if (!target) return json({ error: "Target member not found." }, 404);

  // Verify target is a participant
  const targetParticipant = await env.TPI_DB.prepare(`
    SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND contributor_id = ?
  `).bind(conversationId, target.id).first();
  if (!targetParticipant) return json({ error: "Target member is not a participant in this conversation." }, 403);

  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO conversation_nicknames (conversation_id, setter_id, target_id, nickname, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(conversation_id, setter_id, target_id) DO UPDATE SET
      nickname = excluded.nickname,
      updated_at = excluded.updated_at
  `).bind(conversationId, user.id, target.id, nickname, now, now).run();

  return json({ ok: true, nickname }, 200, { "Cache-Control": "no-store" });
}

async function handleGetNicknames(path, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/nicknames$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const { results } = await env.TPI_DB.prepare(`
    SELECT cn.target_id, cn.nickname, c.username, c.display_name
    FROM conversation_nicknames cn
    JOIN contributors c ON c.id = cn.target_id
    WHERE cn.conversation_id = ? AND cn.setter_id = ?
  `).bind(conversationId, user.id).all();

  return json({ nicknames: results || [] }, 200, { "Cache-Control": "no-store" });
}

async function handleMuteConversation(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/mute$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const data = await readJson(request);
  const { until } = data; // ISO timestamp or "indefinite"
  const mutedUntil = until === "indefinite" ? "9999-12-31T23:59:59.999Z" : until;
  if (!mutedUntil) return json({ error: "Mute duration required." }, 400);

  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    UPDATE conversation_participants SET muted_until = ? WHERE conversation_id = ? AND contributor_id = ?
  `).bind(mutedUntil, conversationId, user.id).run();

  return json({ ok: true, mutedUntil }, 200, { "Cache-Control": "no-store" });
}

async function handleUnmuteConversation(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/unmute$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  await env.TPI_DB.prepare(`
    UPDATE conversation_participants SET muted_until = NULL WHERE conversation_id = ? AND contributor_id = ?
  `).bind(conversationId, user.id).run();

  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

async function handleBlockMember(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/block$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const data = await readJson(request);
  const { targetUsername } = data;
  if (!targetUsername) return json({ error: "Target username required." }, 400);

  const target = await env.TPI_DB.prepare("SELECT id FROM contributors WHERE username = ?").bind(targetUsername).first();
  if (!target) return json({ error: "Target member not found." }, 404);
  if (target.id === user.id) return json({ error: "You cannot block yourself." }, 400);

  // Verify target is a participant
  const targetParticipant = await env.TPI_DB.prepare(`
    SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND contributor_id = ?
  `).bind(conversationId, target.id).first();
  if (!targetParticipant) return json({ error: "Target member is not a participant in this conversation." }, 403);

  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO member_blocks (blocker_id, blocked_id, created_at)
    VALUES (?, ?, ?)
    ON CONFLICT(blocker_id, blocked_id) DO NOTHING
  `).bind(user.id, target.id, now).run();

  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

async function handleUnblockMember(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/unblock$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const data = await readJson(request);
  const { targetUsername } = data;
  if (!targetUsername) return json({ error: "Target username required." }, 400);

  const target = await env.TPI_DB.prepare("SELECT id FROM contributors WHERE username = ?").bind(targetUsername).first();
  if (!target) return json({ error: "Target member not found." }, 404);

  await env.TPI_DB.prepare(`
    DELETE FROM member_blocks WHERE blocker_id = ? AND blocked_id = ?
  `).bind(user.id, target.id).run();

  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

async function handleRestrictMember(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/restrict$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const data = await readJson(request);
  const { targetUsername } = data;
  if (!targetUsername) return json({ error: "Target username required." }, 400);

  const target = await env.TPI_DB.prepare("SELECT id FROM contributors WHERE username = ?").bind(targetUsername).first();
  if (!target) return json({ error: "Target member not found." }, 404);
  if (target.id === user.id) return json({ error: "You cannot restrict yourself." }, 400);

  // Verify target is a participant
  const targetParticipant = await env.TPI_DB.prepare(`
    SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND contributor_id = ?
  `).bind(conversationId, target.id).first();
  if (!targetParticipant) return json({ error: "Target member is not a participant in this conversation." }, 403);

  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO member_restrictions (restrictor_id, restricted_id, created_at)
    VALUES (?, ?, ?)
    ON CONFLICT(restrictor_id, restricted_id) DO NOTHING
  `).bind(user.id, target.id, now).run();

  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

async function handleUnrestrictMember(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/unrestrict$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const data = await readJson(request);
  const { targetUsername } = data;
  if (!targetUsername) return json({ error: "Target username required." }, 400);

  const target = await env.TPI_DB.prepare("SELECT id FROM contributors WHERE username = ?").bind(targetUsername).first();
  if (!target) return json({ error: "Target member not found." }, 404);

  await env.TPI_DB.prepare(`
    DELETE FROM member_restrictions WHERE restrictor_id = ? AND restricted_id = ?
  `).bind(user.id, target.id).run();

  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

async function handleReportConversation(path, request, env, user) {
  const conversationId = path.replace(/^\/conversations\//, "").replace(/\/report$/, "");
  const access = await requireConversationAccess(env, conversationId, user);
  if (!access) return json({ error: "Conversation not found." }, 404);

  const data = await readJson(request);
  const { reason, details, targetUsername } = data;
  if (!reason) return json({ error: "Report reason is required." }, 400);

  let reported = null;
  if (targetUsername) reported = await getUserByUsername(env, targetUsername);
  if (!reported) {
    reported = await env.TPI_DB.prepare(`
      SELECT c.id FROM conversation_participants cp
      JOIN contributors c ON c.id = cp.contributor_id
      WHERE cp.conversation_id = ? AND cp.contributor_id != ?
      ORDER BY cp.joined_at ASC LIMIT 1
    `).bind(conversationId, user.id).first();
  }
  if (!reported) return json({ error: "Choose a member to report." }, 400);
  const isParticipant = await env.TPI_DB.prepare(`
    SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND contributor_id = ?
  `).bind(conversationId, reported.id).first();
  if (!isParticipant || reported.id === user.id) return json({ error: "That member is not part of this conversation." }, 400);

  const reportId = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO messenger_reports (id, reporter_id, reported_contributor_id, conversation_id, reason, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(reportId, user.id, reported.id, conversationId, reason, details || "", now).run();

  return json({ ok: true, reportId }, 201, { "Cache-Control": "no-store" });
}

async function handleConversationUnreadCount(env, user) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT COUNT(*) AS count
    FROM conversations c
    JOIN conversation_participants cp ON cp.conversation_id = c.id
    WHERE cp.contributor_id = ?
      AND cp.hidden_at IS NULL
      AND EXISTS (
        SELECT 1 FROM messages m
        WHERE m.conversation_id = c.id AND m.deleted_at IS NULL AND m.contributor_id != ?
          AND m.created_at > COALESCE((SELECT last_read_at FROM message_read_state WHERE conversation_id = c.id AND contributor_id = ?), '1970-01-01')
      )
  `).bind(user.id, user.id, user.id).all();
  return json({ count: Number((results && results[0] && results[0].count) || 0) }, 200, { "Cache-Control": "no-store" });
}

async function handlePresenceHeartbeat(request, env, user) {
  const now = new Date().toISOString();
  await env.TPI_DB.prepare(`
    INSERT INTO member_presence (contributor_id, last_seen_at, status)
    VALUES (?, ?, 'online')
    ON CONFLICT(contributor_id) DO UPDATE SET
      last_seen_at = excluded.last_seen_at,
      status = 'online'
  `).bind(user.id, now).run();
  return json({ ok: true, lastSeenAt: now }, 200, { "Cache-Control": "no-store" });
}

function getDefaultConversationTitle(members, currentUser) {
  const others = (members || []).filter(m => m.id !== currentUser.id);
  if (others.length === 1) return others[0].display_name || others[0].username || "Chat";
  const names = others.slice(0, 2).map(m => m.display_name || m.username);
  return names.join(", ") + (others.length > 2 ? ` +${others.length - 2}` : "");
}

function safeJsonParse(value) {
  try {
    return JSON.parse(value);
  } catch (e) {
    return null;
  }
}

async function requireContributor(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Contributor login required." }, 401);
  // TPI-CREATOR-INCENTIVE-001: editorial authorization follows the Contributor
  // capability, which unions the existing contributor role with Founding
  // Contributor / Founding All-Access membership and any explicit grant. A
  // Creator-only account does not gain editorial rights.
  if (!(await memberHasCapability(env, user, CAPABILITY.CONTRIBUTOR))) {
    return json({ error: "Contributor access is required." }, 403);
  }
  return handler(user);
}

async function requireContributorOrStudio(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Contributor or Creator Studio access required." }, 401);
  if (await memberHasCapability(env, user, CAPABILITY.CONTRIBUTOR) || await hasCreatorStudioAccess(env, user)) return handler(user);
  return json({ error: "Contributor or Creator Studio access required." }, 403);
}

async function requireMember(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Member login required." }, 401);
  return handler(user);
}

async function requireAdmin(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Administrative access required." }, 403);
  const role = await effectiveStaffRole(env, user);
  const path = new URL(request.url).pathname.replace(/^\/api/, "");
  if (!mayUseAdminRoute(role, path, request.method)) return json({ error: "Your staff role does not have access to this administrative area." }, 403);
  return handler(user);
}

async function requireExecutive(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Executive authorization required." }, 403);
  const role = await effectiveStaffRole(env, user);
  if (!["owner", "executive"].includes(role)) return json({ error: "Only the Owner or Executive leadership can manage staff appointments." }, 403);
  return handler(user);
}

async function requireModeration(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Staff sign-in required." }, 401);
  const role = await effectiveStaffRole(env, user);
  if (!["owner", "executive", "full_administrator", "administrator", "moderator"].includes(role)) {
    return json({ error: "Moderator access required." }, 403);
  }
  return handler(user);
}

async function requireStudioAccess(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Creator Studio access requires an authenticated account.", code: "auth_required" }, 401);
  if (!(await hasCreatorStudioAccess(env, user))) {
    return json({ error: "An active Creator Studio entitlement is required.", code: "access_denied" }, 403);
  }
  return handler(user);
}

async function requireOwner(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Executive authorization required." }, 403);
  const role = await effectiveStaffRole(env, user);
  if (!["owner", "executive"].includes(role)) return json({ error: "Owner or Executive authorization required." }, 403);
  return handler(user);
}

async function requireOwnerOnly(request, env, handler) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: "Owner authorization required." }, 403);
  const role = await effectiveStaffRole(env, user);
  if (role !== "owner") return json({ error: "Only the Owner can change Creator Studio access." }, 403);
  return handler(user);
}

async function getSiteSettings(env) {
  const defaults = {
    autoRestrictUnverifiedEmail: false,
    requireVerifiedEmailToPost: false,
    requireVerifiedEmailToComment: false,
    requireVerifiedEmailToMessage: false
  };
  try {
    const { results } = await env.TPI_DB.prepare("SELECT key, value FROM site_settings").all();
    (results || []).forEach(row => {
      const enabled = row.value === "1" || row.value === "true";
      if (row.key === "auto_restrict_unverified_email") defaults.autoRestrictUnverifiedEmail = enabled;
      if (row.key === "require_verified_email_to_post") defaults.requireVerifiedEmailToPost = enabled;
      if (row.key === "require_verified_email_to_comment") defaults.requireVerifiedEmailToComment = enabled;
      if (row.key === "require_verified_email_to_message") defaults.requireVerifiedEmailToMessage = enabled;
    });
  } catch (error) {
    return defaults;
  }
  return defaults;
}

async function getMemberActionAccessError(env, user, action) {
  if (!user || ["owner", "admin"].includes(user.role)) return "";
  // Email verification is deliberately deferred until the site and Messenger
  // are complete. Individual account access controls still apply.
  if (action === "post" && user.can_post === 0) return "Posting is currently disabled for your account.";
  if (action === "comment" && user.can_comment === 0) return "Commenting is currently disabled for your account.";
  if (action === "message" && user.can_message === 0) return "Messaging is currently disabled for your account.";
  const scope = action === "post" ? "posting" : action === "comment" ? "commenting" : action === "message" ? "messaging" : "";
  if (scope) {
    try {
      const restriction = await env.TPI_DB.prepare(`
        SELECT scope, expires_at AS expiresAt
        FROM member_moderation_actions
        WHERE member_id = ? AND action_type = 'temporary_restriction' AND status = 'active'
          AND datetime(starts_at) <= CURRENT_TIMESTAMP
          AND (expires_at IS NULL OR datetime(expires_at) > CURRENT_TIMESTAMP)
          AND (scope = ? OR scope = 'all_content')
        ORDER BY datetime(created_at) DESC LIMIT 1
      `).bind(user.id, scope).first();
      if (restriction) {
        const until = restriction.expiresAt ? ` until ${new Date(restriction.expiresAt).toLocaleString()}` : "";
        return `${action === "post" ? "Posting" : action === "comment" ? "Commenting" : "Messaging"} is temporarily restricted${until}.`;
      }
    } catch (error) {
      // The additive enforcement table may not exist in an older local or
      // development database. Preserve the established capability behavior.
    }
  }
  return "";
}

async function getConversationParticipantState(env, conversationId, userId, isDirect) {
  const row = await env.TPI_DB.prepare(`
    SELECT theme, quick_emoji AS quickEmoji, muted_until AS mutedUntil,
           read_receipts_enabled AS readReceiptsEnabled
    FROM conversation_participants WHERE conversation_id = ? AND contributor_id = ?
  `).bind(conversationId, userId).first();
  let blocked = false;
  let restricted = false;
  if (isDirect) {
    const relationship = await env.TPI_DB.prepare(`
      SELECT
        EXISTS(SELECT 1 FROM member_blocks mb JOIN conversation_participants cp ON cp.contributor_id = mb.blocked_id
          WHERE mb.blocker_id = ? AND cp.conversation_id = ? AND cp.contributor_id != ?) AS blocked,
        EXISTS(SELECT 1 FROM member_restrictions mr JOIN conversation_participants cp ON cp.contributor_id = mr.restricted_id
          WHERE mr.restrictor_id = ? AND cp.conversation_id = ? AND cp.contributor_id != ?) AS restricted
    `).bind(userId, conversationId, userId, userId, conversationId, userId).first();
    blocked = Boolean(relationship?.blocked);
    restricted = Boolean(relationship?.restricted);
  }
  return {
    theme: row?.theme || "default",
    quickEmoji: row?.quickEmoji || "👍",
    mutedUntil: row?.mutedUntil || null,
    readReceiptsEnabled: row?.readReceiptsEnabled !== 0,
    blocked,
    restricted
  };
}

async function getConversationNicknames(env, conversationId, setterId) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT cn.target_id, cn.nickname, c.username, c.display_name
    FROM conversation_nicknames cn
    JOIN contributors c ON c.id = cn.target_id
    WHERE cn.conversation_id = ? AND cn.setter_id = ?
  `).bind(conversationId, setterId).all();
  return results || [];
}

async function getUserByUsername(env, username) {
  if (!username) return null;
  return env.TPI_DB.prepare("SELECT * FROM contributors WHERE lower(username) = lower(?) LIMIT 1").bind(username).first();
}

async function getUserByLoginIdentifier(env, identifier) {
  const value = clean(identifier);
  if (!value) return null;
  if (!value.includes("@")) {
    const byUsername = await getUserByUsername(env, value);
    return byUsername || await getUserByLegacyLoginAlias(env, value);
  }
  const byEmail = await getUserByEmail(env, value.toLowerCase());
  if (byEmail) return byEmail;
  const byUsername = await getUserByUsername(env, value);
  return byUsername || await getUserByLegacyLoginAlias(env, value);
}

async function getUserByEmail(env, email) {
  const value = clean(email).toLowerCase();
  if (!value) return null;
  return env.TPI_DB.prepare("SELECT * FROM contributors WHERE lower(correspondence) = ?").bind(value).first();
}

async function getUserByLegacyLoginAlias(env, identifier) {
  const value = clean(identifier);
  if (!value) return null;
  const spaced = value.replace(/[_-]+/g, " ");
  const compact = value.replace(/[\s_-]+/g, "").toLowerCase();
  return env.TPI_DB.prepare(`
    SELECT *
    FROM contributors
    WHERE lower(display_name) = lower(?)
       OR lower(username) = lower(?)
       OR replace(replace(replace(lower(username), ' ', ''), '_', ''), '-', '') = ?
       OR replace(replace(replace(lower(display_name), ' ', ''), '_', ''), '-', '') = ?
    LIMIT 1
  `).bind(spaced, spaced, compact, compact).first();
}

async function getOpenInvite(env, code) {
  if (!code) return null;
  return env.TPI_DB.prepare("SELECT * FROM invite_codes WHERE code = ? AND used = 0").bind(code).first();
}

// ===== Community helpers (attachment/reaction hydration + shared logic) =====
// Names deliberately mirror the retired forum_* helpers so behavior carries
// over unchanged; queries now target community_* with polymorphic targets.
// attachCommunityMedia/attachCommunityReactions are batched (IN queries) to
// avoid N+1 per post/comment.

function communityTableName(targetType) {
  return targetType === "post" ? "community_posts" : targetType === "comment" ? "community_comments" : null;
}

async function attachCommunityMedia(env, items, targetType) {
  const safeItems = items || [];
  if (!safeItems.length) return safeItems;
  try {
    const ids = safeItems.map(item => item.id);
    const placeholders = ids.map(() => "?").join(",");
    const { results } = await env.TPI_DB.prepare(`
      SELECT
        target_id AS targetId,
        id,
        url,
        media_key AS key,
        name,
        content_type AS contentType,
        media_type AS mediaType,
        sort_order AS sortOrder
      FROM community_attachments
      WHERE target_type = ? AND target_id IN (${placeholders})
      ORDER BY sort_order ASC, created_at ASC
    `).bind(targetType, ...ids).all();
    const byTarget = new Map(safeItems.map(item => [item.id, []]));
    (results || []).forEach(row => {
      const list = byTarget.get(row.targetId);
      if (list) list.push(row);
    });
    safeItems.forEach(item => { item.attachments = byTarget.get(item.id) || []; });
  } catch (error) {
    safeItems.forEach(item => { item.attachments = item.attachments || []; });
  }
  return safeItems;
}

const ARTICLE_REACTIONS = new Set(["like", "love"]);

function isAllowedArticleReaction(value) {
  return ARTICLE_REACTIONS.has(String(value || "").toLowerCase());
}

async function getArticleReactionSummary(env, pageId) {
  const { results } = await env.TPI_DB.prepare(`
    SELECT reaction, COUNT(*) AS count
    FROM article_reactions
    WHERE page_id = ?
    GROUP BY reaction
  `).bind(pageId).all();
  return Object.fromEntries((results || [])
    .filter(row => isAllowedArticleReaction(row.reaction))
    .map(row => [row.reaction, Number(row.count || 0)]));
}

const COMMUNITY_REACTIONS = new Set(["like", "love", "care", "haha", "wow", "sad", "angry"]);

function isAllowedCommunityReaction(value) {
  return COMMUNITY_REACTIONS.has(String(value || "").toLowerCase());
}

async function getCommunityReactionSummary(env, targetType, targetId) {
  try {
    const { results } = await env.TPI_DB.prepare(`
      SELECT reaction, COUNT(*) AS count
      FROM community_reactions
      WHERE target_type = ? AND target_id = ?
      GROUP BY reaction
    `).bind(targetType, targetId).all();
    return Object.fromEntries((results || [])
      .filter(row => isAllowedCommunityReaction(row.reaction))
      .map(row => [row.reaction, Number(row.count || 0)]));
  } catch (error) {
    return {};
  }
}

async function getCommunityReactionSummaries(env, targetType, ids) {
  const summary = new Map(ids.map(id => [id, {}]));
  if (!ids.length) return summary;
  try {
    const placeholders = ids.map(() => "?").join(",");
    const { results } = await env.TPI_DB.prepare(`
      SELECT target_id AS targetId, reaction, COUNT(*) AS count
      FROM community_reactions
      WHERE target_type = ? AND target_id IN (${placeholders})
      GROUP BY target_id, reaction
    `).bind(targetType, ...ids).all();
    (results || []).forEach(row => {
      if (!isAllowedCommunityReaction(row.reaction)) return;
      const current = summary.get(row.targetId) || {};
      current[row.reaction] = Number(row.count || 0);
      summary.set(row.targetId, current);
    });
  } catch (error) { /* leave empty summaries */ }
  return summary;
}

async function getUserCommunityReactions(env, targetType, ids, contributorId) {
  const userReactions = new Map(ids.map(id => [id, null]));
  if (!contributorId || !ids.length) return userReactions;
  try {
    const placeholders = ids.map(() => "?").join(",");
    const { results } = await env.TPI_DB.prepare(`
      SELECT target_id AS targetId, reaction
      FROM community_reactions
      WHERE target_type = ? AND target_id IN (${placeholders}) AND contributor_id = ?
    `).bind(targetType, ...ids, contributorId).all();
    (results || []).forEach(row => userReactions.set(row.targetId, row.reaction || null));
  } catch (error) { /* leave nulls */ }
  return userReactions;
}

async function attachCommunityReactions(env, items, targetType, contributorId) {
  const safeItems = items || [];
  if (!safeItems.length) return safeItems;
  const ids = safeItems.map(item => item.id);
  const [summaries, mine] = await Promise.all([
    getCommunityReactionSummaries(env, targetType, ids),
    getUserCommunityReactions(env, targetType, ids, contributorId)
  ]);
  safeItems.forEach(item => {
    item.reactionCounts = summaries.get(item.id) || {};
    item.userReaction = mine.get(item.id) || null;
  });
  return safeItems;
}

function sanitizeCommunityAttachments(value) {
  const attachments = Array.isArray(value) ? value : [];
  const cleaned = attachments.map((item, index) => {
    const contentType = clean(item.contentType);
    const inferredMediaType = contentType.startsWith("video/") ? "video" : contentType.startsWith("image/") ? "image" : "file";
    const mediaType = clean(item.mediaType || inferredMediaType);
    return {
      url: clean(item.url).slice(0, 1000),
      key: clean(item.key).slice(0, 1000),
      name: clean(item.name).slice(0, 180),
      contentType: contentType.slice(0, 120),
      mediaType: mediaType === "video" ? "video" : mediaType === "link" ? "link" : mediaType === "file" ? "file" : "image",
      sortOrder: index
    };
  }).filter(item => item.url && ["image", "video", "file", "link"].includes(item.mediaType))
    // Links must be real http(s) URLs; uploaded media keys are only meaningful for image/video
    .filter(item => item.mediaType !== "link" || /^https?:\/\//i.test(item.url));

  const images = cleaned.filter(item => item.mediaType === "image");
  const videos = cleaned.filter(item => item.mediaType === "video");
  const files = cleaned.filter(item => item.mediaType === "file");
  const links = cleaned.filter(item => item.mediaType === "link");
  if (images.length > 10) throw new Error("Community posts can include up to 10 images.");
  if (videos.length > 2) throw new Error("Community posts can include up to 2 videos.");
  if (files.length > 5) throw new Error("Community posts can include up to 5 files.");
  if (links.length > 5) throw new Error("Community posts can include up to 5 links.");
  return cleaned;
}

async function insertCommunityAttachments(env, targetId, targetType, attachments) {
  if (!attachments.length) return;
  try {
    await env.TPI_DB.batch(attachments.map(item => env.TPI_DB.prepare(`
      INSERT INTO community_attachments (id, target_type, target_id, url, media_key, name, content_type, media_type, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), targetType, targetId, item.url, item.key, item.name, item.contentType, item.mediaType, item.sortOrder)));
  } catch (error) {
    throw new Error("community_attachments is not ready yet. Apply migrations 0032 and 0033 in Cloudflare D1.");
  }
}

async function readJson(request) {
  try {
    return await request.json();
  } catch (error) {
    return {};
  }
}

async function readUploadFile(request) {
  const formData = await request.formData();
  const file = formData.get("file");
  if (!file || typeof file === "string") return null;
  return {
    name: clean(file.name || "upload"),
    type: clean(file.type || "application/octet-stream"),
    size: Number(file.size || 0),
    body: await file.arrayBuffer()
  };
}

const UPLOAD_CONTENT_TYPES_BY_EXTENSION = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  mov: "video/quicktime",
  webm: "video/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  rtf: "application/rtf",
  zip: "application/zip"
};

function uploadExtension(name) {
  return clean(name).toLowerCase().match(/\.([a-z0-9]{2,8})$/)?.[1] || "";
}

function normalizeUploadContentType(upload) {
  const suppliedType = clean(upload?.type).toLowerCase();
  const inferredType = UPLOAD_CONTENT_TYPES_BY_EXTENSION[uploadExtension(upload?.name)] || "";
  const browserGenericType = !suppliedType
    || suppliedType === "application/octet-stream"
    || suppliedType === "binary/octet-stream"
    || suppliedType === "application/x-zip-compressed";
  return browserGenericType && inferredType ? inferredType : suppliedType || inferredType || "application/octet-stream";
}

function mediaContentTypeFromKey(key) {
  const extension = uploadExtension(key);
  return UPLOAD_CONTENT_TYPES_BY_EXTENSION[extension] || "";
}

function profileImageContentType(upload) {
  const type = clean(upload?.type).toLowerCase();
  const supported = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
  if (supported.has(type)) return type;
  const extension = clean(upload?.name).toLowerCase().match(/\.([a-z0-9]{2,8})$/)?.[1] || "";
  return {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    avif: "image/avif"
  }[extension] || "";
}

function sanitizeMessengerAttachments(value) {
  return (Array.isArray(value) ? value : []).slice(0, 6).map(item => {
    const type = clean(item?.type);
    const documentType = clean(item?.documentType);
    return {
      name: clean(item?.name).slice(0, 180),
      type: ["photo", "video", "voice", "file"].includes(type) ? type : "",
      documentType: type === "file" && ["PDF document", "Text document", "Document file"].includes(documentType) ? documentType : "",
      url: clean(item?.url).slice(0, 1000)
    };
  }).filter(item => item.type && item.url.startsWith("/api/media/messenger/"));
}

function clean(value) {
  return String(value || "").trim();
}

function normalizeChatColor(value) {
  const color = clean(value);
  return /^#[0-9a-f]{6}$/i.test(color) ? color : "#a855f7";
}

function isValidUsername(value) {
  const username = clean(value);
  return Boolean(username && !/\s/.test(username) && /^[A-Za-z0-9._!#$%&'*+/=?^`{|}~-]+$/.test(username));
}

function makeInviteCode() {
  return `TPI-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function getInviteAssignment(code) {
  const prefix = clean(code).toUpperCase().split("-")[0];
  return {
    D: { title: "Founder / Director", role: "owner" },
    AD: { title: "Assistant Director", role: "admin" },
    ABM: { title: "Advisory Board Member", role: "contributor" }
  }[prefix] || null;
}

function isProtectedOrgTitle(title) {
  const normalized = clean(title).toLowerCase().replace(/\s+/g, " ");
  return [
    "founder / director",
    "founder/director",
    "founder director",
    "chief executive officer (ceo)",
    "chief executive officer",
    "ceo",
    "assistant director",
    "advisory board member"
  ].includes(normalized);
}

function makeMediaKey(area, username, filename, contentType) {
  const safeArea = clean(area).toLowerCase().replace(/[^a-z0-9-]/g, "-") || "media";
  const safeUser = clean(username).toLowerCase().replace(/[^a-z0-9-]/g, "-") || "contributor";
  const safeName = clean(filename).toLowerCase().replace(/[^a-z0-9._-]/g, "-").replace(/-+/g, "-") || "upload";
  const ext = extensionFromNameOrType(safeName, contentType);
  const baseName = safeName.replace(/\.[a-z0-9]+$/, "").slice(0, 80) || "upload";
  const day = new Date().toISOString().slice(0, 10);
  return `${safeArea}/${safeUser}/${day}/${crypto.randomUUID()}-${baseName}${ext}`;
}

function extensionFromNameOrType(filename, contentType) {
  const match = filename.match(/(\.[a-z0-9]{2,8})$/);
  if (match) return match[1];
  const type = clean(contentType);
  if (type === "image/jpeg") return ".jpg";
  if (type === "image/png") return ".png";
  if (type === "image/webp") return ".webp";
  if (type === "image/gif") return ".gif";
  if (type === "video/mp4") return ".mp4";
  if (type === "audio/mpeg") return ".mp3";
  if (type === "audio/wav") return ".wav";
  if (type === "application/pdf") return ".pdf";
  if (type === "text/plain") return ".txt";
  return "";
}

function publicUser(user) {
  return {
    username: user.username,
    displayName: user.display_name,
    title: user.title,
    role: user.role,
    affiliation: user.affiliation,
    organization: user.organization,
    website: user.website,
    bio: user.bio,
    photoUrl: user.photo_url,
    profileBannerUrl: user.profile_banner_url || "",
    chatColor: user.chat_color || "#a855f7",
    commentSignatureEnabled: Boolean(user.comment_signature_enabled),
    active: user.active !== 0,
    createdAt: user.created_at
  };
}

function privateMemberUser(user, creatorStudioAccess = false, novaEditorialWorkspaceAccess = false) {
  return {
    id: user.id,
    ...publicUser(user),
    correspondence: user.correspondence,
    contactName: user.contact_name,
    phone: user.phone,
    addressLine1: user.address_line1,
    addressLine2: user.address_line2,
    city: user.city,
    state: user.state,
    postalCode: user.postal_code,
    emailVerified: Boolean(user.email_verified),
    phoneVerified: Boolean(user.phone_verified),
    canPost: user.can_post !== 0,
    canComment: user.can_comment !== 0,
    canMessage: user.can_message !== 0,
    theme: user.theme,
    // This is a server-derived capability for navigation only. All protected
    // routes and APIs repeat the authoritative entitlement check.
    creatorStudioAccess,
    // This is a navigation hint only. Contributor APIs and Nova document
    // operations repeat the authoritative capability check server-side.
    novaEditorialWorkspaceAccess
  };
}

// ===== Notification categories + per-member preferences (ParaPost-style settings) =====
const NOTIFICATION_CATEGORIES = {
  admin: { label: "Administration Notices", description: "Profile requests, account warnings, and other messages from leadership." },
  posts: { label: "New Posts", description: "Community posts and member discussions." },
  education: { label: "Educational Content", description: "New papers and contributed research in the Education Center." },
  videos: { label: "New Videos", description: "New TPI videos and live content alerts." },
  photos: { label: "New Photos", description: "Photo updates from the community feed." },
  chat: { label: "Messages & Chat", description: "Messenger room activity and direct messages." }
};
const NOTIFICATION_TYPE_CATEGORY = {
  admin: "admin", team_submission: "admin", profile_request: "admin", warning: "admin",
  post: "posts", forum_post: "posts", community_post: "posts",
  contribution: "education", article: "education", education: "education",
  video: "videos", broadcast_published: "videos", broadcast_replay: "videos", photo: "photos",
  chat: "chat", message: "chat"
};

function normalizeNotificationType(type) {
  return clean(String(type || "")).replace(/-/g, "_");
}

function parseNotificationPrefs(raw) {
  let prefs = {};
  if (raw) { try { prefs = JSON.parse(raw) || {}; } catch (error) { prefs = {}; } }
  const out = {};
  for (const key of Object.keys(NOTIFICATION_CATEGORIES)) out[key] = prefs[key] !== 0;
  return out;
}

function categoryEnabledForType(prefsRaw, type) {
  const category = NOTIFICATION_TYPE_CATEGORY[normalizeNotificationType(type)];
  if (!category) return true;
  return parseNotificationPrefs(prefsRaw)[category];
}

function notificationPreferencesPayload(prefsRaw) {
  const prefs = parseNotificationPrefs(prefsRaw);
  const categories = Object.entries(NOTIFICATION_CATEGORIES).map(([key, meta]) => ({
    key,
    label: meta.label,
    description: meta.description,
    enabled: prefs[key]
  }));
  return { categories, onCount: categories.filter(item => item.enabled).length, total: categories.length };
}

async function handleGetNotificationPreferences(env, user) {
  return json(notificationPreferencesPayload(user.notification_prefs), 200, { "Cache-Control": "no-store" });
}

async function handleSetNotificationPreferences(request, env, user) {
  const data = await readJson(request);
  const incoming = data && typeof data.prefs === "object" && data.prefs ? data.prefs : {};
  const stored = {};
  for (const key of Object.keys(NOTIFICATION_CATEGORIES)) {
    if (!(key in incoming)) return json({ error: `Preference for "${key}" is required.` }, 400);
    stored[key] = incoming[key] === false || incoming[key] === 0 ? 0 : 1;
  }
  await env.TPI_DB.prepare("UPDATE contributors SET notification_prefs = ? WHERE id = ?")
    .bind(JSON.stringify(stored), user.id).run();
  return json({ ok: true, ...notificationPreferencesPayload(JSON.stringify(stored)) }, 200, { "Cache-Control": "no-store" });
}

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    ...extra
  };
}

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(),
      ...headers
    }
  });
}

// ============================================================
// PARANORMAL TEAMS API HANDLERS
// ============================================================

function teamRowToPublic(row) {
  if (!row) return null;
  let additionalStates = [];
  try {
    const parsedStates = row.additional_states ? JSON.parse(row.additional_states) : [];
    additionalStates = Array.isArray(parsedStates) ? parsedStates : [];
  } catch (error) {
    additionalStates = [];
  }
  return {
    id: row.id,
    name: row.name,
    acronym: row.acronym,
    scope: row.scope,
    city: row.city,
    state: row.state,
    country: row.country,
    zip: row.zip,
    address: row.address,
    contactName: row.contact_name,
    phone: row.phone,
    phoneAlt: row.phone_alt,
    fax: row.fax,
    email: row.email,
    emailAlt: row.email_alt,
    website: row.website,
    facebook: row.facebook,
    twitter: row.twitter,
    youtube: row.youtube,
    founder: row.founder,
    yearFounded: row.year_founded,
    members: row.members,
    areasServed: row.areas_served,
    specialties: row.specialties,
    description: row.description,
    details: row.details,
    additionalStates,
    createdAt: row.created_at,
    recordType: row.record_type,
    verificationStatus: row.verification_status
  };
}

function teamRowToAdmin(row) {
  if (!row) return null;
  return {
    ...teamRowToPublic(row),
    status: row.status,
    submitterName: row.submitter_name,
    submitterEmail: row.submitter_email,
    heardAbout: row.heard_about,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
    externalId: row.external_id,
    externalSource: row.external_source,
    importedAt: row.imported_at,
    claimedAt: row.claimed_at,
    claimedBy: row.claimed_by,
    verifiedAt: row.verified_at,
    lastVerifiedAt: row.last_verified_at
  };
}

async function handleTeamCounts(env) {
  const approved = await env.TPI_DB.prepare(
    "SELECT scope, state, country, COUNT(*) as cnt FROM paranormal_teams WHERE status = 'approved' GROUP BY scope, state, country"
  ).all();

  const states = {};
  const countries = {};

  for (const row of (approved.results || [])) {
    if (row.scope === "us" && row.state) {
      states[row.state] = (states[row.state] || 0) + row.cnt;
    } else if (row.scope === "international" && row.country) {
      countries[row.country] = (countries[row.country] || 0) + row.cnt;
    }
  }

  return json({ states, countries }, 200, { "Cache-Control": "public, max-age=300" });
}

async function handleGetTeam(path, env) {
  const id = path.split("/").pop();
  if (!id) return json({ error: "Team ID required." }, 400);

  const row = await env.TPI_DB.prepare(
    "SELECT * FROM paranormal_teams WHERE id = ? AND status = 'approved'"
  ).bind(id).first();

  if (!row) return json({ error: "Team not found." }, 404);

  // The normalized link table is additive. Keep the public profile usable
  // while an older local database is being upgraded, then prefer normalized
  // links when they are available.
  let links = [];
  try {
    const linkRows = await env.TPI_DB.prepare(
      "SELECT id, platform, url, link_type, discovery_source, discovered_at, last_checked_at, link_status, verification_status, evidence_notes FROM organization_links WHERE team_id = ? ORDER BY platform, created_at"
    ).bind(row.id).all();
    links = linkRows.results || [];
  } catch (error) {
    links = [];
  }

  return json({ team: { ...teamRowToPublic(row), links } }, 200, { "Cache-Control": "public, max-age=300" });
}

async function handleListTeams(request, env) {
  const url = new URL(request.url);
  const state = clean(url.searchParams.get("state") || "");
  const country = clean(url.searchParams.get("country") || "");
  const q = clean(url.searchParams.get("q") || "");
  const scope = clean(url.searchParams.get("scope") || "");
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "100"), 200);
  const offset = parseInt(url.searchParams.get("offset") || "0");

  let where = "status = 'approved'";
  const binds = [];

  if (scope === "us") {
    where += " AND scope = 'us'";
  } else if (scope === "international") {
    where += " AND scope = 'international'";
  }

  if (state) {
    where += " AND (state = ? OR additional_states LIKE ?)";
    binds.push(state, `%${state}%`);
  }

  if (country) {
    where += " AND country = ?";
    binds.push(country);
  }

  if (q) {
    where += " AND (name LIKE ? OR city LIKE ? OR specialties LIKE ? OR details LIKE ? OR contact_name LIKE ?)";
    const like = `%${q}%`;
    binds.push(like, like, like, like, like);
  }

  const countRow = await env.TPI_DB.prepare(
    `SELECT COUNT(*) as total FROM paranormal_teams WHERE ${where}`
  ).bind(...binds).first();

  const rows = await env.TPI_DB.prepare(
    `SELECT * FROM paranormal_teams WHERE ${where} ORDER BY name ASC LIMIT ? OFFSET ?`
  ).bind(...binds, limit, offset).all();

  return json({
    teams: (rows.results || []).map(teamRowToPublic),
    total: countRow?.total || 0,
    limit,
    offset
  }, 200, { "Cache-Control": "public, max-age=60" });
}

async function handleSubmitTeam(request, env) {
  const data = await readJson(request);

  // Honeypot check
  if (data.company_url) return json({ ok: true }, 200);

  // Validate required fields
  const name = clean(data.name);
  const city = clean(data.city);
  const email = clean(data.email);
  const submitterName = clean(data.submitterName);
  const submitterEmail = clean(data.submitterEmail);

  if (!name || !city || !email || !submitterName || !submitterEmail) {
    return json({ error: "Name, city, email, submitter name, and submitter email are required." }, 400);
  }

  if (!email.includes("@") || !submitterEmail.includes("@")) {
    return json({ error: "Valid email addresses are required." }, 400);
  }

  const scope = data.scope === "international" ? "international" : "us";
  if (scope === "us" && !clean(data.state)) {
    return json({ error: "State is required for U.S. teams." }, 400);
  }
  if (scope === "international" && !clean(data.country)) {
    return json({ error: "Country is required for international teams." }, 400);
  }

  // Rate limiting: check recent submissions from this IP
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const recentCount = await env.TPI_DB.prepare(
    "SELECT COUNT(*) as cnt FROM paranormal_teams WHERE submitted_ip = ? AND created_at > datetime('now', '-1 hour')"
  ).bind(ip).first();

  if ((recentCount?.cnt || 0) >= 5) {
    return json({ error: "Too many submissions. Please try again later." }, 429);
  }

  const id = crypto.randomUUID();
  const additionalStates = Array.isArray(data.additionalStates)
    ? data.additionalStates.filter(s => s && s !== clean(data.state)).slice(0, 4)
    : [];

  await env.TPI_DB.prepare(`
    INSERT INTO paranormal_teams (
      id, status, scope, name, acronym, address, city, state, country, zip,
      contact_name, phone, phone_alt, fax, email, email_alt, website,
      facebook, twitter, youtube, founder, year_founded, members,
      areas_served, specialties, description, details, additional_states,
      submitter_name, submitter_email, heard_about, submitted_ip, record_type
    ) VALUES (?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REGISTERED_TEAM')
  `).bind(
    id, scope, name, clean(data.acronym), clean(data.address), city,
    clean(data.state), clean(data.country), clean(data.zip),
    clean(data.contactName), clean(data.phone), clean(data.phoneAlt),
    clean(data.fax), email, clean(data.emailAlt), clean(data.website),
    clean(data.facebook), clean(data.twitter), clean(data.youtube),
    clean(data.founder), clean(data.yearFounded), clean(data.members),
    clean(data.areasServed), clean(data.specialties), clean(data.description), clean(data.details),
    additionalStates.length ? JSON.stringify(additionalStates) : null,
    submitterName, submitterEmail, clean(data.heardAbout), ip
  ).run();

  // Send notification email to admin (best effort)
  try {
    const { sendTeamSubmissionNotification } = await import("../../lib/email.js");
    await sendTeamSubmissionNotification(env, { name, city: city, submitterName, submitterEmail });
  } catch (e) {
    // Email notification is best-effort
  }

  return json({ ok: true, id }, 201);
}

async function handleUpdateTeam(path, request, env, user) {
  const id = path.split("/").pop();
  if (!id) return json({ error: "Team ID required." }, 400);

  const team = await env.TPI_DB.prepare("SELECT * FROM paranormal_teams WHERE id = ?").bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  const membership = await env.TPI_DB.prepare(
    "SELECT role FROM team_members WHERE team_id = ? AND contributor_id = ? AND role IN ('owner', 'admin')"
  ).bind(id, user.id).first();
  if (!membership && !["owner", "admin"].includes(user.role)) {
    return json({ error: "You are not authorized to edit this team." }, 403);
  }

  const data = await readJson(request);
  const name = clean(data.name);
  const city = clean(data.city);
  const email = clean(data.email);
  if (!name || !city || !email || !email.includes("@")) {
    return json({ error: "Name, city, and a valid email address are required." }, 400);
  }

  const urlFields = ["website", "facebook", "youtube"];
  const normalizedUrls = {};
  for (const field of urlFields) {
    const raw = clean(data[field]);
    if (!raw) {
      normalizedUrls[field] = null;
      continue;
    }
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(candidate);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Unsupported protocol");
      normalizedUrls[field] = candidate;
    } catch {
      return json({ error: `${field} must be a valid web URL.` }, 400);
    }
  }

  const additionalStates = Array.isArray(data.additionalStates)
    ? data.additionalStates.filter(value => value && value !== clean(data.state)).slice(0, 4)
    : [];
  const next = {
    name,
    acronym: clean(data.acronym),
    address: clean(data.address),
    city,
    state: clean(data.state),
    country: clean(data.country),
    zip: clean(data.zip),
    contact_name: clean(data.contactName),
    phone: clean(data.phone),
    phone_alt: clean(data.phoneAlt),
    fax: clean(data.fax),
    email,
    email_alt: clean(data.emailAlt),
    website: normalizedUrls.website,
    facebook: normalizedUrls.facebook,
    twitter: clean(data.twitter),
    youtube: normalizedUrls.youtube,
    founder: clean(data.founder),
    year_founded: clean(data.yearFounded),
    members: clean(data.members),
    areas_served: clean(data.areasServed),
    specialties: clean(data.specialties),
    description: clean(data.description),
    details: clean(data.details),
    additional_states: additionalStates.length ? JSON.stringify(additionalStates) : null
  };

  const changes = {};
  for (const [column, value] of Object.entries(next)) {
    const previous = team[column];
    if (String(previous == null ? "" : previous) !== String(value == null ? "" : value)) {
      changes[column] = { from: previous == null ? null : previous, to: value == null ? null : value };
    }
  }
  if (!Object.keys(changes).length) return json({ ok: true, changed: false });

  const assignments = Object.keys(next).map(column => `${column} = ?`).join(", ");
  const update = env.TPI_DB.prepare(`UPDATE paranormal_teams SET ${assignments} WHERE id = ?`)
    .bind(...Object.values(next), id);
  const audit = env.TPI_DB.prepare(
    "INSERT INTO team_edit_events (team_id, editor_id, editor_role, changes_json) VALUES (?, ?, ?, ?)"
  ).bind(id, user.id, membership?.role || user.role, JSON.stringify(changes));

  await env.TPI_DB.batch([update, audit]);
  return json({ ok: true, changed: true });
}

async function handleGetTeamLinks(path, env) {
  const id = path.split("/").slice(-2)[0];
  if (!id) return json({ error: "Team ID required." }, 400);

  const team = await env.TPI_DB.prepare(
    "SELECT id FROM paranormal_teams WHERE id = ? AND status = 'approved'"
  ).bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  const rows = await env.TPI_DB.prepare(
    "SELECT * FROM organization_links WHERE team_id = ? ORDER BY platform, created_at"
  ).bind(id).all();

  return json({ links: rows.results || [] }, 200, { "Cache-Control": "public, max-age=300" });
}

async function handleAddTeamLink(path, request, env, user) {
  const id = path.split("/").slice(-2)[0];
  if (!id) return json({ error: "Team ID required." }, 400);

  // Verify team exists and user has permission
  const team = await env.TPI_DB.prepare("SELECT * FROM paranormal_teams WHERE id = ?").bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  const isOwner = await env.TPI_DB.prepare(
    "SELECT 1 FROM team_members WHERE team_id = ? AND contributor_id = ? AND role IN ('owner', 'admin')"
  ).bind(id, user.id).first();

  if (!isOwner && !["owner", "admin"].includes(user.role)) {
    return json({ error: "Not authorized to add links to this team." }, 403);
  }

  const data = await readJson(request);
  const platform = clean(data.platform);
  const url = clean(data.url);
  const linkType = clean(data.linkType || "website");

  if (!platform || !url) return json({ error: "Platform and URL are required." }, 400);

  // Validate URL format and allow only externally navigable web URLs.
  const normalizedUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  try {
    const parsed = new URL(normalizedUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Unsupported protocol");
  } catch {
    return json({ error: "Invalid URL format." }, 400);
  }

  const linkId = crypto.randomUUID();
  await env.TPI_DB.prepare(`
    INSERT INTO organization_links (id, team_id, platform, url, link_type, discovery_source)
    VALUES (?, ?, ?, ?, ?, 'manual')
  `).bind(linkId, id, platform, normalizedUrl, linkType).run();

  return json({ ok: true, id: linkId }, 201);
}

async function handleGetTeamVerification(path, env) {
  const id = path.split("/").slice(-2)[0];
  if (!id) return json({ error: "Team ID required." }, 400);

  const team = await env.TPI_DB.prepare(
    "SELECT id FROM paranormal_teams WHERE id = ? AND status = 'approved'"
  ).bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  const rows = await env.TPI_DB.prepare(
    "SELECT * FROM team_verification_events WHERE team_id = ? ORDER BY created_at DESC"
  ).bind(id).all();

  return json({ events: rows.results || [] }, 200, { "Cache-Control": "public, max-age=300" });
}

async function handleAddTeamVerification(path, request, env, user) {
  const id = path.split("/").slice(-2)[0];
  if (!id) return json({ error: "Team ID required." }, 400);

  const team = await env.TPI_DB.prepare("SELECT * FROM paranormal_teams WHERE id = ?").bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  const data = await readJson(request);
  const status = clean(data.status);
  const validStatuses = ["ACTIVE", "POSSIBLY_ACTIVE", "UNABLE_TO_VERIFY", "APPEARS_DEFUNCT"];

  if (!validStatuses.includes(status)) {
    return json({ error: `Status must be one of: ${validStatuses.join(", ")}` }, 400);
  }

  await env.TPI_DB.prepare(`
    INSERT INTO team_verification_events (team_id, status, evidence_url, evidence_type, evidence_description, last_apparent_activity, confidence, verifier, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, status, clean(data.evidenceUrl), clean(data.evidenceType),
    clean(data.evidenceDescription), clean(data.lastApparentActivity),
    clean(data.confidence), user.username, clean(data.notes)
  ).run();

  // Update team verification status
  await env.TPI_DB.prepare(
    "UPDATE paranormal_teams SET verification_status = ?, last_verified_at = datetime('now') WHERE id = ?"
  ).bind(status, id).run();
  await writeAdminAuditLog(env, user, "team.verification_recorded", "team", id, { status, evidenceUrl: clean(data.evidenceUrl), confidence: clean(data.confidence) });

  return json({ ok: true }, 201);
}

async function handleSubmitClaim(path, request, env, user) {
  const id = path.split("/").slice(-2)[0];
  if (!id) return json({ error: "Team ID required." }, 400);

  const team = await env.TPI_DB.prepare("SELECT * FROM paranormal_teams WHERE id = ?").bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  // Check if already claimed
  if (team.claimed_by) return json({ error: "This team is already claimed." }, 400);

  // Check for existing pending claim
  const existingClaim = await env.TPI_DB.prepare(
    "SELECT 1 FROM team_claims WHERE team_id = ? AND claimant_id = ? AND status = 'pending'"
  ).bind(id, user.id).first();

  if (existingClaim) return json({ error: "You already have a pending claim for this team." }, 400);

  const data = await readJson(request);
  const claimantName = clean(data.claimantName || user.display_name);
  const claimantEmail = clean(data.claimantEmail || user.correspondence);
  const claimantRole = clean(data.claimantRole);

  if (!claimantName || !claimantEmail) {
    return json({ error: "Claimant name and email are required." }, 400);
  }

  const claimId = crypto.randomUUID();
  await env.TPI_DB.prepare(`
    INSERT INTO team_claims (id, team_id, claimant_id, claimant_name, claimant_email, claimant_role, evidence_url, evidence_description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    claimId, id, user.id, claimantName, claimantEmail, claimantRole,
    clean(data.evidenceUrl), clean(data.evidenceDescription)
  ).run();

  return json({ ok: true, id: claimId }, 201);
}

async function handleAdminListTeams(request, env, user) {
  const url = new URL(request.url);
  const status = clean(url.searchParams.get("status") || "pending");
  const paginated = url.searchParams.has("page") || url.searchParams.has("pageSize");
  const page = Math.max(1, Math.min(parseInt(url.searchParams.get("page") || "1", 10) || 1, 10000));
  const pageSize = Math.max(1, Math.min(parseInt(url.searchParams.get("pageSize") || "50", 10) || 50, 100));
  const limit = Math.max(1, Math.min(parseInt(url.searchParams.get("limit") || "100", 10) || 100, 500));
  const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10) || 0);
  const search = clean(url.searchParams.get("search") || "").slice(0, 120);

  const validStatuses = ["pending", "approved", "rejected"];
  if (!validStatuses.includes(status)) {
    return json({ error: `Status must be one of: ${validStatuses.join(", ")}` }, 400);
  }

  const filters = ["status = ?"];
  const binds = [status];
  if (search) {
    filters.push("(name LIKE ? OR acronym LIKE ? OR city LIKE ? OR state LIKE ? OR country LIKE ? OR submitter_name LIKE ?)");
    const pattern = `%${search}%`;
    binds.push(pattern, pattern, pattern, pattern, pattern, pattern);
  }
  const where = filters.join(" AND ");
  const requestedLimit = paginated ? pageSize : limit;
  const requestedOffset = paginated ? (page - 1) * pageSize : offset;
  const rows = await env.TPI_DB.prepare(
    `SELECT * FROM paranormal_teams WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).bind(...binds, requestedLimit, requestedOffset).all();

  if (!paginated) return json({ teams: (rows.results || []).map(teamRowToAdmin) });
  const count = await env.TPI_DB.prepare(`SELECT COUNT(*) AS total FROM paranormal_teams WHERE ${where}`).bind(...binds).first();
  const total = Number(count?.total || 0);
  return json({ teams: (rows.results || []).map(teamRowToAdmin), search, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
}

async function handleAdminListClaims(request, env, user) {
  const url = new URL(request.url);
  const status = clean(url.searchParams.get("status") || "pending");
  const allowedStatuses = ["pending", "approved", "rejected"];
  if (!allowedStatuses.includes(status)) {
    return json({ error: `Claim status must be one of: ${allowedStatuses.join(", ")}` }, 400);
  }

  const rows = await env.TPI_DB.prepare(`
    SELECT tc.*, pt.name AS team_name, pt.record_type, pt.verification_status,
           pt.claimed_by AS team_claimed_by
    FROM team_claims tc
    JOIN paranormal_teams pt ON pt.id = tc.team_id
    WHERE tc.status = ?
    ORDER BY tc.created_at DESC
    LIMIT 200
  `).bind(status).all();

  return json({ claims: rows.results || [] });
}

async function handleAdminReviewClaim(path, request, env, user) {
  const match = path.match(/^\/admin\/teams\/claims\/([^/]+)\/(approve|reject)$/);
  const claimId = match?.[1];
  const action = match?.[2];
  if (!claimId || !action) return json({ error: "Claim action is required." }, 400);

  const claim = await env.TPI_DB.prepare(`
    SELECT tc.*, pt.claimed_by AS team_claimed_by
    FROM team_claims tc
    JOIN paranormal_teams pt ON pt.id = tc.team_id
    WHERE tc.id = ?
  `).bind(claimId).first();
  if (!claim) return json({ error: "Claim request not found." }, 404);
  if (claim.status !== "pending") return json({ error: "This claim request has already been reviewed." }, 409);

  const data = await readJson(request);
  const reviewNotes = clean(data.reviewNotes);
  const now = new Date().toISOString();

  if (action === "reject") {
    await env.TPI_DB.prepare(
      "UPDATE team_claims SET status = 'rejected', reviewed_at = ?, reviewed_by = ?, review_notes = ?, updated_at = datetime('now') WHERE id = ? AND status = 'pending'"
    ).bind(now, user.username, reviewNotes, claimId).run();
    await writeAdminAuditLog(env, user, "team.claim_rejected", "team_claim", claimId, { teamId: claim.team_id, previousStatus: "pending", status: "rejected", reviewNotes: reviewNotes || undefined });
    return json({ ok: true, status: "rejected" });
  }

  if (claim.team_claimed_by) return json({ error: "This team is already claimed by another account." }, 409);

  const claimUpdate = env.TPI_DB.prepare(
    "UPDATE team_claims SET status = 'approved', reviewed_at = ?, reviewed_by = ?, review_notes = ?, updated_at = datetime('now') WHERE id = ? AND status = 'pending'"
  ).bind(now, user.username, reviewNotes, claimId);
  const teamUpdate = env.TPI_DB.prepare(
    "UPDATE paranormal_teams SET claimed_at = ?, claimed_by = ? WHERE id = ? AND claimed_by IS NULL"
  ).bind(now, claim.claimant_id, claim.team_id);
  const membership = env.TPI_DB.prepare(
    "INSERT OR IGNORE INTO team_members (id, team_id, contributor_id, role) VALUES (?, ?, ?, 'owner')"
  ).bind(crypto.randomUUID(), claim.team_id, claim.claimant_id);

  await env.TPI_DB.batch([claimUpdate, teamUpdate, membership]);
  await writeAdminAuditLog(env, user, "team.claim_approved", "team_claim", claimId, { teamId: claim.team_id, previousStatus: "pending", status: "approved", reviewNotes: reviewNotes || undefined });
  return json({ ok: true, status: "approved" });
}

async function handleAdminTeamHistory(path, env, user) {
  const id = clean(decodeURIComponent(path.match(/^\/admin\/teams\/([^/]+)\/history$/)?.[1] || ""));
  if (!id) return json({ error: "Team ID is required." }, 400);
  const team = await env.TPI_DB.prepare("SELECT id, name, status, verification_status AS verificationStatus, reviewed_at AS reviewedAt, reviewed_by AS reviewedBy FROM paranormal_teams WHERE id = ?").bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);
  const [verification, claims, audits] = await Promise.all([
    env.TPI_DB.prepare(`SELECT id, team_id AS teamId, status, evidence_url AS evidenceUrl, evidence_type AS evidenceType, evidence_description AS evidenceDescription, last_apparent_activity AS lastApparentActivity, confidence, verifier, notes, created_at AS createdAt FROM team_verification_events WHERE team_id = ? ORDER BY created_at DESC`).bind(id).all(),
    env.TPI_DB.prepare(`SELECT id, team_id AS teamId, claimant_id AS claimantId, claimant_name AS claimantName, claimant_email AS claimantEmail, claimant_role AS claimantRole, evidence_url AS evidenceUrl, evidence_description AS evidenceDescription, status, reviewed_at AS reviewedAt, reviewed_by AS reviewedBy, review_notes AS reviewNotes, created_at AS createdAt, updated_at AS updatedAt FROM team_claims WHERE team_id = ? ORDER BY created_at DESC`).bind(id).all(),
    env.TPI_DB.prepare(`SELECT id, actor_username AS actorUsername, actor_role AS actorRole, action, target_type AS targetType, target_id AS targetId, metadata_json AS metadata, created_at AS createdAt FROM admin_audit_logs WHERE (target_type = 'team' AND target_id = ?) OR (target_type = 'team_claim' AND target_id IN (SELECT id FROM team_claims WHERE team_id = ?)) ORDER BY created_at DESC LIMIT 100`).bind(id, id).all().catch(() => ({ results: [] }))
  ]);
  return json({ team, verificationEvents: verification.results || [], claims: claims.results || [], auditLogs: (audits.results || []).map(row => ({ ...row, metadata: safeJsonParse(row.metadata) || {} })) }, 200, { "Cache-Control": "no-store" });
}

async function handleAdminDeleteTeam(path, env, user) {
  const id = path.split("/").pop();
  if (!id) return json({ error: "Team ID required." }, 400);

  const team = await env.TPI_DB.prepare("SELECT * FROM paranormal_teams WHERE id = ?").bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  if (team.status === "approved" || team.claimed_by || team.record_type !== "REGISTERED_TEAM") {
    return json({ error: "Approved, claimed, and imported team records cannot be deleted from this queue." }, 409);
  }

  // Delete related records first
  await env.TPI_DB.prepare("DELETE FROM organization_links WHERE team_id = ?").bind(id).run();
  await env.TPI_DB.prepare("DELETE FROM team_verification_events WHERE team_id = ?").bind(id).run();
  await env.TPI_DB.prepare("DELETE FROM team_claims WHERE team_id = ?").bind(id).run();
  await env.TPI_DB.prepare("DELETE FROM team_members WHERE team_id = ?").bind(id).run();
  await env.TPI_DB.prepare("DELETE FROM team_imports WHERE team_id = ?").bind(id).run();
  await env.TPI_DB.prepare("DELETE FROM paranormal_teams WHERE id = ?").bind(id).run();

  return json({ ok: true });
}

async function handleAdminApproveTeam(path, env, user) {
  const id = path.split("/").slice(-2)[0];
  if (!id) return json({ error: "Team ID required." }, 400);

  const team = await env.TPI_DB.prepare("SELECT * FROM paranormal_teams WHERE id = ?").bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  if (team.record_type && team.record_type !== "REGISTERED_TEAM") {
    return json({ error: "Imported listings require an approved publication policy before publication." }, 409);
  }

  const previousStatus = team.status;
  await env.TPI_DB.prepare(
    "UPDATE paranormal_teams SET status = 'approved', reviewed_at = datetime('now'), reviewed_by = ? WHERE id = ?"
  ).bind(user.username, id).run();
  await writeAdminAuditLog(env, user, "team.approved", "team", id, { previousStatus, status: "approved", name: team.name });

  return json({ ok: true });
}

async function handleAdminRejectTeam(path, env, user) {
  const id = path.split("/").slice(-2)[0];
  if (!id) return json({ error: "Team ID required." }, 400);

  const team = await env.TPI_DB.prepare("SELECT * FROM paranormal_teams WHERE id = ?").bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  const previousStatus = team.status;
  await env.TPI_DB.prepare(
    "UPDATE paranormal_teams SET status = 'rejected', reviewed_at = datetime('now'), reviewed_by = ? WHERE id = ?"
  ).bind(user.username, id).run();
  await writeAdminAuditLog(env, user, "team.rejected", "team", id, { previousStatus, status: "rejected", name: team.name });

  return json({ ok: true });
}

async function handleAdminSetTeamStatus(path, request, env, user) {
  const id = path.split("/").slice(-2)[0];
  if (!id) return json({ error: "Team ID required." }, 400);

  const data = await readJson(request);
  const status = clean(data.status);
  const validStatuses = ["pending", "approved", "rejected"];

  if (!validStatuses.includes(status)) {
    return json({ error: `Status must be one of: ${validStatuses.join(", ")}` }, 400);
  }

  const team = await env.TPI_DB.prepare("SELECT * FROM paranormal_teams WHERE id = ?").bind(id).first();
  if (!team) return json({ error: "Team not found." }, 404);

  if (status === "approved" && team.record_type && team.record_type !== "REGISTERED_TEAM") {
    return json({ error: "Imported listings require an approved publication policy before publication." }, 409);
  }

  const previousStatus = team.status;
  await env.TPI_DB.prepare(
    "UPDATE paranormal_teams SET status = ?, reviewed_at = datetime('now'), reviewed_by = ? WHERE id = ?"
  ).bind(status, user.username, id).run();
  await writeAdminAuditLog(env, user, `team.${status}`, "team", id, { previousStatus, status, name: team.name });

  return json({ ok: true });
}

// ============================================================
// EVENTS API HANDLERS
// ============================================================

async function handleListEvents(request, env) {
  const url = new URL(request.url);
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "50"), 100);
  const offset = parseInt(url.searchParams.get("offset") || "0");
  const type = clean(url.searchParams.get("type") || "");
  const category = clean(url.searchParams.get("category") || "");

  // The public directory is an upcoming-events surface. Exclude legacy rows
  // with no usable timestamp and events that have already ended so stale
  // listings cannot displace current events in the first page of results.
  let query = "SELECT * FROM events WHERE status = 'approved' AND datetime(start_date) >= datetime('now')";
  const binds = [];

  if (type) {
    query += " AND type = ?";
    binds.push(type);
  }
  if (category) {
    query += " AND category = ?";
    binds.push(category);
  }

  query += " ORDER BY datetime(start_date) ASC, created_at DESC LIMIT ? OFFSET ?";
  binds.push(limit, offset);

  const { results } = await env.TPI_DB.prepare(query).bind(...binds).all();
  return json({ events: results || [] });
}

async function handleGetEvent(path, env) {
  const id = clean(decodeURIComponent(path.replace(/^\/events\//, "")));
  if (!id) return json({ error: "Event id is required." }, 400);
  const event = await env.TPI_DB.prepare("SELECT * FROM events WHERE id = ? AND status = 'approved'").bind(id).first();
  if (!event) return json({ error: "Event not found." }, 404);
  return json({ event });
}

async function handleCreateEvent(request, env, user) {
  const data = await readJson(request);
  const values = eventMutationValues({ ...data, status: "approved" });
  const validationError = validateEventMutation(values);
  if (validationError) return json({ error: validationError }, 400);

  const result = await env.TPI_DB.prepare(`
    INSERT INTO events (title, description, type, category, start_date, end_date,
      location_name, address, city, state, country, is_virtual, virtual_link, platform,
      organizer_name, organizer_url, image_url, max_attendees, price, source, status, featured)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)
  `).bind(
    values.title, values.description, values.type, values.category, values.startDate, values.endDate,
    values.locationName, values.address, values.city, values.state, values.country, values.isVirtual,
    values.virtualLink, values.platform, values.organizerName, values.organizerUrl, values.imageUrl,
    values.maxAttendees, values.price, "admin", values.featured
  ).run();

  await writeAdminAuditLog(env, user, "event.created", "event", String(result.meta?.last_row_id || ""), { title: values.title, status: "approved" });
  return json({ ok: true, id: result.meta?.last_row_id });
}

async function handleCommunityEventSubmit(request, env) {
  const data = await readJson(request);
  if (!data.title || !data.type || !data.email) {
    return json({ error: "Title, type, and email are required." }, 400);
  }

  const result = await env.TPI_DB.prepare(`
    INSERT INTO events (title, description, type, category, start_date, end_date,
      location_name, city, state, country, is_virtual, virtual_link, platform,
      organizer_name, organizer_email, image_url, source, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'community', 'pending')
  `).bind(
    clean(data.title),
    clean(data.description || ""),
    clean(data.type),
    clean(data.category || "paranormal"),
    clean(data.startDate || ""),
    clean(data.endDate || ""),
    clean(data.locationName || ""),
    clean(data.city || ""),
    clean(data.state || ""),
    clean(data.country || "United States"),
    data.isVirtual ? 1 : 0,
    clean(data.virtualLink || ""),
    clean(data.platform || ""),
    clean(data.organizer || ""),
    clean(data.email),
    clean(data.imageUrl || "")
  ).run();

  return json({ ok: true, id: result.meta?.last_row_id, message: "Event submitted for review." });
}

async function handleEventRsvp(path, request, env) {
  const eventId = clean(decodeURIComponent(path.replace(/^\/events\//, "").replace(/\/rsvp$/, "")));
  if (!eventId) return json({ error: "Event id is required." }, 400);

  const event = await env.TPI_DB.prepare("SELECT id FROM events WHERE id = ? AND status = 'approved'").bind(eventId).first();
  if (!event) return json({ error: "Event not found." }, 404);

  return json({ ok: true, message: "RSVP recorded." });
}

async function handleRefreshEvents(env) {
  // Shared scraper (same code path as the daily cron) — see lib/event-scraper.js
  const result = await scrapeAndUpdateEvents(env, { trigger: "manual" });
  return json({ ok: true, scraped: result.scraped, inserted: result.inserted });
}

async function handleListNews(request, env) {
  const url = new URL(request.url);
  const category = clean(url.searchParams.get("category")).toLowerCase();
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "30"), 60);
  const offset = Math.max(parseInt(url.searchParams.get("offset") || "0"), 0);

  let query = "SELECT id, title, excerpt, image_url AS imageUrl, source_url AS sourceUrl, source_name AS sourceName, category, published_at AS publishedAt FROM news_articles WHERE status = 'approved'";
  const binds = [];
  if (category && category !== "all") {
    query += " AND category = ?";
    binds.push(category);
  }
  query += " ORDER BY COALESCE(NULLIF(published_at, ''), scraped_at) DESC LIMIT ? OFFSET ?";
  binds.push(limit, offset);

  const { results } = await env.TPI_DB.prepare(query).bind(...binds).all();
  return json({ news: results || [] });
}

async function handleRefreshNews(env) {
  // Shared scraper (same code path as the cron) — see lib/news-scraper.js
  const result = await scrapeNews(env, { trigger: "manual" });
  return json({ ok: true, ...result });
}

async function handleListVideos(request, env) {
  const url = new URL(request.url);
  const category = clean(url.searchParams.get("category")).toLowerCase();
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "30"), 60);
  const offset = Math.max(parseInt(url.searchParams.get("offset") || "0"), 0);

  let query = "SELECT id, title, description, thumbnail_url AS thumbnailUrl, source_url AS sourceUrl, source_name AS sourceName, channel_name AS channelName, duration_seconds AS durationSeconds, category, published_at AS publishedAt FROM videos WHERE status = 'approved'";
  const binds = [];
  if (category && category !== "all") {
    query += " AND category = ?";
    binds.push(category);
  }
  query += " ORDER BY COALESCE(NULLIF(published_at, ''), scraped_at) DESC LIMIT ? OFFSET ?";
  binds.push(limit, offset);

  const { results } = await env.TPI_DB.prepare(query).bind(...binds).all();
  return json({ videos: results || [] });
}

async function handleRefreshVideos(env) {
  // Shared scraper (same code path as the cron) — see lib/video-scraper.js
  const result = await scrapeVideos(env, { trigger: "manual" });
  return json({ ok: true, ...result });
}

// Scrape run history + provider status for the admin monitoring dashboard
// (admin-advanced-settings.html > Discovery & Scrapers). Sanitized at write
// time by scraper-log.js, so error messages here are display-safe.
async function handleAdminScraperRuns(request, env, user) {
  const url = new URL(request.url);
  const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "20", 10)), 100);
  const scraperType = clean(url.searchParams.get("type"));
  const where = scraperType ? "WHERE scraper_type = ?" : "";
  const params = scraperType ? [scraperType, limit] : [limit];
  const { results: rawRuns } = await env.TPI_DB.prepare(`
    SELECT id, scraper_type AS scraperType, source, run_trigger AS trigger,
           started_at AS startedAt, completed_at AS completedAt, status,
           items_found AS found, items_inserted AS inserted, items_skipped AS skipped,
           error_count AS errorCount, error_message AS errorMessage, duration_ms AS durationMs,
           metadata_json AS metadataRaw
    FROM scraper_runs ${where}
    ORDER BY started_at DESC
    LIMIT ?
  `).bind(...params).all();
  // Parse the metadata blob (provider query counts, enabled flags) into a
  // plain object; contents are internal counters supplied by the scrapers,
  // never secrets.
  const runs = (rawRuns || []).map((row) => {
    let metadata = null;
    if (row.metadataRaw) {
      try { metadata = JSON.parse(row.metadataRaw); } catch (e) { metadata = null; }
    }
    const { metadataRaw, ...rest } = row;
    return { ...rest, metadata };
  });

  // Latest per-scraper last-run summary. Last completed run per type (and
  // per video provider) so the dashboard reflects reality, not an
  // in-progress run.
  const all = await env.TPI_DB.prepare(`
    SELECT scraper_type, source, status, started_at, completed_at,
           items_found, items_inserted, error_count, duration_ms
    FROM scraper_runs
    ORDER BY started_at DESC
    LIMIT 200
  `).all();
  const latest = {};
  for (const row of (all.results || [])) {
    const key = row.source ? `${row.scraper_type}/${row.source}` : row.scraper_type;
    if (!latest[key] && row.completed_at) latest[key] = row;
  }

  return json({
    runs,
    latest,
    providers: PROVIDER_STATUS,
  }, 200, { "Cache-Control": "no-store" });
}
