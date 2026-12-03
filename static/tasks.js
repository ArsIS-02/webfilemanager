"use strict";

Object.assign(translations.ru, {
  tasks: "Задачи", taskEmpty: "Нет задач", taskEmptyHint: "Архивирование, распаковка и удаление появятся здесь",
  clearCompleted: "Очистить завершённые", taskQueued: "Задача добавлена в очередь",
  taskTypeArchive: "Создание ZIP", taskTypeExtract: "Распаковка ZIP", taskTypeDelete: "Перемещение в корзину",
  taskTypeTrashDelete: "Окончательное удаление", taskTypeTrashEmpty: "Очистка корзины",
  taskStatusQueued: "В очереди", taskStatusRunning: "Выполняется", taskStatusDone: "Завершено", taskStatusError: "Ошибка",
  taskProgress: "{done} / {total}", taskPreparing: "Подготовка…", taskDismiss: "Скрыть задачу",
  invalidTask: "Не удалось создать задачу", tooManyTasks: "Слишком много активных задач. Дождитесь завершения",
  taskActive: "Активную задачу нельзя скрыть",
});

Object.assign(translations.en, {
  tasks: "Tasks", taskEmpty: "No tasks", taskEmptyHint: "Archiving, extraction, and deletion will appear here",
  clearCompleted: "Clear completed", taskQueued: "Task added to the queue",
  taskTypeArchive: "ZIP creation", taskTypeExtract: "ZIP extraction", taskTypeDelete: "Move to trash",
  taskTypeTrashDelete: "Permanent deletion", taskTypeTrashEmpty: "Empty trash",
  taskStatusQueued: "Queued", taskStatusRunning: "Running", taskStatusDone: "Completed", taskStatusError: "Failed",
  taskProgress: "{done} / {total}", taskPreparing: "Preparing…", taskDismiss: "Dismiss task",
  invalidTask: "Could not create the task", tooManyTasks: "Too many active tasks. Wait for one to finish",
  taskActive: "An active task cannot be dismissed",
});

Object.assign(errorKeys, {
  invalid_task: "invalidTask", too_many_tasks: "tooManyTasks", task_active: "taskActive",
});

const taskState = {
  items: [],
  previous: new Map(),
  onDone: new Map(),
  initialized: false,
  polling: false,
};

function taskTypeName(type) {
  const keys = {
    archive: "taskTypeArchive", extract: "taskTypeExtract", delete: "taskTypeDelete",
    trash_delete: "taskTypeTrashDelete", trash_empty: "taskTypeTrashEmpty",
  };
  return t(keys[type] || "tasks");
}

function taskStatusName(status) {
  return t({ queued: "taskStatusQueued", running: "taskStatusRunning", done: "taskStatusDone", error: "taskStatusError" }[status] || "tasks");
}

function taskTerminal(task) {
  return task.status === "done" || task.status === "error";
}

function renderTasks() {
  const active = taskState.items.filter((task) => !taskTerminal(task)).length;
  $("taskCount").hidden = active === 0;
  $("taskCount").textContent = String(active);
  $("btnTasks").classList.toggle("active", active > 0);
  const list = $("taskList");
  list.replaceChildren();
  $("taskEmpty").hidden = taskState.items.length !== 0;
  list.hidden = taskState.items.length === 0;
  $("btnClearTasks").disabled = !taskState.items.some(taskTerminal);
  for (const task of taskState.items) {
    const row = document.createElement("div");
    row.className = `task-row ${task.status}`;
    const heading = document.createElement("div");
    heading.className = "task-heading";
    const title = document.createElement("div");
    title.className = "task-title";
    const type = document.createElement("strong");
    type.textContent = taskTypeName(task.type);
    const label = document.createElement("span");
    label.textContent = task.label || "";
    label.title = task.label || "";
    title.append(type, label);
    const status = document.createElement("span");
    status.className = "task-status";
    status.textContent = taskStatusName(task.status);
    heading.append(title, status);
    row.append(heading);
    if (!taskTerminal(task)) {
      const track = document.createElement("div");
      track.className = "storage-track task-track";
      const fill = document.createElement("div");
      fill.className = "storage-fill";
      const percent = task.total ? Math.min(100, Math.round(task.processed / task.total * 100)) : 0;
      fill.style.width = `${percent}%`;
      track.append(fill);
      row.append(track);
    }
    const meta = document.createElement("div");
    meta.className = "task-meta";
    if (task.status === "error") {
      meta.classList.add("error");
      meta.textContent = errorText(new ApiError(task.error || "operation_failed", 500, { error: task.error }));
    } else if (task.status === "done") {
      meta.textContent = task.current || taskStatusName(task.status);
    } else {
      const progress = task.total ? t("taskProgress", { done: task.processed, total: task.total }) : t("taskPreparing");
      meta.textContent = task.current ? `${progress} · ${task.current}` : progress;
    }
    row.append(meta);
    if (taskTerminal(task)) {
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "icon-button task-dismiss";
      dismiss.title = t("taskDismiss");
      dismiss.setAttribute("aria-label", t("taskDismiss"));
      dismiss.append(icon("x"));
      dismiss.addEventListener("click", () => dismissTask(task.id));
      row.append(dismiss);
    }
    list.append(row);
  }
}

async function refreshAfterTask(task) {
  const callback = taskState.onDone.get(task.id);
  taskState.onDone.delete(task.id);
  if (callback) {
    await callback(task);
    return;
  }
  if (!$("trashModal").hidden) await loadTrash();
  if (typeof isFarMode === "function" && isFarMode()) await refreshFarPanels();
  else await loadFiles(state.path);
}

async function loadTasks() {
  if (!state.auth || taskState.polling) return;
  taskState.polling = true;
  try {
    const data = await request("/tasks");
    taskState.items = data.items || [];
    const completed = [];
    for (const task of taskState.items) {
      const previous = taskState.previous.get(task.id);
      if (previous && !["done", "error"].includes(previous) && taskTerminal(task)) completed.push(task);
      taskState.previous.set(task.id, task.status);
    }
    taskState.initialized = true;
    renderTasks();
    for (const task of completed) {
      if (task.status === "error") {
        toast(errorText(new ApiError(task.error || "operation_failed", 500, { error: task.error })), "error");
      } else {
        const messages = {
          archive: t("archived"), extract: t("extracted"), delete: t("deleted", { count: task.result?.deleted || 0 }),
          trash_delete: t("permanentlyDeleted", { count: task.result?.deleted || 0 }), trash_empty: t("trashEmptied"),
        };
        toast(messages[task.type] || t("taskStatusDone"));
      }
      await refreshAfterTask(task);
    }
  } catch (_error) {
  } finally {
    taskState.polling = false;
  }
}

async function startBackgroundTask(type, payload, onDone = null) {
  const task = await request("/tasks", { method: "POST", json: { type, ...payload } });
  taskState.previous.set(task.id, "queued");
  taskState.items = [task, ...taskState.items.filter((item) => item.id !== task.id)];
  if (onDone) taskState.onDone.set(task.id, onDone);
  renderTasks();
  toast(t("taskQueued"));
  setTimeout(loadTasks, 150);
  return task;
}

async function dismissTask(taskId) {
  try {
    await request(`/tasks/${taskId}`, { method: "DELETE" });
    taskState.items = taskState.items.filter((task) => task.id !== taskId);
    taskState.previous.delete(taskId);
    renderTasks();
  } catch (error) {
    toastError(error);
  }
}

async function clearCompletedTasks() {
  const tasks = taskState.items.filter(taskTerminal);
  try {
    await Promise.all(tasks.map((task) => request(`/tasks/${task.id}`, { method: "DELETE" })));
    const ids = new Set(tasks.map((task) => task.id));
    taskState.items = taskState.items.filter((task) => !ids.has(task.id));
    for (const id of ids) taskState.previous.delete(id);
    renderTasks();
  } catch (error) {
    toastError(error);
    await loadTasks();
  }
}

const baseTaskSubmitInput = submitInput;
submitInput = async function backgroundSubmitInput(event) {
  if (!["archive", "extract"].includes(state.inputMode)) return baseTaskSubmitInput(event);
  event.preventDefault();
  const item = state.inputItem;
  const value = $("inputValue").value.trim();
  $("inputConfirm").disabled = true;
  $("inputError").hidden = true;
  try {
    if (state.inputMode === "archive") {
      await startBackgroundTask("archive", { paths: item.paths, destination: item.destination, name: value });
    } else {
      await startBackgroundTask("extract", { path: item.path, destination: value });
    }
    closeModal($("inputModal"));
  } catch (error) {
    $("inputError").textContent = errorText(error);
    $("inputError").hidden = false;
  } finally {
    $("inputConfirm").disabled = false;
  }
};

const baseTaskDeleteConfirmed = deleteConfirmed;
deleteConfirmed = async function backgroundDeleteConfirmed() {
  if (!["storage", "trashDelete", "trashEmpty"].includes(state.deleteMode)) return baseTaskDeleteConfirmed();
  $("confirmAction").disabled = true;
  $("confirmError").hidden = true;
  try {
    if (state.deleteMode === "storage") {
      await startBackgroundTask("delete", { paths: state.deletePaths }, state.deleteOnSuccess);
    } else if (state.deleteMode === "trashDelete") {
      await startBackgroundTask("trash_delete", { ids: state.deletePaths });
    } else {
      await startBackgroundTask("trash_empty", {});
    }
    closeModal($("confirmModal"));
  } catch (error) {
    $("confirmError").textContent = errorText(error);
    $("confirmError").hidden = false;
  } finally {
    $("confirmAction").disabled = false;
  }
};

const baseTaskApplySession = applySession;
applySession = function taskApplySession(data) {
  baseTaskApplySession(data);
  taskState.previous.clear();
  taskState.initialized = false;
  loadTasks();
};

const baseTaskShowLogin = showLogin;
showLogin = function taskShowLogin() {
  taskState.items = [];
  taskState.previous.clear();
  taskState.onDone.clear();
  taskState.initialized = false;
  renderTasks();
  baseTaskShowLogin();
};

const baseTaskApplyTranslations = applyTranslations;
applyTranslations = function taskApplyTranslations() {
  baseTaskApplyTranslations();
  if (typeof taskState !== "undefined") renderTasks();
};

$("btnTasks").addEventListener("click", () => {
  openModal($("tasksModal"));
  renderTasks();
  loadTasks();
});
$("btnClearTasks").addEventListener("click", clearCompletedTasks);
setInterval(loadTasks, 1200);
applyTranslations();
if (state.auth) loadTasks();
