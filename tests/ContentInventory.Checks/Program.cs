using System.Text;
using Umbraco.ContentInventory.Report;
using Umbraco.ContentInventory.Report.Models;

var checks = 0;
void Check(bool condition, string description)
{
    if (!condition) throw new Exception(description);
    checks++;
}

var today = DateTime.UtcNow.Date;
ContentInventoryRow Row(int id, bool published = true, int age = 0, string type = "Page") =>
    new(id, new Guid(id, 0, 0, new byte[8]), $"Page {id}", $"Home > Page {id}", today.AddDays(-age), type, type.ToLowerInvariant(),
        published ? $"https://example.test/{id}" : null, published) { SectionId = id, SectionName = $"Section {id}" };
var old = new[] { Row(1), Row(2), Row(3), Row(4), Row(5) };
var current = new[] { Row(1), Row(2) with { Title = "Updated" }, Row(3, false), Row(5) with { HasPendingChanges = true }, Row(6) };
var compared = ContentInventoryReport.Compare(old, current);
Check(compared.Single(row => row.Id == 1).Change == "unchanged", "Unchanged rows stay unchanged");
Check(compared.Single(row => row.Id == 2).Change == "updated", "Title changes are detected");
Check(compared.Single(row => row.Id == 3) is { NewlyUnpublished: true, Change: "updated" }, "Unpublishing is both an update and a transition");
Check(compared.Single(row => row.Id == 4).Change == "removed", "Removed rows retain historical data");
Check(compared.Single(row => row.Id == 5) is { Change: "updated", PublicationState: "pending" }, "Pending changes are detected");
Check(compared.Single(row => row.Id == 6).Change == "added", "New rows are detected");
Check(ContentInventoryReport.Filter(compared, new()).Length == current.Length, "Default results exclude removed rows");
Check(ContentInventoryReport.Filter(compared, new() { Change = "removed" }).Single().Id == 4, "Removed filter returns history only");
Check(ContentInventoryReport.Filter(compared, new() { Change = "newlyUnpublished" }).Single().Id == 3, "Transition filter works");
Check(ContentInventoryReport.Filter(compared, new() { PublicationState = "pending" }).Single().Id == 5, "Pending status filter works");
Check(ContentInventoryReport.Filter(compared, new() { PublicationState = "published" }).Length == 3, "Published without changes excludes pending");
Check(ContentInventoryReport.Filter(compared, new() { PublicationState = "live" }).Length == 4, "All published includes pending");
var next = ContentInventoryReport.Compare(compared.Where(row => row.Change != "removed").ToArray(), current);
Check(next.All(row => row.Change == "unchanged" && !row.NewlyUnpublished), "Each refresh compares with the immediately preceding scan");

var reviews = new[] { Row(10, age: 365), Row(11, age: 366), Row(12, false, 500), Row(13) with { MissingTitle = true }, Row(14) with { Url = null } };
Check(ContentInventoryReport.Filter(reviews, new() { Attention = "stale" }).Single().Id == 11, "Stale means published and older than 365 days");
Check(ContentInventoryReport.Filter(reviews, new() { Attention = "missingTitle" }).Single().Id == 13, "Missing Title filter uses raw title availability");
Check(ContentInventoryReport.Filter(reviews, new() { Attention = "missingUrl" }).Single().Id == 14, "Missing URL excludes unpublished pages");
Check(ContentInventoryReport.Filter(reviews, new() { Attention = "any" }).Length == 3, "Review union avoids duplicate counts");
var status = new ContentInventoryStatus(false, current.Length, DateTimeOffset.UtcNow, null, DateTimeOffset.UtcNow.AddHours(-1));
var page = ContentInventoryReport.Page(compared, new() { PublicationState = "pending" }, status);
Check(page.Total == 1 && page.MatchingContentTypes == 1 && page.PendingChanges == 1, "Filtered cards match the table");
Check(page.Changes.Single(count => count.Change == "updated").Count == 3, "Change overview stays independent of filters");
page = ContentInventoryReport.Page([Row(20), Row(21, type: "Article")], new() { ContentType = "Page" }, status);
Check(page.ContentTypes.Length == 2 && page.MatchingContentTypes == 1, "Type dropdown retains choices while card follows filters");
var ages = new[] { 0, 30, 31, 90, 91, 365, 366 }.Select((age, i) => Row(30 + i, age: age)).ToArray();
page = ContentInventoryReport.Page(ages, new() { EditAge = 1 }, status);
Check(page.Total == 2 && page.EditAgeCounts.SequenceEqual(new[] { 2, 2, 2, 1 }), "Age chart boundaries and active-age exclusion agree");
var query = new ContentInventoryQuery { Attention = "any", SortBy = "title", Direction = "desc", PageSize = 1, Page = 100 };
page = ContentInventoryReport.Page(reviews, query, status);
Check(page.Page == 3 && page.Items.Length == 1, "Pagination clamps after filters");
Check(page.Total == ContentInventoryReport.Filter(reviews, query).Length, "Export and table share filters");
var csv = Encoding.UTF8.GetString(ContentInventoryReport.Csv([Row(99) with { Title = "=SUM(1,2)\"\nnext", HasPendingChanges = true }], status.GeneratedAt));
Check(csv.StartsWith('\uFEFF'), "CSV retains UTF-8 BOM");
Check(csv.Contains("Publication status") && csv.Contains("Content type alias") && csv.Contains("Report generated (UTC)"), "CSV includes audit fields");
Check(csv.Contains("\"'=SUM(1,2)\"\"\nnext\"") && csv.Contains("\"pending\""), "CSV escapes content and protects formula-like titles");
Check(csv.Contains(status.GeneratedAt!.Value.UtcDateTime.ToString("yyyy-MM-dd HH:mm:ss")), "CSV records snapshot generation time");
var selectedCsv = Encoding.UTF8.GetString(ContentInventoryReport.Csv([Row(99) with { Title = "=SUM(1,2)", HasPendingChanges = true }], status.GeneratedAt, ["title", "review", "id"]));
Check(selectedCsv.StartsWith("\uFEFFTitle,Status / review,ID\r\n"), "Selected CSV headers follow the chosen column order");
Check(selectedCsv.Contains("\"'=SUM(1,2)\",\"Published · pending changes\",\"99\"\r\n"), "Selected CSV values align and preserve formula protection");
Check(!selectedCsv.Contains("https://example.test"), "Unselected fields are excluded from CSV");
var emptyCsv = Encoding.UTF8.GetString(ContentInventoryReport.Csv([], status.GeneratedAt, ["id"]));
Check(emptyCsv == "\uFEFFID\r\n", "Empty filtered exports retain only the selected header");
var deduplicatedCsv = Encoding.UTF8.GetString(ContentInventoryReport.Csv([], status.GeneratedAt, ["id", "id"]));
Check(deduplicatedCsv == emptyCsv, "Duplicate selected columns are emitted once");
foreach (var invalid in new[] { Array.Empty<string>(), new[] { "unknown" }, new[] { "id", "" } })
{
    var rejected = false;
    try { ContentInventoryReport.Csv([], status.GeneratedAt, invalid); }
    catch (ArgumentException) { rejected = true; }
    Check(rejected, "Invalid or empty column selections are rejected");
}
Console.WriteLine($"Passed {checks} report checks.");
