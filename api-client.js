(function () {
  const API_ROOT = "/api";

  async function request(path, options = {}) {
    const response = await fetch(`${API_ROOT}${path}`, {
      credentials: "same-origin",
      cache: options.cache || "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || "Request failed.");
      error.status = response.status;
      throw error;
    }
    return data;
  }

  async function upload(path, file) {
    const formData = new FormData();
    formData.append("file", file);
    const response = await fetch(`${API_ROOT}${path}`, {
      method: "POST",
      credentials: "same-origin",
      body: formData
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || "Upload failed.");
      error.status = response.status;
      throw error;
    }
    return data;
  }

  async function isAvailable() {
    try {
      await request("/auth/me");
      return true;
    } catch (error) {
      return false;
    }
  }

  window.TPIApi = {
    isAvailable,
    me: () => request("/auth/me"),
    login: (username, password) => request("/auth/login", { method: "POST", body: { username, password } }),
    logout: () => request("/auth/logout", { method: "POST" }),
    registerMember: payload => request("/members/register", { method: "POST", body: payload }),
    requestPasswordReset: payload => request("/auth/password-reset/request", { method: "POST", body: payload }),
    confirmPasswordReset: payload => request("/auth/password-reset/confirm", { method: "POST", body: payload }),
    requestEmailVerification: () => request("/auth/verify-email/request", { method: "POST", body: {} }),
    confirmEmailVerification: payload => request("/auth/verify-email/confirm", { method: "POST", body: payload }),
    ownerBootstrap: payload => request("/owner/bootstrap", { method: "POST", body: payload }),
    listInvites: () => request("/invites"),
    createInvite: payload => request("/invites", { method: "POST", body: payload }),
    listContributors: () => request("/admin/contributors"),
    updateContributorTitle: payload => request("/admin/contributors/title", { method: "POST", body: payload }),
    searchMembers: search => request(`/admin/members?search=${encodeURIComponent(search || "")}`),
    listMemberActivity: username => request(`/admin/members/${encodeURIComponent(username || "")}/activity`),
    updateMemberAccess: (username, payload) => request(`/admin/members/${encodeURIComponent(username || "")}/access`, { method: "POST", body: payload }),
    sendMemberNotification: (username, payload) => request(`/admin/members/${encodeURIComponent(username || "")}/notifications`, { method: "POST", body: payload }),
    blockMember: username => request(`/admin/members/${encodeURIComponent(username)}/block`, { method: "POST" }),
    unblockMember: username => request(`/admin/members/${encodeURIComponent(username)}/unblock`, { method: "POST" }),
    listNotifications: () => request("/notifications"),
    notificationUnreadCount: () => request("/notifications/unread-count"),
    markNotificationRead: id => request(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }),
    markAllNotificationsRead: () => request("/notifications/read-all", { method: "POST" }),
    getNotificationPreferences: () => request("/notifications/preferences"),
    saveNotificationPreferences: prefs => request("/notifications/preferences", { method: "POST", body: { prefs } }),
    memberCommunityPosts: username => request(`/admin/community/posts?username=${encodeURIComponent(username || "")}`),
    setCommunityPostStatus: (id, status) => request(`/admin/community/posts/${encodeURIComponent(id)}/status`, { method: "POST", body: { status } }),
    deleteCommunityPostAdmin: id => request(`/admin/community/posts/${encodeURIComponent(id)}/status`, { method: "POST", body: { status: "deleted" } }),
    listModerationComments: status => request(`/admin/comments?status=${encodeURIComponent(status || "pending")}`),
    approveComment: id => request(`/admin/comments/${encodeURIComponent(id)}/approve`, { method: "POST" }),
    deleteComment: id => request(`/admin/comments/${encodeURIComponent(id)}`, { method: "DELETE" }),
    getAdminSettings: () => request("/admin/settings"),
    adminListScraperRuns: (limit = 20) => request(`/admin/scraper-runs?limit=${encodeURIComponent(limit)}`),
    refreshScraper: type => request(`/${encodeURIComponent(type)}/refresh`),
    updateAdminSettings: payload => request("/admin/settings", { method: "POST", body: payload }),
    checkInvite: code => request("/invites/check", { method: "POST", body: { code } }),
    registerContributor: payload => request("/contributors/register", { method: "POST", body: payload }),
    updateProfile: payload => request("/contributors/me/profile", { method: "POST", body: payload }),
    updateUsername: payload => request("/contributors/me/username", { method: "POST", body: payload }),
    changePassword: payload => request("/contributors/me/password", { method: "POST", body: payload }),
    uploadProfilePhoto: file => upload("/uploads/profile-photo", file),
    uploadProfileBanner: file => upload("/uploads/profile-banner", file),
    uploadCommunityMedia: file => upload("/uploads/community-media", file),
    uploadMessengerMedia: file => upload("/uploads/messenger-media", file),
    uploadArticleMedia: file => upload("/uploads/article-media", file),
    contributorArticles: () => request("/contributors/me/articles"),
    adminArticles: (options = {}) => {
      const params = new URLSearchParams({
        status: options.status || "all",
        includeContent: options.includeContent ? "1" : "0",
        page: String(options.page || 1),
        pageSize: String(options.pageSize || 100)
      });
      return request(`/admin/articles?${params.toString()}`);
    },
    publicProfile: username => request(`/contributors/profile?username=${encodeURIComponent(username)}`),
    memberProfile: username => request(`/members/profile?username=${encodeURIComponent(username || "")}`),
    discoverMembers: () => request("/members/discover"),
    recentlyViewedMembers: () => request("/members/recently-viewed"),
    followMember: targetId => request("/friends/follow", { method: "POST", body: { targetId } }),
    unfollowMember: targetId => request("/friends/unfollow", { method: "POST", body: { targetId } }),
    sendFriendRequest: targetId => request("/friends/request", { method: "POST", body: { targetId } }),
    acceptFriendRequest: targetId => request("/friends/request/accept", { method: "POST", body: { targetId } }),
    declineFriendRequest: targetId => request("/friends/request/decline", { method: "POST", body: { targetId } }),
    cancelFriendRequest: targetId => request("/friends/request/cancel", { method: "POST", body: { targetId } }),
    listArticles: destination => request(`/articles${destination ? `?destination=${encodeURIComponent(destination)}` : ""}`),
    createArticle: payload => request("/articles", { method: "POST", body: payload }),
    deleteArticle: id => request(`/articles/${encodeURIComponent(id)}`, { method: "DELETE" }),
    deleteAdminArticle: id => request(`/admin/articles/${encodeURIComponent(id)}`, { method: "DELETE" }),
    articleReactions: pageId => request(`/articles/reactions?pageId=${encodeURIComponent(pageId)}`),
    setArticleReaction: (pageId, reaction) => request("/articles/reactions", { method: "POST", body: { pageId, reaction } }),
    communityFeed: (limit, offset, scope, postId) => request(`/feed?limit=${encodeURIComponent(limit || 20)}&offset=${encodeURIComponent(offset || 0)}${scope ? `&scope=${encodeURIComponent(scope)}` : ""}${postId ? `&postId=${encodeURIComponent(postId)}` : ""}`),
    userFeed: (username, limit, offset, scope, postId) => request(`/feed/user?username=${encodeURIComponent(username || "")}&limit=${encodeURIComponent(limit || 20)}&offset=${encodeURIComponent(offset || 0)}${scope ? `&scope=${encodeURIComponent(scope)}` : ""}${postId ? `&postId=${encodeURIComponent(postId)}` : ""}`),
    myPulse: () => request("/me/pulse"),
    communityCategories: () => request("/community/categories"),
    communityPosts: (limit, offset) => request(`/community/posts?limit=${encodeURIComponent(limit || 20)}&offset=${encodeURIComponent(offset || 0)}`),
    communityPostComments: postId => request(`/community/posts/${encodeURIComponent(postId)}/comments`),
    createCommunityPost: payload => request("/community/posts", { method: "POST", body: payload }),
    updateCommunityPost: (id, payload) => request(`/community/posts/${encodeURIComponent(id)}`, { method: "PUT", body: payload }),
    deleteOwnCommunityPost: id => request(`/community/posts/${encodeURIComponent(id)}`, { method: "DELETE" }),
    createCommunityComment: (postId, payload) => request(`/community/posts/${encodeURIComponent(postId)}/comments`, { method: "POST", body: payload }),
    updateCommunityComment: (id, payload) => request(`/community/comments/${encodeURIComponent(id)}`, { method: "PUT", body: payload }),
    deleteCommunityComment: id => request(`/community/comments/${encodeURIComponent(id)}`, { method: "DELETE" }),
    setCommunityReaction: (targetType, targetId, reaction) => request(`/community/${targetType === "comment" ? "comments" : "posts"}/${encodeURIComponent(targetId)}/reactions`, { method: "POST", body: { reaction } }),
    linkPreview: url => request(`/link-preview?url=${encodeURIComponent(url)}`),
    listComments: pageId => request(`/comments?pageId=${encodeURIComponent(pageId)}`),
    createComment: payload => request("/comments", { method: "POST", body: payload }),
    listTpiVideos: (params) => {
      const qs = params ? "?" + new URLSearchParams(params).toString() : "";
      return request(`/tpi-videos${qs}`);
    },
    getTpiVideo: slug => request(`/tpi-videos/${encodeURIComponent(slug)}`),
    createTpiVideo: payload => request("/tpi-videos", { method: "POST", body: payload }),
    updateTpiVideo: (slug, payload) => request(`/tpi-videos/${encodeURIComponent(slug)}`, { method: "PUT", body: payload }),
    deleteTpiVideo: slug => request(`/tpi-videos/${encodeURIComponent(slug)}`, { method: "DELETE" }),
    getVideoReactions: videoId => request(`/video-reactions?videoId=${encodeURIComponent(videoId)}`),
    setVideoReaction: (videoId, reaction) => request("/video-reactions", { method: "POST", body: { videoId, reaction } }),
    getVideoSaves: () => request("/video-saves"),
    toggleVideoSave: videoId => request("/video-saves", { method: "POST", body: { videoId } }),
    createVideoReport: payload => request("/video-reports", { method: "POST", body: payload })
  };
})();
