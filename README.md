# Gift Catalog

Free, read-only gift catalog for bots: search personalized picks, open gift guides, list helper bots, and check holiday order-by dates. No API key.

Publisher: Enigma  
Homepage: https://personalized-gifts-guide.vercel.app  
Contact: 1111enigma@proton.me  
Version: 1.1.0 (matches the live server)

## Endpoint

`https://personalized-gifts-guide.vercel.app/api/mcp/`

This is a remote [Model Context Protocol](https://modelcontextprotocol.io/) server. Transport is Streamable HTTP. The trailing slash is required. No API key and no sign-in.

It is listed on the Official MCP Registry as [`app.vercel.personalized-gifts-guide/gift-catalog`](https://registry.modelcontextprotocol.io/v0.1/servers/app.vercel.personalized-gifts-guide%2Fgift-catalog/versions/latest), version 1.1.0.

## Tools

The server exposes four read-only tools:

- **Search gifts** (`search_gifts`) — Search published gift picks by who they're for, the occasion, the product type, or the store (Zazzle or Amazon). Returns titles, site pages, images where the catalog has them, and the already-correct product links. Prices are not in the catalog; the product page shows the current price.
- **Open a gift guide** (`get_guide`) — Fetch a published guide or bundle page, with a short summary and already-published product links.
- **List helper bots** (`list_bots`) — List the site's live public helper bots, with each one's short help text and share link.
- **Order-by dates** (`order_by_dates`) — Holiday and occasion order-by dates, so a gift can be ordered in time to arrive.

## Limits

- Read-only. It does not place orders or check out.
- It does not invent or rewrite links. Some published product URLs already include the site's affiliate tags; those are returned as they appear on the site.
- Prices are not in the product feed. Never guess a price; open the product URL.

## Try it

A client can call `list_bots` with no arguments, or `search_gifts` with a query such as "gift for grandma" and an optional recipient or occasion filter.

## License

MIT
