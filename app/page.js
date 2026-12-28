import { notFound } from 'next/navigation';
import NotionRenderer from '../components/NotionRenderer';
import { getPageBySlug } from '../lib/notion';
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL, pageMetadata } from '../lib/site';

export const revalidate = 60;

export const metadata = pageMetadata({ title: { absolute: SITE_TITLE }, description: SITE_DESCRIPTION, path: '/' });

const personJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  name: 'Chen Yang',
  alternateName: '杨晨',
  url: SITE_URL,
  jobTitle: 'Assistant Professor',
  worksFor: { '@type': 'CollegeOrUniversity', name: 'UCD Michael Smurfit Graduate Business School' },
  sameAs: [
    'https://papers.ssrn.com/sol3/cf_dev/AbsByAuth.cfm?per_id=3367092',
    'https://www.linkedin.com/in/chen-yang-61a22815b/'
  ]
};

export default async function HomePage() {
  const page = await getPageBySlug('index');
  if (!page) notFound();

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(personJsonLd) }} />
      <h1 style={{ fontSize: 'clamp(40px, 6vw, 52px)', fontWeight: 700, lineHeight: 1.08, marginBottom: '40px', letterSpacing: '-0.01em', color: '#000' }}>
        {page.title}
      </h1>
      <NotionRenderer blockId={page.id} imageAlt="Portrait of Chen Yang" />
    </div>
  );
}
