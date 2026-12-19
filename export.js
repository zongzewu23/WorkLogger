// Builds the .xlsx workbook. Takes the XLSX global as an argument so it can be
// unit-tested in Node with the same bundled library.
import { formatLA, isoWeekStart, round2 } from "./common.js";

export const TIME_LOG_HEADERS = [
  "Date",
  "Start Time",
  "End Time",
  "Duration (h:m)",
  "Duration (decimal)",
  "Task ID",
  "Task Type",
  "Pay Type",
  "Pay Rate/Amount",
  "Earnings",
  "Work Summary",
  "Employer",
  "Job Title",
  "Relation to Major",
];

export const SUMMARY_HEADERS = ["Week Starting", "Total Hours", "Total Earnings", "Number of Tasks"];

const HOURS_FMT = "0.00";
const MONEY_FMT = '"$"#,##0.00';
const HEADER_STYLE = {
  font: { bold: true, color: { rgb: "FFFFFF" } },
  fill: { patternType: "solid", fgColor: { rgb: "4F46E5" } },
  alignment: { vertical: "center" },
};
const BOLD = { font: { bold: true } };
const MAX_COL_WIDTH = 60;

function payTypeLabel(t) {
  return t === "perTask" ? "Per Task" : "Hourly";
}

export function weeklySummary(entries) {
  const weeks = new Map();
  for (const e of entries) {
    const wk = isoWeekStart(e.date);
    const w = weeks.get(wk) || { hours: 0, earnings: 0, count: 0 };
    w.hours += Number(e.durationHours) || 0;
    w.earnings += Number(e.earnings) || 0;
    w.count += 1;
    weeks.set(wk, w);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, w]) => ({ week, hours: round2(w.hours), earnings: round2(w.earnings), count: w.count }));
}

function applyFormats(XLSX, ws, formats, rowStart, rowEnd) {
  for (const [col, z] of Object.entries(formats)) {
    for (let r = rowStart; r <= rowEnd; r++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c: Number(col) })];
      if (cell && cell.t === "n") cell.z = z;
    }
  }
}

function styleRow(XLSX, ws, r, ncols, style) {
  for (let c = 0; c < ncols; c++) {
    const cell = ws[XLSX.utils.encode_cell({ r, c })];
    if (cell) cell.s = { ...(cell.s || {}), ...style };
  }
}

function autoFit(rows) {
  const widths = [];
  for (const row of rows) {
    row.forEach((v, c) => {
      const len = v == null ? 0 : String(typeof v === "number" ? v.toFixed(2) : v).length;
      widths[c] = Math.max(widths[c] || 8, Math.min(len + 2, MAX_COL_WIDTH));
    });
  }
  return widths.map((wch) => ({ wch }));
}

export function buildWorkbook(XLSX, entries) {
  const sorted = [...entries].sort((a, b) => new Date(a.startTime) - new Date(b.startTime));
  const wb = XLSX.utils.book_new();

  // Sheet 1: Time Log
  const logRows = [
    TIME_LOG_HEADERS,
    ...sorted.map((e) => [
      e.date,
      formatLA(e.startTime),
      formatLA(e.endTime),
      e.durationDisplay,
      Number(e.durationHours) || 0,
      e.taskId,
      e.taskType,
      payTypeLabel(e.payType),
      e.payRate == null || e.payRate === "" ? "" : Number(e.payRate),
      Number(e.earnings) || 0,
      e.workSummary,
      e.employer,
      e.jobTitle,
      e.relationToMajor,
    ]),
  ];
  const log = XLSX.utils.aoa_to_sheet(logRows);
  styleRow(XLSX, log, 0, TIME_LOG_HEADERS.length, HEADER_STYLE);
  applyFormats(XLSX, log, { 4: HOURS_FMT, 8: MONEY_FMT, 9: MONEY_FMT }, 1, sorted.length);
  log["!cols"] = autoFit(logRows);
  XLSX.utils.book_append_sheet(wb, log, "Time Log");

  // Sheet 2: Weekly Summary
  const weeks = weeklySummary(sorted);
  const total = weeks.reduce(
    (t, w) => ({ hours: t.hours + w.hours, earnings: t.earnings + w.earnings, count: t.count + w.count }),
    { hours: 0, earnings: 0, count: 0 }
  );
  const sumRows = [
    SUMMARY_HEADERS,
    ...weeks.map((w) => [w.week, w.hours, w.earnings, w.count]),
    ["Total", round2(total.hours), round2(total.earnings), total.count],
  ];
  const sum = XLSX.utils.aoa_to_sheet(sumRows);
  styleRow(XLSX, sum, 0, SUMMARY_HEADERS.length, HEADER_STYLE);
  styleRow(XLSX, sum, sumRows.length - 1, SUMMARY_HEADERS.length, BOLD);
  applyFormats(XLSX, sum, { 1: HOURS_FMT, 2: MONEY_FMT }, 1, sumRows.length - 1);
  sum["!cols"] = autoFit(sumRows);
  XLSX.utils.book_append_sheet(wb, sum, "Weekly Summary");

  return wb;
}

/** Returns the workbook as an ArrayBuffer. */
export function workbookToArrayBuffer(XLSX, wb) {
  return XLSX.write(wb, { bookType: "xlsx", type: "array" });
}
