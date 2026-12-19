import {
  TASK_TYPES,
  UNEXPORTED_WARN_THRESHOLD,
  toLAISO,
  laDate,
  formatLA,
  formatLATime,
  computeDuration,
  formatElapsed,
  computeEarnings,
  formatMoney,
  exportFilename,
  countUnexported,
  getState,
  setState,
  getEntries,
  getPresets,
} from "./common.js";
import { buildWorkbook, workbookToArrayBuffer } from "./export.js";

const $ = (id) => document.getElementById(id);

const state = {
  presets: {},
  entries: [],
  activeSession: null, // { startTime }
  pendingSession: null, // { startTime, endTime, draft? }
  formDefaults: {}, // last-used platform / taskType / payType / payRate
  lastManual: {}, // { [platform]: { employer, jobTitle, relationToMajor } }
};

let tickHandle = null;

// ---------- Init ----------

async function init() {
  const s = await getState(["entries", "activeSession", "pendingSession", "formDefaults", "lastManual"]);
  state.presets = await getPresets();
  state.entries = s.entries || [];
  state.activeSession = s.activeSession || null;
  state.pendingSession = s.pendingSession || null;
  state.formDefaults = s.formDefaults || {};
  state.lastManual = s.lastManual || {};

  $("taskType").innerHTML = TASK_TYPES.map((t) => `<option>${esc(t)}</option>`).join("");
  populatePlatformSelect();
  populateExportSelect();
  bindEvents();
  renderTimer();
  renderEntryForm();
  renderHistory();
  renderBanner();
}

function bindEvents() {
  $("openSettings").addEventListener("click", () => chrome.runtime.openOptionsPage());
  $("startStop").addEventListener("click", onStartStop);
  $("platform").addEventListener("change", () => {
    renderPresetFields();
    saveDraftSoon();
  });
  $("entryForm").addEventListener("input", () => {
    renderPayRateLabel();
    renderEarningsPreview();
    saveDraftSoon();
  });
  $("entryForm").addEventListener("submit", onSave);
  $("discard").addEventListener("click", onDiscard);
  $("exportXlsx").addEventListener("click", onExportXlsx);
  $("exportJson").addEventListener("click", (e) => {
    e.preventDefault();
    onExportJson();
  });
  $("clearAll").addEventListener("click", onClearAll);
}

// ---------- Timer ----------

async function onStartStop() {
  if (state.activeSession) {
    state.pendingSession = { startTime: state.activeSession.startTime, endTime: toLAISO() };
    state.activeSession = null;
    await chrome.storage.local.remove("activeSession");
    await setState({ pendingSession: state.pendingSession });
    renderTimer();
    renderEntryForm();
    $("taskId").focus();
  } else {
    if (state.pendingSession) return;
    state.activeSession = { startTime: toLAISO() };
    await setState({ activeSession: state.activeSession });
    renderTimer();
  }
}

function renderTimer() {
  const btn = $("startStop");
  const timer = $("timer");
  clearInterval(tickHandle);

  if (state.activeSession) {
    const start = Date.parse(state.activeSession.startTime);
    const tick = () => (timer.textContent = formatElapsed(Date.now() - start));
    tick();
    tickHandle = setInterval(tick, 1000);
    timer.classList.add("running");
    $("timerSub").textContent = `Started ${formatLA(state.activeSession.startTime)}`;
    btn.textContent = "Stop";
    btn.classList.add("btn-stop");
    btn.disabled = false;
  } else {
    timer.classList.remove("running");
    btn.textContent = "Start";
    btn.classList.remove("btn-stop");
    if (state.pendingSession) {
      const p = state.pendingSession;
      timer.textContent = formatElapsed(Date.parse(p.endTime) - Date.parse(p.startTime));
      $("timerSub").textContent = "Save or discard the stopped session to start a new one";
      btn.disabled = true;
    } else {
      timer.textContent = "00:00:00";
      $("timerSub").textContent = "Ready to start";
      btn.disabled = false;
    }
  }
}

// ---------- Entry form ----------

function populatePlatformSelect() {
  const names = Object.keys(state.presets);
  $("platform").innerHTML = names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
}

function renderEntryForm() {
  const card = $("entryCard");
  const p = state.pendingSession;
  if (!p) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  const dur = computeDuration(p.startTime, p.endTime);
  $("sessionInfo").innerHTML =
    `${esc(laDate(p.startTime))} &nbsp;·&nbsp; ${esc(formatLATime(p.startTime))} → ` +
    `${esc(formatLATime(p.endTime))} &nbsp;·&nbsp; <strong>${esc(dur.display)}</strong> (${dur.hours.toFixed(2)} h)`;

  // Restore draft, else last-used defaults.
  const d = p.draft || {};
  const fd = state.formDefaults;
  const platform = d.platform ?? fd.platform;
  $("platform").value = platform && state.presets[platform] ? platform : Object.keys(state.presets)[0];
  $("taskType").value = d.taskType ?? fd.taskType ?? TASK_TYPES[0];
  setPayType(d.payType ?? fd.payType ?? "hourly");
  $("payRate").value = d.payRate ?? fd.payRate ?? "";
  $("taskId").value = d.taskId ?? "";
  $("workSummary").value = d.workSummary ?? "";
  renderPresetFields(d);
  renderPayRateLabel();
  renderEarningsPreview();
  $("formError").hidden = true;
  document.querySelectorAll("#entryForm .invalid").forEach((el) => el.classList.remove("invalid"));
}

const MANUAL_FIELDS = [
  ["employer", "employerField"],
  ["jobTitle", "jobTitleField"],
  ["relationToMajor", "relationField"],
];

/** Preset values are used as-is; any field left blank in the preset becomes an input. */
function renderPresetFields(draft = {}) {
  const name = $("platform").value;
  const preset = state.presets[name] || {};
  const remembered = state.lastManual[name] || {};
  const known = [];
  for (const [key, fieldId] of MANUAL_FIELDS) {
    const fixed = (preset[key] || "").trim();
    $(fieldId).hidden = !!fixed;
    if (fixed) known.push(fixed);
    else $(key).value = draft[key] ?? remembered[key] ?? "";
  }
  $("presetInfo").textContent = known.join(" · ");
  $("presetInfo").hidden = known.length === 0;
}

function getPayType() {
  return document.querySelector('input[name="payType"]:checked').value;
}

function setPayType(v) {
  const el = document.querySelector(`input[name="payType"][value="${v}"]`);
  if (el) el.checked = true;
}

function renderPayRateLabel() {
  $("payRateLabel").textContent = getPayType() === "hourly" ? "Hourly rate (USD)" : "Task pay (USD)";
}

function renderEarningsPreview() {
  const p = state.pendingSession;
  if (!p) return;
  const { hours } = computeDuration(p.startTime, p.endTime);
  const earnings = computeEarnings(getPayType(), $("payRate").value, hours);
  $("earningsPreview").textContent = `Earnings: ${formatMoney(earnings)}`;
}

function readForm() {
  const v = {
    platform: $("platform").value,
    taskId: $("taskId").value.trim(),
    taskType: $("taskType").value,
    payType: getPayType(),
    payRate: $("payRate").value,
    workSummary: $("workSummary").value.trim(),
  };
  for (const [key, fieldId] of MANUAL_FIELDS) if (!$(fieldId).hidden) v[key] = $(key).value.trim();
  return v;
}

// Saved on every change (no debounce) so closing the popup right after typing loses nothing.
function saveDraftSoon() {
  if (!state.pendingSession) return;
  state.pendingSession.draft = readForm();
  setState({ pendingSession: state.pendingSession });
}

async function onSave(e) {
  e.preventDefault();
  const p = state.pendingSession;
  if (!p) return;
  const v = readForm();

  // Validate
  const required = ["taskId", "workSummary"];
  for (const [key, fieldId] of MANUAL_FIELDS) if (!$(fieldId).hidden) required.push(key);
  const missing = required.filter((k) => !v[k]);
  document.querySelectorAll("#entryForm .invalid").forEach((el) => el.classList.remove("invalid"));
  missing.forEach((k) => $(k).classList.add("invalid"));
  const rateNum = v.payRate === "" ? null : Number(v.payRate);
  if (rateNum !== null && (!Number.isFinite(rateNum) || rateNum < 0)) {
    $("payRate").classList.add("invalid");
    missing.push("payRate");
  }
  if (missing.length) {
    $("formError").textContent = "Please fill in the highlighted fields.";
    $("formError").hidden = false;
    $(missing[0]).focus();
    return;
  }

  const preset = state.presets[v.platform] || {};
  const dur = computeDuration(p.startTime, p.endTime);
  const entry = {
    id: crypto.randomUUID(),
    date: laDate(p.startTime),
    startTime: p.startTime,
    endTime: p.endTime,
    durationDisplay: dur.display,
    durationHours: dur.hours,
    platform: v.platform,
    taskId: v.taskId,
    taskType: v.taskType,
    payType: v.payType,
    payRate: rateNum,
    earnings: computeEarnings(v.payType, rateNum, dur.hours),
    workSummary: v.workSummary,
    employer: v.employer ?? preset.employer,
    jobTitle: v.jobTitle ?? preset.jobTitle,
    relationToMajor: v.relationToMajor ?? preset.relationToMajor,
    exported: false,
  };

  // Remember manually typed employer/title for this platform, and last-used choices.
  const manual = {};
  for (const [key, fieldId] of MANUAL_FIELDS) if (!$(fieldId).hidden) manual[key] = v[key];
  if (Object.keys(manual).length) state.lastManual[v.platform] = manual;
  state.formDefaults = { platform: v.platform, taskType: v.taskType, payType: v.payType, payRate: v.payRate };

  const entries = await getEntries(); // re-read in case settings page imported data
  entries.push(entry);
  state.entries = entries;
  state.pendingSession = null;
  await setState({ entries, formDefaults: state.formDefaults, lastManual: state.lastManual });
  await chrome.storage.local.remove("pendingSession");

  renderTimer();
  renderEntryForm();
  renderHistory();
  renderBanner();
  populateExportSelect();

  toast(`Saved ${entry.durationDisplay} (${entry.taskType})`, "ok");
}

async function onDiscard() {
  const p = state.pendingSession;
  if (!p) return;
  const dur = computeDuration(p.startTime, p.endTime);
  const ok = await confirmDialog(`Discard this ${dur.display} session? It will not be logged.`, "Discard");
  if (!ok) return;
  state.pendingSession = null;
  await chrome.storage.local.remove("pendingSession");
  renderTimer();
  renderEntryForm();
}

// ---------- Export ----------

function populateExportSelect() {
  const sel = $("exportPlatform");
  const prev = sel.value || "ALL";
  const names = new Set([...Object.keys(state.presets), ...state.entries.map((e) => e.platform)]);
  sel.innerHTML =
    `<option value="ALL">All platforms</option>` +
    [...names].map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  sel.value = [...sel.options].some((o) => o.value === prev) ? prev : "ALL";
}

// All exports go to <Chrome download folder>/worklogger/ without a Save dialog.
// Chrome creates the subfolder if needed; a same-name file gets " (1)" appended.
const EXPORT_DIR = "worklogger";

async function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  try {
    return await chrome.downloads.download({
      url,
      filename: `${EXPORT_DIR}/${filename}`,
      saveAs: false,
      conflictAction: "uniquify",
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

async function onExportXlsx() {
  const platform = $("exportPlatform").value;
  const entries = await getEntries();
  const selected = platform === "ALL" ? entries : entries.filter((e) => e.platform === platform);
  if (!selected.length) {
    toast(platform === "ALL" ? "No entries to export." : `No ${platform} entries to export.`, "err");
    return;
  }
  if (typeof XLSX === "undefined") {
    toast("Excel library failed to load. Use Export JSON backup instead.", "err", 6000);
    return;
  }
  try {
    const wb = buildWorkbook(XLSX, selected);
    const blob = new Blob([workbookToArrayBuffer(XLSX, wb)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const filename = exportFilename(platform);
    await download(blob, filename);

    const ids = new Set(selected.map((e) => e.id));
    for (const e of entries) if (ids.has(e.id)) e.exported = true;
    state.entries = entries;
    await setState({ entries });
    renderHistory();
    renderBanner();
    toast(`Exported ${selected.length} entries → Downloads/${EXPORT_DIR}/${filename}`, "ok");
  } catch (err) {
    console.error(err);
    toast(`Export failed: ${err.message}. Try Export JSON backup.`, "err", 6000);
  }
}

async function onExportJson() {
  const { entries = [], platformPresets = {} } = await getState(["entries", "platformPresets"]);
  const payload = { app: "WorkLogger", version: 1, exportedAt: toLAISO(), entries, platformPresets };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  try {
    const filename = exportFilename("backup", "json");
    await download(blob, filename);
    toast(`Backup saved → Downloads/${EXPORT_DIR}/${filename}`, "ok");
  } catch (err) {
    toast(`Backup failed: ${err.message}`, "err", 6000);
  }
}

// ---------- History ----------

function renderHistory() {
  const list = $("historyList");
  const sorted = [...state.entries].sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));
  $("historyCount").textContent = sorted.length ? `(${sorted.length})` : "";
  $("historyEmpty").hidden = sorted.length > 0;
  $("clearAll").disabled = sorted.length === 0;

  list.innerHTML = sorted
    .map(
      (e) => `
      <li data-id="${esc(e.id)}">
        ${e.exported === false ? '<span class="dot-unexported" title="Not yet exported"></span>' : ""}
        <div class="h-main">
          <div class="h-line1">
            <span class="h-date">${esc(e.date)}</span>
            <span class="h-dur">${esc(e.durationDisplay)}</span>
            <span class="tag">${esc(e.platform)}</span>
          </div>
          <div class="h-line2" title="${esc(e.workSummary)}">
            ${esc(e.taskType)} · ${esc(e.taskId)} · ${esc(formatMoney(e.earnings))}
          </div>
        </div>
        <button class="del-btn" title="Delete entry" aria-label="Delete entry">✕</button>
      </li>`
    )
    .join("");

  list.querySelectorAll(".del-btn").forEach((btn) => {
    btn.addEventListener("click", () => onDeleteClick(btn));
  });
}

/** Two-step delete: first click arms the button, second click deletes. */
async function onDeleteClick(btn) {
  if (!btn.classList.contains("confirming")) {
    btn.classList.add("confirming");
    btn.textContent = "Delete?";
    setTimeout(() => {
      if (btn.isConnected) {
        btn.classList.remove("confirming");
        btn.textContent = "✕";
      }
    }, 3000);
    return;
  }
  const id = btn.closest("li").dataset.id;
  const entries = (await getEntries()).filter((e) => e.id !== id);
  state.entries = entries;
  await setState({ entries });
  renderHistory();
  renderBanner();
}

async function onClearAll() {
  const n = state.entries.length;
  if (!n) return;
  const ok = await confirmDialog(
    `This will permanently delete all ${n} entries. Have you exported your data?`,
    "Delete All"
  );
  if (!ok) return;
  state.entries = [];
  await setState({ entries: [] });
  renderHistory();
  renderBanner();
  populateExportSelect();
  toast("All entries deleted.", "ok");
}

// ---------- Banner / modal / toast ----------

function renderBanner() {
  const n = countUnexported(state.entries);
  const banner = $("unexportedBanner");
  banner.hidden = n < UNEXPORTED_WARN_THRESHOLD;
  banner.textContent = `You have ${n} entries not yet exported.`;
}

function confirmDialog(text, confirmLabel) {
  return new Promise((resolve) => {
    $("modalText").textContent = text;
    $("modalConfirm").textContent = confirmLabel;
    $("modal").hidden = false;
    $("modalCancel").focus();
    const done = (result) => {
      $("modal").hidden = true;
      $("modalConfirm").removeEventListener("click", onYes);
      $("modalCancel").removeEventListener("click", onNo);
      document.removeEventListener("keydown", onKey);
      resolve(result);
    };
    const onYes = () => done(true);
    const onNo = () => done(false);
    const onKey = (e) => e.key === "Escape" && done(false);
    $("modalConfirm").addEventListener("click", onYes);
    $("modalCancel").addEventListener("click", onNo);
    document.addEventListener("keydown", onKey);
  });
}

let toastTimer = null;
function toast(msg, kind = "", ms = 3000) {
  const t = $("toast");
  t.textContent = msg;
  t.className = `toast ${kind}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

init();
