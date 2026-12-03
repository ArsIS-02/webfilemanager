"use strict";

const $ = (id) => document.getElementById(id);
const shareBase = window.location.pathname.replace(/\/+$/, "");

const translations = {
  ru: {
    loading: "Загрузка…", passwordTitle: "Ссылка защищена паролем",
    passwordHint: "Введите пароль, чтобы открыть доступ.", password: "Пароль", unlock: "Продолжить", unlocking: "Проверка…",
    download: "Скачать", downloadFolder: "Скачать ZIP", folderDownloadHint: "Папка будет скачана в виде ZIP-архива.",
    uploadTitle: "Загрузка файлов", uploadHint: "Файлы будут добавлены в папку «{name}». Существующие файлы не перезаписываются.",
    dropFiles: "Перетащите файлы сюда", uploadLimit: "До 100 файлов за один раз", chooseFiles: "Выбрать файлы",
    upload: "Загрузить", uploading: "Загрузка…", uploaded: "Загружено файлов: {count}",
    errorTitle: "Ссылка недоступна", retry: "Повторить", expires: "Действует до {date}",
    remaining: "Осталось скачиваний: {count}", unlimitedDownloads: "Количество скачиваний не ограничено",
    unsupportedPreview: "Предпросмотр недоступен, но файл можно скачать.",
    share_not_found: "Ссылка не найдена или файл удалён", not_found: "Ссылка не найдена или файл удалён",
    share_expired: "Срок действия ссылки истёк", share_revoked: "Ссылка отозвана",
    download_limit: "Лимит скачиваний исчерпан", password_required: "Требуется пароль",
    invalid_credentials: "Неверный пароль", too_many_attempts: "Слишком много попыток. Повторите через {seconds} с.",
    network_error: "Не удалось связаться с сервером", request_failed: "Ошибка запроса", operation_failed: "Операция не выполнена",
    upload_too_large: "Загрузка превышает разрешённый размер", empty_upload: "Выберите хотя бы один файл",
    too_many_files: "Можно выбрать не более 100 файлов", exists: "файл уже существует",
    invalid_name: "недопустимое имя", invalid_path: "недопустимый путь", write_failed: "не удалось сохранить файл",
    not_directory: "Папка назначения больше недоступна", not_file: "Этот элемент нельзя предпросмотреть",
  },
  en: {
    loading: "Loading…", passwordTitle: "This link is password protected",
    passwordHint: "Enter the password to access it.", password: "Password", unlock: "Continue", unlocking: "Checking…",
    download: "Download", downloadFolder: "Download ZIP", folderDownloadHint: "The folder will be downloaded as a ZIP archive.",
    uploadTitle: "Upload files", uploadHint: "Files will be added to “{name}”. Existing files will not be overwritten.",
    dropFiles: "Drop files here", uploadLimit: "Up to 100 files at a time", chooseFiles: "Choose files",
    upload: "Upload", uploading: "Uploading…", uploaded: "Files uploaded: {count}",
    errorTitle: "Link unavailable", retry: "Try again", expires: "Expires {date}",
    remaining: "Downloads remaining: {count}", unlimitedDownloads: "Unlimited downloads",
    unsupportedPreview: "Preview is unavailable, but you can download the file.",
    share_not_found: "The link was not found or the file was deleted", not_found: "The link was not found or the file was deleted",
    share_expired: "The link has expired", share_revoked: "The link was revoked",
    download_limit: "The download limit was reached", password_required: "Password required",
    invalid_credentials: "Incorrect password", too_many_attempts: "Too many attempts. Try again in {seconds} s.",
    network_error: "Could not reach the server", request_failed: "Request failed", operation_failed: "The operation failed",
    upload_too_large: "The upload exceeds the allowed size", empty_upload: "Select at least one file",
    too_many_files: "You can select up to 100 files", exists: "file already exists",
    invalid_name: "invalid name", invalid_path: "invalid path", write_failed: "could not save the file",
    not_directory: "The destination folder is no longer available", not_file: "This item cannot be previewed",
  },
};

const state = {
  lang: localStorage.getItem("wfm-lang") || document.documentElement.dataset.lang || "ru",
  info: null,
  files: [],
  uploading: false,
  errorCode: "",
};

function t(key, values = {}) {
  let value = translations[state.lang][key] || translations.en[key] || key;
  for (const [name, replacement] of Object.entries(values)) value = value.replaceAll(`{${name}}`, replacement);
  return value;
}

function errorText(error) {
  return t(error.code || "request_failed", { seconds: error.retryAfter || 0 });
}

function setTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  localStorage.setItem("wfm-theme", dark ? "dark" : "light");
  const use = $("shareTheme").querySelector("use");
  use.setAttribute("href", dark ? "#i-sun" : "#i-moon");
  $("shareTheme").title = dark ? "Light theme" : "Dark theme";
  $("shareTheme").setAttribute("aria-label", $("shareTheme").title);
}

function applyTranslations() {
  document.documentElement.lang = state.lang;
  document.documentElement.dataset.lang = state.lang;
  document.querySelectorAll("[data-i18n]").forEach((element) => { element.textContent = t(element.dataset.i18n); });
  $("shareUnlock").textContent = t("unlock");
  updateInfoText();
  if (state.errorCode) $("shareErrorText").textContent = errorText({ code: state.errorCode });
}

function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const digits = index && value < 10 ? 1 : 0;
  return `${value.toLocaleString(state.lang, { maximumFractionDigits: digits })} ${units[index]}`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat(state.lang, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function showOnly(panel) {
  for (const id of ["shareLoading", "sharePasswordPanel", "shareDownloadPanel", "shareUploadPanel", "shareErrorPanel"]) {
    $(id).hidden = $(id) !== panel;
  }
}

function showPassword() {
  state.info = null;
  state.errorCode = "";
  showOnly($("sharePasswordPanel"));
  $("sharePasswordError").hidden = true;
  $("shareUnlock").disabled = false;
}

function showError(code) {
  state.info = null;
  state.errorCode = code;
  showOnly($("shareErrorPanel"));
  $("shareErrorText").textContent = errorText({ code });
  $("shareRetry").hidden = ["share_not_found", "not_found", "share_expired", "share_revoked", "download_limit"].includes(code);
}

async function api(path, options = {}) {
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  const init = { credentials: "same-origin", ...options, headers };
  if (Object.hasOwn(options, "json")) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.json);
    delete init.json;
  }
  let response;
  try {
    response = await fetch(`${shareBase}/${path}`, init);
  } catch (_error) {
    throw Object.assign(new Error("network_error"), { code: "network_error" });
  }
  let data = {};
  if ((response.headers.get("Content-Type") || "").includes("application/json")) {
    data = await response.json().catch(() => ({}));
  }
  if (!response.ok) {
    throw Object.assign(new Error(data.error || "request_failed"), {
      code: data.error || "request_failed", status: response.status, retryAfter: data.retryAfter,
    });
  }
  return data;
}

function updateInfoText() {
  const info = state.info;
  if (!info) return;
  const expiry = info.expires ? t("expires", { date: formatDate(info.expires) }) : "";
  document.title = `${info.name} · WebFileManager`;
  if (info.mode === "upload") {
    $("shareUploadHint").textContent = t("uploadHint", { name: info.name });
    $("shareUploadAvailability").textContent = expiry;
    return;
  }
  $("shareName").textContent = info.name;
  $("shareMeta").textContent = info.isDir ? t("downloadFolder") : formatSize(info.size);
  const downloads = info.maxDownloads
    ? t("remaining", { count: info.remaining })
    : t("unlimitedDownloads");
  $("shareAvailability").textContent = [expiry, downloads].filter(Boolean).join(" · ");
  $("shareDownloadText").textContent = t(info.isDir ? "downloadFolder" : "download");
}

async function loadInfo() {
  state.errorCode = "";
  state.info = null;
  showOnly($("shareLoading"));
  try {
    const info = await api("info");
    state.info = info;
    updateInfoText();
    if (info.mode === "upload") {
      showOnly($("shareUploadPanel"));
      setFiles([]);
    } else if (info.maxDownloads && info.remaining === 0) {
      showError("download_limit");
    } else {
      showOnly($("shareDownloadPanel"));
      $("shareItemIcon").setAttribute("href", info.isDir ? "#i-folder" : "#i-file");
      $("shareFolderHint").hidden = !info.isDir;
      $("shareDownloadLink").href = `${shareBase}/download`;
      $("shareDownloadLink").download = info.isDir ? `${info.name}.zip` : info.name;
      renderPreview();
    }
  } catch (error) {
    if (error.code === "password_required") showPassword();
    else showError(error.code);
  }
}

function setPreviewMessage() {
  const message = document.createElement("p");
  message.className = "muted small";
  message.textContent = t("unsupportedPreview");
  $("sharePreview").replaceChildren(message);
  $("sharePreview").hidden = false;
}

async function renderPreview() {
  const info = state.info;
  const container = $("sharePreview");
  container.replaceChildren();
  container.hidden = true;
  if (!info || info.isDir) return;
  const url = `${shareBase}/preview`;
  const mime = info.mime || "";
  if (mime.startsWith("image/") && mime !== "image/svg+xml") {
    const image = document.createElement("img");
    image.src = url;
    image.alt = info.name;
    image.addEventListener("error", setPreviewMessage, { once: true });
    container.append(image);
    container.hidden = false;
    return;
  }
  if (mime.startsWith("video/") || mime.startsWith("audio/")) {
    const media = document.createElement(mime.startsWith("video/") ? "video" : "audio");
    media.controls = true;
    media.preload = "metadata";
    media.src = url;
    media.addEventListener("error", setPreviewMessage, { once: true });
    container.append(media);
    container.hidden = false;
    return;
  }
  if (mime === "application/pdf") {
    const frame = document.createElement("iframe");
    frame.src = url;
    frame.title = info.name;
    container.append(frame);
    container.hidden = false;
    return;
  }
  const extension = info.name.includes(".") ? `.${info.name.split(".").pop().toLowerCase()}` : "";
  const textExtensions = [".txt", ".md", ".json", ".csv", ".log", ".js", ".css", ".html", ".xml", ".py", ".sh", ".yaml", ".yml", ".toml", ".ini", ".cfg"];
  if (info.size <= 2 * 1024 * 1024 && (mime.startsWith("text/") || textExtensions.includes(extension))) {
    try {
      const response = await fetch(url, { credentials: "same-origin" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw Object.assign(new Error(data.error || "request_failed"), { code: data.error || "request_failed" });
      }
      const pre = document.createElement("pre");
      pre.textContent = await response.text();
      container.append(pre);
      container.hidden = false;
    } catch (error) {
      if (["password_required", "download_limit", "share_expired", "share_revoked", "share_not_found"].includes(error.code)) {
        if (error.code === "password_required") showPassword();
        else showError(error.code);
      } else {
        setPreviewMessage();
      }
    }
    return;
  }
  setPreviewMessage();
}

async function unlockShare(event) {
  event.preventDefault();
  const button = $("shareUnlock");
  button.disabled = true;
  button.textContent = t("unlocking");
  $("sharePasswordError").hidden = true;
  try {
    await api("unlock", { method: "POST", json: { password: $("sharePassword").value } });
    $("sharePassword").value = "";
    await loadInfo();
  } catch (error) {
    if (["share_not_found", "share_expired", "share_revoked"].includes(error.code)) {
      showError(error.code);
      return;
    }
    $("sharePasswordError").textContent = errorText(error);
    $("sharePasswordError").hidden = false;
    button.disabled = false;
    button.textContent = t("unlock");
    $("sharePassword").focus();
  }
}

function setFiles(files) {
  if (files.length > 100) {
    state.files = [];
    $("shareUploadResult").textContent = t("too_many_files");
    $("shareUploadResult").classList.add("error");
    $("shareUploadResult").hidden = false;
  } else {
    state.files = files;
    $("shareUploadResult").hidden = true;
  }
  renderFiles();
}

function renderFiles() {
  const list = $("shareFileList");
  list.replaceChildren();
  for (const file of state.files) {
    const row = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = file.name;
    name.title = file.name;
    const size = document.createElement("span");
    size.className = "muted small";
    size.textContent = formatSize(file.size);
    row.append(name, size);
    list.append(row);
  }
  list.hidden = state.files.length === 0;
  $("shareUploadButton").disabled = state.uploading || state.files.length === 0;
}

function uploadFiles(files) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const file of files) form.append("file", file, file.name);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${shareBase}/upload`);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.responseType = "json";
    xhr.upload.addEventListener("progress", (event) => {
      if (!event.lengthComputable) return;
      const percent = Math.round(event.loaded / event.total * 100);
      $("shareUploadFill").style.width = `${percent}%`;
      $("shareUploadPercent").textContent = `${percent}%`;
    });
    xhr.addEventListener("load", () => {
      const data = xhr.response || {};
      if ((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 409 && Array.isArray(data.errors))) resolve(data);
      else reject(Object.assign(new Error(data.error || "request_failed"), {
        code: data.error || "request_failed", status: xhr.status, retryAfter: data.retryAfter,
      }));
    });
    xhr.addEventListener("error", () => reject(Object.assign(new Error("network_error"), { code: "network_error" })));
    xhr.addEventListener("abort", () => reject(Object.assign(new Error("request_failed"), { code: "request_failed" })));
    xhr.send(form);
  });
}

async function startUpload() {
  if (state.uploading || !state.files.length) return;
  state.uploading = true;
  $("shareChooseFiles").disabled = true;
  $("shareUploadResult").hidden = true;
  $("shareUploadProgress").hidden = false;
  $("shareUploadFill").style.width = "0%";
  $("shareUploadPercent").textContent = "0%";
  renderFiles();
  try {
    const data = await uploadFiles(state.files);
    const saved = data.saved || [];
    const errors = data.errors || [];
    if (saved.length) setFiles([]);
    const messages = [];
    if (saved.length) messages.push(t("uploaded", { count: saved.length }));
    for (const error of errors) messages.push(`${error.name}: ${errorText({ code: error.error })}`);
    $("shareUploadResult").textContent = messages.join("\n");
    $("shareUploadResult").classList.toggle("error", errors.length > 0);
    $("shareUploadResult").hidden = messages.length === 0;
  } catch (error) {
    if (error.code === "password_required") {
      showPassword();
      return;
    }
    if (["share_not_found", "not_found", "share_expired", "share_revoked", "not_directory"].includes(error.code)) {
      showError(error.code);
      return;
    }
    $("shareUploadResult").textContent = errorText(error);
    $("shareUploadResult").classList.add("error");
    $("shareUploadResult").hidden = false;
  } finally {
    state.uploading = false;
    $("shareChooseFiles").disabled = false;
    renderFiles();
  }
}

$("shareLang").addEventListener("click", () => {
  state.lang = state.lang === "ru" ? "en" : "ru";
  localStorage.setItem("wfm-lang", state.lang);
  applyTranslations();
});
$("shareTheme").addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
$("sharePasswordForm").addEventListener("submit", unlockShare);
$("shareRetry").addEventListener("click", loadInfo);
$("shareChooseFiles").addEventListener("click", () => $("shareFilePicker").click());
$("shareFilePicker").addEventListener("change", (event) => {
  setFiles(Array.from(event.target.files || []));
  event.target.value = "";
});
$("shareUploadButton").addEventListener("click", startUpload);
$("shareDropzone").addEventListener("dragover", (event) => {
  event.preventDefault();
  if (!state.uploading) $("shareDropzone").classList.add("dragging");
});
$("shareDropzone").addEventListener("dragleave", () => $("shareDropzone").classList.remove("dragging"));
$("shareDropzone").addEventListener("drop", (event) => {
  event.preventDefault();
  $("shareDropzone").classList.remove("dragging");
  if (!state.uploading) setFiles(Array.from(event.dataTransfer.files || []));
});
window.addEventListener("dragover", (event) => event.preventDefault());
window.addEventListener("drop", (event) => event.preventDefault());
$("shareDownloadLink").addEventListener("click", () => {
  window.setTimeout(async () => {
    if (!state.info || state.info.mode !== "download") return;
    try {
      const info = await api("info");
      if (info.maxDownloads && info.remaining === 0) showError("download_limit");
      else {
        state.info = info;
        updateInfoText();
      }
    } catch (_error) {
    }
  }, 800);
});

setTheme(localStorage.getItem("wfm-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
applyTranslations();
const initialError = document.body.dataset.initialError;
if (initialError) showError(initialError);
else loadInfo();
