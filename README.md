# Fine Goods Gift Catalog

Free, read-only gift catalog for bots and agents: search personalized picks, match a gift brief, open gift guides and ideas, browse brands, gift sets, and the 3D town, search the whole site, list helper bots, and check holiday order-by and shipping deadlines. No API key.

Publisher: Enigma  
Homepage: https://finegoods.io/ai/  
Contact: 1111enigma@proton.me  
Version: 1.5.0 (matches the live server)

## Endpoint

`https://finegoods.io/api/mcp/`

This is a remote [Model Context Protocol](https://modelcontextprotocol.io/) server. Transport is Streamable HTTP. The trailing slash is required. No API key and no sign-in.

It is listed on the Official MCP Registry as [`app.vercel.personalized-gifts-guide/gift-catalog`](https://registry.modelcontextprotocol.io/v0.1/servers/app.vercel.personalized-gifts-guide%2Fgift-catalog/versions/latest), version 1.5.0.

## Install

**Cursor plugin.** This repository is a single plugin. `.cursor-plugin/plugin.json` points at `mcp.json`, which connects to the remote server above. The root `plugin.json` is the matching Agent Plugins manifest.

**Cursor MCP config.** Add this to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "finegoods": {
      "url": "https://finegoods.io/api/mcp/"
    }
  }
}
```

**stdio clients.** `npx -y @finegoods/mcp` runs the zero-config bridge in [`packages/mcp`](packages/mcp/). No account, API key, or environment variables are required.

## Tools

The server exposes eleven read-only tools:

- **Search gifts** (`search_gifts`) — Search published gift picks by free text and optional recipient, occasion, product type, or store (Zazzle or Amazon). Returns titles, site pages, images where the catalog has them, and the already-correct product links.
- **Find gift picks** (`find_gift_picks`) — Return a short list of picks that match a brief: occasion, budget, delivery date, and taste.
- **Open a gift guide** (`get_guide`) — Fetch a published guide or bundle page, with a short summary and already-published product links.
- **Search ideas** (`search_ideas`) — Search published Fine Goods ideas and how-to articles on choosing and personalizing gifts.
- **Search brands** (`search_brands`) — Search approved Fine Goods brand partners and officially licensed brand pages.
- **List gift sets** (`list_gift_sets`) — List published Enigma Collection matching gift sets.
- **Browse Fine Goods Town** (`browse_town`) — Look up Fine Goods Town and its shops by shop slug or topic.
- **List helper bots** (`list_bots`) — List the site's live public helper bots, with each one's short help text and share link.
- **Order-by dates** (`order_by_dates`) — Holiday and occasion order-by dates, so a gift can be ordered in time to arrive.
- **Check shipping deadline** (`check_shipping_deadline`) — Check a target delivery date against the published send-by calendar and merchant shipping rules.
- **Search the site** (`search_site`) — Site-wide search across Fine Goods pages, gift guides, blog posts, ideas, 3D Town shops, public helper bots, Zazzle and Amazon products, and approved partner stores. Also returns live Zazzle search results and a tagged Amazon search link.

## Data Sources & Attribution

Fine Goods Gift Catalog serves curated gift metadata from the following sources:

- **Enigma Collection:** Products from Enigma's own Zazzle store, obtained through Zazzle's official public store RSS feed.
- **Other Zazzle products:** Selected products from other Zazzle creators and licensed brand stores, obtained through Zazzle's public RSS feeds (`https://feed.zazzle.com/rss?` and store-specific feeds).
- **Amazon and brand partners:** Manually curated affiliate links from the official Amazon Associates program and Refersion brand-partner programs.

The catalog uses these feeds and curated links without unauthorized scraping. The MCP server returns already-published Fine Goods catalog data. Third-party product names, images, and designs remain the property of their respective owners. Fine Goods may earn a commission from affiliate links; as an Amazon Associate, Fine Goods earns from qualifying purchases.

## Limits

- Read-only. It does not place orders or check out.
- It does not invent or rewrite links. Some published product URLs already include the site's affiliate tags; those are returned as they appear on the site.
- Prices are not in the product feed. Never guess a price; open the product URL.

## Try it

A client can call `list_bots` with no arguments, `search_gifts` with a query such as "gift for grandma" and an optional recipient or occasion filter, or `search_site` with a query such as "woombie".

## Glama

[![Fine Goods Gift Catalog MCP server](https://glama.ai/mcp/servers/enigma-1111/gift-catalog/badges/score.svg)](https://glama.ai/mcp/servers/enigma-1111/gift-catalog)

The [Glama listing](https://glama.ai/mcp/servers/enigma-1111/gift-catalog) lets you browse this server's tools, check its quality score, and test it online with [MCP Inspector](https://glama.ai/mcp/inspector).

## License

MIT
