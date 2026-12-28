# chenyangfinance.com

Next.js site on Vercel. All page content comes from the Notion database "博客".

## Editing content

Edit the page in Notion; the site picks it up within about a minute.
A row appears on the site only when `status` is `Published`:

- `type = Page` is served at `/<slug>` (`index` is the homepage)
- `type = Post` is listed at `/blog`

The navigation menu is in `app/layout.js`. Search descriptions are in `lib/site.js`.

## Environment variables

| Name | Value |
|---|---|
| `NOTION_AUTH_TOKEN` | Notion integration token (share only the website database with it) |
| `NOTION_PAGE_ID` | ID of the Notion database |

## Development

```
npm ci
npm run dev
```

Dependabot opens one grouped update a month. Check the Vercel preview, then merge.
