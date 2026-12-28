import Link from 'next/link';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div style={{ textAlign: 'center', marginTop: '100px' }}>
      <h1 style={{ fontSize: '28px' }}>Page not found</h1>
      <Link href="/" style={{ color: '#0066cc', marginTop: '20px', display: 'inline-block' }}>Back to the homepage</Link>
    </div>
  );
}
