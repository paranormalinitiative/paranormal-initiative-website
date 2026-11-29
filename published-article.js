(async function () {
  const root = document.getElementById("published-article-root");
  if (!root) return;

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    }[char]));
  }

  // Published contributions can arrive from the editor as either structured
  // HTML or plain text pasted from Word, a browser, or a notes app. Keep real
  // block markup intact, but turn plain-text paragraphs into readable blocks
  // so a pasted article cannot collapse into one dense wall of text.
  function formatPublishedBody(value) {
    const body = String(value || "").replace(/\r\n?/g, "\n").trim();
    if (!body) return "";
    if (/<(?:p|div|h[1-6]|ul|ol|li|blockquote|pre|table|figure|video|iframe|img)\b/i.test(body)) return body;
    if (/<[a-z][^>]*>/i.test(body)) return `<p>${body.replace(/\n/g, "<br>")}</p>`;
    return body
      .split(/\n{2,}/)
      .map(paragraph => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
      .join("");
  }

  function getPublishedArticles() {
    try {
      return JSON.parse(localStorage.getItem("tpiPublishedArticles") || "[]");
    } catch (error) {
      return [];
    }
  }

  async function getCloudflareArticle(id) {
    if (!window.TPIApi) return null;
    try {
      const data = await window.TPIApi.listArticles();
      return (data.articles || []).find(item => item.id === id) || null;
    } catch (error) {
      return null;
    }
  }

  function renderAuthorMeta(article, contributionType) {
    const parts = [];
    if (article.author) {
      const author = article.authorUsername
        ? `<a href="contributor-profile.html?username=${encodeURIComponent(article.authorUsername)}">${escapeHtml(article.author)}</a>`
        : escapeHtml(article.author);
      parts.push(author);
    }
    [contributionType, article.destinationLabel, article.source, article.labels].filter(Boolean).forEach(value => {
      parts.push(escapeHtml(value));
    });
    return parts.join(" · ");
  }

  function getDestinationMeta(destination, destinationLabel) {
    const normalized = String(destination || "").trim();
    const knownDestinations = {
      "research-papers.html": {
        href: "education-area-investigation-science.html",
        label: "Investigation Science"
      },
      "Research Papers": {
        href: "education-area-investigation-science.html",
        label: "Investigation Science"
      },
      "education-area-investigation-science.html": {
        href: "education-area-investigation-science.html",
        label: "Investigation Science"
      },
      "Investigation Science": {
        href: "education-area-investigation-science.html",
        label: "Investigation Science"
      },
      "education-center.html": {
        href: "education-center.html",
        label: "Research Library"
      },
      education: {
        href: "education-center.html",
        label: "Research Library"
      }
    };
    if (knownDestinations[normalized]) return knownDestinations[normalized];
    return {
      href: normalized || "education-center.html",
      label: String(destinationLabel || "Research Library").trim() || "Research Library"
    };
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
    const contributionType = article.contributionType || article.articleType || "Research Paper";
    const mediaLabel = getArticleMediaLabel(article);
    return mediaLabel && !contributionType.toLowerCase().includes(mediaLabel.toLowerCase())
      ? `${contributionType} / ${mediaLabel}`
      : contributionType;
  }

  const id = new URLSearchParams(window.location.search).get("id");
  const article = await getCloudflareArticle(id) || getPublishedArticles().find(item => item.id === id);
  if (!article) {
    root.innerHTML = `
      <article class="lesson-reading-block paper-single-textbox">
        <p class="portal-kicker">Research Library</p>
        <h2>Article Not Found</h2>
        <p class="access-note">This published article could not be found. It may still be deploying, may have been saved as a draft, or the shared link may point to an older article id.</p>
      </article>
      <section class="lesson-navigation-band">
        <a class="portal-button" href="education-center.html">Back to Education Center</a>
      </section>
    `;
    return;
  }

  const contributionType = getArticleDisplayType(article);
  const destinationMeta = getDestinationMeta(article.destination, article.destinationLabel);
  document.body.dataset.articleAuthorUsername = article.authorUsername || "";
  document.body.dataset.articleAuthorName = article.author || article.authorDisplayName || "";
  document.title = `${article.title} | The Paranormal Initiative`;
  root.innerHTML = `
    <article class="lesson-reading-block paper-single-textbox">
      <p class="portal-kicker">Research Library · ${escapeHtml(contributionType)}</p>
      <h2>${escapeHtml(article.title)}</h2>
      ${article.subtitle ? `<p class="paper-preview-subtitle">${escapeHtml(article.subtitle)}</p>` : ""}
      <p class="paper-preview-meta">${renderAuthorMeta(article, contributionType)}</p>
      <div class="lesson-reading-copy">${formatPublishedBody(article.bodyHtml || article.articleHtml || "")}</div>
    </article>
    <section class="lesson-navigation-band">
      <a class="portal-button" href="${escapeHtml(destinationMeta.href)}">Back to ${escapeHtml(destinationMeta.label)}</a>
    </section>
  `;
  window.dispatchEvent(new CustomEvent("tpi:article-ready", { detail: { article } }));
})();
