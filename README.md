# chenyangfinance.com

Next.js site on Vercel. Most page content comes from the Notion database "博客".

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

## Monthly AI Reading update

1. File public papers in the Finance, Accounting, Economics, or Management & Marketing subcollection of `AI Reading（公开）`. To add a public comment, put `Web note:` followed by the comment on a single line in Extra.
2. Run `python scripts/update_papers.py` with Python 3.11 or later and review the preview. Add `--check-published` to look for possible journal versions in Crossref.
3. Run `python scripts/update_papers.py --write`, then open a PR for `data/papers.json`. Review the diff and Vercel preview before merging. Use `--prune` to remove website-only papers.
