import { getPages, getPosts } from '../lib/notion';
import { SITE_URL } from '../lib/site';

export const revalidate = 3600;

export default async function sitemap() {
  const pages = (await getPages()).map((page) => ({
    url: page.slug === 'index' ? SITE_URL : `${SITE_URL}/${encodeURIComponent(page.slug)}`,
    lastModified: page.lastEdited
  }));
  const posts = (await getPosts()).map((post) => ({
    url: `${SITE_URL}/post/${post.id}`,
    lastModified: post.lastEdited
  }));

  return [...pages, ...posts];
}
