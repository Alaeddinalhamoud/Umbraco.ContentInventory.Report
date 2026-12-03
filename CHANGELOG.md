# Release notes

## Unreleased

### Added

- Review filters for published pages last edited more than 365 days ago, missing Title fields, and published pages without public URLs.
- Separate publication states for published pages, published pages with pending changes, and unpublished pages.
- Comparisons with the previous successful scan for added, updated, newly unpublished, and removed pages. Removed history is available only to administrators and only when the Removed filter is selected.
- Filters, sorting, and page size remembered in the current browser tab, plus bookmarkable view links.
- Optional API CSV column selection, with HTTP 400 responses for unknown keys or empty selections.
- Full API audit export fields for publication state, content type alias, review flags, scan changes, and snapshot generation time.
- Report logic and dashboard regression checks.

### Changed

- Added icons to filters, table headers, and status badges, using official Umbraco UI colour variables for navy and blue accents, neutral surfaces, charts, and semantic status colours.

- Dashboard CSV exports now follow the seven fixed table columns and current sort order across all matching pages. Status / review exports the displayed badges as semicolon-separated text.
- Dashboard controls and charts adapt to the available backoffice panel width. The table has a keyboard-accessible horizontal scroll region, retains its scroll position when redrawn, and supports touch scrolling.
- Application code and assets now live under `src/Umbraco.ContentInventory.Report/`, with checks under `tests/` and both .NET projects included in the root solution.

### Removed

- The Columns picker, column visibility preferences, header resizing, and saved column layouts. The table and dashboard CSV export now always show ID, Title, Content path, Last edit, Content type, Status / review, and URL.

### Fixed

- Preserved keyboard focus when charts or table rows redraw, with a results-summary fallback when a focused item disappears.
- Improved label sizes, line spacing, chart target sizes, selected filter states, and warning badge text contrast. Added a keyboard shortcut to results, result-count announcements, high-contrast selected states, and new-tab link descriptions.
- Removed outdated chart colour descriptions in favour of labelled counts.

- Restored publication-by-type and last-edit-age charts with click-to-filter controls.
- Corrected the content-type summary to count types matching the active filters while retaining all accessible choices in the dropdown.
- Invalid public URLs no longer abort the scan: affected pages remain in the inventory without a URL, and the application logs a warning.
- Fixed source and asset paths in the checks after the folder reorganization, including the report logic moved into `Services`.
- Fixed package README and changelog paths and updated build, pack, and package-output instructions for the `src/` layout.

## 1.0.0

Initial release of the Umbraco Content Inventory Report extension.

- Added a read-only dashboard in the Umbraco Content section.
- Added publication totals and a doughnut chart for published and unpublished pages.
- Added a stacked publication breakdown by content type with click-to-filter segments.
- Added a last-edit age chart with filters for the table and CSV export.
- Added a site-section doughnut with branch-level filtering and an **Other** group for smaller branches.
- Added a searchable, sortable, and paginated inventory with filters for content type and publication status.
- Added CSV export for all matching results, with Umbraco browse permissions and start nodes applied.
- Added an in-memory inventory snapshot with a manual background refresh and progress feedback.
- Packaged the extension for Umbraco CMS 17.8.2+ within the 17.x series and .NET 10.
