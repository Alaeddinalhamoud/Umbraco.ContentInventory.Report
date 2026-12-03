namespace Umbraco.ContentInventory.Report.Models;

public sealed record ContentInventoryStatus(bool IsRefreshing, int Scanned, DateTimeOffset? GeneratedAt, string? Error, DateTimeOffset? PreviousGeneratedAt = null);

