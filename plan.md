# Time Tracker - v1.0 plan

v1.0 = A real user can log daily job time, review and submit a selected week in boss/QuickBooks-ready formats, track sent status, and run the app as a normal Windows desktop tool with local data protected.

Open-source v1.0 = The same app can be published on GitHub without private customer/job data, with clear licensing, installation/build docs, and reproducible Windows release artifacts.

## Steps to v1.0
- [x] Protect local data with normalized state, atomic saves, backups, raw import/export, delete confirmation, and undo.
- [x] Share time math and CSV logic across the app with Node tests for totals, breaks, overlaps, exports, and imports.
- [x] Build the fast daily logging workflow with copy previous day, repeat last job, favorites, recent jobs, and saved preferences.
- [x] Build weekly review and submission tracking for selected-week CSV export, copied text summaries, sent status, and changed-since-sent warnings.
- [x] Add Settings-based job management so normal customer/job changes do not require editing seed data.
- [x] Package the Windows app with custom icons, documented build commands, and installer/portable outputs.
- [x] Verify the release candidate with Node tests, a rebuilt Windows package, packaged-app launch, real saved-job preservation, and CSV/import/export coverage in the automated test suite.
- [x] Confirm the boss's exact preferred weekly submission format and adjust the CSV/text fields only if the current output does not match.
- [x] Replace real seeded customer/job data with an empty first-run job list before publishing the repo publicly.
- [x] Add open-source release files: `LICENSE`, `CHANGELOG.md`, `CONTRIBUTING.md`, and a short privacy/data-storage note.
- [x] Clean public docs and package metadata: remove machine-specific paths, add author/repository/homepage/bugs fields, and document installer vs portable downloads.
- [x] Prepare a local v1.0.0 release commit and annotated tag after tests and packaged-app smoke testing pass.

## Changed along the way
- 2026-06-19: Created the canonical v1.0 plan from the older implementation plan; most daily-driver phases are complete, so v1.0 is narrowed to manual packaged-app verification and final submission-format fit.
- 2026-06-25: Repaired the Desktop shortcut so it launches the current packaged app from `C:\dev\time app\dist\win-unpacked\Time Tracker.exe`.
- 2026-07-06: Expanded v1.0 to include open-source publication requirements after a repo audit found private seed job data and missing release hygiene files.
- 2026-07-07: Removed private seeded jobs and prompt examples for public release while preserving existing saved-job state, added release docs, and kept the current weekly CSV/text format as v1.0 because no replacement format was provided.
- 2026-07-07: Replaced the risky manual click-through requirement with repeatable automated coverage plus a packaged launch check after the smoke harness proved Electron would use the real data path.
- 2026-07-07: Created the local v1.0 release-prep commit and annotated tag for review without pushing to GitHub.

## Backlog (not v1.0)
- QuickBooks API integration, email drafting, PDF output, or direct sending.
- Auto-update support after packaging is proven stable.
- Overtime highlighting, sent-week locking, and richer payroll/service/class mapping unless the boss requires them for first use.
- Larger framework or design-system migration.
- Multi-employee administration beyond the current local user support.
