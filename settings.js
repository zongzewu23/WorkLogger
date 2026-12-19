import { DEFAULT_RELATION, getPresets, getState, setState } from "./common.js";

const $ = (id) => document.getElementById(id);

let presets = {};
let editing = null; // short name of the preset being edited, or null when adding

// ---------- Presets ----------

function renderPresets() {
  const cell = (v) => (v ? esc(v) : '<span class="blank">typed in popup</span>');
  $("presetRows").innerHTML = Object.entries(presets)
    .map(
      ([name, p]) => `
      <tr data-name="${esc(name)}" class="${name === editing ? "editing" : ""}">
        <td class="name">${esc(name)}</td>
        <td>${cell(p.employer)}</td>
        <td>${cell(p.jobTitle)}</td>
        <td>${cell(p.relationToMajor)}</td>
        <td class="actions">
          <button class="btn btn-ghost btn-sm" data-act="edit">Edit</button>
          <button class="btn btn-danger-ghost btn-sm" data-act="delete">Delete</button>
        </td>
      </tr>`
    )
    .join("");

  $("presetRows").querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => {
      const name = b.closest("tr").dataset.name;
      if (b.dataset.act === "edit") startEdit(name);
      else deletePreset(name, b);
    });
  });
}

function resetForm() {
  editing = null;
  $("presetForm").reset();
  $("pRelation").value = DEFAULT_RELATION;
  $("presetFormTitle").textContent = "Add preset";
  $("presetSubmit").textContent = "Add preset";
  $("presetCancel").hidden = true;
  $("presetError").hidden = true;
  renderPresets();
}

function startEdit(name) {
  const p = presets[name];
  editing = name;
  $("pName").value = name;
  $("pEmployer").value = p.employer || "";
  $("pJobTitle").value = p.jobTitle || "";
  $("pRelation").value = p.relationToMajor || "";
  $("presetFormTitle").textContent = `Edit preset "${name}"`;
  $("presetSubmit").textContent = "Save changes";
  $("presetCancel").hidden = false;
  $("presetError").hidden = true;
  renderPresets();
  $("pName").focus();
}

async function onPresetSubmit(e) {
  e.preventDefault();
  const name = $("pName").value.trim();
  const preset = {
    employer: $("pEmployer").value.trim(),
    jobTitle: $("pJobTitle").value.trim(),
    relationToMajor: $("pRelation").value.trim(),
  };
  const err = (msg) => {
    $("presetError").textContent = msg;
    $("presetError").hidden = false;
  };
  if (!name) return err("Short name is required.");
  if (name.toUpperCase() === "ALL") return err('"ALL" is reserved for exporting every platform.');
  if (name !== editing && presets[name]) return err(`A preset named "${name}" already exists.`);

  // Rebuild to keep dropdown order stable when renaming.
  const next = {};
  if (editing) {
    for (const [k, v] of Object.entries(presets)) next[k === editing ? name : k] = k === editing ? preset : v;
  } else {
    Object.assign(next, presets, { [name]: preset });
  }
  presets = next;
  await setState({ platformPresets: presets });
  toast(editing ? `Updated "${name}".` : `Added "${name}".`);
  resetForm();
}

async function deletePreset(name, btn) {
  if (Object.keys(presets).length <= 1) {
    toast("Keep at least one preset.", "err");
    return;
  }
  if (!btn.classList.contains("armed")) {
    btn.classList.add("armed");
    btn.textContent = "Confirm?";
    setTimeout(() => {
      if (btn.isConnected) {
        btn.classList.remove("armed");
        btn.textContent = "Delete";
      }
    }, 3000);
    return;
  }
  delete presets[name];
  await setState({ platformPresets: presets });
  if (editing === name) resetForm();
  else renderPresets();
  toast(`Deleted "${name}". Existing entries keep their data.`);
}

// ---------- Import ----------

async function onImport(file) {
  const status = $("importStatus");
  status.className = "small status";
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.entries;
    if (!Array.isArray(incoming)) throw new Error("No entries array found in file.");
    const valid = incoming.filter((e) => e && e.id && e.startTime && e.endTime);

    const { entries = [] } = await getState("entries");
    const have = new Set(entries.map((e) => e.id));
    const added = valid.filter((e) => !have.has(e.id));
    const merged = entries.concat(added.map((e) => ({ exported: false, ...e })));

    let presetCount = 0;
    if (data.platformPresets && typeof data.platformPresets === "object") {
      for (const [k, v] of Object.entries(data.platformPresets)) {
        if (!presets[k]) {
          presets[k] = v;
          presetCount++;
        }
      }
    }
    await setState({ entries: merged, platformPresets: presets });
    renderPresets();
    status.className = "small status ok";
    status.textContent =
      `Imported ${added.length} entries (${valid.length - added.length} already present)` +
      (presetCount ? `, ${presetCount} new presets.` : ".");
  } catch (err) {
    status.className = "small status err";
    status.textContent = `Import failed: ${err.message}`;
  }
}

// ---------- Misc ----------

let toastTimer = null;
function toast(msg, kind = "ok") {
  const t = $("toast");
  t.textContent = msg;
  t.className = `toast ${kind}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3000);
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function init() {
  presets = await getPresets();

  $("presetForm").addEventListener("submit", onPresetSubmit);
  $("presetCancel").addEventListener("click", resetForm);
  $("importBtn").addEventListener("click", () => $("importFile").click());
  $("importFile").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (f) onImport(f);
    e.target.value = "";
  });
  resetForm();
}

init();
