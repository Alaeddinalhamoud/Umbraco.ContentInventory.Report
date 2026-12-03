using System.Globalization;
using System.Text;
using Umbraco.ContentInventory.Report.Models;

namespace Umbraco.ContentInventory.Report;

public static class ContentInventoryReport
{
    private const int VisibleSectionCount = 5;
    private const int OtherSectionsId = 0;

    public static ContentInventoryRow[] Filter(IEnumerable<ContentInventoryRow> rows, ContentInventoryQuery query)
    {
        var matching = FilterEditAge(FilterRows(rows, query), query.EditAge, DateTime.UtcNow.Date).ToArray();
        var sections = query.Section == OtherSectionsId ? CountSections(matching) : [];
        return Sort(FilterSection(matching, query.Section, sections), query);
    }

    private static ContentInventorySectionCount[] CountSections(IEnumerable<ContentInventoryRow> rows) => rows
        .GroupBy(row => row.SectionId)
        .Select(group => new ContentInventorySectionCount(group.Key, group.First().SectionName, group.Count()))
        .OrderByDescending(section => section.Count)
        .ThenBy(section => section.Name, StringComparer.OrdinalIgnoreCase)
        .ThenBy(section => section.Id)
        .ToArray();

    private static IEnumerable<ContentInventoryRow> FilterSection(IEnumerable<ContentInventoryRow> rows, int? sectionId,
        ContentInventorySectionCount[] sections)
    {
        if (sectionId is null) return rows;
        if (sectionId != OtherSectionsId) return rows.Where(row => row.SectionId == sectionId);

        var otherIds = sections.Skip(VisibleSectionCount).Select(section => section.Id).ToHashSet();
        return rows.Where(row => otherIds.Contains(row.SectionId));
    }

    private static IEnumerable<ContentInventoryRow> FilterRows(IEnumerable<ContentInventoryRow> rows, ContentInventoryQuery query)
    {
        rows = query.Change == "removed" ? rows.Where(row => row.Change == "removed") : rows.Where(row => row.Change != "removed");
        if (query.Change == "newlyUnpublished") rows = rows.Where(row => row.NewlyUnpublished);
        else if (query.Change is "added" or "updated" or "unchanged") rows = rows.Where(row => row.Change == query.Change);
        if (query.PublicationState is "published" or "pending" or "unpublished")
            rows = rows.Where(row => row.PublicationState == query.PublicationState);
        if (query.PublicationState == "live") rows = rows.Where(row => row.Published);
        rows = query.Attention switch
        {
            "stale" => rows.Where(row => row.NeedsAgeReview),
            "missingTitle" => rows.Where(row => row.MissingTitle),
            "missingUrl" => rows.Where(row => row.MissingPublicUrl),
            "any" => rows.Where(row => row.MissingTitle || row.NeedsAgeReview || row.MissingPublicUrl),
            _ => rows
        };
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var search = query.Search.Trim();
            rows = rows.Where(row => row.Id.ToString(CultureInfo.InvariantCulture).Contains(search, StringComparison.OrdinalIgnoreCase)
                || row.Title.Contains(search, StringComparison.OrdinalIgnoreCase)
                || row.Path.Contains(search, StringComparison.OrdinalIgnoreCase)
                || (row.Url?.Contains(search, StringComparison.OrdinalIgnoreCase) ?? false));
        }

        if (!string.IsNullOrWhiteSpace(query.ContentType)) rows = rows.Where(row => row.ContentType == query.ContentType);
        if (query.Published is bool published) rows = rows.Where(row => row.Published == published);

        return rows;
    }

    private static int EditAgeBucket(DateTime lastEdited, DateTime today)
    {
        var days = (today - lastEdited.Date).Days;
        return days switch { <= 30 => 0, <= 90 => 1, <= 365 => 2, _ => 3 };
    }

    private static IEnumerable<ContentInventoryRow> FilterEditAge(IEnumerable<ContentInventoryRow> rows, int? bucket, DateTime today) =>
        bucket is >= 0 and <= 3 ? rows.Where(row => EditAgeBucket(row.LastEdited, today) == bucket) : rows;

    private static ContentInventoryRow[] Sort(IEnumerable<ContentInventoryRow> rows, ContentInventoryQuery query)
    {
        var descending = string.Equals(query.Direction, "desc", StringComparison.OrdinalIgnoreCase);

        IOrderedEnumerable<ContentInventoryRow> ordered = query.SortBy switch
        {
            "treeOrder" => descending ? rows.OrderByDescending(row => row.TreeOrder, StringComparer.Ordinal) : rows.OrderBy(row => row.TreeOrder, StringComparer.Ordinal),
            "id" => descending ? rows.OrderByDescending(row => row.Id) : rows.OrderBy(row => row.Id),
            "title" => OrderText(rows, row => row.Title, descending),
            "path" => OrderText(rows, row => row.Path, descending),
            "contentType" => OrderText(rows, row => row.ContentType, descending),
            "url" => OrderText(rows, row => row.Url ?? "", descending),
            _ => descending ? rows.OrderByDescending(row => row.LastEdited) : rows.OrderBy(row => row.LastEdited)
        };

        return ordered.ThenBy(row => row.Id).ToArray();
    }

    public static ContentInventoryPage Page(ContentInventoryRow[] authorizedRows, ContentInventoryQuery query, ContentInventoryStatus status)
    {
        var today = DateTime.UtcNow.Date;
        var matchingRows = FilterRows(authorizedRows, query).ToArray();
        var ageFiltered = FilterEditAge(matchingRows, query.EditAge, today).ToArray();
        var sections = CountSections(ageFiltered);
        var sectionChart = sections.Take(VisibleSectionCount).ToList();
        if (sections.Length > VisibleSectionCount)
            sectionChart.Add(new(OtherSectionsId, "Other", sections.Skip(VisibleSectionCount).Sum(section => section.Count)));

        var editAgeCounts = new int[4];
        foreach (var row in FilterSection(matchingRows, query.Section, sections))
            editAgeCounts[EditAgeBucket(row.LastEdited, today)]++;

        var filtered = Sort(FilterSection(ageFiltered, query.Section, sections), query);

        var size = Math.Clamp(query.PageSize, 1, 250);

        var page = Math.Clamp(query.Page, 1, Math.Max(1, (int)Math.Ceiling(filtered.Length / (double)size)));
        var publicationByType = filtered.GroupBy(row => row.ContentType)
            .Select(group =>
            {
                var published = group.Count(row => row.Published);
                return new ContentInventoryTypeCount(group.Key, published, group.Count() - published);
            })
            .OrderByDescending(type => type.Published + type.Unpublished)
            .ThenBy(type => type.ContentType, StringComparer.OrdinalIgnoreCase)
            .ToArray();

        return new(filtered.Skip((page - 1) * size).Take(size).ToArray(), filtered.Length, page, size,
            authorizedRows.Select(row => row.ContentType).Distinct().Order(StringComparer.OrdinalIgnoreCase).ToArray(),
            publicationByType.Sum(type => type.Published), publicationByType.Sum(type => type.Unpublished), status, publicationByType, editAgeCounts,
            sectionChart.ToArray(), publicationByType.Length, filtered.Count(row => row.HasPendingChanges),
            new[] { "added", "updated", "newlyUnpublished", "removed" }.Select(change =>
                new ContentInventoryChangeCount(change, authorizedRows.Count(row => change == "newlyUnpublished" ? row.NewlyUnpublished : row.Change == change))).ToArray());
    }

    internal static IEnumerable<int> PathIds(string nodePath) => nodePath.Split(',')
        .Select(value => int.TryParse(value, out var id) ? id : -1).Where(id => id > 0);

    public static string Path(string nodePath, IReadOnlyDictionary<int, string> names) => string.Join(" > ",
        PathIds(nodePath).Select(id => names.TryGetValue(id, out var name) ? name : $"[{id}]"));

    // Each ancestor contributes its sibling position and ID. A parent's key sorts before its descendants.
    public static string TreeOrderPath(string nodePath, IReadOnlyDictionary<int, int> sortOrders) => string.Join("/",
        PathIds(nodePath).Select(id =>
                $"{sortOrders.GetValueOrDefault(id).ToString("D10", CultureInfo.InvariantCulture)}:{id.ToString("D10", CultureInfo.InvariantCulture)}"));

    public static ContentInventoryRow[] Compare(ContentInventoryRow[] previous, ContentInventoryRow[] current)
    {
        var old = previous.ToDictionary(row => row.Key);
        var keys = current.Select(row => row.Key).ToHashSet();
        return current.Select(row =>
        {
            if (!old.TryGetValue(row.Key, out var before)) return row with { Change = "added" };
            var changed = row.LastEdited != before.LastEdited || row.Title != before.Title || row.Path != before.Path
                || row.Url != before.Url || row.Published != before.Published || row.HasPendingChanges != before.HasPendingChanges
                || row.MissingTitle != before.MissingTitle || row.ContentType != before.ContentType
                || row.ContentTypeAlias != before.ContentTypeAlias || row.TreeOrder != before.TreeOrder;
            return row with { Change = changed ? "updated" : "unchanged", NewlyUnpublished = before.Published && !row.Published };
        }).Concat(previous.Where(row => !keys.Contains(row.Key)).Select(row => row with { Change = "removed", NewlyUnpublished = false })).ToArray();
    }

    private static readonly (string Key, string Label, Func<ContentInventoryRow, DateTimeOffset?, string> Value)[] CsvColumns =
    [
        ("id", "ID", (row, _) => row.Id.ToString(CultureInfo.InvariantCulture)),
        ("title", "Title", (row, _) => row.Title),
        ("path", "Path", (row, _) => row.Path),
        ("lastEdited", "Last edit (as stored)", (row, _) => row.LastEdited.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)),
        ("contentType", "Content Type", (row, _) => row.ContentType),
        ("contentTypeAlias", "Content type alias", (row, _) => row.ContentTypeAlias),
        ("url", "URL", (row, _) => row.Url ?? ""),
        ("publicationState", "Publication status", (row, _) => row.PublicationState),
        ("missingTitle", "Missing title", (row, _) => row.MissingTitle ? "Yes" : "No"),
        ("needsAgeReview", "Review age over a year", (row, _) => row.NeedsAgeReview ? "Yes" : "No"),
        ("missingPublicUrl", "Missing public URL", (row, _) => row.MissingPublicUrl ? "Yes" : "No"),
        ("change", "Change since previous scan", (row, _) => row.Change),
        ("newlyUnpublished", "Newly unpublished", (row, _) => row.NewlyUnpublished ? "Yes" : "No"),
        ("generatedAt", "Report generated (UTC)", (_, date) => date?.UtcDateTime.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) ?? ""),
        ("review", "Status / review", (row, _) => ReviewSummary(row))
    ];

    private static string ReviewSummary(ContentInventoryRow row)
    {
        var labels = new List<string> { row.Change == "removed" ? "Removed · previous scan" :
            !row.Published ? "Unpublished" : row.HasPendingChanges ? "Published · pending changes" : "Published" };
        if (row.MissingTitle) labels.Add("Missing Title field");
        if (row.MissingPublicUrl) labels.Add("No public URL");
        if (row.NeedsAgeReview) labels.Add("Review age: over a year");
        if (row.Change != "removed" && row.Change.Length > 0)
            labels.Add(row.NewlyUnpublished ? "Newly unpublished" : CultureInfo.InvariantCulture.TextInfo.ToTitleCase(row.Change));
        return string.Join("; ", labels);
    }

    public static byte[] Csv(IEnumerable<ContentInventoryRow> rows, DateTimeOffset? generatedAt = null, IEnumerable<string>? selectedColumns = null)
    {
        // Existing API callers that omit columns retain the full audit export.
        var keys = selectedColumns?.Distinct(StringComparer.Ordinal).ToArray() ?? CsvColumns.Where(column => column.Key != "review").Select(column => column.Key).ToArray();
        if (keys.Length == 0 || keys.Any(key => !CsvColumns.Any(column => column.Key == key)))
            throw new ArgumentException("Select at least one valid report column.", nameof(selectedColumns));
        var columns = keys.Select(key => CsvColumns.Single(column => column.Key == key)).ToArray();
        var output = new StringBuilder(string.Join(",", columns.Select(column => column.Label))).Append("\r\n");
        foreach (var row in rows)
            output.Append(string.Join(",", columns.Select(column => CsvCell(column.Value(row, generatedAt))))).Append("\r\n");
        return Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(output.ToString())).ToArray();
    }

    private static string CsvCell(string value)
    {
        // Spreadsheet applications must treat content titles and URLs as text.
        if (value.TrimStart().StartsWith('=') || value.TrimStart().StartsWith('+') || value.TrimStart().StartsWith('-') || value.TrimStart().StartsWith('@')
            || value.StartsWith('\t') || value.StartsWith('\r') || value.StartsWith('\n')) value = "'" + value;
       
        return "\"" + value.Replace("\"", "\"\"") + "\"";
    }

    private static IOrderedEnumerable<ContentInventoryRow> OrderText(IEnumerable<ContentInventoryRow> rows, Func<ContentInventoryRow, string> selector, bool descending) =>
        descending ? rows.OrderByDescending(selector, StringComparer.OrdinalIgnoreCase) : rows.OrderBy(selector, StringComparer.OrdinalIgnoreCase);
}
