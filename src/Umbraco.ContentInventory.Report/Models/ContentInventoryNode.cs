namespace Umbraco.ContentInventory.Report.Models;

public sealed record ContentInventoryNode(int Id, Guid Key, string Name, string? Title, string Path, DateTime LastEdited,
        string ContentType, string ContentTypeAlias, string? Url, bool Published, int SortOrder, bool Edited = false);
