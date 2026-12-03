"use strict";

const featureDefaults = {
  farMode: false,
  singleClick: true,
  thumbnails: true,
  iconSize: "medium",
  density: "comfortable",
};

function storedValue(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch (_error) {
    return fallback;
  }
}

state.settings = { ...featureDefaults, ...storedValue("wfm-view-settings", {}) };

const trashState = {
  items: [],
  selected: new Set(),
  retentionDays: 30,
};

const featureState = {
  farEnabled: false,
  activePane: 0,
  panels: [0, 1].map(() => ({
    path: "",
    items: [],
    selected: new Set(),
    cursor: 0,
    history: [""],
    historyIndex: 0,
    loaded: false,
    requestId: 0,
  })),
  favorites: storedValue("wfm-favorites", []),
  recent: storedValue("wfm-recent", []),
};

async function openTrash() {
  closeSidebar();
  openModal($("trashModal"));
  await loadTrash();
}

async function loadTrash() {
  try {
    const data = await request("/trash");
    trashState.items = data.items || [];
    trashState.retentionDays = data.retentionDays || 0;
    trashState.selected.clear();
    renderTrash();
  } catch (error) {
    toastError(error);
  }
}

function renderTrash() {
  const container = $("trashList");
  container.replaceChildren();
  $("trashEmpty").hidden = trashState.items.length !== 0;
  container.hidden = trashState.items.length === 0;
  $("trashRetention").textContent = trashState.retentionDays
    ? t("trashRetention", { days: trashState.retentionDays })
    : t("trashKeepForever");
  $("btnRestoreTrash").disabled = trashState.selected.size === 0;
  $("btnDeleteTrash").disabled = trashState.selected.size === 0;
  $("btnEmptyTrash").disabled = trashState.items.length === 0;
  for (const item of trashState.items) {
    const row = document.createElement("div");
    row.className = "trash-row";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = trashState.selected.has(item.id);
    checkbox.setAttribute("aria-label", item.name);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) trashState.selected.add(item.id);
      else trashState.selected.delete(item.id);
      renderTrash();
    });
    const info = document.createElement("div");
    info.className = "trash-info";
    const name = document.createElement("div");
    name.className = "trash-name";
    name.textContent = item.name;
    name.title = item.name;
    const meta = document.createElement("div");
    meta.className = "trash-meta";
    meta.textContent = `${state.rootName} / ${item.path} · ${item.is_dir ? t("folder") : formatBytes(item.size)}`;
    meta.title = meta.textContent;
    info.append(name, meta);
    const date = document.createElement("div");
    date.className = "trash-date";
    date.textContent = formatDate(item.deleted);
    row.append(checkbox, icon(item.is_dir ? "folder" : "file"), info, date);
    container.append(row);
  }
}

async function restoreTrashEntries() {
  const ids = [...trashState.selected];
  if (!ids.length) return;
  try {
    const data = await request("/trash/restore", { method: "POST", json: { ids } });
    toast(t("restored", { count: data.restored.length }));
    await loadTrash();
    if (isFarMode()) await refreshFarPanels();
    else await loadFiles(state.path);
  } catch (error) {
    toastError(error);
  }
}

function confirmTrashDeletion(empty = false) {
  if (!empty && !trashState.selected.size) return;
  state.deleteMode = empty ? "trashEmpty" : "trashDelete";
  state.deletePaths = [...trashState.selected];
  state.deleteOnSuccess = null;
  $("confirmError").hidden = true;
  $("confirmTitle").textContent = t(empty ? "emptyTrashTitle" : "permanentDeleteTitle");
  $("confirmMessage").textContent = t(empty ? "emptyTrashMessage" : "permanentDeleteMessage", { count: trashState.selected.size });
  $("confirmAction").textContent = t(empty ? "emptyTrash" : "deleteForever");
  openModal($("confirmModal"));
}

function farActiveIndex() {
  return featureState.activePane;
}

function farActive() {
  return featureState.panels[featureState.activePane];
}

function farInactive() {
  return featureState.panels[1 - featureState.activePane];
}

function isFarMode() {
  return featureState.farEnabled;
}

function persistSettings() {
  localStorage.setItem("wfm-view-settings", JSON.stringify(state.settings));
}

function persistFavorites() {
  localStorage.setItem("wfm-favorites", JSON.stringify(featureState.favorites));
}

function persistRecent() {
  localStorage.setItem("wfm-recent", JSON.stringify(featureState.recent));
}

function portableItem(item) {
  return {
    path: item.path,
    name: item.name,
    is_dir: item.is_dir,
    accessible: item.accessible !== false,
    mime: item.mime || (item.is_dir ? "inode/directory" : "application/octet-stream"),
    ext: item.ext || "",
    size: item.size ?? null,
    modified: item.modified || new Date().toISOString(),
  };
}

function recordRecent(item) {
  const portable = portableItem(item);
  featureState.recent = [portable, ...featureState.recent.filter((entry) => entry.path !== item.path)].slice(0, 8);
  persistRecent();
  renderSidebarData();
}

function isFavorite(path) {
  return featureState.favorites.some((entry) => entry.path === path);
}

function toggleFavorite(item) {
  const existing = isFavorite(item.path);
  if (existing) featureState.favorites = featureState.favorites.filter((entry) => entry.path !== item.path);
  else featureState.favorites.unshift(portableItem(item));
  persistFavorites();
  renderSidebarData();
  updateFavoriteButtons();
  toast(t(existing ? "favoriteRemoved" : "favoriteAdded"));
}

function currentDirectoryItem(path = state.path) {
  const parts = path.split("/").filter(Boolean);
  return {
    path,
    name: parts.at(-1) || state.rootName,
    is_dir: true,
    accessible: true,
    mime: "inode/directory",
    ext: "",
  };
}

function openStoredItem(item) {
  if (item.is_dir) {
    if (featureState.farEnabled) farNavigate(featureState.activePane, item.path);
    else navigate(item.path);
  } else {
    recordRecent(item);
    openPreview(item, () => featureState.farEnabled ? loadFarPanel(featureState.activePane) : loadFiles(state.path));
  }
}

function sidebarEntry(item, removable) {
  const wrap = document.createElement("div");
  wrap.className = "sidebar-entry";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sidebar-item";
  button.title = item.path || state.rootName;
  button.append(icon(item.is_dir ? "folder" : itemIcon(item)));
  const name = document.createElement("span");
  name.textContent = item.name;
  button.append(name);
  button.addEventListener("click", () => {
    openStoredItem(item);
    closeSidebar();
  });
  wrap.append(button);
  if (removable) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-button sidebar-remove";
    remove.title = t("removeFavorite");
    remove.setAttribute("aria-label", `${t("removeFavorite")}: ${item.name}`);
    remove.append(icon("x"));
    remove.addEventListener("click", (event) => {
      event.stopPropagation();
      featureState.favorites = featureState.favorites.filter((entry) => entry.path !== item.path);
      persistFavorites();
      renderSidebarData();
      updateFavoriteButtons();
    });
    wrap.append(remove);
  }
  return wrap;
}

function renderSidebarData() {
  const favorites = $("favoriteList");
  const recent = $("recentList");
  favorites.replaceChildren(...featureState.favorites.map((item) => sidebarEntry(item, true)));
  recent.replaceChildren(...featureState.recent.map((item) => sidebarEntry(item, false)));
  $("favoriteSection").hidden = featureState.favorites.length === 0;
  $("recentSection").hidden = featureState.recent.length === 0;
}

function updateFavoriteButtons() {
  $("btnFavorite").classList.toggle("active", isFavorite(state.path));
  document.querySelectorAll(".far-favorite").forEach((button, index) => {
    button.classList.toggle("active", isFavorite(featureState.panels[index].path));
  });
}

function setClipboard(mode, paths) {
  if (!paths.length) {
    toast(t("invalidSelection"), "error");
    return;
  }
  state.clipboard = { mode, paths: [...paths] };
  $("btnPaste").disabled = false;
  $("ctxPaste").disabled = false;
  toast(t(mode === "copy" ? "copyClipboard" : "cutClipboard", { count: paths.length }));
}

async function pasteClipboard(destination = null) {
  if (!state.clipboard) {
    toast(t("noClipboard"), "error");
    return;
  }
  const target = destination ?? (featureState.farEnabled ? farActive().path : state.path);
  const { mode, paths } = state.clipboard;
  const data = await request(mode === "copy" ? "/copy" : "/move", {
    method: "POST",
    json: { paths, destination: target },
  });
  toast(t(mode === "copy" ? "copied" : "moved", { count: mode === "copy" ? data.copied : data.moved }));
  if (mode === "cut") state.clipboard = null;
  $("btnPaste").disabled = !state.clipboard;
  $("ctxPaste").disabled = !state.clipboard;
  if (featureState.farEnabled) await refreshFarPanels();
  else await loadFiles(state.path);
}

async function copyItems(paths, destination) {
  const data = await request("/copy", { method: "POST", json: { paths, destination } });
  toast(t("copied", { count: data.copied }));
}

function applyFeatureSettings() {
  document.documentElement.dataset.iconSize = state.settings.iconSize;
  document.documentElement.dataset.density = state.settings.density;
  $("settingFarMode").checked = state.settings.farMode;
  $("settingSingleClick").checked = state.settings.singleClick;
  $("settingThumbnails").checked = state.settings.thumbnails;
  $("settingIconSize").value = state.settings.iconSize;
  $("settingDensity").value = state.settings.density;
  $("btnFarMode").classList.toggle("active", state.settings.farMode);
  if (state.settings.farMode !== featureState.farEnabled) setFarMode(state.settings.farMode);
  if (state.auth && !featureState.farEnabled) renderFiles();
  if (featureState.farEnabled) renderFarPanels();
}

function setFarMode(enabled) {
  featureState.farEnabled = enabled;
  state.settings.farMode = enabled;
  document.body.classList.toggle("far-mode", enabled);
  $("farWorkspace").hidden = !enabled;
  $("btnFarMode").classList.toggle("active", enabled);
  $("settingFarMode").checked = enabled;
  if (enabled) {
    const activePath = state.path || "";
    featureState.panels[0].path = activePath;
    featureState.panels[0].history = [activePath];
    featureState.panels[0].historyIndex = 0;
    featureState.panels[0].loaded = false;
    if (!featureState.panels[1].loaded) {
      featureState.panels[1].path = "";
      featureState.panels[1].history = [""];
      featureState.panels[1].historyIndex = 0;
    }
    setFarActive(featureState.activePane);
    if (state.auth) refreshFarPanels();
  } else if (state.auth) {
    const path = farActive().path;
    state.history = [path];
    state.historyIndex = 0;
    loadFiles(path);
  }
}

function setFarActive(index) {
  featureState.activePane = index;
  for (const paneIndex of [0, 1]) {
    $(`farPane${paneIndex}`).classList.toggle("active", paneIndex === index);
  }
  $("statusPath").textContent = farActive().path || state.rootName;
  $("statusItems").textContent = t("itemsCount", { count: farActive().items.length });
  $("statusSelection").textContent = farActive().selected.size ? t("selectedCount", { count: farActive().selected.size }) : "";
  updateFavoriteButtons();
}

async function loadFarPanel(index, path = featureState.panels[index].path) {
  const panel = featureState.panels[index];
  const id = ++panel.requestId;
  $(`farLoading${index}`).hidden = false;
  try {
    const query = index === featureState.activePane ? $("searchInput").value.trim() : "";
    const params = new URLSearchParams({ path, sort: state.sort, order: state.order });
    if (query) params.set("q", query);
    const data = await request(`${query ? "/search" : "/files"}?${params}`);
    if (id !== panel.requestId) return;
    panel.path = data.current_path;
    panel.items = data.items;
    panel.selected.clear();
    panel.cursor = Math.min(panel.cursor, Math.max(0, panel.items.length - 1));
    panel.loaded = true;
    renderFarPanel(index);
  } catch (error) {
    if (state.auth) toastError(error);
  } finally {
    if (id === panel.requestId) $(`farLoading${index}`).hidden = true;
  }
}

async function refreshFarPanels() {
  if (!featureState.farEnabled || !state.auth) return;
  await Promise.all([loadFarPanel(0), loadFarPanel(1)]);
}

async function farNavigate(index, path) {
  const panel = featureState.panels[index];
  panel.history = panel.history.slice(0, panel.historyIndex + 1);
  if (panel.history[panel.historyIndex] !== path) panel.history.push(path);
  panel.historyIndex = panel.history.length - 1;
  setFarActive(index);
  await loadFarPanel(index, path);
}

function renderFarPanel(index) {
  const panel = featureState.panels[index];
  const container = $(`farFiles${index}`);
  container.replaceChildren();
  $(`farPath${index}`).textContent = panel.path ? `${state.rootName} / ${panel.path}` : state.rootName;
  $(`farPath${index}`).title = panel.path || state.rootName;
  $(`farStatus${index}`).textContent = t("itemsCount", { count: panel.items.length });
  $(`farSelected${index}`).textContent = panel.selected.size ? t("selectedCount", { count: panel.selected.size }) : "";
  if (index === featureState.activePane) {
    $("statusItems").textContent = t("itemsCount", { count: panel.items.length });
    $("statusSelection").textContent = panel.selected.size ? t("selectedCount", { count: panel.selected.size }) : "";
  }
  const header = $(`farPane${index}`).querySelector(".far-pane-header");
  header.querySelector(".far-back").disabled = panel.historyIndex <= 0;
  header.querySelector(".far-up").disabled = !panel.path;
  if (!panel.items.length) {
    const empty = document.createElement("div");
    empty.className = "far-empty";
    empty.textContent = t("emptyTitle");
    container.append(empty);
  }
  panel.items.forEach((item, itemIndex) => {
    const row = document.createElement("div");
    row.className = "far-row";
    row.classList.toggle("selected", panel.selected.has(item.path));
    row.classList.toggle("cursor", itemIndex === panel.cursor);
    row.dataset.farPath = item.path;
    const name = document.createElement("div");
    name.className = "far-name";
    if (state.settings.thumbnails && isImageItem(item)) name.append(thumbnailElement(item, true));
    else name.append(icon(itemIcon(item)));
    const label = document.createElement("span");
    label.textContent = item.name;
    name.append(label);
    const size = document.createElement("span");
    size.className = "far-size";
    size.textContent = item.is_dir ? "—" : formatBytes(item.size);
    const select = document.createElement("button");
    select.type = "button";
    select.className = "far-select";
    select.title = item.name;
    select.setAttribute("aria-label", item.name);
    select.setAttribute("aria-pressed", panel.selected.has(item.path) ? "true" : "false");
    select.append(icon("check", "select-check"));
    select.addEventListener("click", (event) => {
      event.stopPropagation();
      setFarActive(index);
      if (panel.selected.has(item.path)) panel.selected.delete(item.path);
      else panel.selected.add(item.path);
      renderFarPanel(index);
    });
    const date = document.createElement("span");
    date.className = "far-date";
    date.textContent = formatDate(item.modified);
    row.append(select, name, size, date);
    row.addEventListener("click", (event) => {
      setFarActive(index);
      panel.cursor = itemIndex;
      if (event.ctrlKey || event.metaKey) {
        if (panel.selected.has(item.path)) panel.selected.delete(item.path);
        else panel.selected.add(item.path);
      } else {
        panel.selected = new Set([item.path]);
      }
      renderFarPanel(index);
    });
    row.addEventListener("dblclick", () => farOpenItem(item));
    container.append(row);
  });
  updateFavoriteButtons();
}

function renderFarPanels() {
  renderFarPanel(0);
  renderFarPanel(1);
  setFarActive(featureState.activePane);
}

function farCurrentItem() {
  return farActive().items[farActive().cursor] || null;
}

function farSelectedItems() {
  const panel = farActive();
  const selected = panel.items.filter((item) => panel.selected.has(item.path));
  if (selected.length) return selected;
  const current = farCurrentItem();
  return current ? [current] : [];
}

function farOpenItem(item) {
  if (!item?.accessible) return;
  recordRecent(item);
  if (item.is_dir) {
    $("searchInput").value = "";
    farNavigate(featureState.activePane, item.path);
  } else openPreview(item, () => loadFarPanel(featureState.activePane));
}

async function farOperation(mode, destination) {
  const items = farSelectedItems();
  if (!items.length) throw new ApiError("invalid_selection", 400, { error: "invalid_selection" });
  const data = await request(mode === "copy" ? "/copy" : "/move", {
    method: "POST",
    json: { paths: items.map((item) => item.path), destination },
  });
  toast(t(mode === "copy" ? "copied" : "moved", { count: mode === "copy" ? data.copied : data.moved }));
}

async function farAction(action) {
  const item = farCurrentItem();
  if (action === "view" && item) {
    farOpenItem(item);
  } else if (action === "edit" && item && !item.is_dir) {
    await openPreview(item, () => loadFarPanel(featureState.activePane));
    if (state.textData) editText();
  } else if (action === "copy" || action === "move") {
    if (!farSelectedItems().length) return;
    openInputModal(action, { far: true, defaultDestination: farInactive().path });
  } else if (action === "mkdir") {
    openInputModal("mkdir", { far: true });
  } else if (action === "delete") {
    const items = farSelectedItems();
    if (items.length) confirmDelete(items.map((entry) => entry.path), items, refreshFarPanels);
  }
}

function moveFarCursor(delta, toggle = false) {
  const panel = farActive();
  if (!panel.items.length) return;
  const item = panel.items[panel.cursor];
  if (toggle && item) {
    if (panel.selected.has(item.path)) panel.selected.delete(item.path);
    else panel.selected.add(item.path);
  }
  panel.cursor = Math.max(0, Math.min(panel.cursor + delta, panel.items.length - 1));
  renderFarPanel(featureState.activePane);
  const row = $(`farFiles${featureState.activePane}`).children[panel.cursor];
  row?.scrollIntoView({ block: "nearest" });
}

const baseNavigate = navigate;
navigate = async function featureNavigate(path) {
  if (featureState.farEnabled) await farNavigate(featureState.activePane, path);
  else await baseNavigate(path);
};

const baseApplySession = applySession;
applySession = function featureApplySession(data) {
  baseApplySession(data);
  applyFeatureSettings();
  renderSidebarData();
  if (featureState.farEnabled) refreshFarPanels();
};

const baseApplyTranslations = applyTranslations;
applyTranslations = function featureApplyTranslations() {
  baseApplyTranslations();
  if (typeof featureState !== "undefined") {
    renderSidebarData();
    if (featureState.farEnabled) renderFarPanels();
    if (!$("trashModal").hidden) renderTrash();
  }
};

const baseRenderBreadcrumbs = renderBreadcrumbs;
renderBreadcrumbs = function featureRenderBreadcrumbs(breadcrumbs) {
  baseRenderBreadcrumbs(breadcrumbs);
  updateFavoriteButtons();
};

const baseShowContextMenu = showContextMenu;
showContextMenu = function featureShowContextMenu(item, x, y) {
  baseShowContextMenu(item, x, y);
  $("ctxPaste").disabled = !state.clipboard;
};

function bindFeatureEvents() {
  $("trashLink").addEventListener("click", openTrash);
  $("btnRestoreTrash").addEventListener("click", restoreTrashEntries);
  $("btnDeleteTrash").addEventListener("click", () => confirmTrashDeletion(false));
  $("btnEmptyTrash").addEventListener("click", () => confirmTrashDeletion(true));
  $("btnFarMode").addEventListener("click", () => {
    state.settings.farMode = !featureState.farEnabled;
    persistSettings();
    setFarMode(state.settings.farMode);
  });
  $("btnSettings").addEventListener("click", () => openModal($("settingsModal")));
  $("settingFarMode").addEventListener("change", (event) => {
    state.settings.farMode = event.target.checked;
    persistSettings();
    setFarMode(state.settings.farMode);
  });
  for (const [id, key] of [["settingSingleClick", "singleClick"], ["settingThumbnails", "thumbnails"], ["settingIconSize", "iconSize"], ["settingDensity", "density"]]) {
    $(id).addEventListener("change", (event) => {
      state.settings[key] = event.target.type === "checkbox" ? event.target.checked : event.target.value;
      persistSettings();
      applyFeatureSettings();
    });
  }
  $("btnFavorite").addEventListener("click", () => toggleFavorite(currentDirectoryItem()));
  $("btnCopy").addEventListener("click", () => setClipboard("copy", [...state.selected]));
  $("btnCut").addEventListener("click", () => setClipboard("cut", [...state.selected]));
  $("btnPaste").addEventListener("click", () => pasteClipboard().catch(toastError));
  $("ctxCopy").addEventListener("click", () => { hideContextMenu(); setClipboard("copy", [...state.selected]); });
  $("ctxCut").addEventListener("click", () => { hideContextMenu(); setClipboard("cut", [...state.selected]); });
  $("ctxPaste").addEventListener("click", () => { hideContextMenu(); pasteClipboard().catch(toastError); });
  $("ctxFavorite").addEventListener("click", () => {
    const item = state.contextItem;
    hideContextMenu();
    if (item) toggleFavorite(item);
  });
  for (const index of [0, 1]) {
    const pane = $(`farPane${index}`);
    pane.addEventListener("click", () => setFarActive(index));
    pane.querySelector(".far-back").addEventListener("click", async () => {
      const panel = featureState.panels[index];
      if (panel.historyIndex <= 0) return;
      panel.historyIndex -= 1;
      await loadFarPanel(index, panel.history[panel.historyIndex]);
    });
    pane.querySelector(".far-up").addEventListener("click", () => farNavigate(index, parentPath(featureState.panels[index].path)));
    pane.querySelector(".far-refresh").addEventListener("click", () => loadFarPanel(index));
    pane.querySelector(".far-favorite").addEventListener("click", () => toggleFavorite(currentDirectoryItem(featureState.panels[index].path)));
  }
  document.querySelectorAll("[data-far-action]").forEach((button) => {
    button.addEventListener("click", () => farAction(button.dataset.farAction).catch(toastError));
  });
  let farSearchTimer;
  $("searchInput").addEventListener("input", () => {
    if (!featureState.farEnabled) return;
    clearTimeout(farSearchTimer);
    farSearchTimer = setTimeout(() => loadFarPanel(featureState.activePane), 300);
  });
  document.addEventListener("keydown", (event) => {
    if (!state.auth) return;
    const editing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
    if (!featureState.farEnabled && !editing && (event.ctrlKey || event.metaKey) && ["c", "x", "v"].includes(event.key.toLowerCase())) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key.toLowerCase() === "v") pasteClipboard().catch(toastError);
      else setClipboard(event.key.toLowerCase() === "c" ? "copy" : "cut", [...state.selected]);
      return;
    }
    if (!featureState.farEnabled || editing) return;
    const modalOpen = [...document.querySelectorAll(".modal-backdrop")].some((modal) => !modal.hidden);
    if (modalOpen) return;
    let handled = true;
    if (event.key === "Tab") setFarActive(1 - featureState.activePane);
    else if (["F3", "F4", "F5", "F6", "F7", "F8"].includes(event.key)) {
      const actions = { F3: "view", F4: "edit", F5: "copy", F6: "move", F7: "mkdir", F8: "delete" };
      farAction(actions[event.key]).catch(toastError);
    } else if (event.key === "F2") openModal($("settingsModal"));
    else if (event.key === "Insert" || event.key === " ") moveFarCursor(1, true);
    else if (event.key === "ArrowDown") moveFarCursor(1);
    else if (event.key === "ArrowUp") moveFarCursor(-1);
    else if (event.key === "Enter") farOpenItem(farCurrentItem());
    else if (event.key === "Delete") farAction("delete").catch(toastError);
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      farActive().selected = new Set(farActive().items.map((item) => item.path));
      renderFarPanel(featureState.activePane);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r") refreshFarPanels();
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") setClipboard("copy", farSelectedItems().map((item) => item.path));
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "x") setClipboard("cut", farSelectedItems().map((item) => item.path));
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") pasteClipboard().catch(toastError);
    else handled = false;
    if (handled) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}

applyTranslations();
applyFeatureSettings();
renderSidebarData();
bindFeatureEvents();
