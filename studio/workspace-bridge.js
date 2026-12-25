/*
 * TPI-DEV-037 My Studios bridge.
 * The existing studio_workspaces API remains the source of truth. A Studio is
 * a saved workspace/configuration snapshot; branding and scene state remain
 * scoped to that Studio and are not merged into a new preset model.
 * Recording files remain in Browser Storage and are never included in workspace saves.
 * Configuration only. Compatibility contracts retain Save Workspace and archiveWorkspace
 * behavior from DEV-024/DEV-037; a successful save is reported only after the request resolves
 * (request.then(function () { ... setMessage(existing ? "Workspace saved." ... })).
 */
(function () {
  "use strict";
  var KEYS = { active: "studioflow.activeBroadcastId", broadcasts: "studioflow.broadcasts", preferences: "studioflow.recordingPreferences.v2", storage: "studioflow.recordingStorage.v1", activeStudio: "studioflow.tpiActiveStudioId.v1", route: "studioflow.route", workspaceCache: "studioflow.tpiWorkspaceCache.v2", portableBackups: "studioflow.portableBackupStatus.v1", localSnapshots: "studioflow.tpiLocalStudioSnapshots.v1", localSnapshotsRecovery: "studioflow.tpiLocalStudioSnapshots.recovery.v1", localDeleted: "studioflow.tpiLocalStudioDeleted.v1" };
  var CONFIG_KEYS = { selectedBackground: "studioflow.selectedBackground", activeSceneId: "studioflow.activeSceneId", showLogo: "studioflow.showLogo", logoPlacement: "studioflow.logoPlacement", styleSettings: "studioflow.styleSettings", widgetSettings: "studioflow.widgetSettings", generalSettings: "studioflow.generalSettings.v1", guestPermissionSettings: "studioflow.guestPermissionSettings", studioScenes: "studioflow.studioScenes", customLayouts: "studioflow.customLayouts", scenePanelItems: "studioflow.scenePanelItems", sceneMusicAssignments: "studioflow.sceneMusicAssignments", bannerScrollTicker: "studioflow.bannerScrollTicker", programOrientation: "studioflow.programOrientation", customBackground: "studioflow.customBackground", customLogo: "studioflow.customLogo", overlayAssets: "studioflow.overlayAssets", activeOverlayId: "studioflow.activeOverlayId", videoClips: "studioflow.videoClips", videoClipSlots: "studioflow.videoClipSlots", videoTimerTheme: "studioflow.videoTimerTheme", videoTimerDuration: "studioflow.videoTimerDuration", backgroundMusic: "studioflow.backgroundMusic", backgroundMusicSlots: "studioflow.backgroundMusicSlots", backgroundMusicVolume: "studioflow.backgroundMusicVolume", backgroundMusicLoop: "studioflow.backgroundMusicLoop", customSounds: "studioflow.customSounds", customSound: "studioflow.customSound", soundVolume: "studioflow.soundVolume" };
  var panel, selector, selectorMenu, manageMenu, message, backupMessage, saveTimer, channel, assetPanelTimer, assetPanelObserver, assetPanelHost, assetRootObserver, menuAnchor = null, menuPositioningBound = false, started = false;
  var workspaces = [], deletedWorkspaces = [], archivedWorkspaces = [], selectedWorkspace = null, saveInFlight = null, saveAgain = false, lastSavedFingerprint = "", remoteProductionLock = false, lastIntegrityError = null, suppressAutosave = false, workspaceSwitchGeneration = 0, lastSeenActiveBroadcastId = text(read(KEYS.active, "")).trim();
  function archiveWorkspace(workspace) { return deleteWorkspace(workspace); }
  function text(value) { return typeof value === "string" ? value : ""; }
  function read(key, fallback) { try { var value = localStorage.getItem(key); return value === null ? fallback : JSON.parse(value); } catch (error) { return fallback; } }
  function normalizeStudioScenes(value) {
    var incoming = Array.isArray(value) ? value.filter(function (scene) { return scene && typeof scene === "object"; }).map(clone) : [];
    var used = {};
    incoming.forEach(function (scene) { if (text(scene.id)) used[text(scene.id)] = true; });
    function nextId(preferred) {
      if (!used[preferred]) { used[preferred] = true; return preferred; }
      var index = 2, candidate = preferred + "-" + index;
      while (used[candidate]) { index += 1; candidate = preferred + "-" + index; }
      used[candidate] = true;
      return candidate;
    }
    function baseline(id, kind, title, layout) { return { id: nextId(id), kind: kind, title: title, layout: layout }; }
    if (!incoming.length) return [baseline("intro", "intro", "Intro Video", "Speaker view"), baseline("scene-1", "demo", "Scene 1", "Speaker view"), baseline("scene-2", "demo", "Scene 2", "Group discussion"), baseline("outro", "outro", "Outro Video", "Speaker view")];
    var result = incoming.slice(), hasIntro = incoming.some(function (scene) { return scene.kind === "intro"; }), hasOutro = incoming.some(function (scene) { return scene.kind === "outro"; }), demoCount = incoming.filter(function (scene) { return scene.kind === "demo"; }).length;
    if (!hasIntro) result.unshift(baseline("intro", "intro", "Intro Video", "Speaker view"));
    if (demoCount < 2) { for (var index = demoCount; index < 2; index += 1) result.push(baseline(index === 0 ? "scene-1" : "scene-2", "demo", index === 0 ? "Scene 1" : "Scene 2", index === 0 ? "Speaker view" : "Group discussion")); }
    if (!hasOutro) result.push(baseline("outro", "outro", "Outro Video", "Speaker view"));
    return result;
  }
  // TPI-STUDIOFLOW-135: this normalizer runs on every Scene-panel write, so it
  // must accept every kind the released application produces. It previously
  // dropped `teleprompter-script` rows and their `teleprompterScriptId` link,
  // which discarded script items during a workspace restore even when the
  // saved snapshot contained them.
  // Nova presentations are first-class production items. Keep their stable
  // presentation link and structured slide snapshot in the workspace
  // configuration so a server round-trip cannot silently remove the row when
  // the Studio is reopened after editing in Nova.
  var SCENE_PANEL_ITEM_KINDS = ["intro", "timer", "scene", "music", "video-clip", "outro", "teleprompter-script", "nova-presentation"];
  function normalizeScenePanelItems(value) {
    if (!Array.isArray(value)) return [];
    var seen = {};
    return value.filter(function (item) { return item && typeof item === "object" && text(item.id) && SCENE_PANEL_ITEM_KINDS.indexOf(text(item.kind)) >= 0 && (text(item.kind) !== "teleprompter-script" || text(item.teleprompterScriptId)); }).slice(0, 100).map(function (item) {
      var id = text(item.id).slice(0, 120);
      if (seen[id]) return null;
      seen[id] = true;
      var normalized = { id: id, kind: text(item.kind), title: text(item.title).slice(0, 120) || "Production item", skipped: item.skipped === true, opening: item.opening === true, closing: item.closing === true };
      if (text(item.sceneId)) normalized.sceneId = text(item.sceneId).slice(0, 100);
      if (Number.isInteger(Number(item.slot)) && Number(item.slot) >= 4 && Number(item.slot) < 50) normalized.slot = Number(item.slot);
      if (text(item.kind) === "teleprompter-script") normalized.teleprompterScriptId = text(item.teleprompterScriptId).slice(0, 160);
      if (text(item.kind) === "nova-presentation") {
        if (!text(item.novaPresentationId).trim()) return null;
        normalized.novaPresentationId = text(item.novaPresentationId).slice(0, 160);
        if (item.novaPresentation && typeof item.novaPresentation === "object") normalized.novaPresentation = clone(item.novaPresentation);
      }
      return normalized;
    }).filter(Boolean);
  }
  // The Scenes panel a Studio starts from when its snapshot has no stored
  // panel: intro, one row per Scene of this Studio, outro. This mirrors the
  // application's own default derivation, so the browser copy always matches
  // what this Studio displays and a previously open Studio's rows cannot
  // survive in it.
  function defaultScenePanelItemsFor(scenes) {
    var list = Array.isArray(scenes) ? scenes : [];
    var items = [{ id: "intro", kind: "intro", title: "Intro Video", sceneId: "intro", opening: true }];
    list.forEach(function (scene) { if (scene && text(scene.kind) === "demo") items.push({ id: "scene:" + text(scene.id), kind: "scene", title: text(scene.title) || "Scene", sceneId: text(scene.id) }); });
    items.push({ id: "outro", kind: "outro", title: "Outro Video", sceneId: "outro", closing: true });
    return items;
  }
  function write(key, value) { try { if (key === CONFIG_KEYS.studioScenes) value = normalizeStudioScenes(value); if (key === CONFIG_KEYS.scenePanelItems) value = normalizeScenePanelItems(value); localStorage.setItem(key, JSON.stringify(value)); } catch (error) {} }
  function clone(value) { try { return JSON.parse(JSON.stringify(value)); } catch (error) { return {}; } }
  function uuid(prefix) { return prefix + "-" + (window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + "-" + Math.random().toString(16).slice(2)); }
  function activeBroadcast() { var id = text(read(KEYS.active, "")); var broadcasts = read(KEYS.broadcasts, []); return Array.isArray(broadcasts) ? broadcasts.find(function (item) { return item && item.id === id; }) || null : null; }
  function productionLock() { var serverLock = window.__tpiStudioProductionLock && window.__tpiStudioProductionLock.locked === true; var broadcast = activeBroadcast(), status = text(broadcast && broadcast.status).toLowerCase(), sessions = read("studioflow.recordingSessions", []); var sessionLock = Array.isArray(sessions) && sessions.some(function (item) { return item && ["recording", "live", "stopping", "finalizing", "recovery"].includes(text(item.status).toLowerCase()); }); return remoteProductionLock || serverLock || sessionLock || ["recording", "live", "stopping", "finalizing", "recovery"].includes(status); }
  var stickyStatusError = false, stickyStatusNotice = false;
  // The status element lives inside the app's asset panel, which unmounts when
  // another right-panel tab is selected. Remember the last message so a
  // refusal or failure is never permanently invisible just because the panel
  // was not mounted when it happened.
  var lastMessageState = null;
  var statusNoise = { "UNSAVED CHANGES": true, "SAVING...": true, "SAVING LOCAL...": true };
  function setMessage(value, isError) {
    lastMessageState = { value: value || "", isError: isError === true, sticky: false };
    if (!message) return;
    // Keep actionable error explanations and recovery notices visible: the
    // autosave loop must not replace them with its transient status updates.
    if (value === "") { stickyStatusError = false; stickyStatusNotice = false; }
    else if (isError) { stickyStatusError = true; stickyStatusNotice = false; }
    else if (stickyStatusNotice) return;
    else if (stickyStatusError && statusNoise[value]) return;
    else stickyStatusError = false;
    message.textContent = value || "";
    message.className = "tpi-studio-status" + (isError ? " error" : "");
  }
  function setStickyNotice(value) {
    lastMessageState = { value: value || "", isError: false, sticky: true };
    if (!message) return;
    stickyStatusNotice = true;
    stickyStatusError = false;
    message.textContent = value || "";
    message.className = "tpi-studio-status";
  }
  function portableStates() { var value = read(KEYS.portableBackups, {}); return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
  function portableState(workspaceId) { var states = portableStates(), state = states[workspaceId] || {}; return Object.assign({ status: "NO PORTABLE BACKUP", preparedVersion: null, confirmedVersion: null, failedAt: null, lastError: null }, state); }
  function savePortableState(workspaceId, state) { if (!workspaceId) return; var states = portableStates(); states[workspaceId] = Object.assign(portableState(workspaceId), state); write(KEYS.portableBackups, states); updateBackupMessage(); }
  function currentPortableStatus(workspace) { if (!workspace || !workspace.id) return "NO PORTABLE BACKUP"; var state = portableState(workspace.id), version = Number(workspace.version) || 0; if (state.status === "BACKUP FAILED") return "BACKUP FAILED"; if (state.status === "BACKUP PREPARED — CONFIRM FILE SAVED") return state.preparedVersion && version > Number(state.preparedVersion) ? "BACKUP OUTDATED" : state.status; if (state.confirmedVersion && Number(state.confirmedVersion) === version) return "BACKUP CURRENT"; if (state.confirmedVersion && Number(state.confirmedVersion) < version) return "BACKUP OUTDATED"; return "NO PORTABLE BACKUP"; }
  function updateBackupMessage() { if (!backupMessage) return; var status = currentPortableStatus(selectedWorkspace); backupMessage.textContent = "Portable backup: " + status; backupMessage.className = "tpi-studio-backup-status" + (status === "BACKUP FAILED" ? " error" : ""); }
  function markBackupOutdated(workspace) { if (!workspace || !workspace.id) return; var state = portableState(workspace.id); if (state.confirmedVersion && Number(state.confirmedVersion) < Number(workspace.version || 0)) savePortableState(workspace.id, { status: "BACKUP OUTDATED" }); else updateBackupMessage(); }
  function requestError(status, body) { var code = text(body && body.code), messages = { workspace_schema_unsupported: "My Studios needs the current workspace schema in this environment. Export the configuration until the migration is available.", workspace_backend_unavailable: "Studio persistence is temporarily unavailable. Export the configuration and try again later.", workspace_not_found: "That Studio is no longer available. Refresh the Studio list.", workspace_conflict: "This Studio changed elsewhere. Refresh before saving again; your local editor remains open.", workspace_exists: "This broadcast already belongs to a Studio. Refresh the list and select it.", studio_production_active: "Studio changes are unavailable while a recording or livestream is active.", studio_scheduled_production: "This Studio has a scheduled production. Reassign or cancel it before deleting.", workspace_invalid: body && body.error ? body.error : "The Studio configuration is not valid.", workspace_too_large: body && body.error ? body.error : "The Studio configuration is too large to save." }; var error = new Error(messages[code] || (body && text(body.error)) || "The Studio request could not be completed."); error.code = code; error.status = status; error.body = body || {}; return error; }
  function describe(error, fallback) { if (error && error.code === "auth_required") return "Your member session is no longer active. Sign in again, then refresh My Studios."; if (error && error.code === "access_denied") return "Your account is not permitted to use My Studios."; if (error && error.code === "network_failure") return "Studio persistence could not be reached. Check your connection and try again."; return error && error.message ? error.message : fallback; }
  function api(path, options) { return fetch(path, Object.assign({ credentials: "same-origin", headers: { "Content-Type": "application/json" } }, options || {})).then(function (response) { return response.text().then(function (raw) { var body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch (error) {} if (!response.ok) { var failure = requestError(response.status, body); if (response.status === 401) failure.code = "auth_required"; else if (response.status === 403) failure.code = "access_denied"; throw failure; } return body; }); }).catch(function (error) { if (error && (error.status || error.code === "auth_required" || error.code === "access_denied")) throw error; var network = new Error("The Studio service could not be reached. Check your connection and try again."); network.code = "network_failure"; network.cause = error; throw network; }); }
  function configurationForSave() { var configuration = {}; Object.keys(CONFIG_KEYS).forEach(function (name) { var raw = localStorage.getItem(CONFIG_KEYS[name]); if (raw === null) return; if (name === "programOrientation") { configuration[name] = programOrientationForSave(); return; } try { configuration[name] = JSON.parse(raw); } catch (error) { configuration[name] = raw; } }); var timer = window.__tpiStudioFlowVideoTimerConfiguration; if (timer && typeof timer === "object") { if (["classic", "stargate", "alien", "haunted", "spirit", "evp", "itc", "vortex", "ghost"].includes(text(timer.theme))) configuration.videoTimerTheme = text(timer.theme); if ([10, 20, 30, 60].includes(Number(timer.duration))) configuration.videoTimerDuration = Number(timer.duration); } return configuration; }
  function programOrientationForSave() { var stored = read(CONFIG_KEYS.programOrientation, null), value = stored && typeof stored === "object" ? stored.orientation : stored; return ["landscape", "portrait", "square"].includes(text(value)) ? text(value) : "landscape"; }
  function integrityError(message) { var error = new Error(message); error.code = "studio_title_integrity"; return error; }
  function normalizeBroadcastTitle(workspace, broadcast, savedBroadcast) {
    var workspaceId = text(workspace && workspace.id).trim(), localId = text(workspace && workspace.localBroadcastId).trim(), workspaceTitle = text(workspace && workspace.title).trim();
    var savedId = text(savedBroadcast && savedBroadcast.id).trim(), currentId = text(broadcast && broadcast.id).trim(), persistedId = localId || savedId;
    if (!workspaceId || !workspaceTitle || !persistedId) throw integrityError("Studio title integrity could not be verified. The current Studio remains active.");
    if (savedId && localId && savedId !== localId) throw integrityError("Studio broadcast identity conflicts with the selected workspace. The current Studio remains active.");
    if (currentId && currentId !== persistedId) throw integrityError("Studio broadcast identity conflicts with the selected workspace. The current Studio remains active.");
    var savedTitle = text(savedBroadcast && savedBroadcast.title).trim(), currentTitle = text(broadcast && broadcast.title).trim();
    if ((savedTitle && savedTitle !== workspaceTitle) || (currentTitle && currentTitle !== workspaceTitle) || (savedTitle && currentTitle && savedTitle !== currentTitle)) throw integrityError("Studio titles conflict. Resolve the Studio name before saving.");
    var normalized = Object.assign({}, savedBroadcast || {}, broadcast || {});
    normalized.id = persistedId;
    normalized.title = workspaceTitle;
    return normalized;
  }
  function integrityReport(workspace) { var state = workspace && workspace.state || {}, broadcast = state.broadcast || {}, issues = []; var title = text(workspace && workspace.title).trim(), nested = text(broadcast.title).trim(), localId = text(workspace && workspace.localBroadcastId).trim(), nestedId = text(broadcast.id).trim(); if (!title) issues.push("metadata-title-missing"); if (nested && title && nested !== title) issues.push("title-conflict"); if (!nested) issues.push("nested-title-empty"); if (localId && nestedId && localId !== nestedId) issues.push("identity-conflict"); return { workspaceId: text(workspace && workspace.id), version: Number(workspace && workspace.version) || null, ok: !issues.some(function (item) { return item !== "nested-title-empty"; }), issues: issues }; }
  function stateForSave() { lastIntegrityError = null; var broadcast = activeBroadcast(), savedState = selectedWorkspace && selectedWorkspace.state || {}, savedBroadcast = savedState.broadcast || {}; if (selectedWorkspace) { try { broadcast = normalizeBroadcastTitle(selectedWorkspace, broadcast, savedBroadcast); } catch (error) { lastIntegrityError = error; return null; } } if (!broadcast) return null; var preferences = read(KEYS.preferences, {}) || {}, storage = read(KEYS.storage, {}) || {}, library = read("studioflow.libraryItems", []), sessions = read("studioflow.recordingSessions", []); return { broadcast: { id: text(broadcast.id), title: text(broadcast.title), description: text(broadcast.description), scheduledAt: text(broadcast.scheduledAt), visibility: text(broadcast.visibility), status: text(broadcast.status), tpiSync: broadcast.tpiSync ? { broadcastId: text(broadcast.tpiSync.broadcastId), revision: Number(broadcast.tpiSync.revision) || null, visibility: text(broadcast.tpiSync.visibility), syncState: text(broadcast.tpiSync.syncState), lastSyncedAt: text(broadcast.tpiSync.lastSyncedAt) } : null }, settings: { programOrientation: programOrientationForSave(), recordingDestination: text(storage.recordingDestination || storage.mode || storage.destination || storage.storageMode) || "browser", keepLocalBackup: (storage.keepLocalBackup !== undefined ? storage.keepLocalBackup : preferences.keepLocalBackup) !== false, saveAutomatically: (storage.saveAutomatically !== undefined ? storage.saveAutomatically : preferences.saveAutomatically) === true, recordBackstageAutomatically: preferences.recordBackstageAutomatically === true, resumeBackstageAfterShow: preferences.resumeBackstageAfterShow === true }, recording: { localLibraryCount: Array.isArray(library) ? library.length : 0, incompleteSessionCount: Array.isArray(sessions) ? sessions.filter(function (item) { return item && item.status === "recording"; }).length : 0, storageMode: text(storage.recordingDestination || storage.mode || storage.destination || storage.storageMode) || "browser" }, configuration: configurationForSave() }; }
  // TPI-STUDIOFLOW-EMERGENCY-LIVE-REPAIR-001: recoverable browser-local data
  // is preserved before anything can overwrite an unreadable snapshot record,
  // so a malformed Studio record is never silently discarded.
  function preserveUnusableSnapshotRecord(id, record) {
    try {
      var recovery = read(KEYS.localSnapshotsRecovery, {});
      if (!recovery || typeof recovery !== "object" || Array.isArray(recovery)) recovery = {};
      if (recovery[id]) return true;
      recovery[id] = { preservedAt: new Date().toISOString(), record: record === undefined ? null : record };
      write(KEYS.localSnapshotsRecovery, recovery);
      return true;
    } catch (error) { return false; }
  }
  function localSnapshots() {
    var raw = null, value = null;
    try { raw = localStorage.getItem(KEYS.localSnapshots); } catch (error) { return {}; }
    if (raw === null) return {};
    try { value = JSON.parse(raw); } catch (error) { value = null; }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      preserveUnusableSnapshotRecord("__store__", { raw: raw });
      return {};
    }
    return value;
  }
  function localSnapshot(broadcastId) { var snapshots = localSnapshots(), entry = snapshots[broadcastId]; return entry && entry.state ? entry : null; }
    // TPI-STUDIOFLOW-088: permanently deleted Studios are tombstoned locally so
  // stale broadcast records or browser-local snapshots can never recreate a
  // deleted Studio's listing. The tombstone is cleared only by an explicit
  // portable-backup restore (a deliberate recreation by the owner).
  function tombstonedStudioIds() {
    var value = read(KEYS.localDeleted, []), ids = {};
    (Array.isArray(value) ? value : []).forEach(function (id) { if (text(id).trim()) ids[text(id).trim()] = true; });
    return ids;
  }
  function tombstoneStudio(id) {
    var key = text(id).trim();
    if (!key) return;
    var value = read(KEYS.localDeleted, []), list = Array.isArray(value) ? value : [];
    if (list.indexOf(key) < 0) write(KEYS.localDeleted, list.concat([key]));
  }
  function untombstoneStudio(id) {
    var key = text(id).trim(), value = read(KEYS.localDeleted, []);
    if (!Array.isArray(value)) return;
    write(KEYS.localDeleted, value.filter(function (item) { return text(item).trim() !== key; }));
  }
  function removeLocalStudioRecord(id) {
    var key = text(id).trim();
    if (!key) return;
    var broadcasts = read(KEYS.broadcasts, []);
    if (Array.isArray(broadcasts)) write(KEYS.broadcasts, broadcasts.filter(function (item) { return !(item && text(item.id).trim() === key && item.isProduction !== true && !text(item.studioId).trim()); }));
    var snapshots = localSnapshots();
    if (snapshots && snapshots[key]) { delete snapshots[key]; write(KEYS.localSnapshots, snapshots); }
    var activeId = "", activeRaw = null;
    try { activeRaw = localStorage.getItem(KEYS.active); } catch (error) {}
    try { activeId = text(JSON.parse(activeRaw)); } catch (error) { activeId = text(activeRaw); }
    if (activeId === key) { try { localStorage.removeItem(KEYS.active); } catch (error) {} }
  }
  function localBroadcastCandidates() { var serverIds = {}; // Every server-backed identity counts — including archived and deleted
  // Studios — so their browser host records never masquerade as browser-only
  // Studios and hide the archived listing.
  [].concat(workspaces || [], archivedWorkspaces || [], deletedWorkspaces || []).forEach(function (workspace) { if (!workspace) return; [workspace.id, workspace.localBroadcastId, workspace.state && workspace.state.broadcast && workspace.state.broadcast.id].forEach(function (id) { if (text(id).trim()) serverIds[text(id).trim()] = true; }); }); var broadcasts = read(KEYS.broadcasts, []); return Array.isArray(broadcasts) ? broadcasts.filter(function (broadcast) { return broadcast && text(broadcast.id).trim() && text(broadcast.title).trim() && !broadcast.studioId && broadcast.isProduction !== true && !serverIds[text(broadcast.id).trim()] && !tombstonedStudioIds()[text(broadcast.id).trim()]; }) : []; }
  // TPI-STUDIOFLOW-087: a production carries its owning Studio's stable key in
  // `studioId`. The owning Studio is identified by its host broadcast id (the
  // browser-side Studio identity for both server-backed and browser-only
  // Studios), so production ownership survives renaming and never depends on
  // the current dropdown selection or a matching title.
  function studioHostKey(broadcast) { return text(broadcast && broadcast.studioId).trim() || text(broadcast && broadcast.id).trim(); }
  function broadcastById(id) { var key = text(id).trim(); if (!key) return null; var broadcasts = read(KEYS.broadcasts, []); return Array.isArray(broadcasts) ? broadcasts.find(function (item) { return item && text(item.id).trim() === key; }) || null : null; }
  function studioTitleForKey(key) { var host = broadcastById(key); if (host && text(host.title).trim()) return text(host.title).trim(); var match = workspaces.find(function (workspace) { return workspace && (text(workspace.localBroadcastId).trim() === text(key).trim() || text(workspace.id).trim() === text(key).trim()); }); return match ? text(match.title).trim() : ""; }
  function studioEntries() { var entries = [], seen = {}; workspaces.forEach(function (workspace) { if (!workspace) return; var key = text(workspace.localBroadcastId).trim() || text(workspace.id).trim(); if (!key || seen[key]) return; seen[key] = true; entries.push({ key: key, workspaceId: text(workspace.id).trim(), title: text(workspace.title).trim() || "Untitled Studio", studioNumber: Number(workspace.studioNumber) || null, source: "server", archived: false, version: Number(workspace.version) || null }); }); localBroadcastCandidates().forEach(function (broadcast) { var key = text(broadcast.id).trim(); if (!key || seen[key]) return; seen[key] = true; entries.push({ key: key, workspaceId: null, title: text(broadcast.title).trim() || "Untitled Studio", studioNumber: null, source: "browser", archived: false, version: null }); }); (Array.isArray(archivedWorkspaces) ? archivedWorkspaces : []).forEach(function (workspace) { if (!workspace) return; var key = text(workspace.localBroadcastId).trim() || text(workspace.id).trim(); if (!key || seen[key]) return; seen[key] = true; entries.push({ key: key, workspaceId: text(workspace.id).trim(), title: text(workspace.title).trim() || "Untitled Studio", studioNumber: Number(workspace.studioNumber) || null, source: "server", archived: true, version: Number(workspace.version) || null }); }); return entries; }
  function studioConfiguration(key) { var entry = localSnapshot(text(key).trim()); if (entry && entry.state) return clone(entry.state); var cache = read(KEYS.workspaceCache, null), list = cache && Array.isArray(cache.active) ? cache.active : []; var match = list.find(function (workspace) { return workspace && (text(workspace.localBroadcastId).trim() === text(key).trim() || text(workspace.id).trim() === text(key).trim()); }); return match && match.state ? clone(match.state) : null; }
  function waitForPersistence() { return new Promise(function (resolve) { var settled = false; var fallback = window.setTimeout(finish, 250); function finish() { if (settled) return; settled = true; window.clearTimeout(fallback); resolve(); } if (window.requestAnimationFrame) window.requestAnimationFrame(function () { window.requestAnimationFrame(finish); }); else window.setTimeout(finish, 0); }); }
  function referencedBlobKeys(state) { var keys = []; function visit(value) { if (!value || typeof value !== "object") return; if (typeof value.blobKey === "string" && value.blobKey.trim()) keys.push(value.blobKey.trim()); if (Array.isArray(value)) value.forEach(visit); else Object.keys(value).forEach(function (key) { visit(value[key]); }); } visit(state && state.configuration); return Array.from(new Set(keys)); }
  function verifyLocalMedia(state) { var keys = referencedBlobKeys(state); if (!keys.length) return Promise.resolve(true); if (!window.indexedDB) return Promise.reject(new Error("Browser-local media storage is unavailable.")); return new Promise(function (resolve, reject) { var request; try { request = window.indexedDB.open("studioflow-recordings"); } catch (error) { reject(new Error("Browser-local media storage could not be opened.")); return; } request.onerror = function () { reject(new Error("Browser-local media storage could not be opened.")); }; request.onsuccess = function () { var db = request.result, finished = false; function fail(error) { if (finished) return; finished = true; try { db.close(); } catch (closeError) {} reject(error); } if (!db.objectStoreNames.contains("recordingBlobs")) { fail(new Error("The referenced browser-local media store is unavailable.")); return; } var transaction; try { transaction = db.transaction("recordingBlobs", "readonly"); } catch (error) { fail(new Error("The referenced browser-local media store could not be read.")); return; } var store = transaction.objectStore("recordingBlobs"), found = {}; keys.forEach(function (key) { var get = store.get(key); get.onsuccess = function () { found[key] = Boolean(get.result); }; get.onerror = function () { fail(new Error("The referenced browser-local media could not be read.")); }; }); transaction.oncomplete = function () { if (finished) return; var missing = keys.filter(function (key) { return !found[key]; }); if (missing.length) { fail(new Error("Referenced browser-local media is missing: " + missing.join(", "))); return; } finished = true; try { db.close(); } catch (error) {} resolve(true); }; transaction.onerror = function () { fail(new Error("The referenced browser-local media could not be read.")); }; }; }); }
  function verifyLocalPersistence(expectedId, state) { var activeId = text(read(KEYS.active, "")).trim(), broadcasts = read(KEYS.broadcasts, []), persisted = Array.isArray(broadcasts) ? broadcasts.find(function (item) { return item && item.id === expectedId; }) : null, expectedTitle = text(state && state.broadcast && state.broadcast.title).trim(), activeSceneId = text(read(CONFIG_KEYS.activeSceneId, "")).trim(), scenes = read(CONFIG_KEYS.studioScenes, []), currentConfiguration = configurationForSave(), expectedConfiguration = state && state.configuration || {}; if (!expectedId || !state || !state.broadcast || text(state.broadcast.id).trim() !== expectedId || activeId !== expectedId || !persisted || text(persisted.title).trim() !== expectedTitle) return Promise.reject(new Error("The browser-local Studio identity could not be verified.")); if (activeSceneId && (!Array.isArray(scenes) || !scenes.some(function (scene) { return scene && scene.id === activeSceneId; }))) return Promise.reject(new Error("The active scene could not be verified in browser storage.")); var configurationMatches = Object.keys(expectedConfiguration).every(function (key) { return JSON.stringify(currentConfiguration[key]) === JSON.stringify(expectedConfiguration[key]); }); if (!configurationMatches) return Promise.reject(new Error("The Studio configuration could not be verified in browser storage.")); return verifyLocalMedia(state); }
  function persistLocalSnapshot(state) { var id = text(state && state.broadcast && state.broadcast.id).trim(), snapshots = localSnapshots(); if (!id) throw new Error("The browser-local Studio identity is missing."); var prior = snapshots[id]; if (prior && (!prior.state || typeof prior.state !== "object" || !prior.state.configuration || !prior.state.broadcast || text(prior.state.broadcast.id).trim() !== id)) preserveUnusableSnapshotRecord(id, prior); snapshots[id] = { savedAt: new Date().toISOString(), state: clone(state) }; write(KEYS.localSnapshots, snapshots); var saved = localSnapshot(id); if (!saved || JSON.stringify(saved.state) !== JSON.stringify(state)) throw new Error("The browser-local Studio snapshot could not be verified."); return saved; }
  // A recovery copy of the current Studio that does not depend on the
  // workspace-title integrity coupling, so the configuration can be preserved
  // even when the normal save path refuses to write.
  function localRecoveryState() {
    var base = stateForSave();
    if (base) return base;
    var broadcast = activeBroadcast();
    if (!broadcast || !text(broadcast.id).trim()) return null;
    return { broadcast: { id: text(broadcast.id), title: text(broadcast.title), description: text(broadcast.description), scheduledAt: text(broadcast.scheduledAt), visibility: text(broadcast.visibility), status: text(broadcast.status), tpiSync: null }, settings: { programOrientation: programOrientationForSave(), recordingDestination: "browser", keepLocalBackup: true, saveAutomatically: true, recordBackstageAutomatically: false, resumeBackstageAfterShow: true }, recording: { localLibraryCount: 0, incompleteSessionCount: 0, storageMode: "browser" }, configuration: configurationForSave() };
  }
  // Persists the current Studio's configuration before the application
  // switches to another broadcast. Called by the React application while the
  // outgoing broadcast is still active so identity pairing stays correct.
  function preserveCurrentStudio() {
    if (layoutGuard && layoutGuard.protected) return false;
    var state = localRecoveryState();
    if (!state) return false;
    var id = text(state.broadcast && state.broadcast.id).trim();
    if (!id) return false;
    if (selectedWorkspace) void saveCurrent({ force: true });
    try {
      var existing = localSnapshot(id);
      if (!existing || JSON.stringify(existing.state) !== JSON.stringify(state)) persistLocalSnapshot(state);
      return true;
    } catch (error) {
      return false;
    }
  }
  // Registers a brand-new broadcast's clean configuration as its browser-local
  // Studio snapshot the moment it is created, so no other Studio's
  // configuration can be persisted into it.
  function initializeLocalStudio(broadcastId, title) {
    if (layoutGuard && layoutGuard.protected) return false;
    var id = text(broadcastId).trim();
    if (!id) return false;
    lastSeenActiveBroadcastId = id;
    selectedWorkspace = null;
    try { localStorage.removeItem(KEYS.activeStudio); } catch (error) {}
    var state = { broadcast: { id: id, title: text(title) || "Untitled Studio", description: "", scheduledAt: "", visibility: "private", status: "ready", tpiSync: null }, settings: { programOrientation: programOrientationForSave(), recordingDestination: "browser", keepLocalBackup: true, saveAutomatically: true, recordBackstageAutomatically: false, resumeBackstageAfterShow: true }, recording: { localLibraryCount: 0, incompleteSessionCount: 0, storageMode: "browser" }, configuration: configurationForSave() };
    // Derived media bookkeeping is bridge-owned. A brand-new Studio starts
    // with none of the previous Studio's slot or music assignments.
    state.configuration.videoClipSlots = [];
    state.configuration.backgroundMusicSlots = [];
    state.configuration.sceneMusicAssignments = {};
    write(CONFIG_KEYS.videoClipSlots, []);
    write(CONFIG_KEYS.backgroundMusicSlots, []);
    write(CONFIG_KEYS.sceneMusicAssignments, {});
    try { persistLocalSnapshot(state); } catch (error) { return false; }
    localStudioIdentity = id;
    lastSavedFingerprint = JSON.stringify(state);
    return true;
  }
  function applyLocalConfigurationState(state) {
    if (layoutGuard && layoutGuard.protected) return false;
    var configuration = state && state.configuration || {};
    Object.keys(CONFIG_KEYS).forEach(function (name) {
      if (configuration[name] !== undefined) write(CONFIG_KEYS[name], configuration[name]);
    });
    window.dispatchEvent(new Event("storage"));
  }
  // Applies the incoming broadcast's own configuration when the active
  // broadcast changes outside the My Studios menu (Home/Library entry) and
  // keeps the Studio selector aligned with the actual active identity.
  var pendingSyncBroadcastId = "";
  function syncActiveBroadcastChange(expectedId) {
    if (layoutGuard && layoutGuard.protected) return;
    var activeId = text(expectedId !== undefined && expectedId !== null ? expectedId : read(KEYS.active, "")).trim();
    if (!activeId) { lastSeenActiveBroadcastId = ""; pendingSyncBroadcastId = ""; return; }
    if (activeId === lastSeenActiveBroadcastId) return;
    // The identity is committed only after the selected Studio's workspace is
    // actually loaded. An attempt that is refused (production lock), deferred,
    // or dropped must remain retryable on the next tick: committing the
    // identity up front is what previously left the interface permanently
    // showing the previous Studio's configuration with no explanation.
    if (pendingSyncBroadcastId === activeId) return;
    if (suppressAutosave) return;
    var matched = workspaces.find(function (workspace) {
      if (!workspace) return false;
      var savedBroadcast = workspace.state && workspace.state.broadcast || {};
      return text(workspace.localBroadcastId) === activeId || text(savedBroadcast.id) === activeId || text(workspace.id) === activeId;
    });
    if (matched) {
      pendingSyncBroadcastId = activeId;
      // Identity convergence is a background activation: it restores the
      // selected Studio's state but must never navigate the owner into the
      // studio view (the entry points already route the view themselves).
      void selectWorkspace(matched, true, { background: true }).then(function (opened) {
        if (pendingSyncBroadcastId === activeId) pendingSyncBroadcastId = "";
        // A refused attempt (production lock) stays retryable on the next
        // tick. Every other completed outcome — opened, superseded by a newer
        // activation, or failed — commits the identity: re-attempting an
        // unchanged identity every second re-activated the Studio and forced
        // the interface back into the studio view while the owner was on Home.
        if (opened !== "locked") lastSeenActiveBroadcastId = activeId;
      });
      return;
    }
    selectedWorkspace = null;
    try { localStorage.removeItem(KEYS.activeStudio); } catch (error) {}
    var entry = localSnapshot(activeId), state = entry && entry.state, openedWithDefaults = false;
    var broadcasts = read(KEYS.broadcasts, []), broadcast = Array.isArray(broadcasts) ? broadcasts.find(function (item) { return item && item.id === activeId; }) : null;
    if (!state || !state.configuration) {
      state = defaultStudioState(text(broadcast && broadcast.title) || "Untitled Studio", activeId);
      openedWithDefaults = true;
      try { persistLocalSnapshot(state); } catch (error) {}
    }
    applyLocalConfigurationState(state);
    // A snapshot alone can also be a server recovery copy. Only restore the
    // browser-local marker for a broadcast recognized by the Studio list.
    localStudioIdentity = localBroadcastCandidates().some(function (item) { return text(item.id).trim() === activeId; }) ? activeId : "";
    lastSavedFingerprint = JSON.stringify(state);
    lastSeenActiveBroadcastId = activeId;
    render();
    if (openedWithDefaults) setStickyNotice("No saved configuration was found for this Studio. It opened with the default Studio configuration.");
    else if (broadcast && text(broadcast.studioId).trim()) setMessage("PRODUCTION — " + (studioTitleForKey(broadcast.studioId) || "OWNED STUDIO"));
    else setMessage("BROWSER-LOCAL STUDIO");
  }
  // Keeps a browser-local recovery copy of the current configuration whenever
  // a save cannot complete, so no owner data is discarded while the interface
  // explains the failure.
  function keepLocalRecoveryCopy() {
    try {
      var recovery = localRecoveryState();
      if (recovery) persistLocalSnapshot(recovery);
      return true;
    } catch (error) {
      return false;
    }
  }
  function currentStudioForBackup() { var state = stateForSave(), broadcast = state && state.broadcast, broadcastId = text(broadcast && broadcast.id).trim(); if (!state || !broadcastId) return null; var server = selectedWorkspace && text(selectedWorkspace.id).trim(); return { sourceKind: server ? "server-workspace" : "local-broadcast", id: server || broadcastId, workspaceId: server || null, localBroadcastId: broadcastId, studioNumber: server ? Number(selectedWorkspace.studioNumber) || null : null, title: text(broadcast.title).trim(), description: text(broadcast.description), version: server ? Number(selectedWorkspace.version) || null : null, broadcast: clone(state.broadcast), settings: clone(state.settings), recording: clone(state.recording), configuration: clone(state.configuration), state: clone(state) }; }
  function restoreLocalStudioFromBackup(state) { if (!canChangeStudio()) return Promise.reject(new Error("Finish or cancel the layout edit before restoring a Studio.")); var broadcast = state && state.broadcast, id = text(broadcast && broadcast.id).trim(), title = text(broadcast && broadcast.title).trim(); if (!state || !broadcast || !id || !title) return Promise.reject(new Error("The browser-local restore is missing a valid Studio identity.")); var previous = {}; [KEYS.active, KEYS.broadcasts, KEYS.activeStudio].concat(Object.keys(CONFIG_KEYS).map(function (name) { return CONFIG_KEYS[name]; })).forEach(function (key) { previous[key] = localStorage.getItem(key); }); var broadcasts = read(KEYS.broadcasts, []); if (!Array.isArray(broadcasts)) broadcasts = []; if (broadcasts.some(function (item) { return item && item.id === id; })) return Promise.reject(new Error("The restored browser-local Studio identity already exists.")); var restored = clone(broadcast); restored.id = id; restored.title = title; delete restored.tpiSync; write(KEYS.broadcasts, broadcasts.concat(restored)); write(KEYS.active, id); try { localStorage.removeItem(KEYS.activeStudio); } catch (error) {} Object.keys(CONFIG_KEYS).forEach(function (name) { if (Object.prototype.hasOwnProperty.call(state.configuration || {}, name)) localStorage.setItem(CONFIG_KEYS[name], JSON.stringify(state.configuration[name])); }); activationInFlight += 1; return verifyLocalPersistence(id, state).then(function () { persistLocalSnapshot(state); return activateReactWorkspace({ localBroadcastId: id, title: title, state: state }).then(function (result) { if (!result.ok) throw new Error(result.reason || "The restored browser-local Studio could not be activated."); untombstoneStudio(id); window.dispatchEvent(new CustomEvent("tpi:studio-local-restored", { detail: { localBroadcastId: id, title: title } })); return { localBroadcastId: id, title: title }; }); }).catch(function (error) { Object.keys(previous).forEach(function (key) { try { if (previous[key] === null) localStorage.removeItem(key); else localStorage.setItem(key, previous[key]); } catch (restoreError) {} }); throw error; }).finally(function () { activationInFlight -= 1; }); }
  // TPI-STUDIOFLOW-088: archive and restore can race the Studio's own
  // autosave — the version the menu was rendered with can already be stale
  // when the request lands, and the server correctly refuses with
  // workspace_conflict. Retry once with the version the conflict response
  // carries, and surface any remaining failure in the panel status instead of
  // leaving the owner with a silently ignored click.
  function lifecycleStudioRequest(path, expectedVersion, failureMessage) {
    return api(path, { method: "POST", body: JSON.stringify({ expectedVersion: expectedVersion }) }).catch(function (error) {
      var body = error && error.body, fresh = body && body.workspace && Number(body.workspace.version);
      if (!fresh || (body && body.code) !== "workspace_conflict") throw error;
      return api(path, { method: "POST", body: JSON.stringify({ expectedVersion: fresh }) });
    }).catch(function (error) {
      setMessage(describe(error, failureMessage), true);
      throw error;
    });
  }
  // A layout save owns the configuration until its response is verified or the
  // user explicitly cancels. The epoch also rejects responses sent before the
  // save began, even if they arrive after the guard has been released.
  var layoutGuard = window.__tpiLayoutSaveGuard = { epoch: 0, protected: false, pending: false, storageRecovery: null };
  var publicSaveInFlight = null;
  var layoutRetryBaseline = null;
  var localStudioIdentity = "";
  var activationInFlight = 0;
  function canonicalValue(value) {
    if (Array.isArray(value)) return value.map(canonicalValue);
    if (value && typeof value === "object") return Object.keys(value).sort().reduce(function (result, key) { result[key] = canonicalValue(value[key]); return result; }, {});
    return value;
  }
  function sameValue(left, right) { return JSON.stringify(canonicalValue(left)) === JSON.stringify(canonicalValue(right)); }
  function beginLayoutEdit() {
    if (saveInFlight || publicSaveInFlight) {
      setMessage("A Studio save is in progress. Wait for it to finish, then open the layout editor again.", true);
      return false;
    }
    if (layoutGuard.protected || layoutGuard.pending || activationInFlight || pendingSyncBroadcastId) return false;
    layoutRetryBaseline = null;
    layoutGuard.epoch += 1;
    layoutGuard.protected = true;
    window.clearTimeout(saveTimer);
    saveTimer = null;
    return true;
  }
  function restoreLayoutStorage() {
    var previous = layoutGuard.storageRecovery;
    if (!previous) return true;
    var restored = true;
    Object.keys(previous).forEach(function (key) {
      try {
        if (previous[key] === null) localStorage.removeItem(key);
        else localStorage.setItem(key, previous[key]);
        if (localStorage.getItem(key) !== previous[key]) restored = false;
      } catch (error) { restored = false; }
    });
    if (restored) layoutGuard.storageRecovery = null;
    return restored;
  }
  function cancelLayoutSave() {
    if (layoutGuard.pending) return false;
    if (!restoreLayoutStorage()) {
      setMessage("SAVE FAILED — Browser storage could not restore the previous layout. The draft remains open and autosave is paused. Restore browser storage access and try again.", true);
      return false;
    }
    layoutGuard.protected = false;
    layoutRetryBaseline = null;
    layoutGuard.epoch += 1;
    if (!suppressAutosave && fingerprint() !== lastSavedFingerprint) scheduleAutosave();
    return true;
  }
  function saveLayout(input) {
    if (layoutGuard.pending) {
      setMessage("A layout save is already in progress. Please wait.", true);
      return Promise.resolve(false);
    }
    if (!restoreLayoutStorage()) {
      setMessage("SAVE FAILED — Browser storage could not restore the previous layout. The draft remains open and autosave is paused. Restore browser storage access and try again.", true);
      return Promise.resolve(false);
    }
    // All data needed for this operation is copied synchronously, before any
    // queued save, refresh, upload, or server response can change it.
    if (!layoutGuard.protected && !beginLayoutEdit()) {
      setMessage("SAVE FAILED — The layout editor could not protect the draft. Try again.", true);
      return Promise.resolve(false);
    }
    var state = stateForSave();
    var workspaceId = selectedWorkspace && text(selectedWorkspace.id).trim();
    var activeWorkspaceId = text(localStorage.getItem(KEYS.activeStudio)).trim();
    if ((!workspaceId && activeWorkspaceId) || (workspaceId && activeWorkspaceId !== workspaceId)) {
      setMessage("SAVE FAILED — The active Studio identity could not be verified. The draft is still open; try again.", true);
      return Promise.resolve(false);
    }
    var broadcastId = text(state && state.broadcast && state.broadcast.id).trim();
    var sceneId = text(input && input.sceneId).trim();
    var scenes = clone(input && input.scenes), layouts = clone(input && input.customLayouts), layout = clone(input && input.layout);
    var selected = Array.isArray(scenes) && scenes.find(function (scene) { return scene && scene.id === sceneId; });
    if (!state || !broadcastId || !sceneId || !Array.isArray(scenes) || !Array.isArray(layouts) || !selected || !layout || !Array.isArray(layout.slots) || !layout.slots.some(function (slot) { return slot && slot.kind === "camera"; }) || !sameValue(selected.customLayout, layout)) {
      setMessage("SAVE FAILED — The Studio, Scene or edited camera layout could not be verified. The draft is still open; try again.", true);
      return Promise.resolve(false);
    }
    var priorVersion = workspaceId ? Number(selectedWorkspace.version) || 0 : 0;
    var workspaceTitle = workspaceId ? text(selectedWorkspace.title) : "";
    state = clone(state);
    state.configuration = Object.assign({}, state.configuration || {}, { activeSceneId: sceneId, studioScenes: scenes, customLayouts: layouts });
    var expectedSceneLayout = selected.layout;
    var expectedLayout = layout;
    var expectedCatalogEntry = layouts.find(function (item) { return item && item.id === layout.id; });
    if (!expectedCatalogEntry || !sameValue(expectedCatalogEntry, expectedLayout)) {
      setMessage("SAVE FAILED — The edited layout is missing from its catalog. The draft is still open; try again.", true);
      return Promise.resolve(false);
    }
    layoutGuard.pending = true;
    var token = layoutGuard.epoch;
    window.clearTimeout(saveTimer);
    saveTimer = null;
    saveAgain = false;
    function sameIdentity() {
      return layoutGuard.epoch === token && text(read(KEYS.active, "")).trim() === broadcastId && text(read(CONFIG_KEYS.activeSceneId, "")).trim() === sceneId && (workspaceId ? selectedWorkspace && text(selectedWorkspace.id).trim() === workspaceId && text(localStorage.getItem(KEYS.activeStudio)).trim() === workspaceId : !selectedWorkspace);
    }
    function checkConfiguration(configuration) {
      var scene = configuration && Array.isArray(configuration.studioScenes) && configuration.studioScenes.find(function (item) { return item && item.id === sceneId; });
      var catalog = configuration && Array.isArray(configuration.customLayouts) && configuration.customLayouts.find(function (item) { return item && item.id === layout.id; });
      return configuration && configuration.activeSceneId === sceneId && scene && scene.layout === expectedSceneLayout && sameValue(scene.customLayout, expectedLayout) && sameValue(catalog, expectedLayout) && sameValue(configuration.customLayouts, layouts);
    }
    function publishSavedDraft(configuration, priorStorage) {
      if (!sameIdentity()) throw new Error("The active Studio or Scene changed during the save.");
      var values = [
        [CONFIG_KEYS.activeSceneId, configuration.activeSceneId],
        [CONFIG_KEYS.studioScenes, normalizeStudioScenes(configuration.studioScenes)],
        [CONFIG_KEYS.customLayouts, configuration.customLayouts]
      ];
      var previous = Object.assign({}, priorStorage || {});
      // Capture every old value before the first mutation. If any write or
      // read-back fails, retain this recovery set until all values are restored.
      values.forEach(function (entry) { previous[entry[0]] = localStorage.getItem(entry[0]); });
      layoutGuard.storageRecovery = previous;
      try {
        values.forEach(function (entry) {
          // write() suppresses storage exceptions for other bridge callers.
          write(entry[0], entry[1]);
          var raw = localStorage.getItem(entry[0]);
          if (raw === null || !sameValue(JSON.parse(raw), entry[1])) throw new Error("Browser storage could not retain the saved layout.");
        });
      } catch (error) {
        if (!restoreLayoutStorage()) throw new Error("Browser storage could not restore the previous layout. The draft remains open and autosave is paused. Restore browser storage access and try again.");
        throw error;
      }
      layoutGuard.storageRecovery = null;
      window.dispatchEvent(new Event("storage"));
    }
    function verifyWorkspace(saved, expectedVersion) {
      if (!sameIdentity()) throw new Error("The active Studio or Scene changed during the save.");
      if (!saved || text(saved.id).trim() !== workspaceId || text(saved.state && saved.state.broadcast && saved.state.broadcast.id).trim() !== broadcastId) throw new Error("The server returned a different Studio.");
      if (!Number.isInteger(expectedVersion) || expectedVersion <= 0 || !Number.isInteger(Number(saved.version)) || !(Number(saved.version) > expectedVersion)) throw new Error("The server did not return a newer Studio version.");
      if (!checkConfiguration(saved.state && saved.state.configuration)) throw new Error("The server returned a different layout or camera geometry.");
      return saved;
    }
    setMessage("SAVING...");
    var queuedSave = saveInFlight;
    var queuedPublicSave = publicSaveInFlight;
    var operation = Promise.all([queuedSave ? queuedSave.catch(function () { return false; }) : Promise.resolve(), queuedPublicSave ? queuedPublicSave.catch(function () { return false; }) : Promise.resolve()]).then(function () {
      if (!sameIdentity()) throw new Error("The active Studio or Scene changed before the save.");
      if (!workspaceId) {
        // Only a Studio explicitly created as browser-local in this session can
        // skip the server check. A recovery snapshot alone is not proof of local
        // ownership: server-backed Studios can have recovery snapshots too.
        var cachedWorkspaces = read(KEYS.workspaceCache, null) || {};
        var knownServer = [].concat(workspaces || [], archivedWorkspaces || [], deletedWorkspaces || [], cachedWorkspaces.active || [], cachedWorkspaces.archived || [], cachedWorkspaces.deleted || []).some(function (item) { return item && (text(item.id).trim() === broadcastId || text(item.localBroadcastId).trim() === broadcastId || text(item.state && item.state.broadcast && item.state.broadcast.id).trim() === broadcastId); });
        var definitelyLocal = localStudioIdentity === broadcastId && !knownServer && !text(localStorage.getItem(KEYS.activeStudio)).trim();
        var localIdentityCheck = definitelyLocal ? Promise.resolve() : api("/api/studio/workspaces").then(function (body) {
          if (!body || !Array.isArray(body.workspaces)) throw new Error("The Studio list could not be verified.");
          var matches = body.workspaces.some(function (item) { return item && (text(item.id).trim() === broadcastId || text(item.localBroadcastId).trim() === broadcastId || text(item.state && item.state.broadcast && item.state.broadcast.id).trim() === broadcastId); });
          if (matches || text(localStorage.getItem(KEYS.activeStudio)).trim()) throw new Error("The active Studio may be server-backed. Reopen it before saving.");
        });
        return localIdentityCheck.then(function () { return verifyLocalMedia(state); }).then(function () {
          if (!sameIdentity()) throw new Error("The active Studio or Scene changed before the local save.");
          // A browser-local snapshot is another part of the transaction. Keep
          // its prior raw value until publishing all layout keys succeeds.
          var priorStorage = {};
          priorStorage[KEYS.localSnapshots] = localStorage.getItem(KEYS.localSnapshots);
          layoutGuard.storageRecovery = priorStorage;
          var saved;
          try {
            saved = persistLocalSnapshot(state);
            if (!saved || !checkConfiguration(saved.state && saved.state.configuration)) throw new Error("The saved browser layout did not match the draft.");
            publishSavedDraft(saved.state.configuration, priorStorage);
          } catch (error) {
            if (!restoreLayoutStorage()) throw new Error("Browser storage could not restore the previous layout. The draft remains open and autosave is paused. Restore browser storage access and try again.");
            throw error;
          }
          lastSavedFingerprint = JSON.stringify(state);
          setMessage("PROJECT SAVED LOCALLY");
          window.dispatchEvent(new CustomEvent("tpi:workspace-saved", { detail: { storage: "browser-local", localBroadcastId: broadcastId, state: state } }));
          return true;
        });
      }
      var path = "/api/studio/workspaces/" + encodeURIComponent(workspaceId);
      return api(path).then(function (body) {
        var latest = body && body.workspace;
        if (!sameIdentity() || !latest || text(latest.id).trim() !== workspaceId || text(latest.state && latest.state.broadcast && latest.state.broadcast.id).trim() !== broadcastId) throw new Error("The active Studio could not be verified before saving.");
        var expectedVersion = Number(latest.version);
        if (!Number.isInteger(priorVersion) || priorVersion <= 0 || !Number.isInteger(expectedVersion) || expectedVersion <= 0) throw new Error("The Studio version could not be verified. Reopen the Studio before saving.");
        var requestState = state, requestTitle = state.broadcast.title || workspaceTitle || "Untitled Studio", requestDescription = state.broadcast.description || "";
        function finishVerifiedSave(saved) {
          // Publish first. If browser storage fails the draft and retry evidence
          // stay available and the editor must not close.
          publishSavedDraft(saved.state.configuration);
          selectedWorkspace = saved;
          workspaces = workspaces.map(function (item) { return item && item.id === workspaceId ? saved : item; });
          layoutRetryBaseline = null;
          lastSavedFingerprint = fingerprint();
          setMessage("PROJECT SAVED");
          markBackupOutdated(saved);
          render();
          window.dispatchEvent(new CustomEvent("tpi:workspace-saved", { detail: { workspace: saved, version: saved.version } }));
          void createRecoverySnapshot(saved);
          return true;
        }
        if (expectedVersion !== priorVersion) {
          // A lost response or invalid HTTP 200 might have followed a committed
          // PATCH. Only the same click intent and a newer independent server GET
          // can confirm that save; never send the newly read server state.
          var retry = layoutRetryBaseline;
          if (!retry || retry.epoch !== token || retry.workspaceId !== workspaceId || retry.broadcastId !== broadcastId || retry.sceneId !== sceneId || expectedVersion <= retry.version || !sameValue(retry.layout, expectedLayout) || !sameValue(retry.layouts, layouts) || retry.sceneLayout !== expectedSceneLayout) {
            throw new Error("The Studio changed on the server. The draft remains open. Copy or record the layout, then cancel and reopen the Studio before saving.");
          }
          if (checkConfiguration(latest.state && latest.state.configuration)) {
            return finishVerifiedSave(verifyWorkspace(latest, retry.version));
          }
          var unchanged = sameValue(latest.state, retry.state) && latest.title === retry.title && latest.description === retry.description;
          if (!unchanged) {
            throw new Error("The Studio changed on the server. The draft remains open. Copy or record the layout, then cancel and reopen the Studio before saving.");
          }
        }
        // Record the immutable intent before sending, including when the network
        // fails without a response. Only an independently verified GET can use it.
        layoutRetryBaseline = { epoch: token, workspaceId: workspaceId, broadcastId: broadcastId, sceneId: sceneId, version: expectedVersion, state: clone(latest.state), title: latest.title, description: latest.description, layout: clone(expectedLayout), layouts: clone(layouts), sceneLayout: expectedSceneLayout };
        return api(path, { method: "PATCH", tpiImmutableLayoutSave: true, body: JSON.stringify({ title: requestTitle, description: requestDescription, state: requestState, expectedVersion: expectedVersion }) }).then(function (response) {
          return finishVerifiedSave(verifyWorkspace(response && response.workspace, expectedVersion));
        });
      });
    }).catch(function (error) {
      setMessage("SAVE FAILED — " + describe(error, "The layout could not be saved.") + " The draft is still open; try Save again.", true);
      return false;
    });
    return operation.then(function (saved) {
      if (saved && layoutGuard.epoch === token) { layoutGuard.protected = false; layoutGuard.epoch += 1; }
      return saved;
    }).finally(function () {
      layoutGuard.pending = false;
      if (!layoutGuard.protected && !suppressAutosave && fingerprint() !== lastSavedFingerprint) scheduleAutosave();
    });
  }
  function saveCurrentFromPublic(options) {
    if (publicSaveInFlight) return publicSaveInFlight.then(function (saved) { return saved ? saveCurrentFromPublic(options) : false; });
    if (window.__tpiLayoutSaveGuard && window.__tpiLayoutSaveGuard.protected) {
      setMessage("A layout save is pending. Finish or cancel the layout edit before saving again.", true);
      return Promise.resolve(false);
    }
    options = Object.assign({ force: true }, options || {});
    var pendingScenePanelItems = read(CONFIG_KEYS.scenePanelItems, null);
    var publicWorkspaceId = selectedWorkspace && text(selectedWorkspace.id).trim();
    if (!publicWorkspaceId) {
      try { publicWorkspaceId = text(localStorage.getItem(KEYS.activeStudio)).trim(); } catch (error) {}
    }
    var previousSuppression = suppressAutosave;
    function preservePendingScenePanel() {
      if (Array.isArray(pendingScenePanelItems)) {
        write(CONFIG_KEYS.scenePanelItems, pendingScenePanelItems);
        // Nova Edit is a sibling route, so React may still have a queued
        // default-state update from the unmounted StudioView. Re-emit after
        // restoring the pending handoff so the application converges on the
        // just-written Nova row before the explicit save reads localStorage.
        window.dispatchEvent(new Event("storage"));
      }
    }
    suppressAutosave = true;
    window.clearTimeout(saveTimer);
    saveTimer = null;
    var queuedSave = saveInFlight;
    saveAgain = false;
    var request = (queuedSave ? queuedSave.catch(function () { return false; }).then(function () {
      if (saveInFlight === queuedSave) saveInFlight = null;
    }) : Promise.resolve()).then(function () {
      // The StudioView may have been unmounted while another autosave
      // advanced the server version. Refresh only the selected workspace
      // record. A full list refresh re-runs active-broadcast reconciliation;
      // while Nova Edit is mounted that reconciliation can temporarily clear
      // selectedWorkspace and downgrade this handoff to browser-local save.
      // Keep the explicit workspace identity and issue one dedicated,
      // versioned save instead of entering the general autosave queue again.
      if (!publicWorkspaceId) {
        // The Nova route can be mounted after the bridge has temporarily
        // cleared its in-memory selection. Resolve the server workspace from
        // the active host broadcast before allowing a browser-local fallback.
        return api("/api/studio/workspaces").then(function (body) {
          var host = activeBroadcast(), hostId = host && text(host.id).trim(), hostTitle = host && text(host.title).trim();
          var candidates = (body && Array.isArray(body.workspaces) ? body.workspaces : []).filter(function (workspace) {
            var saved = workspace && workspace.state && workspace.state.broadcast || {};
            return workspace && ((hostId && (text(workspace.localBroadcastId).trim() === hostId || text(saved.id).trim() === hostId || text(workspace.id).trim() === hostId)) || (hostTitle && sameTitle(hostTitle, saved.title || workspace.title)));
          });
          if (candidates.length !== 1) return null;
          selectedWorkspace = candidates[0];
          publicWorkspaceId = text(selectedWorkspace.id).trim();
          workspaces = workspaces.concat([selectedWorkspace]);
          return selectedWorkspace;
        }).catch(function () { return null; });
      }
      return api("/api/studio/workspaces/" + encodeURIComponent(publicWorkspaceId)).then(function (body) {
        var latest = body && body.workspace;
        if (!latest) throw new Error("The selected Studio could not be refreshed before the Nova handoff.");
        selectedWorkspace = latest;
        var found = false;
        workspaces = workspaces.map(function (item) {
          if (item && item.id === latest.id) { found = true; return latest; }
          return item;
        });
        if (!found) workspaces = workspaces.concat([latest]);
        return latest;
      }).catch(function () { return selectedWorkspace; });
    }).then(function () {
      preservePendingScenePanel();
      if (!selectedWorkspace) return saveCurrent(options);
      var state = stateForSave();
      if (!state) return false;
      setMessage("SAVING...");
      var workspacePath = "/api/studio/workspaces/" + encodeURIComponent(selectedWorkspace.id);
      var finishSavedWorkspace = function (response) {
        selectedWorkspace = response.workspace || selectedWorkspace;
        lastSavedFingerprint = fingerprint();
        workspaces = workspaces.map(function (item) { return item.id === selectedWorkspace.id ? selectedWorkspace : item; });
        setMessage("PROJECT SAVED");
        markBackupOutdated(selectedWorkspace);
        render();
        window.dispatchEvent(new CustomEvent("tpi:workspace-saved", { detail: { workspace: selectedWorkspace, version: selectedWorkspace.version } }));
        void createRecoverySnapshot(selectedWorkspace);
        return true;
      };
      var patchBody = function (expectedVersion) { return JSON.stringify({
        title: state.broadcast.title || selectedWorkspace.title || "Untitled Studio",
        description: state.broadcast.description || "",
        state: state,
        expectedVersion: expectedVersion
      }); };
      return api(workspacePath, {
        method: "PATCH",
        body: patchBody(selectedWorkspace.version)
      }).then(finishSavedWorkspace).catch(function (error) {
        // A background autosave can win the version race after the targeted
        // refresh above. Retry once with the conflict response's latest
        // workspace version while retaining the Nova row captured in `state`.
        var latest = error && error.code === "workspace_conflict" && error.body && error.body.workspace;
        if (!latest) throw error;
        selectedWorkspace = latest;
        return api(workspacePath, { method: "PATCH", body: patchBody(latest.version) }).then(finishSavedWorkspace);
      }).catch(function (error) {
        setMessage("SAVE FAILED — " + describe(error, "The Studio could not be saved."), true);
        keepLocalRecoveryCopy();
        return false;
      });
    });
    publicSaveInFlight = request;
    return request.finally(function () { if (publicSaveInFlight === request) publicSaveInFlight = null; suppressAutosave = previousSuppression; });
  }
  // TPI-STUDIOFLOW-087 Studio collection API for the homepage My Studios
  // section and per-Studio dashboards. All operations route through the same
  // verified switching, saving, and integrity paths as the My Studios menu.
  window.__tpiStudioWorkspace = Object.assign(window.__tpiStudioWorkspace || {}, { currentForBackup: currentStudioForBackup, restoreLocalStudioFromBackup: restoreLocalStudioFromBackup, integrityReport: function () { return selectedWorkspace ? integrityReport(selectedWorkspace) : null; }, lastStatusMessage: function () { return lastMessageState; }, saveCurrent: function (options) { return saveCurrent(Object.assign({ force: true }, options || {})); },      listStudios: function () { return studioEntries(); }, studioTitle: function (key) { return studioTitleForKey(key); }, studioConfiguration: function (key) { return studioConfiguration(key); }, openStudioByKey: function (key) { if (!canChangeStudio()) return false; var target = workspaces.find(function (workspace) { return workspace && (text(workspace.id).trim() === text(key).trim() || text(workspace.localBroadcastId).trim() === text(key).trim()); }); if (target) { openWorkspace(target); return true; } var local = localBroadcastCandidates().find(function (broadcast) { return text(broadcast.id).trim() === text(key).trim(); }); if (local) { openLocalWorkspace(local); return true; } return false; }, createStudio: function (title) { return createStudio(title); }, renameStudioByKey: function (key, title) { var name = text(title).trim().slice(0, 180); if (!name) return Promise.reject(new Error("Enter a Studio name.")); var target = workspaces.find(function (workspace) { return workspace && (text(workspace.id).trim() === text(key).trim() || text(workspace.localBroadcastId).trim() === text(key).trim()); });    if (target) { return saveCurrent({ force: true }).then(function (saved) { if (!saved) throw new Error("The current Studio could not be saved before renaming."); // The workspace list carries no `state`; renaming must PATCH the complete
    // saved configuration, so re-read the full record before writing it back.
    return api("/api/studio/workspaces/" + encodeURIComponent(target.id)).then(function (current) { var record = current && current.workspace ? current.workspace : target; var state = clone(record.state || {}); state.broadcast = Object.assign({}, state.broadcast || {}, { id: text(state.broadcast && state.broadcast.id) || text(record.localBroadcastId) || text(target.localBroadcastId), title: name }); return api("/api/studio/workspaces/" + encodeURIComponent(target.id), { method: "PATCH", body: JSON.stringify({ title: name, state: state, expectedVersion: record.version }) }).then(function (body) { var updated = body.workspace; workspaces = workspaces.map(function (item) { return item.id === updated.id ? updated : item; }); if (selectedWorkspace && selectedWorkspace.id === updated.id) { selectedWorkspace = updated; applyState(updated); } var hostId = text(updated.localBroadcastId).trim(); if (hostId) { var entries = read(KEYS.broadcasts, []); if (Array.isArray(entries)) write(KEYS.broadcasts, entries.map(function (item) { return item && text(item.id).trim() === hostId ? Object.assign({}, item, { title: name }) : item; })); } cacheWorkspaces(); render(); window.dispatchEvent(new CustomEvent("tpi:studios-updated")); return updated; }); }); }); } var broadcast = broadcastById(key); if (!broadcast || text(broadcast.studioId).trim()) return Promise.reject(new Error("That Studio is no longer available.")); var broadcasts = read(KEYS.broadcasts, []).map(function (item) { return item && item.id === broadcast.id ? Object.assign({}, item, { title: name }) : item; }); write(KEYS.broadcasts, broadcasts); var entry = localSnapshot(broadcast.id); if (entry && entry.state) { entry.state.broadcast = Object.assign({}, entry.state.broadcast || {}, { title: name }); try { persistLocalSnapshot(entry.state); } catch (error) {} } render(); window.dispatchEvent(new CustomEvent("tpi:studios-updated")); return Promise.resolve({ id: broadcast.id, title: name }); }, archiveStudioByKey: function (key) { var target = workspaces.find(function (workspace) { return workspace && (text(workspace.id).trim() === text(key).trim() || text(workspace.localBroadcastId).trim() === text(key).trim()); }); if (!target) { setMessage("Only server-saved Studios can be archived.", true); return Promise.reject(new Error("Only server-saved Studios can be archived.")); } return lifecycleStudioRequest("/api/studio/workspaces/" + encodeURIComponent(target.id) + "/archive", target.version, "Project could not be archived.").then(function () { workspaces = workspaces.filter(function (item) { return item.id !== target.id; }); if (selectedWorkspace && selectedWorkspace.id === target.id) selectedWorkspace = null; return refresh().then(function () { window.dispatchEvent(new CustomEvent("tpi:studios-updated")); }); }); }, restoreStudioByKey: function (key) { var target = (archivedWorkspaces || []).concat(deletedWorkspaces || []).find(function (workspace) { return workspace && (text(workspace.id).trim() === text(key).trim() || text(workspace.localBroadcastId).trim() === text(key).trim()); }); if (!target) { setMessage("That Studio is not archived.", true); return Promise.reject(new Error("That Studio is not archived.")); } return lifecycleStudioRequest("/api/studio/workspaces/" + encodeURIComponent(target.id) + "/restore", target.version, "The archived Studio could not be restored.").then(function () { return refresh().then(function () { window.dispatchEvent(new CustomEvent("tpi:studios-updated")); }); }); }, deleteStudioByKey: function (key, options) { return deleteStudioPermanently(key, options); }, studioDeletionInventory: function (key) { return studioDeletionInventory(key); }, blobKeysSharedWithOtherStudios: function (key, candidateKeys) { return blobKeysSharedWithOtherStudios(key, candidateKeys); } });
  window.__tpiStudioWorkspace.saveCurrent = saveCurrentFromPublic;
  window.__tpiStudioWorkspace.saveLayout = saveLayout;
  window.__tpiStudioWorkspace.beginLayoutEdit = beginLayoutEdit;
  window.__tpiStudioWorkspace.cancelLayoutSave = cancelLayoutSave;
  function backupPayload(workspace) { var state = workspace && workspace.state ? workspace.state : stateForSave(); if (!state) return null; var exportedAt = new Date().toISOString(); return { applicationId: "tpi-studioflow", formatVersion: 1, backupType: "workspace-configuration", exportedAt: exportedAt, project: { projectId: text(workspace && workspace.id), projectName: text(workspace && workspace.title) || text(state.broadcast && state.broadcast.title) || "Untitled Studio", createdAt: text(workspace && workspace.createdAt), lastSavedAt: text(workspace && (workspace.updatedAt || workspace.lastOpenedAt)) || exportedAt }, workspace: { title: text(workspace && workspace.title) || text(state.broadcast && state.broadcast.title) || "Untitled Studio", description: text(workspace && workspace.description) || text(state.broadcast && state.broadcast.description) || "", state: state } }; }
  function downloadBackup(payload) { if (!payload) { setMessage("Select or create a project before exporting.", true); return; } var blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" }), url = URL.createObjectURL(blob), anchor = document.createElement("a"), slug = String(payload.workspace.title || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "project"; anchor.href = url; anchor.download = "tpi-studioflow-" + slug + "-project-backup.json"; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url); savePortableState(text(payload.project && payload.project.projectId) || text(selectedWorkspace && selectedWorkspace.id), { status: "BACKUP PREPARED — CONFIRM FILE SAVED", preparedVersion: Number(selectedWorkspace && selectedWorkspace.version) || null, lastError: null }); }
  function exportCurrent() {
    if (selectedWorkspace) {
      downloadBackup(backupPayload(selectedWorkspace));
      return;
    }
    var state = stateForSave(), broadcast = state && state.broadcast || {}, title = text(broadcast.title).trim();
    if (!state || !title) {
      setMessage("Select or create a project before exporting.", true);
      return;
    }
    downloadBackup({ applicationId: "tpi-studioflow", formatVersion: 1, backupType: "workspace-configuration", exportedAt: new Date().toISOString(), project: { projectId: text(broadcast.id) || "browser-local", projectName: title, createdAt: "", lastSavedAt: new Date().toISOString() }, workspace: { title: title, description: text(broadcast.description), state: state } });
    setMessage("BACKUP PREPARED — CONFIRM FILE SAVED");
  }
  function backupIdentity() { var current = window.__tpiStudioWorkspace && typeof window.__tpiStudioWorkspace.currentForBackup === "function" ? window.__tpiStudioWorkspace.currentForBackup() : null; return { id: text(selectedWorkspace && selectedWorkspace.id) || text(current && current.id), version: Number(selectedWorkspace && selectedWorkspace.version) || Number(current && current.version) || null }; }
  function confirmPortableBackup() { var identity = backupIdentity(); if (!identity.id) { setMessage("Select a project before confirming a backup.", true); return; } savePortableState(identity.id, { status: "BACKUP CURRENT", confirmedVersion: identity.version, preparedVersion: identity.version, lastError: null }); setMessage("BACKUP CURRENT"); }
  function backupCompleteProject() {
    var identity = backupIdentity();
    if (!identity.id) { setMessage("Select a project before starting a complete backup.", true); return; }
    var backup = window.__tpiStudioBackup;
    if (!backup || typeof backup.backupNow !== "function") { savePortableState(identity.id, { status: "BACKUP FAILED", lastError: "Complete backup integration is unavailable." }); return; }
    var capabilities = typeof backup.capabilities === "function" ? backup.capabilities() : {};
    var currentSettings = typeof backup.readSettings === "function" ? backup.readSettings(identity.id) : null;
    if (!capabilities.automaticFolderBackup || !currentSettings || !currentSettings.destinationName) {
      if (typeof backup.portableBackupNow !== "function") { savePortableState(identity.id, { status: "BACKUP FAILED", lastError: "Portable complete-backup integration is unavailable." }); setMessage("Complete media backup is unavailable in this browser.", true); return; }
      setMessage("PREPARING COMPLETE BACKUP...");
      backup.portableBackupNow().then(function (result) { savePortableState(identity.id, { status: "BACKUP PREPARED — CONFIRM FILE SAVED", preparedVersion: Number(result && result.manifest && result.manifest.configurationVersion) || identity.version, lastError: null }); setMessage("BACKUP PREPARED — CONFIRM FILE SAVED"); }).catch(function (error) { savePortableState(identity.id, { status: "BACKUP FAILED", failedAt: new Date().toISOString(), lastError: error && error.message ? error.message : "Complete backup failed." }); setMessage(error && error.message ? error.message : "Complete backup failed.", true); });
      return;
    }
    backup.backupNow({ force: true }).then(function (result) { if (result && result.manifest) { savePortableState(identity.id, { status: "BACKUP CURRENT", confirmedVersion: Number(result.manifest.configurationVersion) || identity.version, preparedVersion: Number(result.manifest.configurationVersion) || identity.version, lastError: null }); } }).catch(function (error) { savePortableState(identity.id, { status: "BACKUP FAILED", failedAt: new Date().toISOString(), lastError: error && error.message ? error.message : "Complete backup failed." }); });
  }
  function snapshotApi(workspaceId, options) { return api("/api/studio/workspaces/" + encodeURIComponent(workspaceId) + "/snapshots", options); }
  function snapshotDetailApi(workspaceId, snapshotId) { return api("/api/studio/workspaces/" + encodeURIComponent(workspaceId) + "/snapshots/" + encodeURIComponent(snapshotId)); }
  function createRecoverySnapshot(workspace) { if (!workspace || !workspace.id || !workspace.version) return Promise.resolve(false); return snapshotApi(workspace.id, { method: "POST", body: JSON.stringify({ expectedVersion: workspace.version }) }).then(function (body) { window.dispatchEvent(new CustomEvent("tpi:workspace-snapshot-created", { detail: body.snapshot || null })); return true; }).catch(function (error) { window.dispatchEvent(new CustomEvent("tpi:workspace-snapshot-failed", { detail: { error: error } })); return false; }); }
  function closeRecoveryDialog() { var dialog = document.getElementById("tpi-recovery-snapshots-dialog"); if (dialog) dialog.remove(); }
  function showRecoverySnapshots() { if (!selectedWorkspace) { setMessage("Select a project before viewing recovery snapshots.", true); return; } snapshotApi(selectedWorkspace.id).then(function (body) { var snapshots = Array.isArray(body.snapshots) ? body.snapshots : []; closeRecoveryDialog(); var backdrop = document.createElement("div"); backdrop.id = "tpi-recovery-snapshots-dialog"; backdrop.className = "tpi-studio-dialog-backdrop"; var rows = snapshots.length ? snapshots.map(function (snapshot) { return "<div class=\"tpi-recovery-row\"><div><strong>" + String(snapshot.title || "Untitled Studio").replace(/[<>&\"']/g, "") + "</strong><small>Version " + String(snapshot.version || "—") + " · " + String(snapshot.createdAt || "").replace(/[<>&\"']/g, "") + "</small></div><button type=\"button\" data-snapshot-id=\"" + String(snapshot.snapshotId || "").replace(/[^A-Za-z0-9._:-]/g, "") + "\">Restore as New</button></div>"; }).join("") : "<p class=\"tpi-recovery-empty\">No recovery snapshots are available yet.</p>"; backdrop.innerHTML = "<div class=\"tpi-studio-dialog\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"tpi-recovery-title\"><div class=\"tpi-studio-dialog-header\"><h2 id=\"tpi-recovery-title\">Recovery Snapshots</h2><button type=\"button\" class=\"tpi-studio-dialog-close\" aria-label=\"Close\">×</button></div><p class=\"tpi-recovery-note\">Snapshots are server-backed configuration copies. Restore always creates a new Studio.</p><div class=\"tpi-recovery-list\">" + rows + "</div></div>"; document.body.appendChild(backdrop); backdrop.querySelector(".tpi-studio-dialog-close").addEventListener("click", closeRecoveryDialog); backdrop.addEventListener("click", function (event) { if (event.target === backdrop) closeRecoveryDialog(); }); backdrop.querySelectorAll("[data-snapshot-id]").forEach(function (button) { button.addEventListener("click", function () { restoreRecoverySnapshot(button.dataset.snapshotId); }); }); }).catch(function (error) { setMessage(describe(error, "Recovery snapshots could not be loaded."), true); }); }
  function restoreRecoverySnapshot(snapshotId) { if (!selectedWorkspace || !snapshotId) return; snapshotDetailApi(selectedWorkspace.id, snapshotId).then(function (body) { var snapshot = body && body.snapshot, workspace = snapshot && snapshot.workspace; if (!workspace || !workspace.state) throw new Error("The recovery snapshot is invalid."); if (!window.confirm("Restore " + (workspace.title || "this project") + " as a new Studio? The current project will not be overwritten.")) return; var state = clone(workspace.state); return createStudio(workspace.title, state).then(function () { closeRecoveryDialog(); setMessage("Recovery snapshot restored as a new Studio."); }); }).catch(function (error) { setMessage(describe(error, "The recovery snapshot could not be restored."), true); }); }
  function validateBackup(raw) { if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("The backup must be a JSON object."); if (raw.applicationId !== "tpi-studioflow" || raw.backupType !== "workspace-configuration") throw new Error("This file is not a supported StudioFlow workspace backup."); if (raw.formatVersion !== 1 || !raw.workspace || typeof raw.workspace !== "object" || !raw.workspace.state) throw new Error("This workspace backup version is not supported."); ["ownerId", "owner_id", "workspaceId", "workspace_id", "serverId", "server_id"].forEach(function (key) { if (Object.prototype.hasOwnProperty.call(raw, key) || Object.prototype.hasOwnProperty.call(raw.workspace, key)) throw new Error("Protected server ownership fields are not accepted in backups."); }); if (!text(raw.workspace.title).trim()) throw new Error("The backup is missing a Studio title."); return raw; }
  function importBackupFile(file) { if (!file) return; if (file.size > 1024 * 1024) { setMessage("Backup files must be 1 MB or smaller.", true); return; } var reader = new FileReader(); reader.onload = function () { try { var backup = validateBackup(JSON.parse(String(reader.result || ""))); if (!window.confirm("Import this configuration as a new Studio? Existing workspaces and recordings will not be overwritten.")) return; var newId = "imported-" + uuid("studio"), state = clone(backup.workspace.state); state.broadcast = state.broadcast && typeof state.broadcast === "object" ? state.broadcast : {}; state.broadcast.id = newId; delete state.broadcast.tpiSync; api("/api/studio/workspaces", { method: "POST", body: JSON.stringify({ localBroadcastId: newId, title: text(backup.workspace.title).slice(0, 180), description: text(backup.workspace.description).slice(0, 1000), state: state }) }).then(function () { setMessage("Studio configuration imported. No recording files were imported."); return refresh(); }).catch(function (error) { setMessage(describe(error, "The Studio backup could not be read."), true); }); } catch (error) { setMessage(error && error.message ? error.message : "The Studio backup could not be read.", true); } }; reader.onerror = function () { setMessage("The Studio backup could not be read.", true); }; reader.readAsText(file); }
  function fingerprint() { var state = stateForSave(); return state ? JSON.stringify(state) : ""; }
  function cacheWorkspaces() { write(KEYS.workspaceCache, { active: workspaces, deleted: deletedWorkspaces, selectedId: selectedWorkspace && selectedWorkspace.id, cachedAt: new Date().toISOString() }); }
  function selectedLabel(workspace) { return workspace ? "Studio " + (workspace.studioNumber || "—") + ": " + (workspace.title || "Untitled Studio") : "Select a Studio"; }
  function localStudioLabel() { var broadcast = activeBroadcast(), title = text(broadcast && broadcast.title).trim(); return title ? "Current Studio: " + title : ""; }
  function sameTitle(left, right) { return text(left).trim() !== "" && text(left).trim() === text(right).trim(); }
  function activeWorkspaceCandidate() { var hostBroadcast = activeBroadcast(); if (!hostBroadcast || !text(hostBroadcast.id).trim()) return null; var matches = workspaces.filter(function (workspace) { var savedBroadcast = workspace && workspace.state && workspace.state.broadcast || {}; var identityMatches = text(workspace.localBroadcastId) === text(hostBroadcast.id) || text(savedBroadcast.id) === text(hostBroadcast.id) || text(workspace.id) === text(hostBroadcast.id); var titleMatches = sameTitle(hostBroadcast.title, savedBroadcast.title || workspace.title); return identityMatches && titleMatches; }); return matches.length === 1 ? matches[0] : null; }
  function unmatchedActiveBroadcast() { var hostBroadcast = activeBroadcast(); return hostBroadcast && text(hostBroadcast.id).trim() && !activeWorkspaceCandidate() ? hostBroadcast : null; }
  function selectorLabel(workspace) { if (layoutGuard && layoutGuard.protected) return text(workspace && workspace.title).trim() || text(activeBroadcast() && activeBroadcast().title).trim() || "My Studios"; var hostBroadcast = activeBroadcast(), hostWorkspace = activeWorkspaceCandidate(); if (hostWorkspace) { selectedWorkspace = hostWorkspace; localStorage.setItem(KEYS.activeStudio, hostWorkspace.id); workspace = hostWorkspace; } else if (hostBroadcast && text(hostBroadcast.title).trim()) { var identityMatched = selectedWorkspace && workspaces.some(function (item) { if (!item) return false; var savedBroadcast = item.state && item.state.broadcast || {}; return text(item.id) === text(hostBroadcast.id) || text(item.localBroadcastId) === text(hostBroadcast.id) || text(savedBroadcast.id) === text(hostBroadcast.id); }); if (!identityMatched) selectedWorkspace = null; workspace = { title: hostBroadcast.title }; }    var title = text(workspace && workspace.title).trim();
    // A production is never presented as a Studio: its label names the owning
    // Studio first so the homepage and selector never confuse the two.
    if (hostBroadcast && text(hostBroadcast.studioId).trim() && !hostWorkspace) {
      var ownerTitle = studioTitleForKey(hostBroadcast.studioId);
      if (ownerTitle) return ownerTitle + " — " + (title || "Production");
    }
    return title || "My Studios";
  }
  function selectorButtonText(workspace) { var label = selectorLabel(workspace); return (label === "My Studios" ? "My Studios" : "My Studios: " + label) + " ▾"; }
  function restoreMenu(menu) {
    if (!menu) return;
    menu.hidden = true;
    if (panel && menu.parentNode === document.body) panel.appendChild(menu);
    menu.removeAttribute("data-tpi-portal");
    menu.style.position = "";
    menu.style.left = "";
    menu.style.top = "";
    menu.style.width = "";
    menu.style.maxHeight = "";
    menu.style.overflowY = "";
    menu.style.marginTop = "";
    menu.style.zIndex = "";
  }
  function positionMenu(menu) {
    if (!menu || menu.hidden || !menuAnchor || menu.parentNode !== document.body) return;
    var anchor = menuAnchor.getBoundingClientRect(), availableWidth = Math.max(160, window.innerWidth - 16), width = Math.min(Math.max(anchor.width, 280), availableWidth);
    var left = Math.min(Math.max(8, anchor.left), Math.max(8, window.innerWidth - width - 8));
    // Keep the portal below the complete picker/status block so the menu never
    // covers PROJECT SAVED or portable-backup state. Flip above the block only
    // when the viewport cannot fit the menu below it.
    var panelRect = panel && panel.getBoundingClientRect ? panel.getBoundingClientRect() : anchor;
    var top = panelRect.bottom + 6, maxHeight = Math.max(120, window.innerHeight - top - 8);
    if (top + 180 > window.innerHeight && panelRect.top > 180) { maxHeight = Math.max(120, panelRect.top - 14); top = Math.max(8, panelRect.top - Math.min(420, maxHeight) - 6); }
    menu.style.position = "fixed";
    menu.style.left = left + "px";
    menu.style.top = top + "px";
    menu.style.width = width + "px";
    menu.style.maxHeight = maxHeight + "px";
    menu.style.overflowY = "auto";
    menu.style.marginTop = "0";
    menu.style.zIndex = "2147483647";
  }
  function openMenu(menu, anchor) {
    if (!menu || !anchor) return;
    menuAnchor = anchor;
    if (menu.parentNode !== document.body) document.body.appendChild(menu);
    menu.setAttribute("data-tpi-portal", "true");
    menu.hidden = false;
    positionMenu(menu);
  }
  function closeMenus() { restoreMenu(selectorMenu); restoreMenu(manageMenu); menuAnchor = null; if (selector) selector.setAttribute("aria-expanded", "false"); }
  function button(label, action, className) { var item = document.createElement("button"); item.type = "button"; item.textContent = label; item.dataset.action = action; if (className) item.className = className; return item; }
  function render() { if (!panel) return; var activeLabel = selectorLabel(selectedWorkspace), currentLocalLabel = localStudioLabel(), localCandidates = localBroadcastCandidates(); selector.textContent = selectorButtonText(selectedWorkspace); selector.setAttribute("aria-label", "My Studios — select studio: " + activeLabel); while (selectorMenu.firstChild) selectorMenu.removeChild(selectorMenu.firstChild); var selectorHeading = document.createElement("div"); selectorHeading.className = "tpi-studio-menu-heading"; selectorHeading.textContent = workspaces.length ? "Choose a Studio" : "My Studios"; selectorMenu.appendChild(selectorHeading); localCandidates.forEach(function (broadcast) { var localItem = button("Browser-only: " + text(broadcast.title), "open-local"); localItem.dataset.broadcastId = broadcast.id; localItem.className = !selectedWorkspace && text(read(KEYS.active, "")).trim() === text(broadcast.id).trim() ? "selected secondary" : "secondary"; localItem.title = "This Studio is saved in this browser only. Switching is allowed only after local persistence is verified."; selectorMenu.appendChild(localItem); }); if (!localCandidates.length && !workspaces.length && currentLocalLabel) { var localItem = button(currentLocalLabel, "noop", "selected secondary"); localItem.disabled = true; localItem.setAttribute("aria-current", "true"); localItem.title = "This studio is currently loaded in this browser. Save it to My Studios to make it server-persistent."; selectorMenu.appendChild(localItem); selectorMenu.appendChild(button("Save Current Studio to My Studios", "save-local", "create")); } workspaces.forEach(function (workspace) { var item = button(selectedLabel(workspace), "open"); item.dataset.workspaceId = workspace.id; item.className = workspace.id === (selectedWorkspace && selectedWorkspace.id) ? "selected" : ""; selectorMenu.appendChild(item); }); if (!workspaces.length) selectorMenu.appendChild(button("No server-saved Studios yet", "noop", "secondary")); selectorMenu.appendChild(button("Create New Studio", "create", "create")); if (deletedWorkspaces.length) selectorMenu.appendChild(button("Recently Deleted Studios", "deleted", "secondary")); selectorMenu.appendChild(button("Studio Menu", "menu", "secondary")); while (manageMenu.firstChild) manageMenu.removeChild(manageMenu.firstChild); var manageHeading = document.createElement("div"); manageHeading.className = "tpi-studio-menu-heading"; manageMenu.appendChild(manageHeading); manageHeading.textContent = "Studio Menu"; if (!selectedWorkspace && currentLocalLabel) manageMenu.appendChild(button("Save Current Studio to My Studios", "save-local", "create")); manageMenu.appendChild(button("Save Project", "save")); manageMenu.appendChild(button("Export Project", "export")); manageMenu.appendChild(button("Backup Complete Project", "complete-backup")); manageMenu.appendChild(button("Confirm Portable Backup Saved", "confirm-backup")); manageMenu.appendChild(button("Restore Complete Backup", "restore-complete")); manageMenu.appendChild(button("Import Project Configuration", "import")); manageMenu.appendChild(button("View Recovery Snapshots", "snapshots")); manageMenu.appendChild(button("Refresh Project Library", "refresh")); manageMenu.appendChild(button("Rename Project", "rename")); manageMenu.appendChild(button("Duplicate Project", "duplicate")); manageMenu.appendChild(button("Delete Project", "delete", "danger")); updateBackupMessage(); cacheWorkspaces(); }
  var rawRender = render, lastMenuFingerprint = "";
  render = function () {
    if (!panel) return rawRender();
    var signature = JSON.stringify({
      selected: selectedWorkspace && [selectedWorkspace.id, selectedWorkspace.title, selectedWorkspace.version],
      activeLabel: selectorLabel(selectedWorkspace),
      localLabel: localStudioLabel(),
      activeBroadcast: text(read(KEYS.active, "")),
      local: localBroadcastCandidates().map(function (item) { return [item.id, item.title]; }),
      workspaces: workspaces.map(function (item) { return [item.id, item.title, item.version, item.localBroadcastId]; }),
      deleted: deletedWorkspaces.map(function (item) { return [item.id, item.title, item.version]; }),
      selectorMenu: selectorMenu && selectorMenu.textContent,
      manageMenu: manageMenu && manageMenu.textContent
    });
    if (signature === lastMenuFingerprint) return;
    lastMenuFingerprint = signature;
    rawRender();
    window.dispatchEvent(new CustomEvent("tpi:studios-updated"));
  };
  function showPrompt(title, initial, callback) { var value = window.prompt(title, initial || ""); if (value !== null && text(value).trim()) callback(text(value).trim().slice(0, 180)); }
  function closeCreateDialog() { var existing = document.getElementById("tpi-create-studio-dialog"); if (existing) existing.remove(); }
  function showCreateDialog() { closeCreateDialog(); var backdrop = document.createElement("div"); backdrop.id = "tpi-create-studio-dialog"; backdrop.className = "tpi-studio-dialog-backdrop"; backdrop.innerHTML = "<div class=\"tpi-studio-dialog\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"tpi-create-studio-title\"><div class=\"tpi-studio-dialog-header\"><h2 id=\"tpi-create-studio-title\">Create New Studio</h2><button type=\"button\" class=\"tpi-studio-dialog-close\" aria-label=\"Close\">×</button></div><label class=\"tpi-studio-dialog-label\" for=\"tpi-studio-name\">Studio Name</label><input id=\"tpi-studio-name\" class=\"tpi-studio-dialog-input\" type=\"text\" maxlength=\"180\" autocomplete=\"off\" placeholder=\"e.g. Main Studio\"><p class=\"tpi-studio-dialog-error\" role=\"alert\" hidden></p><div class=\"tpi-studio-dialog-actions\"><button type=\"button\" class=\"tpi-studio-dialog-cancel\">Cancel</button><button type=\"button\" class=\"tpi-studio-dialog-submit\">Create Studio</button></div></div>"; document.body.appendChild(backdrop); var dialog = backdrop.querySelector(".tpi-studio-dialog"), input = backdrop.querySelector("#tpi-studio-name"), error = backdrop.querySelector(".tpi-studio-dialog-error"), submit = backdrop.querySelector(".tpi-studio-dialog-submit"); function submitDialog() { var title = text(input.value).trim().slice(0, 180); if (!title) { error.textContent = "Enter a Studio name."; error.hidden = false; input.focus(); return; } submit.disabled = true; error.hidden = true; closeMenus(); createStudio(title).then(closeCreateDialog).catch(function (reason) { error.textContent = describe(reason, "Studio creation failed. Your current Studio was not changed."); error.hidden = false; submit.disabled = false; input.focus(); }); } backdrop.addEventListener("click", function (event) { if (event.target === backdrop) closeCreateDialog(); }); backdrop.querySelector(".tpi-studio-dialog-close").addEventListener("click", closeCreateDialog); backdrop.querySelector(".tpi-studio-dialog-cancel").addEventListener("click", closeCreateDialog); submit.addEventListener("click", submitDialog); input.addEventListener("keydown", function (event) { if (event.key === "Enter") { event.preventDefault(); submitDialog(); } if (event.key === "Escape") closeCreateDialog(); }); dialog.addEventListener("keydown", function (event) { if (event.key === "Escape") closeCreateDialog(); }); window.setTimeout(function () { input.focus(); }, 0); }
  function canChangeStudio() { if (window.__tpiLayoutSaveGuard && window.__tpiLayoutSaveGuard.protected) { setMessage("Finish or cancel the layout edit before switching Studios.", true); return false; } if (productionLock()) { setMessage("Studio switching is unavailable while a recording or livestream is active. Finish the production before switching Studios.", true); return false; } return true; }
  function applyState(saved) { if (window.__tpiLayoutSaveGuard && window.__tpiLayoutSaveGuard.protected) return; var state = saved && saved.state ? saved.state : saved || {}, broadcast = state.broadcast || {}, broadcasts = read(KEYS.broadcasts, []); if (!Array.isArray(broadcasts)) broadcasts = []; var broadcastId = text(broadcast.id) || text(saved.localBroadcastId) || text(saved.id) || uuid("studio"), restored = broadcasts.find(function (item) { return item && item.id === broadcastId; }); if (!restored) { if (tombstonedStudioIds()[text(broadcastId).trim()]) return; restored = { id: broadcastId, kind: "live" }; broadcasts.push(restored); } restored.title = broadcast.title || saved.title || restored.title || "Untitled Studio"; restored.description = broadcast.description || saved.description || restored.description || ""; if (broadcast.status) restored.status = broadcast.status; restored.scheduledAt = broadcast.scheduledAt || null; write(KEYS.broadcasts, broadcasts); localStorage.setItem(KEYS.active, JSON.stringify(restored.id)); var settings = state.settings || {}; if (settings.programOrientation) localStorage.setItem(CONFIG_KEYS.programOrientation, settings.programOrientation); var prefPatch = {}, storagePatch = {}; if (settings.recordBackstageAutomatically !== undefined) prefPatch.recordBackstageAutomatically = settings.recordBackstageAutomatically === true; if (settings.resumeBackstageAfterShow !== undefined) prefPatch.resumeBackstageAfterShow = settings.resumeBackstageAfterShow === true; if (settings.recordingDestination !== undefined) storagePatch.recordingDestination = settings.recordingDestination === "folder" ? "folder" : "browser"; if (settings.keepLocalBackup !== undefined) storagePatch.keepLocalBackup = settings.keepLocalBackup !== false; if (settings.saveAutomatically !== undefined) storagePatch.saveAutomatically = settings.saveAutomatically === true; if (Object.keys(prefPatch).length) write(KEYS.preferences, Object.assign(read(KEYS.preferences, {}) || {}, prefPatch)); if (Object.keys(storagePatch).length)        write(KEYS.storage, Object.assign(read(KEYS.storage, {}) || {}, storagePatch));
    Object.keys(CONFIG_KEYS).forEach(function (name) { if (state.configuration && state.configuration[name] !== undefined) write(CONFIG_KEYS[name], state.configuration[name]); });
    // TPI-STUDIOFLOW-135: a snapshot saved before the panel was stored must not
    // leave the previously open Studio's Scene rows in place. The account
    // snapshot is authoritative, so the browser copy is reset to this Studio's
    // own default panel: intro, its own Scenes, outro. The application derives
    // that same panel for a snapshot without one, so display and storage agree,
    // and no other Studio's rows can survive the switch.
    if (!state.configuration || state.configuration.scenePanelItems === undefined) write(CONFIG_KEYS.scenePanelItems, defaultScenePanelItemsFor(state.configuration && state.configuration.studioScenes));
    localStorage.setItem(KEYS.activeStudio, saved.id); localStorage.setItem(KEYS.route, JSON.stringify("studio")); lastSeenActiveBroadcastId = text(broadcastId).trim(); window.dispatchEvent(new Event("storage")); }
  function hydrateWorkspace(workspace) { if (!workspace || (window.__tpiLayoutSaveGuard && window.__tpiLayoutSaveGuard.protected)) return; window.clearTimeout(saveTimer); saveTimer = null; suppressAutosave = true; try { applyState(workspace); lastSavedFingerprint = fingerprint(); } finally { suppressAutosave = false; } window.dispatchEvent(new CustomEvent("tpi:workspace-hydrated", { detail: { workspace: workspace } })); }
  // `options.background` marks activations the owner did not ask for — the
  // boot-time Studio replay and active-identity convergence. The application
  // applies their state but never lets them navigate the owner out of the view
  // they chose; every explicit switch/create/restore stays foreground.
  function activateReactWorkspace(workspace, options) { var state = workspace && workspace.state || {}, broadcast = state.broadcast || {}, broadcastId = text(broadcast.id) || text(workspace && workspace.localBroadcastId) || text(workspace && workspace.id), activate = window.__tpiStudioFlowActivateBroadcast; if (layoutGuard && layoutGuard.protected) return Promise.resolve({ ok: false, reason: "Finish or cancel the layout edit before switching Studios." }); if (!broadcastId || typeof activate !== "function") return Promise.resolve({ ok: false, reason: "The StudioFlow application could not confirm the selected Studio." }); activationInFlight += 1; return Promise.resolve().then(function () { return activate({ workspaceId: text(workspace && workspace.id), broadcastId: broadcastId, title: text(workspace && workspace.title), configuration: state.configuration || {}, background: !!(options && options.background) }); }).then(function (result) { return result && result.ok === true ? result : { ok: false, reason: result && result.reason || "The StudioFlow application did not activate the selected Studio." }; }).finally(function () { activationInFlight -= 1; }); }
  function selectWorkspace(workspace, reload, options) { if (!workspace || !canChangeStudio()) return Promise.resolve("locked"); activationInFlight += 1; window.clearTimeout(saveTimer); saveTimer = null; var requestGeneration = ++workspaceSwitchGeneration, previousWorkspace = selectedWorkspace, selectionLayoutEpoch = layoutGuard.epoch; selectedWorkspace = workspace; localStorage.setItem(KEYS.activeStudio, workspace.id); render(); return api("/api/studio/workspaces/" + encodeURIComponent(workspace.id)).then(function (body) { if (requestGeneration !== workspaceSwitchGeneration || layoutGuard.protected || selectionLayoutEpoch !== layoutGuard.epoch) return false; var hydrated = body.workspace || workspace; selectedWorkspace = hydrated; hydrateWorkspace(hydrated); return activateReactWorkspace(hydrated, options).then(function (result) { if (requestGeneration !== workspaceSwitchGeneration || layoutGuard.protected || selectionLayoutEpoch !== layoutGuard.epoch) return false; if (!result.ok) throw new Error(result.reason || "The selected Studio could not be activated."); setMessage("PROJECT SAVED"); updateBackupMessage(); render(); return true; }); }).catch(function (error) { if (requestGeneration !== workspaceSwitchGeneration || layoutGuard.protected || selectionLayoutEpoch !== layoutGuard.epoch) return false; if (previousWorkspace && previousWorkspace.id !== workspace.id) { selectedWorkspace = previousWorkspace; hydrateWorkspace(previousWorkspace); void activateReactWorkspace(previousWorkspace, options); } setMessage(describe(error, "Studio could not be opened."), true); render(); return false; }).finally(function () { activationInFlight -= 1; }); }
  function saveLocalStudio() { if (!canChangeStudio()) return; var active = activeBroadcast(); if (active && active.isProduction === true) { setMessage("This is a production, not a Studio. Use Create New Studio in My Studios to make a Studio.", true); return; } var state = stateForSave(), broadcast = state && state.broadcast, title = text(broadcast && broadcast.title).trim() || "Untitled Studio"; if (!state || !broadcast || !text(broadcast.id).trim()) { setMessage("SAVE FAILED", true); return; } if (!window.confirm("Save " + title + " to My Studios? This creates a server-backed configuration copy; recording files remain in browser storage.")) return; if (localStudioIdentity === text(broadcast.id).trim()) localStudioIdentity = ""; activationInFlight += 1; setMessage("SAVING..."); api("/api/studio/workspaces", { method: "POST", body: JSON.stringify({ localBroadcastId: text(broadcast.id), title: title.slice(0, 180), description: text(broadcast.description).slice(0, 1000), state: state }) }).then(function (body) { selectedWorkspace = body.workspace; localStorage.setItem(KEYS.activeStudio, selectedWorkspace.id); hydrateWorkspace(selectedWorkspace); setMessage("PROJECT SAVED"); void createRecoverySnapshot(selectedWorkspace); return refresh().then(function () { selectWorkspace(selectedWorkspace, true); }); }).catch(function (error) { setMessage(describe(error, "Project could not be saved to My Studios."), true); }).finally(function () { activationInFlight -= 1; }); }
  function defaultStudioState(title, id) { return { broadcast: { id: id, title: title, description: "", status: "draft", visibility: "private" }, settings: { programOrientation: "landscape", recordingDestination: "browser", keepLocalBackup: true, saveAutomatically: true, recordBackstageAutomatically: false, resumeBackstageAfterShow: true }, recording: { localLibraryCount: 0, incompleteSessionCount: 0, storageMode: "browser" }, configuration: { selectedBackground: "default", activeSceneId: "scene-1", showLogo: true, logoPlacement: "top-right", styleSettings: { accentColor: "#1266e3", brandPreset: "studioflow", cameraFallbackStyle: "standard", fontFamily: "theme", nameplateStyle: "rounded", roundedCorners: true, showDisplayNames: true, showHeadlines: true, textSize: "default", theme: "bubble" }, widgetSettings: { showClock: false, showElapsed: false, showCountdown: false, placement: "bottom-right" }, generalSettings: { resolution: "1080p", orientation: "landscape" }, guestPermissionSettings: { canStreamToOwnDestination: false, canSeeViewerComments: true, playEntrySound: false, mustAuthenticate: false, canControlSlides: false }, customBackground: null, customLogo: null, overlayAssets: [], activeOverlayId: null, videoClips: { intro: null, outro: null }, videoClipSlots: [], programOrientation: "landscape", videoTimerTheme: "classic", videoTimerDuration: 20, backgroundMusic: null, backgroundMusicSlots: [], backgroundMusicLoop: true, backgroundMusicVolume: 0.42, customSounds: [], customSound: null, soundVolume: 0.72, studioScenes: [{ id: "intro", kind: "intro", title: "Intro Video" }, { id: "scene-1", kind: "demo", title: "Scene 1", layout: "Speaker view" }, { id: "scene-2", kind: "demo", title: "Scene 2", layout: "Group discussion" }, { id: "outro", kind: "outro", title: "Outro Video" }], customLayouts: [], scenePanelItems: [{ id: "intro", kind: "intro", title: "Intro Video", sceneId: "intro", opening: true }, { id: "scene:scene-1", kind: "scene", title: "Scene 1", sceneId: "scene-1" }, { id: "scene:scene-2", kind: "scene", title: "Scene 2", sceneId: "scene-2" }, { id: "outro", kind: "outro", title: "Outro Video", sceneId: "outro", closing: true }], sceneMusicAssignments: {}, bannerScrollTicker: { enabled: false, text: "", position: "bottom" } } }; }
  function createStudio(title, sourceState) { if (!canChangeStudio()) return Promise.reject(new Error("Finish or cancel the layout edit before creating a Studio.")); var id = uuid("studio"), state = sourceState ? clone(sourceState) : defaultStudioState(title, id), previousSuppression = suppressAutosave; window.clearTimeout(saveTimer); saveTimer = null; state = clone(state); state.broadcast = state.broadcast || {}; state.broadcast.id = id; state.broadcast.title = title || state.broadcast.title || "Untitled Studio"; state.broadcast.description = sourceState ? text(state.broadcast.description) : ""; state.broadcast.status = "draft"; activationInFlight += 1; suppressAutosave = true; return api("/api/studio/workspaces", { method: "POST", body: JSON.stringify({ localBroadcastId: id, title: text(state.broadcast.title).slice(0, 180), description: text(state.broadcast.description).slice(0, 1000), state: state }) }).then(function (body) { var created = body.workspace; if (!created || !created.id) throw new Error("The new Studio was created without a usable identity."); selectedWorkspace = created; localStorage.setItem(KEYS.activeStudio, created.id); hydrateWorkspace(created); return activateReactWorkspace(created).then(function (result) { if (!result.ok) throw new Error(result.reason || "The new Studio could not be activated."); setMessage("Project created and saved."); void createRecoverySnapshot(created); return refresh().then(function () { var current = workspaces.find(function (item) { return item.id === created.id; }) || created; return selectWorkspace(current, true); }); }); }).catch(function (error) { setMessage(describe(error, "Project could not be created."), true); throw error; }).finally(function () { suppressAutosave = previousSuppression; activationInFlight -= 1; }); }
  function saveLocalCurrent(options) { options = options || {}; var initial = stateForSave(), initialBroadcast = initial && initial.broadcast, expectedId = text(initialBroadcast && initialBroadcast.id).trim(); if (!initial || !expectedId || text(read(KEYS.active, "")).trim() !== expectedId) { setMessage("SAVE FAILED", true); return Promise.resolve(false); } if (saveInFlight) { saveAgain = true; return saveInFlight.then(function (saved) { return saved ? saveLocalCurrent(options) : false; }); } setMessage("SAVING LOCAL..."); var request = waitForPersistence().then(function () { var state = stateForSave(), broadcast = state && state.broadcast; if (!state || !broadcast || text(broadcast.id).trim() !== expectedId || text(read(KEYS.active, "")).trim() !== expectedId) throw new Error("The active browser-local Studio changed before it could be saved."); return verifyLocalPersistence(expectedId, state).then(function () { persistLocalSnapshot(state); return state; }); }).then(function (state) { lastSavedFingerprint = JSON.stringify(state); setMessage("PROJECT SAVED LOCALLY"); render(); window.dispatchEvent(new CustomEvent("tpi:workspace-saved", { detail: { storage: "browser-local", localBroadcastId: expectedId, state: state } })); return true; }).catch(function (error) { setMessage("SAVE FAILED — " + (error && error.message ? error.message : "The browser-local Studio could not be saved."), true); keepLocalRecoveryCopy(); return false; }); saveInFlight = request; return request.finally(function () { if (saveInFlight === request) saveInFlight = null; if (saveAgain) { saveAgain = false; scheduleAutosave(); } }); }
  function saveCurrent(options) { options = options || {}; if (window.__tpiLayoutSaveGuard && window.__tpiLayoutSaveGuard.protected) return Promise.resolve(false); var state = stateForSave(); if (!state) { if (lastIntegrityError || options.manual) setMessage("SAVE FAILED" + (lastIntegrityError ? " — " + lastIntegrityError.message : ""), true); if (lastIntegrityError) keepLocalRecoveryCopy(); return Promise.resolve(false); } if (!selectedWorkspace) return saveLocalCurrent(options); var current = fingerprint(); if (!options.force && current === lastSavedFingerprint) { setMessage("PROJECT SAVED"); return Promise.resolve(true); } if (saveInFlight) { saveAgain = true; return saveInFlight.then(function (saved) { return saved ? saveCurrent(options) : false; }); } setMessage("SAVING..."); saveInFlight = api("/api/studio/workspaces/" + encodeURIComponent(selectedWorkspace.id), { method: "PATCH", body: JSON.stringify({ title: state.broadcast.title || selectedWorkspace.title || "Untitled Studio", description: state.broadcast.description || "", state: state, expectedVersion: selectedWorkspace.version }) }).then(function (response) { selectedWorkspace = response.workspace || selectedWorkspace; lastSavedFingerprint = current; workspaces = workspaces.map(function (item) { return item.id === selectedWorkspace.id ? selectedWorkspace : item; }); setMessage("PROJECT SAVED"); markBackupOutdated(selectedWorkspace); render(); window.dispatchEvent(new CustomEvent("tpi:workspace-saved", { detail: { workspace: selectedWorkspace, version: selectedWorkspace && selectedWorkspace.version } })); void createRecoverySnapshot(selectedWorkspace); return true; }).catch(function (error) { setMessage("SAVE FAILED — " + describe(error, "The Studio could not be saved."), true); keepLocalRecoveryCopy(); if (error.body && error.body.workspace) selectedWorkspace = error.body.workspace; return false; }); var request = saveInFlight; return request.finally(function () { if (saveInFlight === request) saveInFlight = null; if (saveAgain) { saveAgain = false; scheduleAutosave(); } }); }
  function scheduleAutosave() { if (suppressAutosave || (window.__tpiLayoutSaveGuard && window.__tpiLayoutSaveGuard.protected) || (!selectedWorkspace && !activeBroadcast()) || productionLock()) return; window.clearTimeout(saveTimer); setMessage("UNSAVED CHANGES"); if (selectedWorkspace) { var portable = portableState(selectedWorkspace.id); if (portable.confirmedVersion || portable.preparedVersion) savePortableState(selectedWorkspace.id, { status: "BACKUP OUTDATED" }); } saveTimer = window.setTimeout(function () { saveTimer = null; if (suppressAutosave || productionLock()) return; setMessage("SAVING..."); saveCurrent({ force: false }); }, 700); }
  function openLocalWorkspace(broadcast) { if (!broadcast || !canChangeStudio()) return; activationInFlight += 1; var previousWorkspace = selectedWorkspace; return api("/api/studio/production/active").then(function (body) { var active = body && body.active; if (active && active.studioWorkspaceId && (!previousWorkspace || active.studioWorkspaceId !== previousWorkspace.id)) { setMessage("Another studio is currently in production.\n\nFinish your active session before switching Studios.", true); return; } return saveCurrent({ force: true }).then(function (saved) { if (!saved) { setMessage("The current Studio could not be saved. It remains active; retry the save before switching.", true); return; } var entry = localSnapshot(text(broadcast.id).trim()), state = entry && entry.state, openedWithDefaults = false; if (!state || !state.broadcast || text(state.broadcast.id).trim() !== text(broadcast.id).trim()) { /* No saved configuration exists for this browser-local Studio. Open it with the default Studio configuration instead of silently reverting to the previously active Studio. */ state = defaultStudioState(text(broadcast.title) || "Untitled Studio", text(broadcast.id).trim()); openedWithDefaults = true; try { persistLocalSnapshot(state); } catch (error) {} } return verifyLocalMedia(state).then(function () { if (layoutGuard.protected) throw new Error("Finish or cancel the layout edit before switching Studios."); selectedWorkspace = null; localStorage.removeItem(KEYS.activeStudio); applyState({ localBroadcastId: broadcast.id, title: broadcast.title, state: state }); localStorage.removeItem(KEYS.activeStudio); return activateReactWorkspace({ localBroadcastId: broadcast.id, title: broadcast.title, state: state }).then(function (result) { if (!result.ok) throw new Error(result.reason || "The browser-local Studio could not be activated."); localStudioIdentity = localBroadcastCandidates().some(function (item) { return text(item.id).trim() === text(broadcast.id).trim(); }) ? text(broadcast.id).trim() : ""; lastSavedFingerprint = JSON.stringify(state);    if (openedWithDefaults) setStickyNotice("No saved configuration was found for this Studio. It opened with the default Studio configuration.");
    else setMessage("BROWSER-LOCAL STUDIO");
    render();
    return true; }); }); }); }).catch(function (error) { if (previousWorkspace) { selectedWorkspace = previousWorkspace; hydrateWorkspace(previousWorkspace); void activateReactWorkspace(previousWorkspace); render(); } setMessage("Studio switch was not completed: " + (error && error.message ? error.message : "The browser-local Studio could not be opened.") + " The current Studio remains active and unchanged.", true); }).finally(function () { activationInFlight -= 1; }); }
  function openWorkspace(workspace) { if (!workspace || !canChangeStudio()) return; activationInFlight += 1; return api("/api/studio/production/active").then(function (body) { var active = body && body.active; if (active && active.studioWorkspaceId && active.studioWorkspaceId !== workspace.id) { setMessage("Another studio is currently in production.\n\nFinish your active session before starting a production in this studio.", true); return; } return saveCurrent({ force: true }).then(function (saved) { if (!saved) { setMessage("The current Studio could not be saved. It remains active; retry the save before switching.", true); return; } selectWorkspace(workspace, true); }); }).catch(function () { setMessage("Production status could not be verified. Studio switching is paused until the active session can be checked.", true); }).finally(function () { activationInFlight -= 1; }); }
  function renameWorkspace() { if (!selectedWorkspace) return; showPrompt("Rename Project", selectedWorkspace.title, function (title) { saveCurrent({ force: true }).then(function (saved) { if (!saved || !selectedWorkspace) return; var state = clone(selectedWorkspace.state || {}); state.broadcast = Object.assign({}, state.broadcast || {}, { id: text(state.broadcast && state.broadcast.id) || text(selectedWorkspace.localBroadcastId), title: title }); api("/api/studio/workspaces/" + encodeURIComponent(selectedWorkspace.id), { method: "PATCH", body: JSON.stringify({ title: title, state: state, expectedVersion: selectedWorkspace.version }) }).then(function (body) { selectedWorkspace = body.workspace; applyState(selectedWorkspace); workspaces = workspaces.map(function (item) { return item.id === selectedWorkspace.id ? selectedWorkspace : item; }); setMessage("Project renamed and saved."); void createRecoverySnapshot(selectedWorkspace); render(); }).catch(function (error) { setMessage(describe(error, "Project could not be renamed."), true); }); }); }); }
  function duplicateWorkspace() { if (!selectedWorkspace || !canChangeStudio()) return; api("/api/studio/workspaces/" + encodeURIComponent(selectedWorkspace.id) + "/duplicate", { method: "POST", body: JSON.stringify({}) }).then(function (body) { setMessage("Studio duplicated as " + selectedLabel(body.workspace) + "."); return refresh().then(function () { selectWorkspace(body.workspace, true); }); }).catch(function (error) { setMessage(describe(error, "Studio could not be duplicated."), true); }); }
    // TPI-STUDIOFLOW-088: permanent Studio deletion. Autosave is suppressed for
  // the operation so its version bumps cannot race the purge marker, a
  // concurrent-change conflict retries once with a fresh version, and every
  // failure is surfaced in the panel status instead of dying silently.
  function findServerWorkspaceEntry(id) {
    return [].concat(workspaces || [], archivedWorkspaces || [], deletedWorkspaces || []).find(function (workspace) {
      return workspace && (text(workspace.id).trim() === id || text(workspace.localBroadcastId).trim() === id);
    }) || null;
  }
  // The cached Studio lists can be stale (a failed refresh, an older tab, or a
  // restored browser profile). Re-read the authoritative server lists before a
  // deletion falls through to the browser-local branch — otherwise a
  // server-backed Studio could be "deleted" locally while its server row
  // survives untouched and the Studio reappears after refresh.
  function reloadWorkspaceLists() {
    return Promise.all([api("/api/studio/workspaces"), api("/api/studio/workspaces?includeDeleted=true"), api("/api/studio/workspaces?includeArchived=true").catch(function () { return { workspaces: [] }; })]).then(function (responses) {
      workspaces = Array.isArray(responses[0].workspaces) ? responses[0].workspaces : [];
      deletedWorkspaces = Array.isArray(responses[1].workspaces) ? responses[1].workspaces : [];
      archivedWorkspaces = Array.isArray(responses[2] && responses[2].workspaces) ? responses[2].workspaces : [];
      cacheWorkspaces();
    });
  }
  // A browser-side production latch can outlive its server session (a wedged
  // request or a closed recording). Verify the authoritative server row before
  // refusing a permanent deletion on a phantom "recording is active" lock.
  function deleteProductionBlock() {
    var locked = "Studio deletion is unavailable while a recording or livestream is active. Finish the production before deleting a Studio.";
    var unchecked = "Studio deletion could not verify the production lock with the server. Nothing was deleted.";
    if (!productionLock()) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var settled = false;
      var timer = window.setTimeout(function () { if (!settled) { settled = true; resolve(unchecked); } }, 10000);
      api("/api/studio/production/active").then(function (body) {
        if (settled) return;
        settled = true; window.clearTimeout(timer);
        if (body && body.active) { resolve(locked); return; }
        if (window.__tpiStudioProductionLock && window.__tpiStudioProductionLock.locked === true) window.__tpiStudioProductionLock = { locked: false, cleared: "stale-latch" };
        resolve(productionLock() ? locked : null);
      }, function () {
        if (settled) return;
        settled = true; window.clearTimeout(timer);
        resolve(unchecked);
      });
    });
  }
  // TPI-STUDIOFLOW-089 §2: pre-deletion inventory. Merges the server's view
  // (Studio-owned productions with sharing analysis, Studio media, recovery
  // snapshots) with the browser-local view (local Productions, saved
  // recordings, snapshot presence, storage location) and pins the version the
  // owner confirms against, so a stale dialog can never delete data it never
  // showed. Read-only.
  // TPI-STUDIOFLOW-132: the server reports each deletion guard as a
  // { code, error } object, but the confirmation dialog renders the guard as
  // its status text. Passing the object through made React throw (error #31:
  // objects are not valid as a child), so the dialog froze on "Preparing the
  // deletion inventory…" and the real reason was never shown. Normalize the
  // guard to its message here; a present guard still disables deletion.
  function studioDeletionGuardMessage(guard) {
    if (!guard) return null;
    if (typeof guard === "string") return text(guard) || null;
    return text(guard.error) || text(guard.code) || "This Studio cannot be deleted yet.";
  }
  function studioDeletionInventory(key) {
    var id = text(key).trim();
    if (!id) return Promise.reject(new Error("Select a Studio."));
    var located = Promise.resolve(findServerWorkspaceEntry(id));
    if (!findServerWorkspaceEntry(id)) {
      located = reloadWorkspaceLists().catch(function () { return null; }).then(function () { return findServerWorkspaceEntry(id); });
    }
    return located.then(function (target) {
      var entry = studioEntries().find(function (item) { return item && (item.key === id || item.workspaceId === id); }) || null;
      var keys = {};
      keys[id] = true;
      if (entry && entry.workspaceId) keys[entry.workspaceId] = true;
      var matches = function (item) { return item && (keys[text(item.studioId).trim()] === true); };
      var allBroadcasts = read(KEYS.broadcasts, []);
      var productions = (Array.isArray(allBroadcasts) ? allBroadcasts : []).filter(function (item) { return matches(item) && item.isProduction === true; });
      var library = read("studioflow.libraryItems", []);
      var recordings = (Array.isArray(library) ? library : []).filter(matches);
      var snapshotPresent = Boolean(localSnapshot(id) || (entry && entry.workspaceId && localSnapshot(entry.workspaceId)));
      var candidates = [];
      productions.forEach(function (item) { [item.recordingBlobKey, item.thumbnailKey, item.sourceMediaKey].forEach(function (blobKey) { if (text(blobKey).trim()) candidates.push(text(blobKey).trim()); }); });
      recordings.forEach(function (item) { [item.recordingBlobKey, item.thumbnailKey, item.sourceMediaKey].forEach(function (blobKey) { if (text(blobKey).trim()) candidates.push(text(blobKey).trim()); }); });
      // Media owned by the Studio's saved configuration (intro/outro clips,
      // backgrounds, logos, overlays, soundboards) counts as Studio media too.
      referencedBlobKeys(studioConfiguration(id)).forEach(function (blobKey) { if (text(blobKey).trim()) candidates.push(text(blobKey).trim()); });
      var shared = blobKeysSharedWithOtherStudios(id, candidates);
      var inventory = {
        key: id,
        workspaceId: entry && entry.workspaceId ? entry.workspaceId : (target ? text(target.id).trim() : null),
        title: entry ? entry.title : (target ? text(target.title).trim() : "Untitled Studio"),
        // TPI-STUDIOFLOW-132: a Studio with no server workspace is browser-local
        // whether or not it has a browser-local recovery snapshot. Reporting
        // "both" here made the deletion dialog wait for a server inventory that
        // can never exist, so an existing browser-only Studio stayed permanently
        // undeletable even with its exact name typed. The snapshot is still
        // disclosed through localRecoverySnapshot below.
        storage: target ? (snapshotPresent ? "both" : "server") : "browser-local",
        version: entry && Number.isSafeInteger(entry.version) ? entry.version : (target ? Number(target.version) || null : null),
        productions: {
          total: productions.length,
          livestreams: productions.filter(function (item) { return text(item.kind).trim() === "live"; }).length,
          recordingSessions: productions.filter(function (item) { return text(item.kind).trim() === "recording"; }).length,
          webinars: productions.filter(function (item) { return text(item.kind).trim() === "webinar"; }).length,
          scheduled: productions.filter(function (item) { return Boolean(item.scheduledAt) && Date.parse(item.scheduledAt) > Date.now(); }).length
        },
        recordings: recordings.length,
        localRecoverySnapshot: snapshotPresent,
        localBlobKeys: Array.from(new Set(candidates)),
        sharedBlobKeys: Object.keys(shared),
        server: null
      };
      if (!target) return inventory;
      return api("/api/studio/workspaces/" + encodeURIComponent(target.id) + "/deletion-inventory").then(function (body) {
        inventory.server = body ? Object.assign({}, body, {
          guardStudioOnly: studioDeletionGuardMessage(body.guardStudioOnly),
          guardWithContents: studioDeletionGuardMessage(body.guardWithContents)
        }) : null;
        if (body && body.workspace && Number.isSafeInteger(Number(body.workspace.version))) inventory.version = Number(body.workspace.version);
        // The server record is authoritative for identity facts: a rename in
        // another tab must show and must change the confirmation digest.
        if (body && body.workspace && text(body.workspace.title).trim()) inventory.title = text(body.workspace.title).trim();
        return inventory;
      }, function (error) {
        // The inventory must never overstate what is known: if the server view
        // is unavailable the dialog says so instead of showing zero counts.
        inventory.serverUnavailable = describe(error, "The server-side inventory is unavailable.");
        return inventory;
      });
    });
  }
  // TPI-STUDIOFLOW-089: which candidate local blob keys are still referenced by
  // another Studio's saved configuration. Deletion must never remove media whose
  // ownership cannot be proven exclusive to the Studio being deleted.
  function blobKeysSharedWithOtherStudios(key, candidateKeys) {
    var id = text(key).trim();
    var candidates = {};
    (Array.isArray(candidateKeys) ? candidateKeys : []).forEach(function (blobKey) { var value = text(blobKey).trim(); if (value) candidates[value] = true; });
    var shared = {};
    if (!Object.keys(candidates).length) return shared;
    var states = [];
    var snapshots = localSnapshots();
    Object.keys(snapshots || {}).forEach(function (snapshotKey) {
      if (snapshotKey === id) return;
      var entry = snapshots[snapshotKey];
      if (entry && entry.state) states.push(entry.state);
    });
    var cache = read(KEYS.workspaceCache, null);
    var list = cache && Array.isArray(cache.active) ? cache.active : [];
    list.forEach(function (workspace) {
      if (!workspace) return;
      var workspaceKey = text(workspace.localBroadcastId).trim() || text(workspace.id).trim();
      if (!workspaceKey || workspaceKey === id || text(workspace.id).trim() === id) return;
      if (workspace.state) states.push(workspace.state);
    });
    states.forEach(function (state) {
      referencedBlobKeys(state).forEach(function (blobKey) { if (candidates[blobKey]) shared[blobKey] = true; });
    });
    return shared;
  }
  // TPI-STUDIOFLOW-088/089: permanent deletion. options.mode selects
  // "studio-only" (default) or "with-contents". options.expectedVersion pins
  // the version the owner confirmed against (from the deletion inventory): a
  // stale dialog then fails with a workspace_conflict instead of silently
  // retrying against data the owner never saw. Without a pinned version the
  // established one-time fresh-version retry is kept. The server's
  // alreadyDeleted convergence makes duplicate requests idempotent.
  function deleteStudioAttempt(key, options) {
    options = options || {};
    var id = text(key).trim();
    var mode = options.mode === "with-contents" ? "with-contents" : "studio-only";
    var pinnedVersion = Number.isSafeInteger(options.expectedVersion) && options.expectedVersion >= 1 ? options.expectedVersion : null;
    if (!id) return Promise.reject(new Error("Select a Studio to delete."));
    return deleteProductionBlock().then(function (blocked) {
      if (blocked) throw new Error(blocked);
    var located = Promise.resolve(findServerWorkspaceEntry(id));
    if (!findServerWorkspaceEntry(id)) {
      // Never trust the cached list alone: confirm against the server before
      // treating the Studio as browser-local.
      located = reloadWorkspaceLists().catch(function (error) {
        // Without a verified Studio list the Studio's storage scope is unknown.
        // Refuse the deletion instead of guessing "browser-local".
        throw new Error("Studio deletion could not verify the Studio list with the server. Nothing was deleted. " + (error && error.message ? error.message : ""));
      }).then(function () { return findServerWorkspaceEntry(id); });
    }
    return located.then(function (target) {
      if (target) {
        var hostId = text(target.localBroadcastId).trim() || id;
        var previousSuppression = suppressAutosave;
        suppressAutosave = true;
        function purgeAttempt(tries) {
          var versionRequest = pinnedVersion !== null ? Promise.resolve({ version: pinnedVersion }) : api("/api/studio/workspaces/" + encodeURIComponent(target.id)).then(function (current) {
            var record = current && current.workspace ? current.workspace : target;
            return { version: record.version };
          });
          return versionRequest.then(function (record) {
            return api("/api/studio/workspaces/" + encodeURIComponent(target.id) + "/purge", { method: "POST", body: JSON.stringify({ expectedVersion: record.version, mode: mode }) });
          }).catch(function (error) {
            // A pinned-version conflict means the Studio changed after the
            // owner reviewed the inventory — never retry past it silently.
            if (pinnedVersion !== null) throw error;
            if (error && error.body && error.body.code === "purge_reconciliation_required") {
              // The server has already committed the tombstone. Retry the
              // same recorded scope without a version pin so its idempotent
              // cleanup can finish instead of leaving the owner with a
              // permanent-looking failure and no recovery action.
              return api("/api/studio/workspaces/" + encodeURIComponent(target.id) + "/purge", { method: "POST", body: JSON.stringify({ mode: mode }) });
            }
            if (tries > 0 && error && error.body && error.body.code === "workspace_conflict") return purgeAttempt(tries - 1);
            throw error;
          });
        }
        return purgeAttempt(2).then(function (result) {
          removeLocalStudioRecord(hostId);
          tombstoneStudio(hostId);
          if (selectedWorkspace && selectedWorkspace.id === target.id) selectedWorkspace = null;
          return refresh().then(function () {
            window.dispatchEvent(new CustomEvent("tpi:studios-updated"));
            return Object.assign({ key: hostId, source: "server", mode: mode }, result && typeof result === "object" ? result : {});
          });
        }).finally(function () { suppressAutosave = previousSuppression; });
      }
      var local = localBroadcastCandidates().find(function (broadcast) { return broadcast && text(broadcast.id).trim() === id; }) || broadcastById(id);
      if (local && !text(local.studioId).trim() && local.isProduction !== true) {
        removeLocalStudioRecord(id);
        tombstoneStudio(id);
        if (selectedWorkspace && (text(selectedWorkspace.localBroadcastId).trim() === id || text(selectedWorkspace.id).trim() === id)) selectedWorkspace = null;
        render();
        window.dispatchEvent(new CustomEvent("tpi:studios-updated"));
        return { key: id, source: "browser", mode: mode, ok: true, purged: true };
      }
      throw new Error("That Studio is no longer available.");
    });
    });
  }
  function deleteStudioPermanently(key, options) {
    // TPI-STUDIOFLOW-130: the recording-safety lockout is resolved by the
    // verified production guard in deleteStudioAttempt and by the server's
    // ownership, inventory-version, and cleanup checks. Keep all failures
    // visible to the dialog; never convert a blocked or partial deletion into
    // a success.
    return deleteStudioAttempt(key, options).catch(function (error) {
      setMessage(describe(error, "The Studio could not be deleted permanently."), true);
      throw error;
    });
  }
  function deleteWorkspace(workspace) { if (!workspace || !canChangeStudio()) return; if (!window.confirm("Delete " + selectedLabel(workspace) + "? Recordings and media will not be deleted. You can recover the Studio from Recently Deleted.")) return; api("/api/studio/workspaces/" + encodeURIComponent(workspace.id) + "/delete", { method: "POST", body: JSON.stringify({ expectedVersion: workspace.version }) }).then(function () { setMessage("Studio deleted. Recordings were not deleted."); selectedWorkspace = null; return refresh(); }).then(function () { if (workspaces[0]) selectWorkspace(workspaces[0], true); else render(); }).catch(function (error) { setMessage(describe(error, "Studio could not be deleted."), true); }); }
  function restoreWorkspace(workspace) { api("/api/studio/workspaces/" + encodeURIComponent(workspace.id) + "/restore", { method: "POST", body: JSON.stringify({ expectedVersion: workspace.version }) }).then(function (body) { setMessage("Studio restored."); return refresh().then(function () { selectWorkspace(body.workspace, true); }); }).catch(function (error) { setMessage(describe(error, "Studio could not be restored."), true); }); }
  function renderDeleted() { while (selectorMenu.firstChild) selectorMenu.removeChild(selectorMenu.firstChild); if (!deletedWorkspaces.length) { selectorMenu.appendChild(button("No recently deleted Studios", "noop", "secondary")); return; } deletedWorkspaces.forEach(function (workspace) { var row = document.createElement("div"), label = document.createElement("span"), restore = button("Restore", "restore"); row.className = "tpi-deleted-studio-row"; label.textContent = selectedLabel(workspace); row.appendChild(label); restore.dataset.workspaceId = workspace.id; row.appendChild(restore); selectorMenu.appendChild(row); }); selectorMenu.appendChild(button("Back to Studios", "back", "secondary")); }
  function refresh(options) {
    options = options || {};
    // Only the startup refresh restores the active Studio's view. List
    // refreshes after management operations (rename, archive, restore,
    // delete, manual refresh) must never navigate the application into a
    // Studio the owner did not ask to enter.
    var restoreActiveView = options.activate === true;
    var layoutEpoch = layoutGuard.epoch;
    return Promise.all([api("/api/studio/workspaces"), api("/api/studio/workspaces?includeDeleted=true"), api("/api/studio/workspaces?includeArchived=true").catch(function () { return { workspaces: [] }; })]).then(function (responses) { if (layoutGuard.protected || layoutGuard.epoch !== layoutEpoch) return; workspaces = Array.isArray(responses[0].workspaces) ? responses[0].workspaces : []; deletedWorkspaces = Array.isArray(responses[1].workspaces) ? responses[1].workspaces : []; archivedWorkspaces = Array.isArray(responses[2] && responses[2].workspaces) ? responses[2].workspaces : []; var remembered = text(localStorage.getItem(KEYS.activeStudio)), activeId = text(localStorage.getItem(KEYS.active)), rememberedWorkspace = workspaces.find(function (item) { return item.id === remembered; }) || null, reconciledWorkspace = activeWorkspaceCandidate(), hostBroadcast = activeBroadcast(), hostHasIdentity = hostBroadcast && text(hostBroadcast.id).trim(), savedRoute = read(KEYS.route, "home"); selectedWorkspace = reconciledWorkspace || (!hostHasIdentity ? rememberedWorkspace || workspaces.find(function (item) { return item.localBroadcastId === activeId; }) || workspaces[0] || null : null);    if (selectedWorkspace) { localStorage.setItem(KEYS.activeStudio, selectedWorkspace.id); hydrateWorkspace(selectedWorkspace); /* Startup hydration restores the selected Studio's configuration without changing the page the owner deliberately chose. */ if (restoreActiveView && savedRoute === "studio" && typeof window.__tpiStudioFlowActivateBroadcast === "function") void activateReactWorkspace(selectedWorkspace, { background: true }); } else { lastSavedFingerprint = ""; if (remembered) localStorage.removeItem(KEYS.activeStudio); } cacheWorkspaces(); render(); if (!selectedWorkspace && (!hostBroadcast || !hostHasIdentity) && savedRoute === "studio") localStorage.setItem(KEYS.route, JSON.stringify("home"));        if (selectedWorkspace) setMessage("PROJECT SAVED"); else if (hostBroadcast && hostHasIdentity) setMessage("BROWSER-LOCAL STUDIO"); else setMessage("Active Studio identity needs verification before it can be saved or switched."); updateBackupMessage(); window.dispatchEvent(new CustomEvent("tpi:studios-updated")); return responses; }).catch(function (error) { setMessage(describe(error, "My Studios could not be refreshed."), true); throw error; }); }
  function handleAction(event) { stickyStatusError = false; stickyStatusNotice = false; var target = event.target.closest("button"); if (!target) return; var action = target.dataset.action, workspace = workspaces.find(function (item) { return item.id === target.dataset.workspaceId; }) || deletedWorkspaces.find(function (item) { return item.id === target.dataset.workspaceId; }), localBroadcast = localBroadcastCandidates().find(function (item) { return item.id === target.dataset.broadcastId; });  if (action === "open") { closeMenus(); var openTarget = workspaces.find(function (item) { return item && item.id === target.dataset.workspaceId; }); if (!openTarget) { setMessage("That Studio is no longer available in My Studios. The Studio list has been refreshed.", true); void refresh().catch(function () {}); return; } openWorkspace(openTarget); } else if (action === "open-local") { closeMenus(); if (!localBroadcast) { setMessage("That browser-local Studio is no longer available in this browser. It was not opened.", true); render(); return; } openLocalWorkspace(localBroadcast); } else if (action === "create") { closeMenus(); showCreateDialog(); } else if (action === "menu") { selectorMenu.hidden = true; manageMenu.hidden = false; selector.setAttribute("aria-expanded", "false"); } else if (action === "save-local") { closeMenus(); saveLocalStudio(); } else if (action === "deleted") renderDeleted(); else if (action === "restore") restoreWorkspace(workspace); else if (action === "back") render(); else if (action === "rename") { closeMenus(); renameWorkspace(); } else if (action === "duplicate") { closeMenus(); duplicateWorkspace(); } else if (action === "delete") { closeMenus(); deleteWorkspace(selectedWorkspace); } else if (action === "export") { closeMenus(); exportCurrent(); } else if (action === "complete-backup") { closeMenus(); backupCompleteProject(); } else if (action === "confirm-backup") { closeMenus(); confirmPortableBackup(); } else if (action === "restore-complete") { closeMenus(); panel.querySelector("[data-action=complete-file]").click(); } else if (action === "import") { closeMenus(); panel.querySelector("[data-action=file]").click(); } else if (action === "snapshots") { closeMenus(); showRecoverySnapshots(); } else if (action === "save") { closeMenus(); saveCurrent({ force: true, manual: true }); } else if (action === "refresh") { closeMenus(); refresh(); } }
  function injectIntoAssetPanel() { if (panel && panel.isConnected) return true; if (panel && !panel.isConnected) { if (selectorMenu && selectorMenu.parentNode === document.body) selectorMenu.remove(); if (manageMenu && manageMenu.parentNode === document.body) manageMenu.remove(); panel = null; selector = null; selectorMenu = null; manageMenu = null; message = null; backupMessage = null; menuAnchor = null; } var host = document.querySelector(".asset-panel"); if (!host) return false; if (assetPanelHost !== host) { if (assetPanelObserver) assetPanelObserver.disconnect(); assetPanelHost = host; if (window.MutationObserver) { assetPanelObserver = new MutationObserver(function () { if (!panel || !panel.isConnected) injectIntoAssetPanel(); }); assetPanelObserver.observe(host, { childList: true, subtree: true }); } } var brand = host.querySelector(".brand-row"); if (brand) { brand.textContent = "My Studios"; brand.setAttribute("aria-label", "My Studios"); brand.classList.add("tpi-my-studios-brand-row"); } panel = document.createElement("section"); panel.id = "tpi-my-studios-panel"; panel.className = "tpi-my-studios-panel"; panel.innerHTML = "<div class=\"tpi-studio-picker\"><button type=\"button\" class=\"tpi-studio-selector\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"tpi-studio-menu\" aria-label=\"My Studios — select studio\">My Studios ▾</button></div><div id=\"tpi-studio-menu\" class=\"tpi-studio-menu\" role=\"menu\" hidden><div class=\"tpi-studio-menu-heading\">My Studios</div></div><div class=\"tpi-studio-manage-menu\" role=\"menu\" hidden><div class=\"tpi-studio-menu-heading\">Studio Menu</div></div><div class=\"tpi-studio-status\" role=\"status\"></div><div class=\"tpi-studio-backup-status\" role=\"status\"></div><input type=\"file\" data-action=\"file\" accept=\"application/json,.json\" hidden><input type=\"file\" data-action=\"complete-file\" accept=\"application/json,.json\" hidden>"; var reference = brand; while (reference && reference.parentNode && reference.parentNode !== host) reference = reference.parentNode; host.insertBefore(panel, reference ? reference.nextSibling : host.firstChild);    selector = panel.querySelector(".tpi-studio-selector"); selectorMenu = panel.querySelector(".tpi-studio-menu"); manageMenu = panel.querySelector(".tpi-studio-manage-menu"); message = panel.querySelector(".tpi-studio-status"); backupMessage = panel.querySelector(".tpi-studio-backup-status");
    if (lastMessageState && lastMessageState.value) {
      if (lastMessageState.sticky) setStickyNotice(lastMessageState.value);
      else {
        stickyStatusError = lastMessageState.isError === true;
        stickyStatusNotice = false;
        message.textContent = lastMessageState.value;
        message.className = "tpi-studio-status" + (lastMessageState.isError ? " error" : "");
      }
    } selector.addEventListener("click", function () { render(); restoreMenu(manageMenu); if (selectorMenu.hidden) openMenu(selectorMenu, selector); else closeMenus(); selector.setAttribute("aria-expanded", String(!selectorMenu.hidden)); }); panel.addEventListener("click", handleAction); selectorMenu.addEventListener("click", handleAction); manageMenu.addEventListener("click", handleAction); panel.querySelector("[data-action=file]").addEventListener("change", function (event) { importBackupFile(event.target.files && event.target.files[0]); event.target.value = ""; }); panel.querySelector("[data-action=complete-file]").addEventListener("change", function (event) { var input = event.target, file = input.files && input.files[0], backup = window.__tpiStudioBackup; if (!backup || typeof backup.restorePortableFile !== "function") { setMessage("Complete backup restore is unavailable.", true); input.value = ""; return; } backup.restorePortableFile(file).catch(function (error) { setMessage(error && error.message ? error.message : "The complete backup could not be restored.", true); }).finally(function () { input.value = ""; }); }); document.addEventListener("click", function (event) { var menuClick = (selectorMenu && selectorMenu.contains(event.target)) || (manageMenu && manageMenu.contains(event.target)); if (panel && !panel.contains(event.target) && !menuClick) closeMenus(); }); if (!menuPositioningBound) { window.addEventListener("resize", function () { positionMenu(selectorMenu); positionMenu(manageMenu); }); window.addEventListener("scroll", function () { positionMenu(selectorMenu); positionMenu(manageMenu); }, true); menuPositioningBound = true; } render(); return true; }
  function watchAssetPanel() {
    if (assetPanelTimer) return;
    injectIntoAssetPanel();
    var root = document.getElementById("root");
    if (root && window.MutationObserver && (!panel || !panel.isConnected)) {
      var bootstrapObserver = null, bootstrapQueued = false;
      var tryBootstrap = function () {
        bootstrapQueued = false;
        if (injectIntoAssetPanel() && bootstrapObserver) {
          bootstrapObserver.disconnect();
          bootstrapObserver = null;
        }
      };
      bootstrapObserver = new MutationObserver(function () {
        if (bootstrapQueued) return;
        bootstrapQueued = true;
        if (window.requestAnimationFrame) window.requestAnimationFrame(tryBootstrap);
        else window.setTimeout(tryBootstrap, 0);
      });
      // Observe the root subtree only during initial app mount, then disconnect
      // as soon as the bridge attaches. Normal editor reconciliation is never
      // observed by this bootstrap watcher.
      bootstrapObserver.observe(root, { childList: true, subtree: true });
    }
    // The compiled editor re-renders the entire root frequently. Watching
    // that subtree turns every render into a bridge callback and can starve
    // the editor's main thread. The bounded lifecycle check below is enough
    // to reattach after a genuine asset-panel replacement.
    assetPanelTimer = window.setInterval(function () {
      var host = document.querySelector(".asset-panel");
      if (!host) return;
      if (!panel || !panel.isConnected || assetPanelHost !== host || !host.querySelector("#tpi-my-studios-panel")) {
        panel = null;
        injectIntoAssetPanel();
      }
    }, 750);
  }
  function start() { if (started) return; started = true; try { watchAssetPanel();  } catch (error) { started = false; window.setTimeout(start, 250); return; } api("/api/auth/me").then(function (body) { if (!body || !body.user) return; refresh({ activate: true }).catch(function () {}); try { channel = new BroadcastChannel("tpi-studio-production"); channel.onmessage = function (event) { if (event.data && event.data.type === "tpi-studio-production-state") remoteProductionLock = event.data.locked === true; }; } catch (error) { channel = null; }    window.setInterval(function () { syncActiveBroadcastChange(); if (channel) { try { channel.postMessage({ type: "tpi-studio-production-state", locked: productionLock() }); } catch (error) {} } if (!suppressAutosave && (selectedWorkspace || activeBroadcast()) && !productionLock()) { var current = fingerprint(); if (current && current !== lastSavedFingerprint) scheduleAutosave(); } }, 1000); function scheduleIfChanged() { syncActiveBroadcastChange(); if (suppressAutosave || productionLock() || (!selectedWorkspace && !activeBroadcast())) return; var current = fingerprint(); if (current && current !== lastSavedFingerprint) scheduleAutosave(); } window.addEventListener("storage", scheduleIfChanged); window.addEventListener("studioflow:configuration-changed", scheduleIfChanged); window.addEventListener("studioflow:active-broadcast-changed", function (event) { syncActiveBroadcastChange(event && event.detail ? event.detail.broadcastId : undefined); }); window.addEventListener("beforeunload", function (event) { if (productionLock()) { event.preventDefault(); event.returnValue = "StudioFlow is still recording or livestreaming."; } }); }).catch(function () {}); }
  window.addEventListener("tpi:studio-activation-ready", function () { if (!layoutGuard.protected && selectedWorkspace && typeof window.__tpiStudioFlowActivateBroadcast === "function") void activateReactWorkspace(selectedWorkspace, { background: true }); });
  window.addEventListener("tpi:studio-media-synced", function (event) { var workspace = event && event.detail && event.detail.workspace; if (!workspace || !workspace.id) return; if (selectedWorkspace && selectedWorkspace.id !== workspace.id) return; selectedWorkspace = workspace; workspaces = workspaces.map(function (item) { return item.id === workspace.id ? workspace : item; }); lastSavedFingerprint = fingerprint(); render(); });
  function boot() { try { start(); } catch (error) { started = false; window.setTimeout(boot, 250); } }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", boot); window.setTimeout(boot, 0); } else boot();
})();
