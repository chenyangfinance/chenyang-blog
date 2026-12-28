import data from '../data/papers.json';

export const fields = ['Finance', 'Accounting', 'Economics', 'Management & Marketing'];

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const isYear = (value) => value === null || (Number.isInteger(value) && value >= 1000 && value <= 9999);

function isHttpUrl(value) {
  if (!hasText(value) || !/^https?:\/\/[^/]/i.test(value) || /[\s\\\x00-\x1f\x7f]/.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}

function validate(list) {
  if (!Array.isArray(list?.papers)) throw new Error('data/papers.json: expected a papers array');
  const date = new Date(list.updated);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(list.updated) || Number.isNaN(date.getTime())
      || date.toISOString().slice(0, 10) !== list.updated) {
    throw new Error('data/papers.json: updated must be a valid YYYY-MM-DD date');
  }

  const ids = new Set();
  for (const [index, paper] of list.papers.entries()) {
    const fail = (message) => { throw new Error('data/papers.json: papers[' + index + '] ' + message); };
    if (!paper || !hasText(paper.id)) fail('requires a nonempty id');
    if (ids.has(paper.id)) fail('has duplicate id ' + paper.id);
    ids.add(paper.id);
    for (const key of ['title', 'venue', 'venueShort']) {
      if (!hasText(paper[key])) fail('requires a nonempty ' + key);
    }
    if (!Array.isArray(paper.authors) || !paper.authors.length || !paper.authors.every(hasText)) {
      fail('requires a nonempty authors array of surnames');
    }
    if (!isYear(paper.year)) fail('requires a four-digit year or explicit null');
    if (!fields.includes(paper.field)) fail('has unknown field ' + JSON.stringify(paper.field));
    if (!isHttpUrl(paper.url)) fail('requires an absolute http/https url');
    if (!['published', 'working-paper'].includes(paper.status)) fail('has invalid status');
    for (const key of ['doi', 'note']) {
      if (paper[key] !== null && !hasText(paper[key])) fail('requires ' + key + ' to be text or null');
    }
  }
  return {
    updated: new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date),
    papers: [...list.papers].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title, 'en')),
  };
}

export const paperList = validate(data);

export function splitReadingBlocks(blocks) {
  const intro = [];
  const sections = [];
  let inSections = false;
  let skip = false;
  for (const block of blocks) {
    if (block.type === 'heading_2') {
      inSections = true;
      const title = block.heading_2.rich_text.map((text) => text.plain_text).join('').trim();
      skip = fields.includes(title);
    }
    if (!skip) (inSections ? sections : intro).push(block);
  }
  return { intro, sections };
}
