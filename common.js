// Shared helpers for WorkLogger: time handling (America/Los_Angeles), money,
// and chrome.storage access. Pure helpers come first so they can be tested in Node.

export const TZ = "America/Los_Angeles";
export const UNEXPORTED_WARN_THRESHOLD = 5;
export const TASK_TYPES = ["Code Review", "Coding", "Writing", "RLHF Rating", "Other"];
export const DEFAULT_RELATION = "Directly related to Computer Science degree";

export const DEFAULT_PRESETS = {
  DA: {
    employer: "DataAnnotation / Remotasks Inc.",
    jobTitle: "AI Training Specialist",
    relationToMajor: DEFAULT_RELATION,
  },
  Volunteer: { employer: "", jobTitle: "Volunteer", relationToMajor: DEFAULT_RELATION },
  Other: { employer: "", jobTitle: "", relationToMajor: DEFAULT_RELATION },
};

// ---------- Time (always America/Los_Angeles) ----------

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZoneName: "longOffset",
});

const abbrFormatter = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "short" });

/** Wall-clock parts of a Date in LA time. */
export function laParts(date) {
  const p = {};
  for (const { type, value } of partsFormatter.formatToParts(date)) p[type] = value;
  // longOffset looks like "GMT-08:00" ("GMT" alone would mean +00:00).
  const offset = p.timeZoneName === "GMT" ? "+00:00" : p.timeZoneName.replace("GMT", "");
  const tzAbbr = abbrFormatter.formatToParts(date).find((x) => x.type === "timeZoneName").value;
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    hour: Number(p.hour),
    minute: p.minute,
    second: p.second,
    offset,
    tzAbbr,
  };
}

/** ISO 8601 string with the LA offset, e.g. "2026-12-19T13:30:00-08:00". */
export function toLAISO(date = new Date()) {
  const p = laParts(date);
  const hh = String(p.hour).padStart(2, "0");
  return `${p.year}-${p.month}-${p.day}T${hh}:${p.minute}:${p.second}${p.offset}`;
}

/** LA calendar date "YYYY-MM-DD". */
export function laDate(dateOrIso = new Date()) {
  const p = laParts(new Date(dateOrIso));
  return `${p.year}-${p.month}-${p.day}`;
}

/** "01:30 PM PST" */
export function formatLATime(dateOrIso) {
  const p = laParts(new Date(dateOrIso));
  const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const ampm = p.hour < 12 ? "AM" : "PM";
  return `${String(h12).padStart(2, "0")}:${p.minute} ${ampm} ${p.tzAbbr}`;
}

/** "2026-12-19 01:30 PM PST" */
export function formatLA(dateOrIso) {
  return `${laDate(dateOrIso)} ${formatLATime(dateOrIso)}`;
}

/** Duration between two instants: whole minutes, "Xh Ym" and decimal hours (2 dp). */
export function computeDuration(startIso, endIso) {
  const ms = Math.max(0, new Date(endIso) - new Date(startIso));
  const minutes = Math.round(ms / 60000);
  return {
    minutes,
    display: `${Math.floor(minutes / 60)}h ${minutes % 60}m`,
    hours: round2(minutes / 60),
  };
}

/** "HH:MM:SS" for the live timer. */
export function formatElapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

/** Monday (ISO week start) of the week containing a "YYYY-MM-DD" date. */
export function isoWeekStart(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
}

// ---------- Money ----------

export function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Hourly: hours x rate. Per task: the fixed amount. 0 when no rate given. */
export function computeEarnings(payType, payRate, durationHours) {
  const rate = Number(payRate);
  if (!Number.isFinite(rate) || rate <= 0) return 0;
  return payType === "hourly" ? round2(durationHours * rate) : round2(rate);
}

export function formatMoney(n) {
  return `$${(Number(n) || 0).toFixed(2)}`;
}

// ---------- Misc ----------

export function exportFilename(platform, ext = "xlsx", date = new Date()) {
  const safe = String(platform).replace(/[\\/:*?"<>|\s]+/g, "-");
  return `${laDate(date)}_${safe}.${ext}`;
}

export function countUnexported(entries) {
  return entries.filter((e) => e.exported === false).length;
}

// ---------- chrome.storage ----------

export async function getState(keys) {
  return chrome.storage.local.get(keys);
}

export async function setState(obj) {
  return chrome.storage.local.set(obj);
}

export async function getEntries() {
  const { entries = [] } = await getState("entries");
  return entries;
}

export async function getPresets() {
  const { platformPresets } = await getState("platformPresets");
  if (platformPresets && Object.keys(platformPresets).length) return platformPresets;
  await setState({ platformPresets: DEFAULT_PRESETS });
  return structuredClone(DEFAULT_PRESETS);
}

