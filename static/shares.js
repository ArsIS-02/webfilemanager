"use strict";

Object.assign(translations.ru, {
  shares: "Ссылки", share: "Поделиться", shareCreateTitle: "Создать ссылку", shareMode: "Режим доступа",
  shareDownload: "Просмотр и скачивание", shareUpload: "Приём файлов", shareExpiry: "Срок действия",
  expiryHour: "1 час", expiryDay: "1 день", expiryWeek: "7 дней", expiryMonth: "30 дней", expiryNever: "Без срока",
  sharePassword: "Пароль (необязательно)", shareLimit: "Лимит скачиваний, 0 — без ограничений",
  shareReady: "Ссылка готова", shareTokenHint: "Сохраните ссылку сейчас: после закрытия окна токен будет недоступен.",
  copyLink: "Копировать ссылку", copiedLink: "Ссылка скопирована", sharesHint: "Токен ссылки показывается только при создании. Здесь можно проверить параметры и отозвать доступ.",
  shareEmpty: "Ссылок пока нет", shareRevoke: "Отозвать", shareRevokeConfirm: "Отозвать эту ссылку? Доступ по ней будет закрыт сразу.",
  shareActive: "Активна", shareExpired: "Истекла", shareRevoked: "Отозвана", shareExhausted: "Лимит исчерпан",
  shareNever: "Без срока", shareUntil: "Действует до {date}", shareDownloads: "Скачивания: {done} / {limit}",
  shareUnlimited: "Скачивания: {count} · без ограничений", shareReceive: "Приём файлов", shareCreated: "Ссылка создана",
  invalidShare: "Не удалось создать ссылку", shareNotFound: "Ссылка не найдена или файл удалён",
  shareExpiredError: "Срок действия ссылки истёк", shareRevokedError: "Ссылка отозвана",
  downloadLimit: "Лимит скачиваний исчерпан", passwordRequired: "Требуется пароль",
});

Object.assign(translations.en, {
  shares: "Links", share: "Share", shareCreateTitle: "Create link", shareMode: "Access mode",
  shareDownload: "Preview and download", shareUpload: "Receive files", shareExpiry: "Expiration",
  expiryHour: "1 hour", expiryDay: "1 day", expiryWeek: "7 days", expiryMonth: "30 days", expiryNever: "Never",
  sharePassword: "Password (optional)", shareLimit: "Download limit, 0 for unlimited",
  shareReady: "Your link is ready", shareTokenHint: "Save the link now: its token will not be available after you close this window.",
  copyLink: "Copy link", copiedLink: "Link copied", sharesHint: "The token is shown only when a link is created. You can review settings and revoke access here.",
  shareEmpty: "No links yet", shareRevoke: "Revoke", shareRevokeConfirm: "Revoke this link? Access will end immediately.",
  shareActive: "Active", shareExpired: "Expired", shareRevoked: "Revoked", shareExhausted: "Limit reached",
  shareNever: "No expiration", shareUntil: "Expires {date}", shareDownloads: "Downloads: {done} / {limit}",
  shareUnlimited: "Downloads: {count} · unlimited", shareReceive: "Receive files", shareCreated: "Link created",
  invalidShare: "Could not create the link", shareNotFound: "The link was not found or the file was deleted",
  shareExpiredError: "The link has expired", shareRevokedError: "The link was revoked",
  downloadLimit: "The download limit was reached", passwordRequired: "Password required",
});

Object.assign(errorKeys, {
  invalid_share: "invalidShare", share_not_found: "shareNotFound", share_expired: "shareExpiredError",
  share_revoked: "shareRevokedError", download_limit: "downloadLimit", password_required: "passwordRequired",
});

const shareState = { item: null, items: [] };

function openShareCreate(item) {
  if (!item || !item.accessible) return;
  shareState.item = item;
  $("shareItemName").textContent = item.path || state.rootName;
  $("shareForm").reset();
  $("shareExpiry").value = "168";
  $("shareLimit").value = "0";
  $("shareMode").querySelector('[value="upload"]').disabled = !item.is_dir;
  $("shareLimitField").hidden = false;
  $("shareFields").hidden = false;
  $("shareResult").hidden = true;
  $("shareError").hidden = true;
  $("shareConfirm").hidden = false;
  $("shareConfirm").disabled = false;
  openModal($("shareCreateModal"));
}

async function createShare(event) {
  event.preventDefault();
  if (!shareState.item) return;
  $("shareConfirm").disabled = true;
  $("shareError").hidden = true;
  try {
    const mode = $("shareMode").value;
    const data = await request("/shares", {
      method: "POST",
      json: {
        path: shareState.item.path,
        mode,
        expiresHours: Number($("shareExpiry").value),
        password: $("sharePassword").value,
        maxDownloads: mode === "download" ? Number($("shareLimit").value) : 0,
      },
    });
    $("shareUrl").value = new URL(data.url, window.location.origin).href;
    $("shareFields").hidden = true;
    $("shareResult").hidden = false;
    $("shareConfirm").hidden = true;
    toast(t("shareCreated"));
  } catch (error) {
    $("shareError").textContent = errorText(error);
    $("shareError").hidden = false;
  } finally {
    $("shareConfirm").disabled = false;
  }
}

async function copyShareLink() {
  const value = $("shareUrl").value;
  try {
    await navigator.clipboard.writeText(value);
  } catch (_error) {
    $("shareUrl").select();
    document.execCommand("copy");
  }
  toast(t("copiedLink"));
}

function shareStatus(item) {
  if (item.revoked) return t("shareRevoked");
  if (item.expired) return t("shareExpired");
  if (item.exhausted) return t("shareExhausted");
  return t("shareActive");
}

function renderShares() {
  const list = $("shareList");
  list.replaceChildren();
  $("shareEmpty").hidden = shareState.items.length !== 0;
  list.hidden = shareState.items.length === 0;
  for (const item of shareState.items) {
    const row = document.createElement("div");
    row.className = `share-row ${item.active ? "active" : "inactive"}`;
    const info = document.createElement("div");
    info.className = "share-info";
    const name = document.createElement("div");
    name.className = "share-name";
    name.textContent = item.path || state.rootName;
    name.title = item.path || state.rootName;
    const meta = document.createElement("div");
    meta.className = "share-meta";
    const expiry = item.expires ? t("shareUntil", { date: formatDate(item.expires) }) : t("shareNever");
    const downloads = item.mode === "upload" ? t("shareReceive") : (item.maxDownloads
      ? t("shareDownloads", { done: item.downloads, limit: item.maxDownloads })
      : t("shareUnlimited", { count: item.downloads }));
    meta.textContent = `${item.mode === "upload" ? t("shareUpload") : t("shareDownload")} · ${expiry} · ${downloads}`;
    const status = document.createElement("div");
    status.className = "share-status";
    status.textContent = shareStatus(item);
    info.append(name, meta, status);
    row.append(info);
    if (item.active) {
      const revoke = document.createElement("button");
      revoke.type = "button";
      revoke.className = "button compact danger";
      revoke.textContent = t("shareRevoke");
      revoke.addEventListener("click", () => revokeShare(item));
      row.append(revoke);
    }
    list.append(row);
  }
}

async function loadShares() {
  try {
    const data = await request("/shares");
    shareState.items = data.items || [];
    renderShares();
  } catch (error) {
    toastError(error);
  }
}

function openShares() {
  closeSidebar();
  openModal($("sharesModal"));
  loadShares();
}

async function revokeShare(item) {
  if (!window.confirm(t("shareRevokeConfirm"))) return;
  try {
    await request(`/shares/${item.id}`, { method: "DELETE" });
    await loadShares();
  } catch (error) {
    toastError(error);
  }
}

const baseShareRenderSelection = renderSelection;
renderSelection = function shareRenderSelection() {
  baseShareRenderSelection();
  const items = selectedItems();
  $("btnShare").disabled = items.length !== 1 || !items[0]?.accessible;
};

const baseShareShowContextMenu = showContextMenu;
showContextMenu = function shareShowContextMenu(item, x, y) {
  baseShareShowContextMenu(item, x, y);
  $("ctxShare").disabled = !item.accessible;
};

$("btnShare").addEventListener("click", () => openShareCreate(selectedItems()[0]));
$("ctxShare").addEventListener("click", () => { const item = state.contextItem; hideContextMenu(); openShareCreate(item); });
$("sharesLink").addEventListener("click", openShares);
$("shareForm").addEventListener("submit", createShare);
$("btnCopyShare").addEventListener("click", copyShareLink);
$("shareMode").addEventListener("change", () => { $("shareLimitField").hidden = $("shareMode").value === "upload"; });
const baseShareApplyTranslations = applyTranslations;
applyTranslations = function shareApplyTranslations() {
  baseShareApplyTranslations();
  if (typeof shareState !== "undefined" && !$("sharesModal").hidden) renderShares();
};
applyTranslations();
