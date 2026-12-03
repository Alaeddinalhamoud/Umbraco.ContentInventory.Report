namespace Umbraco.ContentInventory.Report;

public sealed record ContentInventoryRow(int Id, Guid Key, string Title, string Path, DateTime LastEdited, string ContentType, string ContentTypeAlias, string? Url, bool Published, string TreeOrder = "")
{
    public bool HasPendingChanges { get; init; }
    public bool MissingTitle { get; init; }
    public string Change { get; init; } = "";
    public bool NewlyUnpublished { get; init; }
    public string PublicationState => !Published ? "unpublished" : HasPendingChanges ? "pending" : "published";
    public bool NeedsAgeReview => Published && (DateTime.UtcNow.Date - LastEdited.Date).Days > 365;
    public bool MissingPublicUrl => Published && string.IsNullOrWhiteSpace(Url);
    internal int SectionId { get; init; }
    internal string SectionName { get; init; } = "";
}

public sealed class ContentInventoryQuery
{
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 50;
    public string? Search { get; set; }
    public string? ContentType { get; set; }
    public bool? Published { get; set; }
    public string? PublicationState { get; set; }
    public string? Attention { get; set; }
    public string? Change { get; set; }
    public string? Columns { get; set; }
    public int? EditAge { get; set; }
    public int? Section { get; set; }
    public string SortBy { get; set; } = "lastEdited";
    public string Direction { get; set; } = "desc";
}
