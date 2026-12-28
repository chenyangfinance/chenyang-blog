import { cache } from 'react';

const API = 'https://api.notion.com/v1';
const REVALIDATE_SECONDS = 60;
const MAX_ATTEMPTS = 4;
const MAX_PARENT_DEPTH = 10;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const normalizeId = (id) => String(id).replace(/-/g, '').toLowerCase();

export const isNotionId = (id) => /^[0-9a-f]{32}$/.test(normalizeId(id));

export class NotionError extends Error {
  constructor(status, path) {
    super(`Notion request failed (${status}): ${path}`);
    this.status = status;
  }
}

// Throws on failure instead of returning an empty result. During background
// revalidation Next.js then keeps serving the last good copy of the page.
export async function notionFetch(path, { method = 'GET', body, fresh = false } = {}) {
  const token = process.env.NOTION_AUTH_TOKEN;
  if (!token) throw new Error('NOTION_AUTH_TOKEN is not set');

  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: body ? JSON.stringify(body) : undefined,
      ...(fresh ? { cache: 'no-store' } : { next: { revalidate: REVALIDATE_SECONDS } })
    });

    if (res.ok) return res.json();

    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt === MAX_ATTEMPTS) throw new NotionError(res.status, path);

    const retryAfter = Number(res.headers.get('retry-after'));
    await wait(retryAfter > 0 ? Math.min(retryAfter, 5) * 1000 : 300 * 2 ** attempt);
  }
}

// Every published row (pages and posts) of the website database, newest first.
export const getPublishedEntries = cache(async () => {
  const databaseId = process.env.NOTION_PAGE_ID;
  if (!databaseId) throw new Error('NOTION_PAGE_ID is not set');

  const entries = [];
  let cursor;

  do {
    const data = await notionFetch(`/databases/${databaseId}/query`, {
      method: 'POST',
      body: {
        filter: { property: 'status', select: { equals: 'Published' } },
        sorts: [{ property: 'date', direction: 'descending' }],
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {})
      }
    });
    entries.push(...data.results);
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);

  return entries.map((page) => ({
    id: page.id,
    type: page.properties.type?.select?.name,
    // Lower-cased because URLs are matched without regard to case (Notion has "AIliterature").
    slug: (page.properties.slug?.rich_text || []).map((t) => t.plain_text).join('').trim().toLowerCase(),
    title: (page.properties.title?.title || []).map((t) => t.plain_text).join('') || 'Untitled',
    date: page.properties.date?.date?.start || null,
    lastEdited: page.last_edited_time
  }));
});

export async function getPages() {
  return (await getPublishedEntries()).filter((entry) => entry.type === 'Page' && entry.slug);
}

export async function getPosts() {
  return (await getPublishedEntries()).filter((entry) => entry.type === 'Post');
}

export async function getPageBySlug(slug) {
  return (await getPages()).find((page) => page.slug === slug.toLowerCase()) || null;
}

export async function getPostById(id) {
  return (await getPosts()).find((post) => normalizeId(post.id) === normalizeId(id)) || null;
}

export async function getBlocks(blockId) {
  const blocks = [];
  let cursor;

  do {
    const query = new URLSearchParams({ page_size: '100', ...(cursor ? { start_cursor: cursor } : {}) });
    const data = await notionFetch(`/blocks/${blockId}/children?${query}`);
    blocks.push(...data.results);
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);

  return blocks;
}

// Walks up from a block to the page that contains it, and checks that page is published.
export async function isInPublishedEntry(block) {
  let parent = block.parent;

  for (let depth = 0; parent && depth < MAX_PARENT_DEPTH; depth++) {
    if (parent.type === 'page_id') {
      const pageId = normalizeId(parent.page_id);
      return (await getPublishedEntries()).some((entry) => normalizeId(entry.id) === pageId);
    }
    if (parent.type !== 'block_id') return false;
    parent = (await notionFetch(`/blocks/${parent.block_id}`)).parent;
  }

  return false;
}
