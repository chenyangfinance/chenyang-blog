import Image from 'next/image';
import { getBlocks } from '../lib/notion';

export default async function NotionRenderer({ blockId, blocks: prefetchedBlocks, compact = false, imageAlt = '' }) {
  const contentFontFamily = '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

  const blocks = prefetchedBlocks ?? await getBlocks(blockId);

  const renderText = (textArr) => {
    if (!textArr) return null;
    return textArr.map((text, i) => {
      const { annotations, plain_text, href } = text;
      let element = <span key={i} style={{
        fontWeight: annotations.bold ? 600 : 400,
        fontStyle: annotations.italic ? 'italic' : 'normal',
        color: annotations.color && annotations.color !== 'default' ? annotations.color : 'inherit',
      }}>{plain_text}</span>;
      return href ? <a key={i} href={href} target="_blank" rel="noopener noreferrer" style={{ color: '#0066cc', textDecoration: 'none' }}>{element}</a> : element;
    });
  };

  const isListItem = (type) => type === 'bulleted_list_item' || type === 'numbered_list_item';

  const renderChildren = (block) => block.has_children ? (
    <div style={{ marginTop: '0.45em' }}>
      <NotionRenderer blockId={block.id} imageAlt={imageAlt} compact />
    </div>
  ) : null;

  const renderListItem = (block) => {
    const value = block[block.type];

    return (
      <li key={block.id} style={{ marginBottom: compact ? '0.25em' : '0.8em', paddingLeft: '0.2em' }}>
        {renderText(value.rich_text)}
        {renderChildren(block)}
      </li>
    );
  };

  const renderBlock = (block) => {
    const { type, id } = block;
    const value = block[type];

    switch (type) {
      case 'paragraph':
        // 🚨 新增逻辑：如果是空行，就用 <br /> 撑起高度，保留你的排版间距
        if (!value.rich_text || value.rich_text.length === 0) {
          return <p key={id} style={{ marginBottom: compact ? '0.35em' : '1.2em' }}><br /></p>;
        }
        return <p key={id} style={{ marginBottom: compact ? '0.35em' : '1.2em' }}>{renderText(value.rich_text)}</p>;
      case 'heading_1':
        return <h1 key={id} style={{ fontSize: '34px', lineHeight: 1.2, marginTop: '1.75em', marginBottom: '0.9em', fontWeight: 650, letterSpacing: '-0.01em', color: '#000' }}>{renderText(value.rich_text)}</h1>;
      case 'heading_2':
        return <h2 key={id} style={{ fontSize: '28px', lineHeight: 1.25, marginTop: '1.75em', marginBottom: '0.8em', fontWeight: 450, letterSpacing: '0', color: '#1f2937' }}>{renderText(value.rich_text)}</h2>;
      case 'heading_3':
        return <h3 key={id} style={{ fontSize: '20px', lineHeight: 1.35, marginTop: '1.45em', marginBottom: '0.6em', fontWeight: 600, letterSpacing: '0', color: '#1f2937' }}>{renderText(value.rich_text)}</h3>;
      case 'quote':
        return (
          <blockquote key={id} style={{ margin: compact ? '0 0 0.35em 0' : '0 0 1.2em 0', paddingLeft: '1em', borderLeft: '3px solid #ddd', color: 'inherit' }}>
            {renderText(value.rich_text)}
            {renderChildren(block)}
          </blockquote>
        );
      case 'callout':
        return (
          <div key={id} style={{ marginBottom: compact ? '0.35em' : '1.2em' }}>
            {renderText(value.rich_text)}
            {renderChildren(block)}
          </div>
        );
      case 'to_do':
        return (
          <div key={id} style={{ display: 'flex', gap: '0.6em', alignItems: 'baseline', marginBottom: compact ? '0.35em' : '0.8em' }}>
            <span>{value.checked ? '☑' : '☐'}</span>
            <span>{renderText(value.rich_text)}</span>
          </div>
        );
      case 'divider':
        return <hr key={id} style={{ border: 0, borderTop: '1px solid #eee', margin: compact ? '0.8em 0' : '2em 0' }} />;
      case 'bulleted_list_item':
      case 'numbered_list_item':
        return renderListItem(block);
      case 'image':
        const src = value.type === 'external' ? value.external.url : value.file?.url;
        return src ? (
          <div key={id} style={{ margin: '1.5em 0', textAlign: 'center' }}>
            {/* width/height only pick the resized file; the CSS below sets the displayed size */}
            <Image
              src={`/api/notion-image/${id}`}
              width={384}
              height={384}
              style={{
                width: 'auto',
                height: 'auto',
                maxWidth: 'max(25%, 160px)',
                maxHeight: '400px',
                objectFit: 'contain',
                borderRadius: '8px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
              }}
              alt={value.caption?.map((t) => t.plain_text).join('') || imageAlt}
            />
          </div>
        ) : null;
      case 'column_list':
        return <div key={id} style={{ display: 'flex', gap: '30px', flexWrap: 'wrap', margin: '2em 0' }}><NotionRenderer blockId={id} imageAlt={imageAlt} /></div>;
      case 'column':
        return <div key={id} style={{ flex: 1, minWidth: '300px' }}><NotionRenderer blockId={id} imageAlt={imageAlt} /></div>;
      default:
        return value?.rich_text?.length ? (
          <p key={id} style={{ marginBottom: compact ? '0.35em' : '1.2em' }}>
            {renderText(value.rich_text)}
            {renderChildren(block)}
          </p>
        ) : block.has_children ? <div key={id}>{renderChildren(block)}</div> : null;
    }
  };

  const renderBlocks = () => {
    const elements = [];

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];

      if (!isListItem(block.type)) {
        elements.push(renderBlock(block));
        continue;
      }

      const listType = block.type;
      const listItems = [];

      while (i < blocks.length && blocks[i].type === listType) {
        listItems.push(blocks[i]);
        i++;
      }

      i--;

      const ListTag = listType === 'numbered_list_item' ? 'ol' : 'ul';

      elements.push(
        <ListTag key={`list-${listItems[0].id}`} style={{ margin: compact ? '0 0 0.35em 0' : '0 0 1.2em 0', paddingLeft: '1.6em' }}>
          {listItems.map(renderListItem)}
        </ListTag>
      );
    }

    return elements;
  };

  return (
    <div style={{ fontFamily: contentFontFamily, fontSize: '18px', fontWeight: 400, lineHeight: compact ? '1.5' : '1.85', color: '#4b5563', letterSpacing: '0' }}>
      {renderBlocks()}
    </div>
  );
}
