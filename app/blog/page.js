import Link from 'next/link';
import { getPosts } from '../../lib/notion';
import { pageMetadata } from '../../lib/site';

export const revalidate = 60;

export const metadata = pageMetadata({ title: 'Blog', description: 'Blog posts by Chen Yang.', path: '/blog' });

export default async function BlogListPage() {
  const posts = await getPosts();

  return (
    <div>
      <h1 style={{ fontSize: '2.5em', fontWeight: '800', marginBottom: '40px', letterSpacing: '-0.03em' }}>Blog</h1>
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {posts.map((post) => (
          <li key={post.id} style={{ marginBottom: '20px', display: 'flex', flexDirection: 'column' }}>
            <Link href={`/post/${post.id}`} style={{ fontSize: '18px', color: '#0066cc', textDecoration: 'none', fontWeight: '500' }}>
              {post.title}
            </Link>
            <span style={{ color: '#999', fontSize: '14px', marginTop: '5px' }}>
              {post.date || 'No Date'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
