"use strict";

const $ = (id) => document.getElementById(id);
const SVG_NS = "http://www.w3.org/2000/svg";

const translations = {
  ru: {
    loginTitle: "Вход в WebFileManager", loginSubtitle: "Файлы вашего homeserver",
    username: "Имя пользователя", password: "Пароль", signIn: "Войти", signOut: "Выйти",
    searchPlaceholder: "Поиск в хранилище", upload: "Загрузить", newFolder: "Новая папка",
    storage: "Хранилище", diskUsage: "Использовано", back: "Назад", forward: "Вперёд",
    up: "Вверх", refresh: "Обновить", gridView: "Сетка", listView: "Список",
    move: "Переместить", download: "Скачать", delete: "Удалить", open: "Открыть",
    rename: "Переименовать", cancel: "Отмена", edit: "Изменить", save: "Сохранить",
    loading: "Загрузка…", emptyTitle: "Здесь пусто", emptyText: "Загрузите файлы или создайте папку",
    dropFiles: "Отпустите файлы для загрузки", uploading: "Загрузка…",
    itemsCount: "{count} элементов", selectedCount: "Выбрано: {count}", name: "Имя",
    size: "Размер", modified: "Изменён", folder: "Папка", link: "ссылка",
    createTitle: "Новая папка", nameLabel: "Название", create: "Создать",
    renameTitle: "Переименовать", moveTitle: "Переместить выбранное",
    destinationLabel: "Папка назначения", destinationHint: "Оставьте пустым для корня или укажите путь, например Документы/Проекты",
    deleteTitle: "Переместить в корзину?",
    deleteOne: "«{name}» будет перемещён в корзину.",
    deleteMany: "Выбранные элементы ({count}) будут перемещены в корзину.",
    invalidCredentials: "Неверное имя пользователя или пароль",
    tooManyAttempts: "Слишком много попыток. Повторите через {seconds} с.",
    networkError: "Не удалось связаться с сервером", unauthorized: "Сессия завершена. Войдите снова",
    created: "Папка создана", renamed: "Переименовано", moved: "Перемещено: {count}",
    deleted: "Перемещено в корзину: {count}", uploaded: "Загружено: {count}",
    uploadErrors: "Некоторые файлы не загружены", exists: "Файл или папка с таким именем уже существует",
    saved: "Изменения сохранены", fileChanged: "Файл изменился на сервере. Откройте его заново перед сохранением",
    unsupportedPreview: "Предпросмотр этого типа файла не поддерживается. Файл можно скачать",
    binaryFile: "Бинарный файл нельзя открыть как текст", truncated: "Показаны только первые 2 МиБ. Редактирование недоступно",
    textTooLarge: "Текстовый файл превышает 2 МиБ", invalidSelection: "Выберите хотя бы один элемент",
    operationFailed: "Операция не выполнена", uploadTooLarge: "Загрузка превышает разрешённый размер",
    invalidName: "Недопустимое имя", invalidPath: "Недопустимый путь", notFound: "Файл или папка не найдены",
    permissionDenied: "Недостаточно прав", signingIn: "Вход…", saving: "Сохранение…",
    uploadOf: "Загрузка: {name}", moreFiles: " и ещё {count}", requestFailed: "Ошибка запроса",
    farMode: "Две панели", settings: "Настройки", favorites: "Избранное", recent: "Недавние",
    addFavorite: "В избранное", removeFavorite: "Удалить из избранного", copy: "Копировать", cut: "Вырезать", paste: "Вставить",
    view: "Просмотр", editor: "Редактор", copyShort: "Копия", moveShort: "Перенос", folderShort: "Папка",
    farModeHint: "Режим FAR Manager с горячими клавишами", singleClick: "Открывать одним кликом",
    singleClickHint: "Для выбора используйте Ctrl или флажок", thumbnails: "Миниатюры изображений",
    thumbnailsHint: "Показывать превью вместо значков", iconSize: "Размер значков",
    smallSize: "Маленький", mediumSize: "Средний", largeSize: "Большой", density: "Плотность списка",
    comfortable: "Обычная", compact: "Компактная", done: "Готово", copyTitle: "Копировать выбранное",
    copied: "Скопировано: {count}", copyClipboard: "Скопировано в буфер: {count}", cutClipboard: "Вырезано в буфер: {count}",
    noClipboard: "Буфер обмена пуст", officeTextOnly: "Показано текстовое содержимое без исходной вёрстки",
    invalidDocument: "Не удалось прочитать документ", documentTooLarge: "Документ слишком большой для предпросмотра",
    invalidImage: "Не удалось создать миниатюру", favoriteAdded: "Добавлено в избранное", favoriteRemoved: "Удалено из избранного",
    trash: "Корзина", restore: "Восстановить", deleteForever: "Удалить навсегда", emptyTrash: "Очистить корзину",
    trashEmpty: "Корзина пуста", trashRetention: "Элементы хранятся в корзине {days} дн.", trashKeepForever: "Автоматическая очистка корзины отключена",
    restored: "Восстановлено: {count}", permanentlyDeleted: "Удалено навсегда: {count}", trashEmptied: "Корзина очищена",
    permanentDeleteTitle: "Удалить без возможности восстановления?", permanentDeleteMessage: "Выбранные элементы ({count}) будут удалены навсегда.",
    emptyTrashTitle: "Очистить корзину?", emptyTrashMessage: "Все элементы в корзине будут удалены навсегда.",
    archive: "Архивировать", extract: "Распаковать", archiveTitle: "Создать ZIP-архив", archiveName: "Имя архива",
    extractTitle: "Распаковать ZIP-архив", archived: "Архив создан", extracted: "Архив распакован",
    invalidArchive: "Некорректный или небезопасный ZIP-архив", archiveTooLarge: "Архив превышает установленный лимит",
    unsupportedSymlink: "Символические ссылки в архивах не поддерживаются", unsupportedFileType: "Тип файла не поддерживается для архивирования",
    searchResults: "Найдено в хранилище: {count}", searchTruncated: "Показаны первые {count} результатов. Уточните запрос.",
    noSearchResults: "Ничего не найдено", invalidQuery: "Введите поисковый запрос", invalidDestination: "Недопустимая папка назначения",
  },
  en: {
    loginTitle: "Sign in to WebFileManager", loginSubtitle: "Files on your homeserver",
    username: "Username", password: "Password", signIn: "Sign in", signOut: "Sign out",
    searchPlaceholder: "Search storage", upload: "Upload", newFolder: "New folder",
    storage: "Storage", diskUsage: "Used", back: "Back", forward: "Forward",
    up: "Parent folder", refresh: "Refresh", gridView: "Grid view", listView: "List view",
    move: "Move", download: "Download", delete: "Delete", open: "Open",
    rename: "Rename", cancel: "Cancel", edit: "Edit", save: "Save",
    loading: "Loading…", emptyTitle: "This folder is empty", emptyText: "Upload files or create a folder",
    dropFiles: "Drop files to upload", uploading: "Uploading…",
    itemsCount: "{count} items", selectedCount: "Selected: {count}", name: "Name",
    size: "Size", modified: "Modified", folder: "Folder", link: "link",
    createTitle: "New folder", nameLabel: "Name", create: "Create",
    renameTitle: "Rename", moveTitle: "Move selected items",
    destinationLabel: "Destination folder", destinationHint: "Leave empty for the root or enter a path such as Documents/Projects",
    deleteTitle: "Move to trash?",
    deleteOne: "“{name}” will be moved to the trash.",
    deleteMany: "The selected items ({count}) will be moved to the trash.",
    invalidCredentials: "Invalid username or password",
    tooManyAttempts: "Too many attempts. Try again in {seconds} s.",
    networkError: "Could not reach the server", unauthorized: "Your session ended. Sign in again",
    created: "Folder created", renamed: "Renamed", moved: "Moved: {count}",
    deleted: "Moved to trash: {count}", uploaded: "Uploaded: {count}",
    uploadErrors: "Some files were not uploaded", exists: "A file or folder with this name already exists",
    saved: "Changes saved", fileChanged: "The file changed on the server. Reopen it before saving",
    unsupportedPreview: "This file type cannot be previewed. You can download it instead",
    binaryFile: "A binary file cannot be opened as text", truncated: "Only the first 2 MiB are shown. Editing is disabled",
    textTooLarge: "The text file exceeds 2 MiB", invalidSelection: "Select at least one item",
    operationFailed: "The operation failed", uploadTooLarge: "The upload exceeds the allowed size",
    invalidName: "Invalid name", invalidPath: "Invalid path", notFound: "File or folder not found",
    permissionDenied: "Permission denied", signingIn: "Signing in…", saving: "Saving…",
    uploadOf: "Uploading: {name}", moreFiles: " and {count} more", requestFailed: "Request failed",
    farMode: "Dual panels", settings: "Settings", favorites: "Favorites", recent: "Recent",
    addFavorite: "Add to favorites", removeFavorite: "Remove from favorites", copy: "Copy", cut: "Cut", paste: "Paste",
    view: "View", editor: "Edit", copyShort: "Copy", moveShort: "Move", folderShort: "Folder",
    farModeHint: "FAR Manager mode with keyboard shortcuts", singleClick: "Open with one click",
    singleClickHint: "Use Ctrl or the checkbox to select", thumbnails: "Image thumbnails",
    thumbnailsHint: "Show previews instead of icons", iconSize: "Icon size",
    smallSize: "Small", mediumSize: "Medium", largeSize: "Large", density: "List density",
    comfortable: "Comfortable", compact: "Compact", done: "Done", copyTitle: "Copy selected items",
    copied: "Copied: {count}", copyClipboard: "Copied to clipboard: {count}", cutClipboard: "Cut to clipboard: {count}",
    noClipboard: "Clipboard is empty", officeTextOnly: "Text content is shown without the original layout",
    invalidDocument: "Could not read the document", documentTooLarge: "The document is too large to preview",
    invalidImage: "Could not create thumbnail", favoriteAdded: "Added to favorites", favoriteRemoved: "Removed from favorites",
    trash: "Trash", restore: "Restore", deleteForever: "Delete forever", emptyTrash: "Empty trash",
    trashEmpty: "Trash is empty", trashRetention: "Items are kept in the trash for {days} days", trashKeepForever: "Automatic trash cleanup is disabled",
    restored: "Restored: {count}", permanentlyDeleted: "Permanently deleted: {count}", trashEmptied: "Trash emptied",
    permanentDeleteTitle: "Delete permanently?", permanentDeleteMessage: "The selected items ({count}) will be deleted forever.",
    emptyTrashTitle: "Empty the trash?", emptyTrashMessage: "Every item in the trash will be deleted forever.",
    archive: "Archive", extract: "Extract", archiveTitle: "Create ZIP archive", archiveName: "Archive name",
    extractTitle: "Extract ZIP archive", archived: "Archive created", extracted: "Archive extracted",
    invalidArchive: "Invalid or unsafe ZIP archive", archiveTooLarge: "The archive exceeds the configured limit",
    unsupportedSymlink: "Symbolic links are not supported in archives", unsupportedFileType: "This file type cannot be archived",
    searchResults: "Found in storage: {count}", searchTruncated: "Showing the first {count} results. Refine your query.",
    noSearchResults: "No results found", invalidQuery: "Enter a search query", invalidDestination: "Invalid destination folder",
  },
};

const errorKeys = {
  invalid_credentials: "invalidCredentials",
  too_many_attempts: "tooManyAttempts",
  unauthorized: "unauthorized",
  exists: "exists",
  file_changed: "fileChanged",
  unsupported_preview: "unsupportedPreview",
  binary_file: "binaryFile",
  text_too_large: "textTooLarge",
  invalid_selection: "invalidSelection",
  upload_too_large: "uploadTooLarge",
  invalid_name: "invalidName",
  invalid_path: "invalidPath",
  not_found: "notFound",
  permission_denied: "permissionDenied",
  invalid_document: "invalidDocument",
  document_too_large: "documentTooLarge",
  invalid_image: "invalidImage",
  invalid_archive: "invalidArchive",
  archive_too_large: "archiveTooLarge",
  unsupported_symlink: "unsupportedSymlink",
  unsupported_file_type: "unsupportedFileType",
  invalid_query: "invalidQuery",
  invalid_destination: "invalidDestination",
};

const state = {
  lang: localStorage.getItem("wfm-lang") || document.documentElement.dataset.lang || "ru",
  view: localStorage.getItem("wfm-view") || "grid",
  auth: false,
  csrf: "",
  user: "",
  rootName: "Files",
  path: "",
  items: [],
  selected: new Set(),
  history: [""],
  historyIndex: 0,
  sort: "name",
  order: "asc",
  requestId: 0,
  lastSelectedIndex: null,
  contextItem: null,
  inputMode: null,
  inputItem: null,
  deletePaths: [],
  deleteItems: [],
  deleteOnSuccess: null,
  deleteMode: "storage",
  clipboard: null,
  previewItem: null,
  previewReload: null,
  pdf: null,
  textData: null,
  uploading: false,
  searchTruncated: false,
};

class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data || {};
  }
}

function t(key, variables = {}) {
  const table = translations[state.lang] || translations.ru;
  let value = table[key] || translations.ru[key] || key;
  for (const [name, replacement] of Object.entries(variables)) {
    value = value.replaceAll(`{${name}}`, String(replacement));
  }
  return value;
}

function icon(name, extraClass = "") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", `icon ${extraClass}`.trim());
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

function applyTranslations() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((element) => {
    element.title = t(element.dataset.i18nTitle);
    element.setAttribute("aria-label", element.title);
  });
  $("langBadge").textContent = state.lang.toUpperCase();
  if (state.auth) {
    renderBreadcrumbs(state.breadcrumbs || [{ name: state.rootName, path: "" }]);
    renderFiles();
    renderSelection();
  }
}

function setTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  localStorage.setItem("wfm-theme", dark ? "dark" : "light");
  for (const id of ["btnTheme", "loginTheme"]) {
    const use = $(id).querySelector("use");
    use.setAttribute("href", dark ? "#i-sun" : "#i-moon");
    $(id).title = dark ? "Light theme" : "Dark theme";
    $(id).setAttribute("aria-label", $(id).title);
  }
}

function toggleLanguage() {
  state.lang = state.lang === "ru" ? "en" : "ru";
  localStorage.setItem("wfm-lang", state.lang);
  applyTranslations();
}

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value.toFixed(index === 0 || value >= 10 ? 0 : 1)} ${units[index]}`;
}

function formatDate(value) {
  const date = new Date(value);
  return date.toLocaleString(state.lang === "ru" ? "ru-RU" : "en-US", {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function itemIcon(item) {
  if (item.is_dir) return "folder";
  const mime = item.mime || "";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (/zip|rar|7z|tar|gzip/.test(mime) || [".zip", ".rar", ".7z", ".tar", ".gz"].includes(item.ext)) return "archive";
  return "file";
}

function isImageItem(item) {
  return !item.is_dir && item.accessible && item.mime?.startsWith("image/") && item.mime !== "image/svg+xml";
}

function thumbnailElement(item, table = false) {
  const image = document.createElement("img");
  image.className = table ? "table-thumbnail" : "file-thumbnail";
  image.loading = "lazy";
  image.alt = "";
  image.src = `/api/thumbnail?path=${encodeURIComponent(item.path)}&size=${table ? 64 : 256}`;
  image.addEventListener("error", () => image.replaceWith(icon(itemIcon(item))));
  return image;
}

function toggleItemSelection(item) {
  const paths = new Set(state.selected);
  if (paths.has(item.path)) paths.delete(item.path);
  else paths.add(item.path);
  setSelection(paths);
}

function createSelectButton(item, table = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = table ? "table-file-select" : "file-select";
  button.title = item.name;
  button.setAttribute("aria-label", item.name);
  if (table) {
    const typeIcon = state.settings?.thumbnails && isImageItem(item)
      ? thumbnailElement(item, true)
      : icon(itemIcon(item), "select-type-icon");
    typeIcon.classList.add("select-type-icon");
    if (item.is_dir) typeIcon.classList.add("folder");
    button.append(typeIcon);
    button.append(icon("check", "select-check"));
  } else {
    button.append(icon("check"));
  }
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleItemSelection(item);
  });
  return button;
}

function errorText(error) {
  if (error instanceof TypeError) return t("networkError");
  const code = error.data?.error || error.message;
  const key = errorKeys[code];
  if (key) return t(key, { seconds: error.data?.retryAfter || 60 });
  return t("requestFailed");
}

function toast(message, type = "success") {
  const element = document.createElement("div");
  element.className = `toast ${type === "error" ? "error" : ""}`;
  element.append(icon(type === "error" ? "warning" : "check"));
  const text = document.createElement("span");
  text.textContent = message;
  element.append(text);
  $("toastContainer").append(element);
  setTimeout(() => element.remove(), 4500);
}

function toastError(error) {
  toast(errorText(error), "error");
}

async function request(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  const init = { credentials: "same-origin", ...options, method, headers };
  if (Object.hasOwn(options, "json")) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.json);
    delete init.json;
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && state.csrf) {
    headers["X-CSRF-Token"] = state.csrf;
  }
  const response = await fetch(`/api${path}`, init);
  const contentType = response.headers.get("Content-Type") || "";
  const data = contentType.includes("application/json") ? await response.json() : {};
  if (response.status === 401 && path !== "/login") {
    showLogin();
  }
  if (!response.ok) {
    throw new ApiError(data.error || `HTTP ${response.status}`, response.status, data);
  }
  return data;
}

function showLogin() {
  state.auth = false;
  state.csrf = "";
  state.selected.clear();
  $("app").hidden = true;
  $("loginScreen").hidden = false;
  $("inpPass").value = "";
  closeAllModals();
  hideContextMenu();
}

function applySession(data) {
  state.auth = true;
  state.csrf = data.csrfToken;
  state.user = data.user;
  state.rootName = data.rootName || "Files";
  $("userName").textContent = state.user;
  $("rootName").textContent = state.rootName;
  $("loginScreen").hidden = true;
  $("app").hidden = false;
  loadStorage();
}

function closeAllModals() {
  document.querySelectorAll(".modal-backdrop").forEach((modal) => { modal.hidden = true; });
  resetPreview();
}

function parentPath(path) {
  const parts = path.split("/").filter(Boolean);
  parts.pop();
  return parts.join("/");
}

function hasSearchQuery() {
  return Boolean($("searchInput").value.trim());
}

function appendItemLocation(container, item) {
  if (!hasSearchQuery()) return;
  const location = document.createElement("div");
  location.className = "file-location";
  const parent = parentPath(item.path);
  location.textContent = parent ? `${state.rootName} / ${parent}` : state.rootName;
  location.title = location.textContent;
  container.append(location);
}

function selectedItems() {
  return state.items.filter((item) => state.selected.has(item.path));
}

function setSelection(paths, { render = true } = {}) {
  state.selected = new Set(paths);
  if (render) {
    document.querySelectorAll("[data-item-path]").forEach((element) => {
      element.classList.toggle("selected", state.selected.has(element.dataset.itemPath));
    });
    document.querySelectorAll("[data-select-path]").forEach((element) => {
      element.setAttribute("aria-checked", state.selected.has(element.dataset.selectPath) ? "true" : "false");
    });
    renderSelection();
  }
}

function selectItem(item, event) {
  const index = state.items.findIndex((candidate) => candidate.path === item.path);
  if (event.shiftKey && state.lastSelectedIndex !== null) {
    const [start, end] = [state.lastSelectedIndex, index].sort((a, b) => a - b);
    setSelection(state.items.slice(start, end + 1).map((candidate) => candidate.path));
  } else if (event.ctrlKey || event.metaKey) {
    const paths = new Set(state.selected);
    if (paths.has(item.path)) paths.delete(item.path);
    else paths.add(item.path);
    state.lastSelectedIndex = index;
    setSelection(paths);
  } else {
    state.lastSelectedIndex = index;
    setSelection([item.path]);
  }
}

function renderSelection() {
  const count = state.selected.size;
  $("selectionBar").hidden = count === 0;
  $("selectionCount").textContent = t("selectedCount", { count });
  $("statusSelection").textContent = count ? t("selectedCount", { count }) : "";
  const items = selectedItems();
  $("btnMove").disabled = count === 0;
  $("btnCopy").disabled = count === 0;
  $("btnCut").disabled = count === 0;
  $("btnDelete").disabled = count === 0;
  $("btnArchive").disabled = count === 0;
  $("btnPaste").disabled = !state.clipboard;
  $("btnDownload").disabled = items.length !== 1 || !items[0]?.accessible;
}

function renderBreadcrumbs(breadcrumbs) {
  state.breadcrumbs = breadcrumbs;
  const container = $("breadcrumb");
  container.replaceChildren();
  breadcrumbs.forEach((crumb, index) => {
    if (index) {
      const separator = document.createElement("span");
      separator.className = "crumb-separator";
      separator.textContent = "/";
      container.append(separator);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "crumb";
    button.textContent = crumb.name;
    button.title = crumb.name;
    button.addEventListener("click", () => navigate(crumb.path));
    container.append(button);
  });
}

function createMoreButton(item) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-button file-more";
  button.title = "⋯";
  button.setAttribute("aria-label", item.name);
  button.append(icon("more"));
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const rect = button.getBoundingClientRect();
    showContextMenu(item, rect.left, rect.bottom + 4);
  });
  return button;
}

function bindItemEvents(element, item) {
  element.dataset.itemPath = item.path;
  element.draggable = true;
  element.addEventListener("click", (event) => {
    if (event.target.closest(".file-select, .table-file-select")) return;
    if (state.settings?.singleClick && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      openItem(item);
    } else {
      selectItem(item, event);
    }
  });
  element.addEventListener("dblclick", () => {
    if (!state.settings?.singleClick) openItem(item);
  });
  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      openItem(item);
    }
    if (event.key === " ") {
      event.preventDefault();
      selectItem(item, event);
    }
  });
  element.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (!state.selected.has(item.path)) setSelection([item.path]);
    showContextMenu(item, event.clientX, event.clientY);
  });
  element.addEventListener("dragstart", (event) => {
    if (!state.selected.has(item.path)) setSelection([item.path]);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-webfm-paths", JSON.stringify([...state.selected]));
    event.dataTransfer.setData("text/plain", item.name);
  });
  element.addEventListener("dragend", clearDropTargets);
  if (item.is_dir && item.accessible) {
    element.addEventListener("dragover", (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = event.dataTransfer.types.includes("Files") ? "copy" : "move";
      element.classList.add("drop-target");
    });
    element.addEventListener("dragleave", () => element.classList.remove("drop-target"));
    element.addEventListener("drop", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      element.classList.remove("drop-target");
      $("dropOverlay").hidden = true;
      if (event.dataTransfer.files.length) {
        await uploadFiles(event.dataTransfer.files, item.path);
        return;
      }
      const raw = event.dataTransfer.getData("application/x-webfm-paths");
      if (!raw) return;
      try {
        const paths = JSON.parse(raw);
        if (!paths.includes(item.path)) await moveItems(paths, item.path);
      } catch (error) {
        toastError(error);
      }
    });
  }
}

function createFileCard(item) {
  const card = document.createElement("article");
  card.className = `file-card ${item.accessible ? "" : "inaccessible"}`.trim();
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", item.name);
  const iconWrap = document.createElement("div");
  iconWrap.className = `file-icon ${item.is_dir ? "folder" : ""}`;
  if (state.settings?.thumbnails && isImageItem(item)) iconWrap.append(thumbnailElement(item));
  else iconWrap.append(icon(itemIcon(item)));
  iconWrap.classList.add("file-select-target");
  iconWrap.dataset.selectPath = item.path;
  iconWrap.tabIndex = 0;
  iconWrap.setAttribute("role", "checkbox");
  iconWrap.setAttribute("aria-checked", state.selected.has(item.path) ? "true" : "false");
  iconWrap.setAttribute("aria-label", item.name);
  iconWrap.title = item.name;
  iconWrap.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleItemSelection(item);
  });
  iconWrap.addEventListener("keydown", (event) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      toggleItemSelection(item);
    }
  });
  const name = document.createElement("div");
  name.className = "file-name";
  name.title = item.name;
  name.textContent = item.name;
  const meta = document.createElement("div");
  meta.className = "file-meta";
  meta.textContent = item.is_dir ? t("folder") : formatBytes(item.size);
  card.append(iconWrap, name, meta, createSelectButton(item), createMoreButton(item));
  appendItemLocation(card, item);
  if (item.is_symlink) {
    const badge = document.createElement("span");
    badge.className = "symlink-badge";
    badge.textContent = t("link");
    meta.append(" · ", badge);
  }
  bindItemEvents(card, item);
  return card;
}

function sortHeader(labelKey, field) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `sort-button ${state.sort === field ? "active" : ""}`;
  button.textContent = t(labelKey) + (state.sort === field ? (state.order === "asc" ? " ↑" : " ↓") : "");
  button.addEventListener("click", () => {
    if (state.sort === field) state.order = state.order === "asc" ? "desc" : "asc";
    else {
      state.sort = field;
      state.order = "asc";
    }
    loadFiles(state.path);
  });
  return button;
}

function createFileTable(items) {
  const wrap = document.createElement("div");
  wrap.className = "file-table-wrap";
  const table = document.createElement("table");
  table.className = "file-table";
  const thead = document.createElement("thead");
  const header = document.createElement("tr");
  const emptyHeading = document.createElement("th");
  const nameHeading = document.createElement("th");
  nameHeading.append(sortHeader("name", "name"));
  const sizeHeading = document.createElement("th");
  sizeHeading.append(sortHeader("size", "size"));
  const modifiedHeading = document.createElement("th");
  modifiedHeading.append(sortHeader("modified", "modified"));
  header.append(emptyHeading, nameHeading, sizeHeading, modifiedHeading, document.createElement("th"));
  thead.append(header);
  const tbody = document.createElement("tbody");
  for (const item of items) {
    const row = document.createElement("tr");
    row.className = "file-row";
    row.tabIndex = 0;
    const iconCell = document.createElement("td");
    iconCell.append(createSelectButton(item, true));
    const nameCell = document.createElement("td");
    const nameWrap = document.createElement("div");
    nameWrap.className = "row-name";
    const name = document.createElement("span");
    name.textContent = item.name;
    name.title = item.name;
    nameWrap.append(name);
    if (item.is_symlink) {
      const badge = document.createElement("span");
      badge.className = "symlink-badge";
      badge.textContent = t("link");
      nameWrap.append(badge);
    }
    nameCell.append(nameWrap);
    appendItemLocation(nameCell, item);
    const size = document.createElement("td");
    size.textContent = item.is_dir ? "—" : formatBytes(item.size);
    const modified = document.createElement("td");
    modified.textContent = formatDate(item.modified);
    const actions = document.createElement("td");
    const more = createMoreButton(item);
    more.classList.add("table-more");
    actions.append(more);
    row.append(iconCell, nameCell, size, modified, actions);
    bindItemEvents(row, item);
    tbody.append(row);
  }
  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function renderFiles() {
  const container = $("filesView");
  container.replaceChildren();
  $("emptyState").hidden = state.items.length !== 0;
  $("emptyState").querySelector("h2").textContent = hasSearchQuery() ? t("noSearchResults") : t("emptyTitle");
  $("emptyState").querySelector("p").textContent = hasSearchQuery() ? "" : t("emptyText");
  if (!state.items.length) return;
  if (hasSearchQuery()) {
    const notice = document.createElement("div");
    notice.className = "search-results-notice";
    notice.textContent = state.searchTruncated
      ? t("searchTruncated", { count: state.items.length })
      : t("searchResults", { count: state.items.length });
    container.append(notice);
  }
  if (state.view === "grid") {
    const grid = document.createElement("div");
    grid.className = "file-grid";
    state.items.forEach((item) => grid.append(createFileCard(item)));
    container.append(grid);
  } else {
    container.append(createFileTable(state.items));
  }
  setSelection(state.selected);
}

function updateNavigation() {
  $("btnBack").disabled = state.historyIndex <= 0;
  $("btnFwd").disabled = state.historyIndex >= state.history.length - 1;
  $("btnUp").disabled = !state.path;
  $("statusPath").textContent = state.path || state.rootName;
}

async function loadFiles(path = state.path) {
  const id = ++state.requestId;
  $("loadingState").hidden = false;
  $("emptyState").hidden = true;
  try {
    const query = $("searchInput").value.trim();
    const params = new URLSearchParams({ path, sort: state.sort, order: state.order });
    if (query) params.set("q", query);
    const data = await request(`${query ? "/search" : "/files"}?${params}`);
    if (id !== state.requestId) return;
    state.path = data.current_path;
    state.items = data.items;
    state.searchTruncated = Boolean(data.truncated);
    state.selected.clear();
    state.lastSelectedIndex = null;
    renderBreadcrumbs(data.breadcrumbs);
    renderFiles();
    renderSelection();
    $("statusItems").textContent = query
      ? t("searchResults", { count: data.items.length })
      : t("itemsCount", { count: data.items.length });
    updateNavigation();
  } catch (error) {
    if (state.auth) toastError(error);
  } finally {
    if (id === state.requestId) $("loadingState").hidden = true;
  }
}

async function navigate(path) {
  if (path === state.path && state.items.length && !hasSearchQuery()) return;
  $("searchInput").value = "";
  state.history = state.history.slice(0, state.historyIndex + 1);
  if (state.history[state.historyIndex] !== path) state.history.push(path);
  state.historyIndex = state.history.length - 1;
  updateNavigation();
  closeSidebar();
  await loadFiles(path);
}

async function goBack() {
  if (state.historyIndex <= 0) return;
  state.historyIndex -= 1;
  await loadFiles(state.history[state.historyIndex]);
  updateNavigation();
}

async function goForward() {
  if (state.historyIndex >= state.history.length - 1) return;
  state.historyIndex += 1;
  await loadFiles(state.history[state.historyIndex]);
  updateNavigation();
}

async function loadStorage() {
  try {
    const data = await request("/storage");
    $("storageFill").style.width = `${Math.min(data.percent, 100)}%`;
    $("storagePercent").textContent = `${data.percent}%`;
    $("storageText").textContent = `${formatBytes(data.used)} / ${formatBytes(data.total)}`;
  } catch (_error) {
    $("storageText").textContent = "—";
  }
}

function showContextMenu(item, x, y) {
  state.contextItem = item;
  if (!state.selected.has(item.path)) setSelection([item.path]);
  const menu = $("contextMenu");
  menu.hidden = false;
  $("ctxOpen").disabled = !item.accessible;
  $("ctxDownload").disabled = !item.accessible;
  $("ctxArchive").disabled = !item.accessible;
  $("ctxExtract").hidden = item.is_dir || item.ext !== ".zip" || !item.accessible;
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
}

function hideContextMenu() {
  $("contextMenu").hidden = true;
  state.contextItem = null;
}

function openItem(item) {
  if (!item.accessible) return;
  if (typeof recordRecent === "function") recordRecent(item);
  if (item.is_dir) navigate(item.path);
  else openPreview(item, () => loadFiles(state.path));
}

function downloadItem(item) {
  if (!item || !item.accessible) return;
  const link = document.createElement("a");
  link.href = `/api/download?path=${encodeURIComponent(item.path)}`;
  link.download = item.is_dir ? `${item.name}.zip` : item.name;
  document.body.append(link);
  link.click();
  link.remove();
}

function openModal(modal) {
  modal.hidden = false;
  const focusTarget = modal.querySelector("input, textarea, button");
  setTimeout(() => focusTarget?.focus(), 0);
}

function closeModal(modal) {
  modal.hidden = true;
  if (modal === $("previewModal")) resetPreview();
}

function openInputModal(mode, item = null) {
  state.inputMode = mode;
  state.inputItem = item;
  $("inputError").hidden = true;
  const input = $("inputValue");
  input.required = !["move", "copy", "extract"].includes(mode);
  if (mode === "mkdir") {
    $("inputTitle").textContent = t("createTitle");
    $("inputLabel").textContent = t("nameLabel");
    $("inputConfirm").textContent = t("create");
    $("inputHint").textContent = "";
    input.value = "";
  } else if (mode === "rename") {
    $("inputTitle").textContent = t("renameTitle");
    $("inputLabel").textContent = t("nameLabel");
    $("inputConfirm").textContent = t("save");
    $("inputHint").textContent = "";
    input.value = item.name;
  } else if (mode === "copy") {
    $("inputTitle").textContent = t("copyTitle");
    $("inputLabel").textContent = t("destinationLabel");
    $("inputConfirm").textContent = t("copy");
    $("inputHint").textContent = t("destinationHint");
    input.value = item?.defaultDestination || "";
  } else if (mode === "archive") {
    $("inputTitle").textContent = t("archiveTitle");
    $("inputLabel").textContent = t("archiveName");
    $("inputConfirm").textContent = t("archive");
    $("inputHint").textContent = "";
    input.value = item?.defaultName || "archive.zip";
  } else if (mode === "extract") {
    $("inputTitle").textContent = t("extractTitle");
    $("inputLabel").textContent = t("destinationLabel");
    $("inputConfirm").textContent = t("extract");
    $("inputHint").textContent = t("destinationHint");
    input.value = item?.defaultDestination || "";
  } else {
    $("inputTitle").textContent = t("moveTitle");
    $("inputLabel").textContent = t("destinationLabel");
    $("inputConfirm").textContent = t("move");
    $("inputHint").textContent = t("destinationHint");
    input.value = item?.defaultDestination || "";
  }
  openModal($("inputModal"));
  setTimeout(() => {
    input.focus();
    if (mode === "rename") {
      const dot = item.name.lastIndexOf(".");
      input.setSelectionRange(0, dot > 0 ? dot : item.name.length);
    }
  }, 0);
}

function archiveItems(paths = [...state.selected]) {
  if (!paths.length) return;
  const items = state.items.filter((item) => paths.includes(item.path));
  const defaultName = items.length === 1 ? `${items[0].name}.zip` : "archive.zip";
  openInputModal("archive", { paths, destination: state.path, defaultName });
}

function extractItem(item) {
  if (!item || item.ext !== ".zip") return;
  openInputModal("extract", { path: item.path, defaultDestination: state.path });
}

async function submitInput(event) {
  event.preventDefault();
  const value = $("inputValue").value.trim();
  const mode = state.inputMode;
  const item = state.inputItem;
  $("inputConfirm").disabled = true;
  $("inputError").hidden = true;
  try {
    if (mode === "mkdir") {
      const parent = item?.far ? farActive().path : state.path;
      await request("/mkdir", { method: "POST", json: { parent, name: value } });
      toast(t("created"));
    } else if (mode === "rename") {
      await request("/rename", { method: "POST", json: { old: item.path, new: value } });
      toast(t("renamed"));
    } else if (mode === "move") {
      if (item?.far) await farOperation("move", value);
      else await moveItems([...state.selected], value);
    } else if (mode === "copy") {
      if (item?.far) await farOperation("copy", value);
      else await copyItems([...state.selected], value);
    } else if (mode === "archive") {
      await request("/archive", { method: "POST", json: { paths: item.paths, destination: item.destination, name: value } });
      toast(t("archived"));
    } else if (mode === "extract") {
      await request("/extract", { method: "POST", json: { path: item.path, destination: value } });
      toast(t("extracted"));
    }
    closeModal($("inputModal"));
    if (item?.far) await refreshFarPanels();
    else await loadFiles(state.path);
  } catch (error) {
    $("inputError").textContent = errorText(error);
    $("inputError").hidden = false;
  } finally {
    $("inputConfirm").disabled = false;
  }
}

async function moveItems(paths, destination) {
  const data = await request("/move", { method: "POST", json: { paths, destination } });
  toast(t("moved", { count: data.moved }));
  await loadFiles(state.path);
}

function confirmDelete(paths, items = selectedItems(), onSuccess = null) {
  if (!paths.length) return;
  state.deleteMode = "storage";
  state.deletePaths = paths;
  state.deleteItems = items;
  state.deleteOnSuccess = onSuccess;
  $("confirmError").hidden = true;
  $("confirmTitle").textContent = t("deleteTitle");
  $("confirmAction").textContent = t("delete");
  $("confirmMessage").textContent = paths.length === 1
    ? t("deleteOne", { name: items[0]?.name || paths[0] })
    : t("deleteMany", { count: paths.length });
  openModal($("confirmModal"));
}

async function deleteConfirmed() {
  $("confirmAction").disabled = true;
  $("confirmError").hidden = true;
  try {
    if (state.deleteMode === "trashDelete") {
      const data = await request("/trash/delete", { method: "POST", json: { ids: state.deletePaths } });
      closeModal($("confirmModal"));
      toast(t("permanentlyDeleted", { count: data.deleted }));
    } else if (state.deleteMode === "trashEmpty") {
      await request("/trash", { method: "DELETE" });
      closeModal($("confirmModal"));
      toast(t("trashEmptied"));
    } else {
      const data = await request("/delete", { method: "DELETE", json: { paths: state.deletePaths } });
      closeModal($("confirmModal"));
      toast(t("deleted", { count: data.deleted }));
    }
    if (state.deleteMode === "storage") {
      if (state.deleteOnSuccess) await state.deleteOnSuccess();
      else await loadFiles(state.path);
    } else {
      await loadTrash();
      if (typeof isFarMode === "function" && isFarMode()) await refreshFarPanels();
      else await loadFiles(state.path);
    }
  } catch (error) {
    $("confirmError").textContent = errorText(error);
    $("confirmError").hidden = false;
  } finally {
    $("confirmAction").disabled = false;
  }
}

function clearDropTargets() {
  document.querySelectorAll(".drop-target").forEach((element) => element.classList.remove("drop-target"));
}

function uploadFiles(files, destination = null) {
  if (!files.length || state.uploading) return Promise.resolve();
  const targetPath = destination ?? (typeof isFarMode === "function" && isFarMode() ? farActive().path : state.path);
  state.uploading = true;
  const form = new FormData();
  Array.from(files).forEach((file) => form.append("file", file, file.name));
  $("uploadProgress").hidden = false;
  $("uploadProgressFill").style.width = "0%";
  $("uploadPercent").textContent = "0%";
  $("uploadLabel").textContent = t("uploadOf", { name: files[0].name })
    + (files.length > 1 ? t("moreFiles", { count: files.length - 1 }) : "");

  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/upload?path=${encodeURIComponent(targetPath)}`);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("X-CSRF-Token", state.csrf);
    xhr.responseType = "json";
    xhr.upload.addEventListener("progress", (event) => {
      if (!event.lengthComputable) return;
      const percent = Math.round(event.loaded / event.total * 100);
      $("uploadProgressFill").style.width = `${percent}%`;
      $("uploadPercent").textContent = `${percent}%`;
    });
    xhr.addEventListener("load", async () => {
      const data = xhr.response || {};
      if (xhr.status === 401) showLogin();
      if (data.saved?.length) toast(t("uploaded", { count: data.saved.length }));
      if (data.errors?.length || xhr.status >= 400) {
        const firstError = data.errors?.[0]?.error || data.error;
        toast(firstError === "exists" ? t("exists") : errorText(new ApiError(firstError, xhr.status, data)), "error");
      }
      if (data.saved?.length) {
        if (typeof isFarMode === "function" && isFarMode()) await refreshFarPanels();
        else await loadFiles(state.path);
      }
      resolve();
    });
    xhr.addEventListener("error", () => {
      toast(t("networkError"), "error");
      resolve();
    });
    xhr.addEventListener("loadend", () => {
      state.uploading = false;
      $("uploadProgress").hidden = true;
      $("filePicker").value = "";
    });
    xhr.send(form);
  });
}

let pdfjsPromise = null;
let pdfResizeTimer = null;

function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("/static/vendor/pdfjs/pdf.min.mjs").then((library) => {
      library.GlobalWorkerOptions.workerSrc = "/static/vendor/pdfjs/pdf.worker.min.mjs";
      return library;
    });
  }
  return pdfjsPromise;
}

function destroyPdfPreview() {
  const pdf = state.pdf;
  state.pdf = null;
  if (!pdf) return;
  try { pdf.renderTask?.cancel(); } catch (_error) {}
  try {
    if (pdf.document) pdf.document.destroy();
    else pdf.loadingTask?.destroy();
  } catch (_error) {}
}

function pdfButton(label, iconName, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-button";
  button.title = label;
  button.setAttribute("aria-label", label);
  if (iconName) button.append(icon(iconName));
  else button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

async function renderPdfPage() {
  const pdf = state.pdf;
  if (!pdf?.document) return;
  const renderId = ++pdf.renderId;
  try { pdf.renderTask?.cancel(); } catch (_error) {}
  const page = await pdf.document.getPage(pdf.pageNumber);
  const unscaled = page.getViewport({ scale: 1 });
  const availableWidth = Math.max(260, $("previewBody").clientWidth - 40);
  const fit = Math.min(availableWidth / unscaled.width, 2.5);
  const ratio = window.devicePixelRatio || 1;
  const viewport = page.getViewport({ scale: fit * pdf.zoom * ratio });
  const canvas = document.createElement("canvas");
  canvas.className = "pdf-canvas";
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.width = `${Math.floor(viewport.width / ratio)}px`;
  canvas.setAttribute("aria-label", `${state.previewItem?.name || "PDF"} — ${pdf.pageNumber} / ${pdf.document.numPages}`);
  pdf.pageContainer.replaceChildren(canvas);
  pdf.renderTask = page.render({ canvasContext: canvas.getContext("2d"), viewport });
  try {
    await pdf.renderTask.promise;
    page.cleanup();
  } finally {
    pdf.renderTask = null;
  }
  if (!state.pdf || state.pdf !== pdf || renderId !== pdf.renderId) return;
  pdf.info.textContent = `${pdf.pageNumber} / ${pdf.document.numPages} · ${Math.round(pdf.zoom * 100)}%`;
  pdf.previous.disabled = pdf.pageNumber <= 1;
  pdf.next.disabled = pdf.pageNumber >= pdf.document.numPages;
}

async function renderPdfDocument(item, url) {
  const viewer = document.createElement("div");
  viewer.className = "pdf-viewer";
  const toolbar = document.createElement("div");
  toolbar.className = "pdf-toolbar";
  const pageContainer = document.createElement("div");
  pageContainer.className = "pdf-page-container";
  viewer.append(toolbar, pageContainer);
  $("previewBody").replaceChildren(viewer);
  const pdf = {
    path: item.path,
    document: null,
    loadingTask: null,
    renderTask: null,
    renderId: 0,
    pageNumber: 1,
    zoom: 1,
    pageContainer,
    info: document.createElement("span"),
    previous: null,
    next: null,
  };
  pdf.info.className = "pdf-page-info";
  pdf.previous = pdfButton("Previous page", "back", () => {
    if (!state.pdf || state.pdf.pageNumber <= 1) return;
    state.pdf.pageNumber -= 1;
    renderPdfPage().catch(toastError);
  });
  pdf.next = pdfButton("Next page", "forward", () => {
    if (!state.pdf || state.pdf.pageNumber >= state.pdf.document.numPages) return;
    state.pdf.pageNumber += 1;
    renderPdfPage().catch(toastError);
  });
  const zoomOut = pdfButton("−", null, () => {
    if (!state.pdf) return;
    state.pdf.zoom = Math.max(.5, state.pdf.zoom - .2);
    renderPdfPage().catch(toastError);
  });
  const zoomIn = pdfButton("+", null, () => {
    if (!state.pdf) return;
    state.pdf.zoom = Math.min(3, state.pdf.zoom + .2);
    renderPdfPage().catch(toastError);
  });
  toolbar.append(pdf.previous, pdf.next, pdf.info, zoomOut, zoomIn);
  state.pdf = pdf;
  const library = await loadPdfJs();
  if (state.pdf !== pdf) return;
  pdf.loadingTask = library.getDocument({
    url,
    withCredentials: true,
    isEvalSupported: false,
    rangeChunkSize: 65536,
  });
  pdf.document = await pdf.loadingTask.promise;
  if (state.pdf !== pdf) {
    pdf.document.destroy();
    return;
  }
  await renderPdfPage();
}

function resetPreview() {
  destroyPdfPreview();
  state.previewItem = null;
  state.previewReload = null;
  state.textData = null;
  $("previewBody").replaceChildren();
  $("previewBody").hidden = false;
  $("textEditor").hidden = true;
  $("btnEditText").hidden = true;
  $("btnSaveText").hidden = true;
  $("previewNotice").hidden = true;
}

async function openPreview(item, reload = null) {
  resetPreview();
  state.previewItem = item;
  state.previewReload = reload;
  $("previewTitle").textContent = item.name;
  $("previewMeta").textContent = `${formatBytes(item.size)} · ${formatDate(item.modified)}`;
  const body = $("previewBody");
  const loading = document.createElement("div");
  loading.className = "loading-state";
  const spinner = document.createElement("span");
  spinner.className = "spinner";
  loading.append(spinner);
  body.append(loading);
  openModal($("previewModal"));
  const url = `/api/preview?path=${encodeURIComponent(item.path)}`;
  const mime = item.mime || "";
  try {
    if (mime.startsWith("image/") && mime !== "image/svg+xml") {
      const image = document.createElement("img");
      image.alt = item.name;
      image.src = url;
      body.replaceChildren(image);
    } else if (mime.startsWith("video/")) {
      const video = document.createElement("video");
      video.controls = true;
      video.src = url;
      body.replaceChildren(video);
    } else if (mime.startsWith("audio/")) {
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.src = url;
      body.replaceChildren(audio);
    } else if (mime === "application/pdf") {
      await renderPdfDocument(item, url);
    } else if ([".docx", ".xlsx", ".pptx", ".odt", ".ods"].includes(item.ext)) {
      const data = await request(`/document?path=${encodeURIComponent(item.path)}`);
      if (state.previewItem?.path !== item.path) return;
      const pre = document.createElement("pre");
      pre.className = "text-preview";
      pre.textContent = data.content;
      body.replaceChildren(pre);
      $("previewNotice").hidden = false;
      $("previewNotice").textContent = t("officeTextOnly") + (data.truncated ? ` · ${t("truncated")}` : "");
    } else {
      const data = await request(`/text?path=${encodeURIComponent(item.path)}`);
      if (state.previewItem?.path !== item.path) return;
      state.textData = data;
      const pre = document.createElement("pre");
      pre.className = "text-preview";
      pre.textContent = data.content;
      body.replaceChildren(pre);
      $("btnEditText").hidden = data.truncated;
      $("previewNotice").hidden = !data.truncated;
      $("previewNotice").textContent = data.truncated ? t("truncated") : "";
    }
  } catch (error) {
    const message = document.createElement("div");
    message.className = "preview-unsupported";
    message.textContent = errorText(error);
    body.replaceChildren(message);
  }
}

function editText() {
  if (!state.textData) return;
  $("previewBody").hidden = true;
  $("textEditor").hidden = false;
  $("textEditor").value = state.textData.content;
  $("btnEditText").hidden = true;
  $("btnSaveText").hidden = false;
  $("textEditor").focus();
}

async function saveText() {
  if (!state.previewItem || !state.textData) return;
  $("btnSaveText").disabled = true;
  try {
    const data = await request("/text", {
      method: "PUT",
      json: {
        path: state.previewItem.path,
        content: $("textEditor").value,
        modified_ns: state.textData.modified_ns,
      },
    });
    state.textData.content = $("textEditor").value;
    state.textData.modified_ns = data.modified_ns;
    const pre = document.createElement("pre");
    pre.className = "text-preview";
    pre.textContent = state.textData.content;
    $("previewBody").replaceChildren(pre);
    $("previewBody").hidden = false;
    $("textEditor").hidden = true;
    $("btnSaveText").hidden = true;
    $("btnEditText").hidden = false;
    toast(t("saved"));
    if (state.previewReload) await state.previewReload();
  } catch (error) {
    toastError(error);
  } finally {
    $("btnSaveText").disabled = false;
  }
}

function closeSidebar() {
  $("sidebar").classList.remove("open");
  $("sidebarBackdrop").hidden = true;
}

async function logout() {
  try {
    await request("/logout", { method: "POST" });
  } catch (error) {
    toastError(error);
  } finally {
    showLogin();
  }
}

function bindEvents() {
  $("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("loginError").hidden = true;
    $("loginButton").disabled = true;
    $("loginButton").textContent = t("signingIn");
    try {
      const data = await request("/login", {
        method: "POST",
        json: { username: $("inpUser").value, password: $("inpPass").value },
      });
      applySession(data);
      state.history = [""];
      state.historyIndex = 0;
      await loadFiles("");
    } catch (error) {
      $("loginError").textContent = errorText(error);
      $("loginError").hidden = false;
    } finally {
      $("loginButton").disabled = false;
      $("loginButton").textContent = t("signIn");
    }
  });
  $("btnLogout").addEventListener("click", logout);
  $("btnLang").addEventListener("click", toggleLanguage);
  $("loginLang").addEventListener("click", toggleLanguage);
  for (const id of ["btnTheme", "loginTheme"]) {
    $(id).addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
  }
  $("brandHome").addEventListener("click", (event) => { event.preventDefault(); navigate(""); });
  $("rootLink").addEventListener("click", () => navigate(""));
  $("btnBack").addEventListener("click", goBack);
  $("btnFwd").addEventListener("click", goForward);
  $("btnUp").addEventListener("click", () => navigate(parentPath(state.path)));
  $("btnRefresh").addEventListener("click", () => { loadFiles(state.path); loadStorage(); });
  $("viewGrid").addEventListener("click", () => {
    state.view = "grid";
    localStorage.setItem("wfm-view", "grid");
    $("viewGrid").classList.add("active");
    $("viewList").classList.remove("active");
    renderFiles();
  });
  $("viewList").addEventListener("click", () => {
    state.view = "list";
    localStorage.setItem("wfm-view", "list");
    $("viewList").classList.add("active");
    $("viewGrid").classList.remove("active");
    renderFiles();
  });
  let searchTimer;
  $("searchInput").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadFiles(state.path), 300);
  });
  $("btnNewFolder").addEventListener("click", () => {
    const far = typeof isFarMode === "function" && isFarMode();
    openInputModal("mkdir", far ? { far: true } : null);
  });
  $("btnUpload").addEventListener("click", () => $("filePicker").click());
  $("filePicker").addEventListener("change", () => uploadFiles($("filePicker").files));
  $("inputForm").addEventListener("submit", submitInput);
  $("confirmAction").addEventListener("click", deleteConfirmed);
  $("btnMove").addEventListener("click", () => openInputModal("move"));
  $("btnDelete").addEventListener("click", () => confirmDelete([...state.selected]));
  $("btnArchive").addEventListener("click", () => archiveItems());
  $("btnDownload").addEventListener("click", () => downloadItem(selectedItems()[0]));
  $("btnClearSelection").addEventListener("click", () => setSelection([]));
  $("ctxOpen").addEventListener("click", () => { const item = state.contextItem; hideContextMenu(); openItem(item); });
  $("ctxDownload").addEventListener("click", () => { const item = state.contextItem; hideContextMenu(); downloadItem(item); });
  $("ctxArchive").addEventListener("click", () => { hideContextMenu(); archiveItems(); });
  $("ctxExtract").addEventListener("click", () => { const item = state.contextItem; hideContextMenu(); extractItem(item); });
  $("ctxRename").addEventListener("click", () => { const item = state.contextItem; hideContextMenu(); openInputModal("rename", item); });
  $("ctxMove").addEventListener("click", () => { hideContextMenu(); openInputModal("move"); });
  $("ctxDelete").addEventListener("click", () => { hideContextMenu(); confirmDelete([...state.selected]); });
  $("btnEditText").addEventListener("click", editText);
  $("btnSaveText").addEventListener("click", saveText);
  $("btnPreviewDownload").addEventListener("click", () => downloadItem(state.previewItem));
  document.addEventListener("click", (event) => {
    if (!$("contextMenu").contains(event.target)) hideContextMenu();
  });
  document.querySelectorAll(".modal-close, .modal-cancel").forEach((button) => {
    button.addEventListener("click", () => closeModal(button.closest(".modal-backdrop")));
  });
  document.querySelectorAll(".modal-backdrop").forEach((modal) => {
    modal.addEventListener("mousedown", (event) => {
      if (event.target === modal) closeModal(modal);
    });
  });
  const content = $("contentArea");
  content.addEventListener("dragover", (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    $("dropOverlay").hidden = false;
  });
  content.addEventListener("dragleave", (event) => {
    if (!content.contains(event.relatedTarget)) $("dropOverlay").hidden = true;
  });
  content.addEventListener("drop", async (event) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    $("dropOverlay").hidden = true;
    await uploadFiles(event.dataTransfer.files);
  });
  $("btnMenu").addEventListener("click", () => {
    $("sidebar").classList.add("open");
    $("sidebarBackdrop").hidden = false;
  });
  $("sidebarBackdrop").addEventListener("click", closeSidebar);
  window.addEventListener("resize", () => {
    if (!state.pdf || $("previewModal").hidden) return;
    clearTimeout(pdfResizeTimer);
    pdfResizeTimer = setTimeout(() => renderPdfPage().catch(toastError), 180);
  });
  document.addEventListener("keydown", (event) => {
    if (state.pdf && !$("previewModal").hidden && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
      if (event.key === "ArrowLeft" && state.pdf.pageNumber > 1) {
        event.preventDefault();
        state.pdf.pageNumber -= 1;
        renderPdfPage().catch(toastError);
      } else if (event.key === "ArrowRight" && state.pdf.pageNumber < state.pdf.document.numPages) {
        event.preventDefault();
        state.pdf.pageNumber += 1;
        renderPdfPage().catch(toastError);
      }
    }
    if (event.key === "Escape") {
      hideContextMenu();
      closeAllModals();
      closeSidebar();
      return;
    }
    if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      $("searchInput").focus();
      return;
    }
    if (event.key.toLowerCase() === "s" && (event.ctrlKey || event.metaKey) && !$("textEditor").hidden) {
      event.preventDefault();
      saveText();
      return;
    }
    if (["INPUT", "TEXTAREA"].includes(document.activeElement.tagName) || !state.auth) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      event.preventDefault();
      setSelection(state.items.map((item) => item.path));
    } else if (event.key === "Delete" && state.selected.size) {
      event.preventDefault();
      confirmDelete([...state.selected]);
    } else if (event.key === "Enter" && state.selected.size === 1) {
      event.preventDefault();
      openItem(selectedItems()[0]);
    }
  });
}

async function init() {
  const savedTheme = localStorage.getItem("wfm-theme");
  setTheme(savedTheme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  applyTranslations();
  $("viewGrid").classList.toggle("active", state.view === "grid");
  $("viewList").classList.toggle("active", state.view === "list");
  bindEvents();
  try {
    const data = await request("/me");
    if (data.auth) {
      applySession(data);
      await loadFiles("");
    } else {
      showLogin();
    }
  } catch (_error) {
    showLogin();
  }
}

init();
