(async function () {
  // ===== Site theme — follow the member's saved choice on public pages =====
  // member-shell.js sets html[data-theme] on member pages; public pages only
  // get style.css, so without this they were pinned to the Cryptid default.
  try {
    const savedTheme = localStorage.getItem("tpiSiteTheme");
    const validThemes = ["cryptid", "seance", "cosmic", "asylum", "fieldops", "gothicnight"];
    document.documentElement.setAttribute("data-theme", validThemes.includes(savedTheme) ? savedTheme : "cryptid");
  } catch (error) {
    // localStorage unavailable — default theme stands.
  }

  function isEditableTarget(target) {
    if (!target || target === document) return false;
    const editable = target.closest?.("input, textarea, select, [contenteditable='true']");
    return Boolean(editable);
  }

  function isLockedSiteChrome(target) {
    return Boolean(target?.closest?.(".command-header, .command-nav, footer"));
  }

  function isDiscussionPortalTarget(target) {
    return Boolean(target?.closest?.(".discussion-portal"));
  }

  function installContentProtection() {
    const blockedEvents = ["contextmenu", "copy", "cut", "dragstart"];
    let devUnlockClicks = 0;
    let devUnlockTimer;

    function isDevCopyMode() {
      return localStorage.getItem("tpiDevCopyMode") === "enabled";
    }

    function getCachedMember() {
      const username = localStorage.getItem("tpiEditorSession");
      if (!username) return null;
      try {
        const users = JSON.parse(localStorage.getItem("tpiEditorContributors") || "[]");
        return users.find(user => user.username === username && user.active !== false) || null;
      } catch (error) {
        return null;
      }
    }

    function isLeadershipCopyAllowed() {
      const user = getCachedMember();
      const role = String(user?.role || "").toLowerCase();
      const title = String(user?.title || "").toLowerCase().replace(/\s+/g, " ").trim();
      return role === "owner" ||
        role === "admin" ||
        ["founder / director", "founder/director", "founder director", "assistant director"].includes(title);
    }

    function isCopyAllowed(target) {
      return isDevCopyMode() ||
        isLeadershipCopyAllowed() ||
        isDiscussionPortalTarget(target) ||
        document.body?.dataset.editorCopyAllowed === "true";
    }

    function setDevCopyMode(enabled) {
      localStorage.setItem("tpiDevCopyMode", enabled ? "enabled" : "disabled");
      document.documentElement.classList.toggle("dev-copy-mode", enabled);
      showDevCopyToast(enabled);
    }

    function showDevCopyToast(enabled) {
      const existing = document.querySelector(".dev-copy-toast");
      if (existing) existing.remove();

      const toast = document.createElement("div");
      toast.className = "dev-copy-toast";
      toast.textContent = enabled ? "Dev copy mode enabled" : "Dev copy mode disabled";
      document.body.appendChild(toast);

      window.setTimeout(() => {
        toast.classList.add("dev-copy-toast-hide");
        window.setTimeout(() => toast.remove(), 350);
      }, 1800);
    }

    function installDevCopyUnlock() {
      document.documentElement.classList.toggle("dev-copy-mode", isDevCopyMode());

      document.addEventListener("click", event => {
        const x = event.clientX;
        const y = event.clientY;
        const inUnlockZone = x > window.innerWidth - 96 && y > window.innerHeight - 96;

        if (!inUnlockZone) {
          devUnlockClicks = 0;
          return;
        }

        devUnlockClicks += 1;
        window.clearTimeout(devUnlockTimer);
        devUnlockTimer = window.setTimeout(() => {
          devUnlockClicks = 0;
        }, 2500);

        if (devUnlockClicks >= 10) {
          devUnlockClicks = 0;
          setDevCopyMode(!isDevCopyMode());
        }
      });
    }

    blockedEvents.forEach(eventName => {
      document.addEventListener(eventName, event => {
        if (isLockedSiteChrome(event.target) && !isEditableTarget(event.target)) {
          event.preventDefault();
          return;
        }
        if (isCopyAllowed(event.target)) return;
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
      });
    });

    document.addEventListener("selectstart", event => {
      if (isLockedSiteChrome(event.target) && !isEditableTarget(event.target)) {
        event.preventDefault();
        return;
      }
      if (isCopyAllowed(event.target)) return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
    });

    document.addEventListener("keydown", event => {
      if (isLockedSiteChrome(event.target) && !isEditableTarget(event.target)) {
        const key = event.key.toLowerCase();
        const modifier = event.metaKey || event.ctrlKey;
        if (modifier && ["a", "c", "x", "s", "u", "p"].includes(key)) {
          event.preventDefault();
        }
        return;
      }
      if (isCopyAllowed(event.target)) return;
      if (isEditableTarget(event.target)) return;

      const key = event.key.toLowerCase();
      const modifier = event.metaKey || event.ctrlKey;
      const blockedShortcut = modifier && ["a", "c", "x", "s", "u", "p"].includes(key);
      const blockedDevTools =
        event.key === "F12" ||
        (modifier && event.shiftKey && ["i", "j", "c"].includes(key));

      if (blockedShortcut || blockedDevTools) {
        event.preventDefault();
      }
    });

    document.querySelectorAll("img").forEach(img => {
      img.setAttribute("draggable", "false");
    });

    installDevCopyUnlock();
  }

  async function inject(selector, url) {
    const host = document.querySelector(selector);
    if (!host) return;

    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      console.error(`Failed to load ${url}:`, res.status);
      return;
    }

    host.innerHTML = await res.text();
  }

  async function ensureRequestedMemberShell() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("member") !== "1") return;

    if (!document.querySelector("link[data-tpi-member-shell-css]")) {
      const stylesheet = document.createElement("link");
      stylesheet.rel = "stylesheet";
      stylesheet.href = "/member-shell.css?v=65";
      stylesheet.dataset.tpiMemberShellCss = "1";
      document.head.appendChild(stylesheet);
    }

    const existingScript = Array.from(document.scripts).find((script) => script.src.includes("/member-shell.js"));
    if (existingScript) return;

    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/member-shell.js?v=67";
      script.dataset.tpiMemberShellAuto = "1";
      script.onload = resolve;
      script.onerror = reject;
      document.body.appendChild(script);
    }).catch((error) => {
      console.error("Failed to load the shared member shell:", error);
    });
  }

  function preserveMemberLinksForShell() {
    if (!window.preserveMemberMode || !document.body.classList.contains("member-mode")) return;
    document.querySelectorAll("a[href]").forEach((link) => {
      const href = link.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      try {
        const target = new URL(href, window.location.href);
        if (target.origin !== window.location.origin) return;
        link.setAttribute("href", window.preserveMemberMode(href));
      } catch (error) {
        // Leave malformed or non-navigational links untouched.
      }
    });
  }

  window.addEventListener("tpi:member-shell-ready", preserveMemberLinksForShell);

  // Shared fragments live at the application root. Root-relative URLs keep
  // clean nested routes such as /published-article/ from requesting
  // /published-article/header.html and /published-article/footer.txt.
  await inject("#site-header", "/header.html");
  // Cloudflare's clean-URL handling can rewrite standalone footer.html
  // requests before the Worker sees them. Guarded deployments stage the same
  // source-of-truth markup under footer.txt for a stable include URL.
  await inject("#site-footer", "/footer.txt");
  installContentProtection();
  installMemberGreeting();
  installHeaderSearch();
  window.__tpiIncludesReady = true;
  window.dispatchEvent(new Event("tpi:includes-ready"));

  // Per-page title/subtitle (optional)
  const titleMeta = document.querySelector('meta[name="pp:title"]');
  const subtitleMeta = document.querySelector('meta[name="pp:subtitle"]');

  if (titleMeta) {
    const t = document.getElementById("page-title");
    if (t) t.textContent = titleMeta.content;
  }

  if (subtitleMeta) {
    const s = document.getElementById("page-subtitle");
    if (s) s.textContent = subtitleMeta.content;
  }

  async function installMemberGreeting() {
    const header = document.querySelector(".command-header");
    if (!header || document.querySelector(".member-greeting")) return;

    const user = await getSignedInUser();
    if (!user) return;

    const firstName = String(user.displayName || user.username || "Member").trim().split(/\s+/)[0] || "Member";
    const profileUrl = "/member-home";
    document.body.classList.add("member-authenticated");
    updateAuthenticatedNavigation();
    const badge = document.createElement("div");
    badge.className = "member-greeting";
    badge.innerHTML = `
      <a class="member-dashboard-link" href="${escapeGreeting(profileUrl)}">
        <span>Hello, ${escapeGreeting(firstName)}</span>
        <strong>Home</strong>
      </a>
      <button type="button" data-header-logout>Sign Out</button>
    `;
    header.appendChild(badge);

    badge.querySelector("[data-header-logout]").addEventListener("click", async () => {
      localStorage.removeItem("tpiEditorSession");
      try {
        await fetch("/api/auth/logout", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" }
        });
      } catch (error) {
        // Local previews do not always have the Cloudflare API.
      }
      window.location.href = "member-login.html";
    });
  }

  function updateAuthenticatedNavigation() {
    document.querySelectorAll("a").forEach(link => {
      const destination = new URL(link.href, window.location.href).pathname.replace(/\/+$/, "");
      const label = link.textContent.trim().replace(/\s+/g, " ").toLowerCase();
      const isLoginDestination = destination.endsWith("/member-login") || destination.endsWith("/member-login.html");
      const isLoginLabel = ["sign in", "member login", "contributor login"].includes(label);
      if (!isLoginDestination || !isLoginLabel) return;
      link.href = "/member-home";
      link.textContent = "Member Dashboard";
    });
  }

  async function getSignedInUser() {
    try {
      const response = await fetch("/api/auth/me", { credentials: "same-origin" });
      if (response.ok) {
        const data = await response.json();
        // A successful API response is authoritative. Do not let stale local
        // preview state impersonate a hosted session after logout/expiry.
        return data.user || null;
      }
    } catch (error) {
      // Local preview state is only valid on an explicitly local origin.
    }

    if (!isLocalPreviewOrigin()) return null;

    const username = localStorage.getItem("tpiEditorSession");
    if (!username) return null;
    try {
      const users = JSON.parse(localStorage.getItem("tpiEditorContributors") || "[]");
      return users.find(user => user.username === username && user.active !== false && !user.developerOwner) || null;
    } catch (error) {
      return null;
    }
  }

  function isLocalPreviewOrigin() {
    return window.location.protocol === "file:" ||
      ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  }

  function isInternalAssistantSurface() {
    const path = window.location.pathname.replace(/\/+$/, "") || "/";
    return path === "/admin-center-preview" ||
      path.startsWith("/admin-center-preview/") ||
      path === "/admin-panel" ||
      path === "/admin-panel.html" ||
      path === "/admin-advanced-settings" ||
      path === "/admin-advanced-settings.html" ||
      path === "/admin-events" ||
      path === "/admin-events.html" ||
      path === "/moderation" ||
      path === "/moderation.html" ||
      path === "/contributor-invite" ||
      path === "/contributor-invite.html" ||
      path.startsWith("/internal-help-center");
  }

  function ensureAssistantStylesheet(fileName, version, marker) {
    if (document.querySelector(`link[data-${marker}]`) || Array.from(document.querySelectorAll("link[rel='stylesheet']")).some(link => link.href.includes(`/${fileName}`))) return;
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = `/${fileName}?v=${version}`;
    stylesheet.setAttribute(`data-${marker}`, "1");
    document.head.appendChild(stylesheet);
  }

  function loadAssistantScript(fileName, version, marker, globalName) {
    if (globalName && window[globalName]) return Promise.resolve();
    let script = document.querySelector(`script[data-${marker}]`) || Array.from(document.scripts).find(item => item.src.includes(`/${fileName}`));
    if (!script) {
      script = document.createElement("script");
      script.src = `/${fileName}?v=${version}`;
      script.async = false;
      script.setAttribute(`data-${marker}`, "1");
      document.head.appendChild(script);
    }
    return new Promise(resolve => {
      const finish = () => resolve();
      script.addEventListener("load", finish, { once: true });
      script.addEventListener("error", finish, { once: true });
      if (globalName && window[globalName]) finish();
    });
  }

  async function initGlobalAssistants() {
    // Member mode already owns these public assistants through member-shell.js.
    // Avoid a second loader racing its script/data promises.
    if (document.body.classList.contains("member-mode")) return;
    const internal = isInternalAssistantSurface();
    if (internal) document.body.dataset.tpiAssistantAudience = "internal";

    ensureAssistantStylesheet("nova-help-center.css", 3, "tpi-global-nova-css");
    await loadAssistantScript("help-center-data.js", 4, "tpi-help-center-data", "TPI_HELP_CENTER");

    if (internal) {
      await loadAssistantScript("internal-help-center-data.js", 4, "tpi-internal-help-center-data", "TPI_INTERNAL_HELP_CENTER");
      await loadAssistantScript("nova-help-center.js", 3, "tpi-nova-assistant", "TPINovaHelpCenter");
      if (window.TPINovaHelpCenter) window.TPINovaHelpCenter.mount();
      return;
    }

    ensureAssistantStylesheet("mystic-help-center.css", 2, "tpi-global-mystic-css");
    await loadAssistantScript("mystic-public-knowledge.js", 2, "tpi-mystic-public-knowledge", "TPI_MYSTIC_PUBLIC_KNOWLEDGE");
    await loadAssistantScript("mystic-help-center.js", 6, "tpi-mystic-assistant", "TPIMysticHelpCenter");
    await loadAssistantScript("nova-help-center.js", 3, "tpi-nova-assistant", "TPINovaHelpCenter");
    if (window.TPIMysticHelpCenter) window.TPIMysticHelpCenter.mount();
    if (window.TPINovaHelpCenter) window.TPINovaHelpCenter.mount();
  }

  function escapeGreeting(value) {
    return String(value || "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    }[char]));
  }

  function installHeaderSearch() {
    // In member mode, search is available through the sidebar
    if (document.body.classList.contains("member-mode")) return;
    const form = document.querySelector("[data-site-search-form]");
    const input = document.querySelector("[data-site-search-input]");
    if (!form || !input) return;

    form.addEventListener("submit", event => {
      event.preventDefault();
      const query = input.value.trim();
      window.location.href = query ? `search.html?q=${encodeURIComponent(query)}` : "search.html";
    });
  }

  function installComments() {
    if (document.body.classList.contains("paper-editor-page") || document.querySelector(".tpi-comments")) return;
    const footerHost = document.getElementById("site-footer");
    if (!footerHost) return;

    const currentPage = window.location.pathname.split("/").pop() || "index.html";
    const normalizedPath = window.location.pathname.replace(/\/+$/, "");
    const isPublishedArticleRoute =
      currentPage === "published-article.html" ||
      currentPage === "published-article" ||
      normalizedPath.endsWith("/published-article");
    const articleId = new URLSearchParams(window.location.search).get("id");
    const pageId = isPublishedArticleRoute && articleId ? `published-article:${articleId}` : currentPage;
    if (!shouldShowComments(currentPage, isPublishedArticleRoute)) return;

    let cloudflareComments = [];
    let commentsLoaded = false;
    let signedInUser = null;

    async function apiRequest(path, options = {}) {
      const response = await fetch(`/api${path}`, {
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        ...options,
        body: options.body ? JSON.stringify(options.body) : undefined
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(data.error || "Cloudflare API request failed.");
        error.status = response.status;
        throw error;
      }
      return data;
    }

    function shouldShowComments(currentPage, isPublishedArticleRoute) {
      if (isPublishedArticleRoute) return true;

      const articlePrefixes = [
        "education-research-",
        "investigation-development-",
        "ghostology-101-lesson-",
        "evp-itc-lesson-"
      ];

      const hubPages = new Set([
        "investigation-development-series.html",
        "ghostology-101.html",
        "evp-itc-lessons.html",
        "field-articles.html",
        "method-exercises.html",
        "repository-pathways.html",
        "education-center.html"
      ]);

      const pageSlug = currentPage.replace(/\.html$/, "");

      if (hubPages.has(currentPage) || hubPages.has(`${pageSlug}.html`)) return false;
      if (pageSlug.startsWith("education-area-")) return false;
      if (
        pageSlug.startsWith("anabela-cardoso-") &&
        pageSlug !== "anabela-cardoso-profile" &&
        pageSlug !== "anabela-cardoso-papers"
      ) return true;

      return articlePrefixes.some(prefix => currentPage.startsWith(prefix));
    }

    function getComments() {
      return Array.isArray(cloudflareComments) ? cloudflareComments : [];
    }

    async function loadCloudflareComments() {
      try {
        const data = await apiRequest(`/comments?pageId=${encodeURIComponent(pageId)}`);
        cloudflareComments = data.comments || [];
        commentsLoaded = true;
      } catch (error) {
        cloudflareComments = [];
        commentsLoaded = false;
      }
      renderComments();
    }

    async function loadMemberSession() {
      try {
        const data = await apiRequest("/auth/me");
        signedInUser = data.user || null;
      } catch (error) {
        signedInUser = null;
      }
      renderCommentComposer();
      renderComments();
    }

    function escapeComment(value) {
      return String(value || "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
      }[char]));
    }

    function installPaperEngagement() {
      if (document.querySelector(".paper-engagement")) return;
      const reactionLabels = [
        { id: "like", emoji: "👍", label: "Like" },
        { id: "love", emoji: "❤️", label: "Love" }
      ];
      const engagement = document.createElement("section");
      engagement.className = "paper-engagement";
      engagement.innerHTML = `
        <div class="paper-engagement-inner">
          <div>
            <p class="portal-kicker">Reader Response</p>
            <h2>Engage With This Paper</h2>
            <p class="paper-engagement-note">Like or love this work, then join the discussion below.</p>
          </div>
          <div class="paper-engagement-actions">
            ${reactionLabels.map(item => `
              <button class="paper-reaction-button" type="button" data-reaction="${item.id}">
                <span>${item.emoji}</span>
                <strong>${item.label}</strong>
                <em>0</em>
              </button>
            `).join("")}
          </div>
          <p class="paper-engagement-status" aria-live="polite"></p>
        </div>
      `;

      const status = engagement.querySelector(".paper-engagement-status");
      const buttons = [...engagement.querySelectorAll(".paper-reaction-button")];
      let signedIn = false;
      let currentReaction = null;

      async function engagementRequest(path, options = {}) {
        const response = await fetch(`/api${path}`, {
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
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

      function renderReactions(counts = {}, userReaction = null) {
        currentReaction = userReaction;
        buttons.forEach(button => {
          const reaction = button.dataset.reaction;
          button.classList.toggle("is-selected", reaction === currentReaction);
          button.querySelector("em").textContent = String(Number(counts[reaction] || 0));
          button.disabled = !signedIn;
          button.title = signedIn ? `${button.textContent.trim()} this paper` : "Sign in as a member to react.";
        });
      }

      function getAuthorProfile() {
        const username = document.body.dataset.articleAuthorUsername || "";
        const authorName = document.body.dataset.articleAuthorName || "";
        const pageSlug = currentPage.replace(/\.html$/, "");
        if (username) {
          return {
            href: `contributor-profile.html?username=${encodeURIComponent(username)}`,
            label: authorName ? `View ${authorName} Profile` : "View Author Profile"
          };
        }
        if (pageSlug.startsWith("anabela-cardoso-")) {
          return { href: "anabela-cardoso-profile.html", label: "View Anabela Cardoso Profile" };
        }
        if (
          pageSlug.startsWith("education-research-") ||
          pageSlug.startsWith("investigation-development-") ||
          pageSlug.startsWith("ghostology-101-lesson-") ||
          pageSlug.startsWith("evp-itc-lesson-")
        ) {
          return { href: "contributor-profile.html?username=Todd_Wayne", label: "View Todd Wayne Profile" };
        }
        return null;
      }

      function renderAuthorProfile() {
        const profile = getAuthorProfile();
        const article = document.querySelector("#published-article-root .lesson-reading-block") ||
          [...document.querySelectorAll("main .lesson-reading-block")].pop();
        if (!profile || !article) return;

        let footer = article.querySelector(".paper-author-footer");
        if (!footer) {
          footer = document.createElement("div");
          footer.className = "paper-author-footer";
          article.appendChild(footer);
        }
        footer.innerHTML = `
          <span>Continue exploring this author's work.</span>
          <a href="${profile.href}">${profile.label}</a>
        `;
        const navigation = article.querySelector(".article-navigation");
        if (navigation) article.appendChild(navigation);
      }

      async function loadEngagement() {
        renderAuthorProfile();
        try {
          const session = await engagementRequest("/auth/me");
          signedIn = Boolean(session.user);
        } catch (error) {
          signedIn = false;
        }
        try {
          const data = await engagementRequest(`/articles/reactions?pageId=${encodeURIComponent(pageId)}`);
          if (typeof data.signedIn === "boolean") signedIn = data.signedIn;
          renderReactions(data.reactionCounts || {}, data.userReaction || null);
          status.textContent = data.migrationRequired ? "Paper reactions will activate after the article reactions migration is applied." : "";
        } catch (error) {
          renderReactions({}, null);
          status.textContent = "Paper reactions will activate after the article reactions migration is applied.";
        }
      }

      buttons.forEach(button => {
        button.addEventListener("click", async () => {
          if (!signedIn) {
            status.textContent = "Sign in as a member to react to papers.";
            return;
          }
          try {
            const data = await engagementRequest("/articles/reactions", {
              method: "POST",
              body: { pageId, reaction: button.dataset.reaction }
            });
            signedIn = true;
            renderReactions(data.reactionCounts || {}, data.userReaction || null);
            status.textContent = data.userReaction ? "Response saved." : "Response removed.";
          } catch (error) {
            status.textContent = error.status === 401 ? "Sign in as a member to react to papers." : error.message;
          }
        });
      });

      window.addEventListener("tpi:article-ready", event => {
        const article = event.detail?.article || {};
        document.body.dataset.articleAuthorUsername = article.authorUsername || "";
        document.body.dataset.articleAuthorName = article.author || article.authorDisplayName || "";
        renderAuthorProfile();
      });

      footerHost.before(engagement);
      loadEngagement();
    }

    function makeCommentId() {
      if (window.crypto?.randomUUID) return window.crypto.randomUUID();
      return `comment-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }

    function formatCommentDate(value) {
      const date = value ? new Date(value) : null;
      if (!date || Number.isNaN(date.getTime())) return "";
      return date.toLocaleString([], {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
      });
    }

    function renderCommentAuthor(name, authorTitle, fallback, authorUsername) {
      const suppliedName = String(name || "").trim();
      const safeName = suppliedName && !/^anonymous contributor$/i.test(suppliedName) ? suppliedName : fallback;
      const displayName = escapeComment(safeName);
      const nameHtml = authorUsername
        ? `<a href="contributor-profile.html?username=${encodeURIComponent(authorUsername)}">${displayName}</a>`
        : displayName;
      return `
        <div>
          <h3>${nameHtml}</h3>
          ${authorTitle ? `<strong class="tpi-comment-title">${escapeComment(authorTitle)}</strong>` : ""}
        </div>
      `;
    }

    const section = document.createElement("section");
    section.className = "tpi-comments";
    section.innerHTML = `
      <div class="tpi-comments-inner">
        <h2>Comments</h2>
        <p class="tpi-comment-auth-state" role="status" aria-live="polite"></p>
        <form class="tpi-comment-form" hidden>
          <label>
            <span>Comment</span>
            <textarea name="comment" rows="4" required></textarea>
          </label>
          <button type="submit">Post Comment</button>
        </form>
        <div class="tpi-comment-list" aria-live="polite"></div>
      </div>
    `;

    function renderCommentComposer() {
      const authState = section.querySelector(".tpi-comment-auth-state");
      const form = section.querySelector(".tpi-comment-form");
      if (!signedInUser) {
        authState.innerHTML = `Sign in as a TPI member to comment. <a href="member-login.html?next=${encodeURIComponent(window.location.pathname + window.location.search)}">Sign in to comment</a>`;
        form.hidden = true;
        return;
      }
      const name = escapeComment(signedInUser.displayName || signedInUser.username || "TPI member");
      const title = signedInUser.title ? ` - ${escapeComment(signedInUser.title)}` : "";
      authState.textContent = `Posting publicly as ${name}${title}.`;
      form.hidden = false;
    }

    function renderComments() {
      const list = section.querySelector(".tpi-comment-list");
      const comments = getComments();
      list.innerHTML = comments.length ? comments.map(comment => `
        <article class="tpi-comment">
          <div class="tpi-comment-meta">
            ${renderCommentAuthor(comment.name, comment.authorTitle, "TPI Member", comment.authorUsername)}
            <time>${escapeComment(formatCommentDate(comment.createdAt))}</time>
          </div>
          <p>${escapeComment(comment.text)}</p>
          ${Array.isArray(comment.replies) && comment.replies.length ? `
            <div class="tpi-replies">
              ${comment.replies.map(reply => `
                <article class="tpi-reply">
                  <div class="tpi-comment-meta">
                    ${renderCommentAuthor(reply.name, reply.authorTitle, "TPI Reply", reply.authorUsername)}
                    <time>${escapeComment(formatCommentDate(reply.createdAt))}</time>
                  </div>
                  <p>${escapeComment(reply.text)}</p>
                </article>
              `).join("")}
            </div>
          ` : ""}
          ${signedInUser ? `<form class="tpi-reply-form" data-comment-id="${escapeComment(comment.id || "")}">
            <label>
              <span>Reply</span>
              <textarea name="reply" rows="3" required></textarea>
            </label>
            <button type="submit">Reply</button>
          </form>` : ""}
        </article>
      `).join("") : `<p class="tpi-comment-empty">No comments yet.</p>`;
    }

    section.addEventListener("submit", async event => {
      event.preventDefault();
      if (!signedInUser) return;
      const replyForm = event.target.closest(".tpi-reply-form");
      if (replyForm) {
        const data = new FormData(replyForm);
        const text = String(data.get("reply") || "").trim();
        if (!text) return;

        const comments = getComments();
        const comment = comments.find(item => item.id === replyForm.dataset.commentId);
        if (!comment) return;
        if (!commentsLoaded) return;
        try {
          await apiRequest("/comments", {
            method: "POST",
            body: { pageId, parentId: comment.id, text }
          });
          replyForm.reset();
          await loadCloudflareComments();
        } catch (error) {
          window.alert(error.message || "Your reply could not be posted.");
        }
        return;
      }

      const commentForm = event.target.closest(".tpi-comment-form");
      if (!commentForm) return;
      const data = new FormData(commentForm);
      const text = String(data.get("comment") || "").trim();
      if (!text) return;
      if (!commentsLoaded) return;
      try {
        await apiRequest("/comments", {
          method: "POST",
          body: { pageId, text }
        });
        commentForm.reset();
        await loadCloudflareComments();
      } catch (error) {
        window.alert(error.message || "Your comment could not be posted.");
      }
    });

    installPaperEngagement();
    footerHost.before(section);
    const engagement = document.querySelector(".paper-engagement");
    if (engagement) section.querySelector(".tpi-comments-inner").prepend(engagement);
    renderComments();
    loadCloudflareComments();
    loadMemberSession();
  }

  function installPublishedArticleCards() {
    const current = window.location.pathname.split("/").pop() || "index.html";
    const currentWithoutExtension = current.replace(/\.html$/, "");
    const currentWithExtension = current.endsWith(".html") ? current : `${current}.html`;
    const grid =
      document.querySelector(".study-resource-grid") ||
      document.querySelector(".series-post-grid") ||
      document.querySelector(".learning-grid");
    if (!grid) return;

    function escapeCard(value) {
      return String(value || "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
      }[char]));
    }

    function getArticleMediaLabel(article) {
      const explicitType = String(article.mediaType || "").trim();
      if (explicitType) return explicitType;
      const html = String(article.bodyHtml || article.articleHtml || "");
      if (/<(?:video|iframe)\b/i.test(html)) return "Video";
      if (/<audio\b/i.test(html)) return "Audio";
      if (/<img\b/i.test(html)) return "Images";
      return "";
    }

    function getArticleDisplayType(article) {
      const contributionType = article.contributionType || article.articleType || "Published Article";
      const mediaLabel = getArticleMediaLabel(article);
      return mediaLabel && !contributionType.toLowerCase().includes(mediaLabel.toLowerCase())
        ? `${contributionType} / ${mediaLabel}`
        : contributionType;
    }

    function getReferenceCardImage(article) {
      const id = String(article.id || "");
      const source = String(article.source || "");
      const academy = source.match(/^investigation-development-ghostology-101-academy-introduction\.html$/i)
        || id.match(/^legacy-investigation-development-ghostology-101-academy-introduction$/i);
      if (academy) return "/assets/ghostology-101/reference/00.webp";
      const match = source.match(/^ghostology-101-lesson-(\d{2})\.html$/i)
        || id.match(/^legacy-ghostology-101-lesson-(\d{2})$/i);
      return match ? `/assets/ghostology-101/reference/${match[1]}.webp` : "";
    }

    function getGhostologyReferenceOrder(article) {
      const id = String(article.id || "");
      const source = String(article.source || "");
      if (source.match(/^investigation-development-ghostology-101-academy-introduction\.html$/i)
        || id.match(/^legacy-investigation-development-ghostology-101-academy-introduction$/i)) return 0;
      const lesson = source.match(/^ghostology-101-lesson-(\d{2})\.html$/i)
        || id.match(/^legacy-ghostology-101-lesson-(\d{2})$/i);
      return lesson ? Number(lesson[1]) : null;
    }

    function isGhostologyOverviewArticle(article) {
      const id = String(article.id || "");
      const source = String(article.source || "");
      return source.match(/^ghostology-101\.html$/i)
        || id.match(/^legacy-ghostology-101$/i);
    }

    function appendArticleCard(article) {
      [...grid.querySelectorAll("[data-published-id]")].forEach(card => {
        if (card.dataset.publishedId === article.id) card.remove();
      });
      const contributionType = getArticleDisplayType(article);
      const cardBadge = contributionType.replace(/\s*\/\s*/g, " / ").split(/\s+/)[0] || "Field";
      const referenceCardImage = getReferenceCardImage(article);
      const card = document.createElement("a");
      card.className = grid.classList.contains("series-post-grid") ? "study-resource-card tpi-published-card" : "study-resource-card tpi-published-card";
      var rawArticleUrl = article.href || `published-article.html?id=${encodeURIComponent(article.id)}`;
      card.href = window.preserveMemberMode ? window.preserveMemberMode(rawArticleUrl) : rawArticleUrl;
      card.dataset.publishedId = article.id;
      card.innerHTML = `
        <div class="study-resource-card-media${referenceCardImage ? " has-image" : ""}">${referenceCardImage ? `<img src="${escapeCard(referenceCardImage)}" alt="Reference image for ${escapeCard(article.title)}" loading="lazy">` : `<span>${escapeCard(cardBadge)}</span>`}</div>
        <div class="study-resource-card-copy">
          <span>${escapeCard(contributionType)}</span>
          <h3>${escapeCard(article.title)}</h3>
          ${article.subtitle ? `<p>${escapeCard(article.subtitle)}</p>` : ""}
          <strong>Open ${escapeCard(contributionType)}</strong>
        </div>
      `;
      const firstStaticCard = grid.querySelector(":scope > :not(.tpi-published-card)");
      grid.insertBefore(card, firstStaticCard || null);
    }

    function getArticleSortTime(article) {
      const value = article.updatedAt || article.updated_at || article.createdAt || article.created_at || "";
      const time = value ? new Date(value).getTime() : 0;
      return Number.isFinite(time) ? time : 0;
    }

    function sortArticlesNewestFirst(articles) {
      const ghostologyPage = current === "ghostology-101.html"
        || currentWithoutExtension === "ghostology-101"
        || currentWithExtension === "ghostology-101.html";
      return [...articles].sort((a, b) => {
        if (ghostologyPage) {
          const aOrder = getGhostologyReferenceOrder(a);
          const bOrder = getGhostologyReferenceOrder(b);
          if (aOrder !== null || bOrder !== null) {
            const normalizedA = aOrder === null ? Number.MAX_SAFE_INTEGER : aOrder;
            const normalizedB = bOrder === null ? Number.MAX_SAFE_INTEGER : bOrder;
            if (normalizedA !== normalizedB) return normalizedA - normalizedB;
          }
        }
        return getArticleSortTime(b) - getArticleSortTime(a);
      });
    }

    async function loadCloudflareArticleCards() {
      try {
        const response = await fetch(`/api/articles?destination=${encodeURIComponent(current)}`, { credentials: "same-origin", cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        sortArticlesNewestFirst((data.articles || []).filter(article => !isGhostologyOverviewArticle(article))).forEach(appendArticleCard);
      } catch (error) {
        // Local-only previews do not have the Cloudflare API.
      }
    }

    let articles = [];
    try {
      articles = JSON.parse(localStorage.getItem("tpiPublishedArticles") || "[]");
    } catch (error) {
      articles = [];
    }

    articles
      .filter(article => (article.destination === current || article.destination === currentWithoutExtension || article.destination === currentWithExtension) && !isGhostologyOverviewArticle(article))
      .sort((a, b) => getArticleSortTime(b) - getArticleSortTime(a))
      .forEach(appendArticleCard);
    loadCloudflareArticleCards();
  }

  installPublishedArticleCards();
  installComments();
  await ensureRequestedMemberShell();
  initGlobalAssistants().catch(error => console.error("TPI assistants could not be initialized:", error));

  // Auto-active nav link (for injected header pages)
  try {
    const path = window.location.pathname;
    const current = path.split("/").pop() || "index.html";

    const nav = document.querySelector(".command-nav");
    if (nav) {
      const links = nav.querySelectorAll("a[href]");
      links.forEach(a => a.removeAttribute("aria-current"));

      links.forEach(a => {
        const href = a.getAttribute("href");
        if (!href) return;

        const hrefFile = href.split("/").pop();
        if (hrefFile === current) {
          a.setAttribute("aria-current", "page");
        }
      });
    }
  } catch (e) {
    console.warn("Nav active state failed:", e);
  }
})();
