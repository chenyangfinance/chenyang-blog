import { isInPublishedEntry, isNotionId, notionFetch } from '../../../../lib/notion';

const notFound = () => new Response('Image not found', { status: 404 });

export async function GET(_request, { params }) {
  const { id } = await params;
  if (!isNotionId(id)) return notFound();

  let image;

  try {
    // Notion file URLs expire, so the block itself must always be read fresh.
    const block = await notionFetch(`/blocks/${id}`, { fresh: true });
    if (block.type !== 'image' || !(await isInPublishedEntry(block))) return notFound();
    image = block.image;
  } catch (error) {
    if (error.status === 400 || error.status === 404) return notFound();
    return new Response('Could not load Notion image block', { status: 502 });
  }

  const imageUrl = image.type === 'external' ? image.external.url : image.file?.url;
  if (!imageUrl) return notFound();

  const imageRes = await fetch(imageUrl, { cache: 'no-store' });
  if (!imageRes.ok) return new Response('Could not load image', { status: 502 });

  return new Response(imageRes.body, {
    headers: {
      'Content-Type': imageRes.headers.get('content-type') || 'image/jpeg',
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800'
    }
  });
}
