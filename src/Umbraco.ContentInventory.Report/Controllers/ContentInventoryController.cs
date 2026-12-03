using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Services;
using Asp.Versioning;
using Microsoft.AspNetCore.Authorization;
using Umbraco.Cms.Core.Actions;
using Umbraco.Cms.Web.Common.Authorization;
using Umbraco.Cms.Web.Common.Routing;
using Umbraco.Extensions;

using Umbraco.ContentInventory.Report.Models;

namespace Umbraco.ContentInventory.Report.Controllers;

[ApiController]
[ApiVersion("1.0")]
[ApiExplorerSettings(GroupName = "Umbraco.ContentInventory.Report")]
[BackOfficeRoute("content-inventory/api/v{version:apiVersion}")]
[Authorize(Policy = AuthorizationPolicies.SectionAccessContent)]
public sealed class ContentInventoryController(ContentInventoryService inventory, IBackOfficeSecurityAccessor security, IContentPermissionService permissions) 
    : ControllerBase
{
    [HttpGet("report")]
    public async Task<ActionResult<ContentInventoryPage>> GetReport([FromQuery] ContentInventoryQuery query, CancellationToken cancellationToken)
    {
        var snapshot = inventory.Snapshot(CurrentUri());
        var authorized = await AuthorizedRows(snapshot.Rows, cancellationToken);

        return Ok(ContentInventoryReport.Page(authorized, query, snapshot.Status));
    }

    [HttpPost("refresh")]
    public ActionResult<ContentInventoryStatus> Refresh() => Ok(inventory.Refresh(CurrentUri()));

    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] ContentInventoryQuery query, CancellationToken cancellationToken)
    {
        var snapshot = inventory.Snapshot(CurrentUri());

        if (snapshot.Status.GeneratedAt is null) return Conflict(new ProblemDetails { Title = "The report is not ready. Wait for the content scan to complete." });
       
        var authorized = await AuthorizedRows(snapshot.Rows, cancellationToken);
       
        try
        {
            var columns = query.Columns?.Split(',', StringSplitOptions.TrimEntries);
            return File(ContentInventoryReport.Csv(ContentInventoryReport.Filter(authorized, query), snapshot.Status.GeneratedAt, columns), "text/csv; charset=utf-8", $"content-inventory-{DateTime.UtcNow:yyyyMMdd-HHmmss}.csv");
        }
        catch (ArgumentException)
        {
            return BadRequest(new ProblemDetails { Title = "Select at least one valid report column." });
        }
    }

    private Uri CurrentUri() => new($"{Request.Scheme}://{Request.Host}{Request.PathBase}/");

    private async Task<ContentInventoryRow[]> AuthorizedRows(ContentInventoryRow[] rows, CancellationToken cancellationToken)
    {
        var user = security.BackOfficeSecurity?.CurrentUser;

        if (user is null) return [];

        var allowed = new HashSet<Guid>();

        // Bound database parameter counts, including on large content trees.
        foreach (var batch in rows.Where(row => row.Change != "removed").Chunk(500))
        {
            cancellationToken.ThrowIfCancellationRequested();
            allowed.UnionWith(await permissions.FilterAuthorizedAccessAsync(user, batch.Select(row => row.Key), new HashSet<string> { ActionBrowse.ActionLetter }));
        }

        // Deleted nodes cannot be checked against current browse permissions. Only administrators
        // may see their historical details; never infer access from a surviving ancestor.
        return rows.Where(row => row.Change == "removed" ? user.IsAdmin() : allowed.Contains(row.Key)).ToArray();
    }
}
