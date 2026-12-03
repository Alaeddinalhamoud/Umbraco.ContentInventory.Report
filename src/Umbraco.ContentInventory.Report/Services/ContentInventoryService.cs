using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using System.Threading.Channels;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.Routing;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Web;
using Umbraco.ContentInventory.Report.Models;

namespace Umbraco.ContentInventory.Report;

// Scanning runs outside the HTTP request. A failed refresh retains the last complete snapshot.
public sealed class ContentInventoryService(IServiceScopeFactory scopes, ILogger<ContentInventoryService> logger) : BackgroundService
{
    private readonly Channel<Uri> requests = Channel.CreateBounded<Uri>(1);
    private readonly object stateLock = new();
    private ContentInventoryRow[] rows = [];
    private ContentInventoryStatus status = new(false, 0, null, null);

    public (ContentInventoryRow[] Rows, ContentInventoryStatus Status) Snapshot(Uri current)
    {
        lock (stateLock)
        {
            if (status.GeneratedAt is null && status.Error is null)
                Refresh(current);

            return (rows, status);
        }
    }

    public ContentInventoryStatus Refresh(Uri current)
    {
        lock (stateLock)
        {
            if (status.IsRefreshing)
                return status;

            status = status with { IsRefreshing = true, Scanned = 0, Error = null };

            requests.Writer.TryWrite(current);

            return status;
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var current in requests.Reader.ReadAllAsync(stoppingToken))
            {
                try
                {
                    var result = Scan(current, stoppingToken);

                    lock (stateLock)
                    {
                        var previous = rows.Where(row => row.Change != "removed").ToArray();
                        var generatedAt = status.GeneratedAt;
                        rows = generatedAt is null ? result : ContentInventoryReport.Compare(previous, result);
                        status = new(false, result.Length, DateTimeOffset.UtcNow, null, generatedAt);
                    }
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception exception)
                {
                    logger.LogError(exception, "Content inventory refresh failed");

                    lock (stateLock) status = status with
                    {
                        IsRefreshing = false,
                        Error = status.GeneratedAt is null
                            ? "Unable to build the content inventory. Try Refresh report. See the application logs for details."
                            : "Unable to refresh the content inventory. The previous report is still available. See the application logs for details."
                    };
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        { }
    }

    private ContentInventoryRow[] Scan(Uri current, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();

        var services = scope.ServiceProvider;

        using var context = services.GetRequiredService<IUmbracoContextFactory>().EnsureUmbracoContext();

        var content = services.GetRequiredService<IContentService>();

        var urlProvider = services.GetRequiredService<IPublishedUrlProvider>();

        var nodes = new List<ContentInventoryNode>();

        var index = 0L;

        long total;

        do
        {
            cancellationToken.ThrowIfCancellationRequested();

            var batch = content.GetPagedDescendants(-1, index++, 250, out total, ordering: Ordering.By("id")).ToArray();

            foreach (var item in batch.Where(item => !item.Trashed))
            {
                var url = item.Published ? ContentInventoryUrl.Resolve(
                    () => urlProvider.GetUrl(item.Key, UrlMode.Absolute, current: current),
                    exception => logger.LogWarning(exception,
                        "Content inventory could not generate the URL for content {ContentId} ({ContentKey}, {ContentName}); the page is included without a public URL",
                        item.Id, item.Key, item.Name)) : null;

                nodes.Add(new(item.Id, item.Key, item.Name ?? "Untitled", item.GetValue<string>("title"), item.Path,
                    item.UpdateDate, item.ContentType.Name ?? item.ContentType.Alias,
                    item.ContentType.Alias, url is "#" or "" ? null : url, item.Published, item.SortOrder, item.Edited));
            }

            lock (stateLock) status = status with { Scanned = nodes.Count };

        } while (index * 250 < total);

        var names = nodes.ToDictionary(node => node.Id, node => node.Name);


        var sortOrders = nodes.ToDictionary(node => node.Id, node => node.SortOrder);

        return nodes.Select(node =>
        {
            var sectionId = ContentInventoryReport.PathIds(node.Path).FirstOrDefault(node.Id);
            return new ContentInventoryRow(node.Id, node.Key,
                string.IsNullOrWhiteSpace(node.Title) ? node.Name : node.Title,
                ContentInventoryReport.Path(node.Path, names), node.LastEdited,
                node.ContentType, node.ContentTypeAlias, node.Url, node.Published,
                ContentInventoryReport.TreeOrderPath(node.Path, sortOrders))
            {
                HasPendingChanges = node.Published && node.Edited,
                MissingTitle = string.IsNullOrWhiteSpace(node.Title),
                SectionId = sectionId,
                SectionName = names.GetValueOrDefault(sectionId) ?? $"[{sectionId}]"
            };
        }).ToArray();
    }
}
