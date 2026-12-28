import { notFound } from 'next/navigation';
import NotionRenderer from '../../components/NotionRenderer';
import PaperLibrary from '../../components/PaperLibrary';
import { fields, paperList, splitReadingBlocks } from '../../lib/papers';
import { getBlocks, getPageBySlug, getPages } from '../../lib/notion';
import { descriptionFor, pageMetadata } from '../../lib/site';

export const revalidate = 60;

const HOME_SLUG = 'index';

export async function generateStaticParams() {
  return (await getPages()).filter((page) => page.slug !== HOME_SLUG).map((page) => ({ slug: page.slug }));
}

async function loadPage(params) {
  const { slug } = await params;
  const page = slug.toLowerCase() === HOME_SLUG ? null : await getPageBySlug(slug);
  if (!page) notFound();
  return page;
}

export async function generateMetadata({ params }) {
  const page = await loadPage(params);
  return pageMetadata({ title: page.title, description: descriptionFor(page.slug), path: `/${page.slug}` });
}

export default async function DynamicPage({ params }) {
  const page = await loadPage(params);
  const isChinese = page.slug === 'cnabout';
  const reading = page.slug === 'ailiterature'
    ? splitReadingBlocks(await getBlocks(page.id))
    : null;

  return (
    <div lang={isChinese ? 'zh-CN' : undefined} style={{ maxWidth: '760px', margin: '0 auto' }}>
      <h1 style={{ fontSize: 'clamp(40px, 6vw, 52px)', fontWeight: 700, lineHeight: 1.08, marginBottom: '56px', letterSpacing: '-0.01em', color: '#000' }}>
        {page.title}
      </h1>
      {reading ? (
        <>
          <NotionRenderer blocks={reading.intro} />
          <PaperLibrary papers={paperList.papers} fields={fields} updated={paperList.updated} />
          <NotionRenderer blocks={reading.sections} />
        </>
      ) : <NotionRenderer blockId={page.id} imageAlt={isChinese ? '杨晨的照片' : ''} />}
    </div>
  );
}
