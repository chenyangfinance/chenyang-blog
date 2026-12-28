import Link from 'next/link';
import { notFound } from 'next/navigation';
import NotionRenderer from '../../../components/NotionRenderer';
import { getPostById } from '../../../lib/notion';
import { SITE_DESCRIPTION, pageMetadata } from '../../../lib/site';

export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

// Only published posts are served: the Notion token can read drafts too.
async function loadPost(params) {
  const { id } = await params;
  const post = await getPostById(id);
  if (!post) notFound();
  return post;
}

export async function generateMetadata({ params }) {
  const post = await loadPost(params);
  return pageMetadata({ title: post.title, description: SITE_DESCRIPTION, path: `/post/${post.id}` });
}

export default async function PostPage({ params }) {
  const post = await loadPost(params);

  return (
    <div>
      <nav style={{ marginBottom: '40px' }}>
        <Link href="/blog" style={{ color: '#999', textDecoration: 'none', fontSize: '14px' }}>← Back to Blog</Link>
      </nav>

      <h1 style={{ fontSize: '2.5em', fontWeight: '800', marginBottom: '10px', letterSpacing: '-0.03em' }}>
        {post.title}
      </h1>

      <div style={{ color: '#999', fontSize: '14px', marginBottom: '40px', paddingBottom: '20px', borderBottom: '1px solid #eee' }}>
        {post.date || 'No Date'}
      </div>

      <NotionRenderer blockId={post.id} />
    </div>
  );
}
