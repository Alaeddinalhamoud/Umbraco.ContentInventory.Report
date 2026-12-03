using Microsoft.Extensions.DependencyInjection;
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Core.DependencyInjection;

namespace Umbraco.ContentInventory.Report.Composers;

public sealed class ContentInventoryComposer : IComposer
{
    public void Compose(IUmbracoBuilder builder)
    {
        builder.Services.AddSingleton<ContentInventoryService>();
        builder.Services.AddHostedService(provider => provider.GetRequiredService<ContentInventoryService>());
    }
}
