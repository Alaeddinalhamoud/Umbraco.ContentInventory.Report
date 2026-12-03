namespace Umbraco.ContentInventory.Report.Models;

public sealed record ContentInventoryPage(ContentInventoryRow[] Items, int Total, int Page, int PageSize, string[] ContentTypes, int Published, int Unpublished,
    ContentInventoryStatus Status, ContentInventoryTypeCount[] PublicationByType, int[] EditAgeCounts,
    ContentInventorySectionCount[] Sections, int MatchingContentTypes, int PendingChanges, ContentInventoryChangeCount[] Changes);

public sealed record ContentInventoryChangeCount(string Change, int Count);

public sealed record ContentInventoryTypeCount(string ContentType, int Published, int Unpublished);

public sealed record ContentInventorySectionCount(int Id, string Name, int Count);
