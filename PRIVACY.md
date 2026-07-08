# Privacy

Time Tracker is a local-first desktop app.

- Time entries, saved jobs, settings, users, submissions, and backups are stored on your computer.
- The app does not upload data to a hosted service.
- The app does not include analytics or telemetry.
- CSV and raw data exports are only created when you choose an export action.
- The optional local MCP server only runs when you start it yourself, and it reads/writes the same local app data file.

On Windows, the main data file is usually:

```text
%APPDATA%\time-tracker-qbo\entries.json
```

Use the app's Settings page to see the exact data and backup paths for your installation.
