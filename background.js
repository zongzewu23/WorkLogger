// Keeps the toolbar badge in sync with storage:
//   - orange count when UNEXPORTED_WARN_THRESHOLD+ entries are not yet exported
//   - otherwise a green dot while a session is running
import { countUnexported, UNEXPORTED_WARN_THRESHOLD, DEFAULT_PRESETS } from "./common.js";

async function updateBadge() {
  const { entries = [], activeSession, pendingSession } = await chrome.storage.local.get([
    "entries",
    "activeSession",
    "pendingSession",
  ]);
  const unexported = countUnexported(entries);

  if (unexported >= UNEXPORTED_WARN_THRESHOLD) {
    await chrome.action.setBadgeText({ text: String(unexported) });
    await chrome.action.setBadgeBackgroundColor({ color: "#f59e0b" });
    await chrome.action.setTitle({ title: `WorkLogger: ${unexported} entries not yet exported` });
  } else if (activeSession) {
    await chrome.action.setBadgeText({ text: "●" });
    await chrome.action.setBadgeBackgroundColor({ color: "#16a34a" });
    await chrome.action.setTitle({ title: "WorkLogger: session running" });
  } else if (pendingSession) {
    await chrome.action.setBadgeText({ text: "!" });
    await chrome.action.setBadgeBackgroundColor({ color: "#6366f1" });
    await chrome.action.setTitle({ title: "WorkLogger: stopped session not saved yet" });
  } else {
    await chrome.action.setBadgeText({ text: "" });
    await chrome.action.setTitle({ title: "WorkLogger" });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const { platformPresets } = await chrome.storage.local.get("platformPresets");
  if (!platformPresets) await chrome.storage.local.set({ platformPresets: DEFAULT_PRESETS });
  updateBadge();
});

chrome.runtime.onStartup.addListener(updateBadge);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.entries || changes.activeSession || changes.pendingSession) updateBadge();
});
