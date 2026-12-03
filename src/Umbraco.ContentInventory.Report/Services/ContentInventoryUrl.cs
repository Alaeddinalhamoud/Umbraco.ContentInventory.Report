namespace Umbraco.ContentInventory.Report;

public static class ContentInventoryUrl
{
    public static string? Resolve(Func<string?> getUrl, Action<UriFormatException> onInvalidUrl)
    {
        try
        {
            var url = getUrl();

            return url is "#" or "" ? null : url;
        }
        catch (UriFormatException exception)
        {
            onInvalidUrl(exception);
            return null;
        }
    }
}
