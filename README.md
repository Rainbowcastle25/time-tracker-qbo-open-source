# Time Tracker -> QuickBooks Online

Local-first Windows desktop app for logging daily job time, reviewing a week, and exporting QuickBooks-friendly CSV files.

## Features

- Daily time entry with start/end times, notes, and break deduction.
- Multiple local users.
- Saved, favorite, and recent jobs managed from Settings.
- Weekly review with total hours, copied plain-text summary, CSV export, and sent-status tracking.
- CSV import that preserves start time, end time, break minutes, and durations.
- Local JSON data storage with backups, raw data import/export, undo, and delete confirmation.

## Run In Development

Install dependencies:

```bash
npm install
```

Start the Electron app:

```bash
npm start
```

If PowerShell blocks `npm`, use:

```bash
npm.cmd start
```

## Daily Workflow

1. Pick the person in **Logging time for**.
2. On **Log time**, choose the date and break/lunch minutes.
3. Add one row per customer/job with start time, end time, and notes.
4. Use the summary to catch overlaps, missing time, or break issues before saving.
5. Save the day.
6. On **History**, review the selected Monday-to-Sunday week.
7. Click **Review & send week** to inspect the week, copy a plain text summary, export CSV, and mark the week as sent.

Fresh public installs start with an empty job list. Add your own customer/job names from **Settings**. Existing app data keeps its saved jobs when the app is updated.

## Weekly Submission

The default CSV export is scoped to the selected week in History. This helps avoid accidentally sending all historical entries.

The review screen includes:

- Daily job rows.
- Breaks and daily totals.
- Weekly total.
- Plain text boss summary.
- CSV export.
- Sent/not-sent status.

If a sent week is later edited, deleted, or restored, the app marks that week as changed since sent.

## Data And Privacy

Time Tracker stores entries locally in the app user-data folder. On Windows this is usually:

```text
%APPDATA%\time-tracker-qbo\entries.json
```

The app does not send time entries, jobs, exports, or settings to a hosted service. The optional local MCP server only runs when you start it yourself.

The app uses atomic JSON saves and can create backups beside the data file. Use **Settings** to:

- Back up now.
- Export raw app data.
- Import raw app data.
- See the data and backup paths.

Before imports, destructive edits, deletes, and migrations, the app creates a backup when a data file exists.

## QuickBooks CSV Columns

The CSV contains:

| Date | Customer | Service | Duration | Hours | Description | Billable | Start Time | End Time | Break Minutes |
|------|----------|---------|----------|-------|-------------|----------|------------|----------|---------------|

- `Date` is `MM/DD/YYYY`.
- `Duration` is `HH:MM`.
- `Hours` is decimal.
- `Service` is left blank unless you decide how QuickBooks should map it.
- `Billable` is currently `Y`.
- `Start Time`, `End Time`, and `Break Minutes` preserve exact editable entry data when a CSV is imported back into Time Tracker.

Below the detailed rows, the CSV also contains a boss-readable job summary with total duration and decimal hours for each job, followed by the total hours for the entire export.

## Build A Windows App

Build:

```bash
npm run build:win
```

Build output goes to `dist/`.

For a v1.0 Windows release, attach these generated files to the GitHub release:

- `dist/Time Tracker Setup 1.0.0.exe` for the installer.
- `dist/Time Tracker 1.0.0.exe` for the portable executable.

The unpacked app in `dist/win-unpacked/` is useful for smoke testing before publishing.

## Tests

```bash
npm test
```

If PowerShell blocks `npm`, use:

```bash
npm.cmd test
```

Tests cover shared time math, break deduction, overlap detection, state normalization, backups, atomic saves, CSV import/export, and the public empty job seed.

## Local MCP Server

The included local MCP server can add and review entries in the same saved data file used by this app.

Start it directly with:

```bash
npm run mcp
```

Example config:

```json
{
  "mcpServers": {
    "time-tracker-qbo": {
      "command": "node",
      "args": [
        "C:\\path\\to\\time-tracker-qbo\\mcp-server.js"
      ]
    }
  }
}
```

The server provides:

- `list_quickbooks_jobs`
- `add_time_entry`
- `set_day_break`
- `list_time_entries`
- `replace_day`
- `delete_day`

## License

MIT
