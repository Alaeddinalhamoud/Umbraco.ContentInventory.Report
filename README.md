# Umbraco Content Inventory Report

A read-only Umbraco backoffice extension for auditing pages and publication status. Open **Content → Content inventory** to see where pages live and which are published.

![Content inventory report showing matching pages, published and unpublished totals, content types, and publication status charts.](docs/images/content-inventory-report.png)

The screenshot shows an earlier appearance; the current dashboard uses Umbraco's UI theme colours and additional icons.

## What you can do

- See published and unpublished counts and their proportions for the current filters.
- Compare publication status by content type and select a bar segment to filter the table.
- Review pages by time since last edit and select an age range to filter the table and CSV export.
- See the five largest top-level content branches in the site-section doughnut. Select a branch or **Other** to filter the table and CSV export.
- Browse page titles, content paths, last edit dates, content types, and public URLs.
- Search by title, ID, path, or URL. Filter by content type and publication status.
- Distinguish published pages, published pages with pending changes, and unpublished pages.
- Find review candidates: published pages not edited in over a year, missing Title fields, and published pages without a public URL.
- Compare successful scans to find added, updated, newly unpublished, and removed pages.
- Keep your filters when returning from editing and bookmark the current view using your browser.
- Sort by content tree order or by fields such as title and last edit date.
- Export all matching pages in the current sort order to CSV.

## Requirements

- Umbraco CMS 17.8.2 or later in the 17.x series
- .NET 10

## Install

Run this in your Umbraco web project with the package feed configured.

```sh
dotnet add package ContentInventory.Report.Umbraco --version 1.0.0
```

Restart the application, then select **Content inventory** in the backoffice **Content** section. Umbraco registers the dashboard automatically from the package manifest.

To try a package built from this checkout, use the build and pack commands below, then install it from the local output folder:

```sh
dotnet add package ContentInventory.Report.Umbraco --version 1.0.0 --source <absolute-path-to-repository>/src/Umbraco.ContentInventory.Report/bin/Release
```

## Using the report

The report includes published and unpublished pages outside the recycle bin. It uses the `title` property when populated and falls back to the node name. Dates appear in your browser’s local time.

The dashboard and CSV export require Content section access and respect the current user’s Umbraco browse permissions and start nodes.

Publication totals include pages with pending changes. The published card also shows how many matching pages have pending changes. The content-type card counts types in the matching results; the dropdown retains all accessible choices.

Review candidates are prompts for a content review. Some content types intentionally have no `title` property or public URL. Age filters use calendar days against the server's UTC date, with “over a year” meaning more than 365 days since the last edit.

Scan comparisons use the immediately preceding successful scan on the same application instance. The first scan establishes a baseline. Updated includes changes to the last-edit date, title, path, content type, URL, publication state, or tree order. Newly unpublished pages also count as updated. The change overview shows all accessible pages before filters; selecting a change applies it to the table and export. Removed rows show historical values and are available only to administrators, because deleted nodes no longer have current browse permissions to check. Removed includes pages moved to the recycle bin. Historical rows appear only when the Removed filter is selected.

Filters, sorting, and page size are remembered in the current browser tab. The current browser address can be bookmarked or shared; each viewer's permissions still apply. The link includes your search text. A saved link takes precedence over the remembered view.

The table shows seven fixed columns: ID, Title, Content path, Last edit, Content type, Status / review, and URL. Dashboard CSV exports use the same columns in the same order.

The layout adapts to the report panel's available width, including when the backoffice sidebar leaves a narrow panel on a large screen. Filters and charts stack on narrow panels. Wide tables scroll within their own region; touch users can swipe and keyboard users can focus the table region to scroll horizontally. The table keeps its horizontal position when the report redraws.

The dashboard uses Umbraco UI colour variables for surfaces, controls, charts, and status badges. Icons and text labels identify publication states, review candidates, and changes without relying on colour alone.

Keyboard users can tab to **Skip to report results** to move directly to the table or its loading message. Chart filters expose their selected state, and keyboard focus is restored after chart and table updates; if the focused item disappears, focus moves to the results summary. Result counts are announced to screen readers, and links that open new tabs include screen-reader descriptions. These features have automated regression checks; live screen-reader, zoom, and visual accessibility testing is still needed before claiming full accessibility conformance.

The dashboard exports all matching pages with the seven report columns in the current sort order, including results beyond the current table page. **Status / review** exports the displayed badges as semicolon-separated text. Last-edit timestamps retain their stored values. Removed-row exports contain the values from the previous scan. CSV files use UTF-8 with a byte-order mark, escape quotes and line breaks, and prefix formula-like values with an apostrophe so spreadsheet applications treat them as text.

Direct API exports that omit `columns` return the full audit export, including publication state (`published`, `pending`, or `unpublished`), content type alias, review flags, scan-change details, and the snapshot generation time in UTC. Callers can select fields in a specific order with a comma-separated `columns` query parameter. Supported keys are `id`, `title`, `path`, `lastEdited`, `contentType`, `contentTypeAlias`, `url`, `publicationState`, `missingTitle`, `needsAgeReview`, `missingPublicUrl`, `change`, `newlyUnpublished`, `generatedAt`, and `review`. Unknown keys or empty selections return HTTP 400. Export returns HTTP 409 until the first successful scan is available.

The first visit starts a background scan. Select **Refresh report** to pick up changes. The previous successful snapshot stays available during a refresh and is kept if the refresh fails. Each application instance keeps its snapshot in memory and rebuilds it after a restart.

If a page's public URL cannot be generated because of an invalid URI, the scan keeps the page without a URL and logs a warning. Other scan failures appear in the dashboard; check the application logs for details and select **Refresh report** to retry.

Comparison history is also kept in memory and resets after a restart. Changes between scans are reported as their final observed state, so an intermediate edit followed by a revert may not appear as a change.

## Build and pack

The repository uses this layout:

```text
src/Umbraco.ContentInventory.Report/   Razor Class Library and dashboard assets
tests/ContentInventory.Checks/        Standalone C# report checks
tests/content-inventory.test.mjs      Node.js dashboard checks
Umbraco.ContentInventory.Report.slnx   Solution containing both .NET projects
```

Run these commands from the repository root with the .NET 10 SDK installed.

```sh
dotnet build Umbraco.ContentInventory.Report.slnx --configuration Release
dotnet pack src/Umbraco.ContentInventory.Report/Umbraco.ContentInventory.Report.csproj --configuration Release
```

Run the report logic and dashboard checks with .NET 10 and Node.js installed:

```sh
dotnet run --project tests/ContentInventory.Checks --configuration Release
node --test tests/content-inventory.test.mjs
```

The package is written to `src/Umbraco.ContentInventory.Report/bin/Release/`. The project is a Razor Class Library that ships its dashboard assets under `App_Plugins/ContentInventory`.

## Release notes

The package version is **1.0.0**. The current source also includes review filters, scan comparisons, remembered views and a responsive dashboard layout. See [Unreleased changes](CHANGELOG.md#unreleased) for changes pending release and [1.0.0](CHANGELOG.md#100) for the initial release notes.
