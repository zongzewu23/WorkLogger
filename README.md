# WorkLogger

A personal Chrome extension for logging freelance work sessions (DataAnnotation and other platforms) and exporting a clean time log for OPT employment reporting. All times are recorded in **America/Los_Angeles**.

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this project folder (the one containing `manifest.json`).
3. Pin WorkLogger to the toolbar.

To update after changing files, click the reload icon on the extension card.

## Use

- **Start / Stop**: Start records the start time. The timer keeps running when the popup is closed. Stop opens the entry form.
- **Entry form**: pick the platform, enter the Task ID, task type, pay type (Hourly or Per Task), an optional rate or amount, and a short work summary, then click **Save Entry**. If you close the popup before saving, the stopped session and anything you typed are kept.
- **Export to Excel**: choose *All platforms* or one platform. The file is saved automatically, without a Save dialog, to a `worklogger` folder inside Chrome's download folder (`Downloads/worklogger/YYYY-MM-DD_<platform>.xlsx`, or `_ALL`). Chrome creates the folder the first time. If a file with the same name exists, Chrome adds ` (1)`. It has two sheets: *Time Log* and *Weekly Summary* (ISO weeks, Monday start). Exported entries are marked as exported.
- **Export JSON backup**: saves every entry and preset as `Downloads/worklogger/YYYY-MM-DD_backup.json`. Restore it from Settings → *Restore from JSON backup*.
- **Badge**: shows an orange count when 5 or more entries have not been exported, a green dot while a session is running, and `!` when a stopped session has not been saved.
- **Settings** (⚙ in the popup): add, edit or delete platform presets (short name, employer, job title, relation to major). A preset field left blank becomes an input in the popup, and your last value is remembered.

Earnings: Hourly = decimal hours × rate. Per Task = the amount you enter. If no rate is entered, earnings are 0. The duration is always recorded, whatever the pay type.

## Notes

- `libs/xlsx.full.min.js` is [xlsx-js-style](https://github.com/gitbrent/xlsx-js-style) 1.2.0. It is a drop-in build of SheetJS 0.18.5 that adds cell styling, which the bold header row needs (the SheetJS community build cannot write styles). It is licensed Apache-2.0: see `libs/xlsx-LICENSE.txt`.
- Data lives in `chrome.storage.local`. Removing the extension deletes it, so export first.
