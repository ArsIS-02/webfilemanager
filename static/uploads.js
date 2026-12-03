"use strict";

Object.assign(translations.ru, {
  uploadFolder: "Загрузить папку", pause: "Пауза", resume: "Продолжить", cancelAll: "Отменить всё", retry: "Повторить",
  uploadConflictTitle: "Файл уже существует", uploadConflictHint: "Выберите действие с новым файлом.",
  applyToAll: "Применить ко всем совпадениям", skip: "Пропустить", keepBoth: "Сохранить оба", overwrite: "Заменить",
  uploadQueued: "В очереди", uploadPaused: "На паузе", uploadRetrying: "Повторное подключение…",
  uploadDone: "Загружен", uploadSkipped: "Пропущен", uploadCancelled: "Отменён", uploadFailed: "Ошибка",
  uploadComplete: "Загрузка завершена: {count}", uploadPartial: "Завершено: {done}, ошибок: {errors}",
  uploadRemaining: "Осталось: {time}", uploadSpeed: "{speed}/с", uploadPreparing: "Подготовка…",
  invalidUpload: "Не удалось создать загрузку", uploadNotFound: "Сессия загрузки устарела. Повторите попытку",
  invalidChunk: "Сервер отклонил часть загрузки", uploadIncomplete: "Файл загружен не полностью",
  uploadCancelledNotice: "Незавершённые загрузки отменены", uploadAdded: "Добавлено в очередь: {count}",
});

Object.assign(translations.en, {
  uploadFolder: "Upload folder", pause: "Pause", resume: "Resume", cancelAll: "Cancel all", retry: "Retry",
  uploadConflictTitle: "File already exists", uploadConflictHint: "Choose what to do with the new file.",
  applyToAll: "Apply to all conflicts", skip: "Skip", keepBoth: "Keep both", overwrite: "Overwrite",
  uploadQueued: "Queued", uploadPaused: "Paused", uploadRetrying: "Reconnecting…",
  uploadDone: "Uploaded", uploadSkipped: "Skipped", uploadCancelled: "Cancelled", uploadFailed: "Failed",
  uploadComplete: "Upload complete: {count}", uploadPartial: "Completed: {done}, failed: {errors}",
  uploadRemaining: "Remaining: {time}", uploadSpeed: "{speed}/s", uploadPreparing: "Preparing…",
  invalidUpload: "Could not create the upload", uploadNotFound: "The upload session expired. Try again",
  invalidChunk: "The server rejected an upload chunk", uploadIncomplete: "The file is incomplete",
  uploadCancelledNotice: "Incomplete uploads cancelled", uploadAdded: "Added to queue: {count}",
});

Object.assign(errorKeys, {
  invalid_upload: "invalidUpload", upload_not_found: "uploadNotFound",
  invalid_chunk: "invalidChunk", upload_incomplete: "uploadIncomplete",
});

const uploadState = {
  items: [],
  paused: false,
  processing: false,
  conflictPolicy: null,
  conflictResolver: null,
  conflictItem: null,
  idleResolve: null,
  idlePromise: null,
  hideTimer: null,
  changed: false,
  notified: false,
  speed: 0,
  lastSpeedTime: 0,
  lastSpeedBytes: 0,
  renderScheduled: false,
};

let uploadSequence = 0;

class UploadInterrupted extends Error {}

function uploadTarget(destination) {
  return destination ?? (typeof isFarMode === "function" && isFarMode() ? farActive().path : state.path);
}

function uploadPending(item) {
  return ["queued", "uploading", "paused", "retrying"].includes(item.status);
}

function uploadStatusText(item) {
  if (item.status === "uploading") return `${Math.round(item.loaded / Math.max(1, item.size) * 100)}%`;
  const keys = {
    queued: "uploadQueued", paused: "uploadPaused", retrying: "uploadRetrying",
    done: "uploadDone", skipped: "uploadSkipped", cancelled: "uploadCancelled", error: "uploadFailed",
  };
  return t(keys[item.status] || "uploadQueued");
}

function uploadDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  if (seconds < 60) return `${Math.ceil(seconds)} ${state.lang === "ru" ? "с" : "s"}`;
  if (seconds < 3600) return `${Math.ceil(seconds / 60)} ${state.lang === "ru" ? "мин" : "min"}`;
  return `${(seconds / 3600).toFixed(1)} ${state.lang === "ru" ? "ч" : "h"}`;
}

function scheduleUploadRender() {
  if (uploadState.renderScheduled) return;
  uploadState.renderScheduled = true;
  requestAnimationFrame(() => {
    uploadState.renderScheduled = false;
    renderUploadQueue();
  });
}

function updateUploadSpeed() {
  const now = performance.now();
  const bytes = uploadState.items.reduce((sum, item) => sum + (item.directory ? 0 : item.loaded), 0);
  if (uploadState.lastSpeedTime) {
    const elapsed = (now - uploadState.lastSpeedTime) / 1000;
    if (elapsed >= .5) {
      const current = Math.max(0, bytes - uploadState.lastSpeedBytes) / elapsed;
      uploadState.speed = uploadState.speed ? uploadState.speed * .65 + current * .35 : current;
      uploadState.lastSpeedTime = now;
      uploadState.lastSpeedBytes = bytes;
    }
  } else {
    uploadState.lastSpeedTime = now;
    uploadState.lastSpeedBytes = bytes;
  }
}

function renderUploadQueue() {
  const panel = $("uploadProgress");
  if (panel.hidden) return;
  updateUploadSpeed();
  const items = uploadState.items;
  const total = items.reduce((sum, item) => sum + (item.directory ? 0 : item.size), 0);
  const loaded = items.reduce((sum, item) => sum + (item.directory ? 0 : item.loaded), 0);
  const percent = total ? Math.min(100, Math.round(loaded / total * 100)) : (items.length ? 100 : 0);
  const active = items.find((item) => item.status === "uploading" || item.status === "retrying");
  const pending = items.filter(uploadPending).length;
  $("uploadProgressFill").style.width = `${percent}%`;
  $("uploadPercent").textContent = `${percent}%`;
  $("uploadLabel").textContent = active
    ? t("uploadOf", { name: active.relativePath }) + (pending > 1 ? t("moreFiles", { count: pending - 1 }) : "")
    : (uploadState.paused ? t("uploadPaused") : t("uploading"));
  $("uploadSpeed").textContent = uploadState.speed > 0 && !uploadState.paused
    ? t("uploadSpeed", { speed: formatBytes(uploadState.speed) })
    : "—";
  $("uploadEta").textContent = uploadState.speed > 0 && pending && !uploadState.paused
    ? t("uploadRemaining", { time: uploadDuration((total - loaded) / uploadState.speed) })
    : "";
  const pauseButton = $("btnPauseUploads");
  pauseButton.disabled = pending === 0;
  pauseButton.querySelector("use").setAttribute("href", uploadState.paused ? "#i-play" : "#i-pause");
  pauseButton.querySelector("span").textContent = t(uploadState.paused ? "resume" : "pause");
  $("btnCancelUploads").disabled = pending === 0;
  $("btnRetryUploads").hidden = !items.some((item) => item.status === "error");
  const list = $("uploadList");
  list.replaceChildren();
  for (const item of items) {
    const row = document.createElement("div");
    row.className = `upload-row ${item.status}`;
    row.append(icon(item.directory ? "folder" : "file"));
    const info = document.createElement("div");
    info.className = "upload-row-info";
    const name = document.createElement("div");
    name.className = "upload-row-name";
    name.textContent = item.relativePath;
    name.title = item.relativePath;
    const detail = document.createElement("div");
    detail.className = "upload-row-status";
    detail.textContent = item.status === "error" && item.error
      ? `${uploadStatusText(item)} · ${errorText(item.error)}`
      : `${uploadStatusText(item)}${item.directory ? "" : ` · ${formatBytes(item.loaded)} / ${formatBytes(item.size)}`}`;
    info.append(name, detail);
    row.append(info);
    list.append(row);
  }
}

function finishUploadQueueIfIdle() {
  if (uploadState.processing) return;
  const pending = uploadState.items.some(uploadPending);
  state.uploading = pending;
  if (pending) {
    scheduleUploadRender();
    return;
  }
  uploadState.paused = false;
  uploadState.speed = 0;
  uploadState.lastSpeedTime = 0;
  if (uploadState.idleResolve) {
    uploadState.idleResolve();
    uploadState.idleResolve = null;
    uploadState.idlePromise = null;
  }
  const completed = uploadState.items.filter((item) => item.status === "done").length;
  const failed = uploadState.items.filter((item) => item.status === "error").length;
  if (uploadState.items.length && !uploadState.notified) {
    const cancelled = uploadState.items.some((item) => item.status === "cancelled");
    if (failed) toast(t("uploadPartial", { done: completed, errors: failed }), "error");
    else if (cancelled && !completed) toast(t("uploadCancelledNotice"));
    else toast(t("uploadComplete", { count: completed }));
    uploadState.notified = true;
  }
  scheduleUploadRender();
  if (uploadState.changed && state.auth) {
    uploadState.changed = false;
    const refresh = typeof isFarMode === "function" && isFarMode() ? refreshFarPanels() : loadFiles(state.path);
    refresh.catch(toastError);
  }
  clearTimeout(uploadState.hideTimer);
  if (!failed && uploadState.items.length) {
    uploadState.hideTimer = setTimeout(() => {
      if (!uploadState.items.some(uploadPending) && !uploadState.items.some((item) => item.status === "error")) {
        $("uploadProgress").hidden = true;
        uploadState.items = [];
      }
    }, 5000);
  }
}

async function processUploadQueue() {
  if (uploadState.processing) return uploadState.idlePromise;
  uploadState.processing = true;
  state.uploading = true;
  scheduleUploadRender();
  try {
    while (!uploadState.paused) {
      const item = uploadState.items.find((entry) => entry.status === "queued");
      if (!item) break;
      await processUpload(item);
    }
  } finally {
    uploadState.processing = false;
    finishUploadQueueIfIdle();
  }
  return uploadState.idlePromise;
}

async function createUpload(item) {
  const conflict = item.conflict || uploadState.conflictPolicy || "error";
  let data;
  try {
    data = await request("/uploads", {
      method: "POST",
      json: {
        path: item.destination,
        name: item.relativePath,
        size: item.size,
        modified: item.file?.lastModified || null,
        directory: item.directory,
        conflict,
      },
    });
  } catch (error) {
    if (error.status !== 409 || error.data?.error !== "exists" || item.directory) throw error;
    const choice = await askUploadConflict(item);
    if (item.cancelled || uploadState.paused) throw new UploadInterrupted();
    if (choice === "skip") {
      item.status = "skipped";
      uploadState.changed = true;
      return;
    }
    item.conflict = choice;
    return createUpload(item);
  }
  if (data.skipped) {
    item.status = "skipped";
    uploadState.changed = true;
    return;
  }
  item.target = data.target;
  if (item.directory) {
    item.status = "done";
    uploadState.changed = true;
    return;
  }
  item.uploadId = data.id;
  item.loaded = data.received;
}

async function reconcileUpload(item) {
  if (!item.uploadId) return;
  try {
    const data = await request(`/uploads/${item.uploadId}`);
    item.loaded = data.received;
    item.target = data.target;
  } catch (error) {
    if (error.status === 404 && error.data?.error === "upload_not_found") {
      item.uploadId = null;
      item.loaded = 0;
      return;
    }
    throw error;
  }
}

function sendUploadChunk(item) {
  return new Promise((resolve, reject) => {
    const offset = item.loaded;
    const length = Math.min(4 * 1024 ** 2, item.size - offset);
    const xhr = new XMLHttpRequest();
    item.xhr = xhr;
    xhr.open("PUT", `/api/uploads/${item.uploadId}?offset=${offset}`);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-CSRF-Token", state.csrf);
    xhr.responseType = "json";
    xhr.upload.addEventListener("progress", (event) => {
      if (!event.lengthComputable) return;
      item.loaded = offset + Math.min(event.loaded, length);
      scheduleUploadRender();
    });
    xhr.addEventListener("load", () => {
      const data = xhr.response || {};
      if (xhr.status >= 200 && xhr.status < 300) {
        item.loaded = data.received;
        resolve();
      } else {
        if (Number.isInteger(data.received)) item.loaded = data.received;
        if (xhr.status === 401) showLogin();
        reject(new ApiError(data.error || `HTTP ${xhr.status}`, xhr.status, data));
      }
    });
    xhr.addEventListener("error", () => reject(new TypeError("Network error")));
    xhr.addEventListener("abort", () => reject(new UploadInterrupted()));
    xhr.addEventListener("loadend", () => { item.xhr = null; });
    xhr.send(item.file.slice(offset, offset + length));
  });
}

function uploadDelay(seconds) {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

async function discardUpload(item) {
  if (!item.uploadId) return;
  const id = item.uploadId;
  item.uploadId = null;
  try {
    await request(`/uploads/${id}`, { method: "DELETE" });
  } catch (error) {
    if (error.status !== 404) throw error;
  }
}

async function processUpload(item) {
  item.status = "uploading";
  item.error = null;
  item.attempts = 0;
  scheduleUploadRender();
  try {
    if (item.directory) {
      await createUpload(item);
      return;
    }
    while (item.status === "uploading") {
      if (item.cancelled || uploadState.paused) throw new UploadInterrupted();
      if (!item.uploadId) await createUpload(item);
      if (item.status !== "uploading") return;
      if (item.cancelled || uploadState.paused) throw new UploadInterrupted();
      await reconcileUpload(item);
      if (!item.uploadId) continue;
      if (item.cancelled || uploadState.paused) throw new UploadInterrupted();
      if (item.loaded < item.size) {
        try {
          await sendUploadChunk(item);
          item.attempts = 0;
          scheduleUploadRender();
          continue;
        } catch (error) {
          if (error instanceof UploadInterrupted) throw error;
          if (error.status === 404 && error.data?.error === "upload_not_found") {
            item.uploadId = null;
            item.loaded = 0;
            continue;
          }
          if (error.status === 409 && error.data?.error === "upload_offset") continue;
          if ((!error.status || error.status >= 500) && item.attempts < 3) {
            item.attempts += 1;
            item.status = "retrying";
            scheduleUploadRender();
            await uploadDelay(item.attempts);
            if (uploadState.paused || item.cancelled) throw new UploadInterrupted();
            item.status = "uploading";
            continue;
          }
          throw error;
        }
      }
      if (item.cancelled || uploadState.paused) throw new UploadInterrupted();
      const data = await request(`/uploads/${item.uploadId}/complete`, { method: "POST" });
      item.uploadId = null;
      item.target = data.target;
      item.status = data.skipped ? "skipped" : "done";
      item.loaded = item.size;
      uploadState.changed = true;
    }
  } catch (error) {
    if (error instanceof UploadInterrupted && item.cancelled) {
      item.status = "cancelled";
      await discardUpload(item).catch(() => {});
    } else if (error instanceof UploadInterrupted && uploadState.paused) {
      item.status = "paused";
      await reconcileUpload(item).catch(() => {});
    } else {
      item.status = "error";
      item.error = error;
    }
  } finally {
    item.xhr = null;
    scheduleUploadRender();
  }
}

function uploadFiles(files, destination = null) {
  const source = Array.from(files || []);
  if (!source.length) return Promise.resolve();
  if (!uploadState.items.some(uploadPending)) {
    uploadState.items = [];
    uploadState.conflictPolicy = null;
    uploadState.notified = false;
    uploadState.changed = false;
  }
  clearTimeout(uploadState.hideTimer);
  const target = uploadTarget(destination);
  for (const entry of source) {
    const file = entry.file || entry;
    const directory = entry.directory === true;
    const relativePath = entry.relativePath || file.webkitRelativePath || file.name;
    uploadState.items.push({
      id: ++uploadSequence,
      file: directory ? null : file,
      directory,
      relativePath,
      destination: target,
      size: directory ? 0 : file.size,
      loaded: 0,
      status: "queued",
      uploadId: null,
      target: null,
      conflict: null,
      cancelled: false,
      error: null,
      attempts: 0,
      xhr: null,
    });
  }
  uploadState.paused = false;
  uploadState.idlePromise = uploadState.idlePromise || new Promise((resolve) => { uploadState.idleResolve = resolve; });
  $("uploadProgress").hidden = false;
  renderUploadQueue();
  processUploadQueue();
  return uploadState.idlePromise;
}

function chooseUploadConflict(choice) {
  const resolver = uploadState.conflictResolver;
  const item = uploadState.conflictItem;
  if (!resolver || !item) return;
  if ($("uploadConflictAll").checked) uploadState.conflictPolicy = choice;
  uploadState.conflictResolver = null;
  uploadState.conflictItem = null;
  closeModal($("uploadConflictModal"));
  resolver(choice);
}

function askUploadConflict(item) {
  if (uploadState.conflictPolicy) return Promise.resolve(uploadState.conflictPolicy);
  $("uploadConflictName").textContent = item.relativePath;
  $("uploadConflictAll").checked = false;
  openModal($("uploadConflictModal"));
  return new Promise((resolve) => {
    uploadState.conflictResolver = resolve;
    uploadState.conflictItem = item;
  });
}

function toggleUploadPause() {
  if (!uploadState.items.some(uploadPending)) return;
  uploadState.paused = !uploadState.paused;
  if (uploadState.paused) {
    for (const item of uploadState.items) {
      if (item.status === "queued" || item.status === "retrying") item.status = "paused";
      if (item.status === "uploading" && item.xhr) item.xhr.abort();
    }
    uploadState.speed = 0;
  } else {
    for (const item of uploadState.items) {
      if (item.status === "paused") item.status = "queued";
    }
    processUploadQueue();
  }
  scheduleUploadRender();
}

function retryFailedUploads() {
  let count = 0;
  for (const item of uploadState.items) {
    if (item.status !== "error") continue;
    item.status = "queued";
    item.error = null;
    item.cancelled = false;
    item.attempts = 0;
    count += 1;
  }
  if (!count) return;
  uploadState.notified = false;
  clearTimeout(uploadState.hideTimer);
  uploadState.idlePromise = uploadState.idlePromise || new Promise((resolve) => { uploadState.idleResolve = resolve; });
  processUploadQueue();
}

function cancelAllUploads() {
  for (const item of uploadState.items) {
    if (!uploadPending(item)) continue;
    item.cancelled = true;
    if (item.xhr) item.xhr.abort();
    else {
      item.status = "cancelled";
      discardUpload(item).catch(() => {});
    }
  }
  uploadState.paused = false;
  if (uploadState.conflictResolver) chooseUploadConflict("skip");
  scheduleUploadRender();
  finishUploadQueueIfIdle();
}

function readDirectoryEntries(reader) {
  return new Promise((resolve, reject) => {
    const entries = [];
    function readBatch() {
      reader.readEntries((batch) => {
        entries.push(...batch);
        if (batch.length) readBatch();
        else resolve(entries);
      }, reject);
    }
    readBatch();
  });
}

async function readDroppedEntry(entry, prefix = "") {
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    return [{ file, relativePath: `${prefix}${file.name}` }];
  }
  if (!entry.isDirectory) return [];
  const children = await readDirectoryEntries(entry.createReader());
  const path = `${prefix}${entry.name}/`;
  if (!children.length) return [{ directory: true, relativePath: path.slice(0, -1) }];
  const nested = await Promise.all(children.map((child) => readDroppedEntry(child, path)));
  return nested.flat();
}

async function uploadDroppedItems(dataTransfer, destination = null) {
  const items = Array.from(dataTransfer.items || []);
  const entries = items.map((item, index) => {
    const entry = item.webkitGetAsEntry?.();
    return entry || dataTransfer.files[index];
  }).filter(Boolean);
  if (!entries.length || !entries[0].isFile && !entries[0].isDirectory) {
    return uploadFiles(dataTransfer.files, destination);
  }
  try {
    const nested = await Promise.all(entries.map((entry) => readDroppedEntry(entry)));
    return uploadFiles(nested.flat(), destination);
  } catch (error) {
    toastError(error);
    return Promise.resolve();
  }
}

const baseUploadCloseAllModals = closeAllModals;
closeAllModals = function uploadCloseAllModals() {
  if (uploadState.conflictResolver) chooseUploadConflict("skip");
  baseUploadCloseAllModals();
};

$("btnUploadFolder").addEventListener("click", () => $("folderPicker").click());
$("folderPicker").addEventListener("change", () => {
  uploadFiles($("folderPicker").files);
  $("folderPicker").value = "";
});
$("btnPauseUploads").addEventListener("click", toggleUploadPause);
$("btnRetryUploads").addEventListener("click", retryFailedUploads);
$("btnCancelUploads").addEventListener("click", cancelAllUploads);
document.querySelectorAll("[data-upload-conflict]").forEach((button) => {
  button.addEventListener("click", () => chooseUploadConflict(button.dataset.uploadConflict));
});
$("uploadConflictModal").addEventListener("mousedown", (event) => {
  if (event.target === $("uploadConflictModal")) event.stopImmediatePropagation();
}, true);
window.addEventListener("online", retryFailedUploads);
window.addEventListener("beforeunload", (event) => {
  if (!uploadState.items.some(uploadPending)) return;
  event.preventDefault();
  event.returnValue = "";
});
setInterval(() => {
  if (!$("uploadProgress").hidden && uploadState.items.some(uploadPending)) renderUploadQueue();
}, 500);
applyTranslations();
