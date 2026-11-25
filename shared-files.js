(function () {
  const host = document.querySelector('[data-shared-files]');
  if (!host) return;
  const grid = host.querySelector('[data-shared-files-grid]');
  const status = host.querySelector('[data-shared-files-status]');
  const more = host.querySelector('[data-shared-files-more]');
  const kind = host.querySelector('[data-shared-files-kind]');
  const sort = host.querySelector('[data-shared-files-sort]');
  let offset = 0;
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dateLabel = value => {
    const raw = String(value || '').trim();
    const date = new Date(/Z$|[+-]\d\d:?\d\d$/.test(raw) ? raw : raw.replace(' ', 'T') + 'Z');
    return Number.isNaN(date.getTime()) ? raw : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  };
  const uploader = item => item.uploaderUsername ? `<a href="/member-home?username=${encodeURIComponent(item.uploaderUsername)}">${escapeHtml(item.uploaderName || item.uploaderUsername)}</a>` : escapeHtml(item.uploaderName || 'TPI member');
  function card(item) {
    const source = item.sourceType === 'comment' ? 'Community comment' : 'Community post';
    return `<article class="library-item shared-file-card">
      <div class="library-document-icon" aria-hidden="true">📄</div>
      <div class="shared-file-kind">${escapeHtml(item.kind || 'File')}</div>
      <h3>${escapeHtml(item.name || 'Shared file')}</h3>
      <div class="shared-file-meta"><span>Uploaded ${escapeHtml(dateLabel(item.createdAt))}</span><span>By ${uploader(item)}</span></div>
      <a href="${escapeHtml(item.url)}" download="${escapeHtml(item.name || 'shared-file')}" target="_blank" rel="noopener">Open / Download</a>
      <div class="shared-file-source">${escapeHtml(source)} · <a href="/member-home?member=1#post-${encodeURIComponent(item.postId || '')}">View source post</a></div>
    </article>`;
  }
  async function load(append) {
    if (!append) offset = 0;
    status.textContent = 'Loading Shared Files…';
    const params = new URLSearchParams({ limit: '30', offset: String(offset), sort: sort.value });
    if (kind.value) params.set('kind', kind.value);
    const response = await fetch('/api/community/shared-files?' + params, { credentials: 'same-origin', cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) { location.href = 'member-login.html'; return; }
    if (!response.ok) throw new Error(data.error || 'Shared Files could not be loaded.');
    const html = (data.items || []).map(card).join('');
    if (append) grid.insertAdjacentHTML('beforeend', html); else grid.innerHTML = html;
    offset += (data.items || []).length;
    more.hidden = offset >= Number(data.total || 0);
    status.textContent = data.total ? `${data.total} shared file${data.total === 1 ? '' : 's'}.` : 'No community files have been shared yet.';
  }
  function reload() { load(false).catch(error => { status.textContent = error.message || 'Shared Files could not be loaded.'; }); }
  kind.addEventListener('change', reload);
  sort.addEventListener('change', reload);
  more.addEventListener('click', function () { more.disabled = true; load(true).catch(error => { status.textContent = error.message || 'More files could not be loaded.'; }).finally(() => { more.disabled = false; }); });
  reload();
}());
