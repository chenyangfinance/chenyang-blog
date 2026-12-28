'use client';

import { useState } from 'react';
import styles from './PaperLibrary.module.css';

const emptyFilters = { search: '', field: '', venue: '', year: '', status: '' };
const types = { published: 'Published', 'working-paper': 'Working paper' };
const searchKey = (text) => text.normalize('NFKC').toLowerCase();

function formatAuthors(authors) {
  if (authors.length > 8) return authors[0] + ' et al.';
  if (authors.length < 3) return authors.join(' and ');
  return authors.slice(0, -1).join(', ') + ', and ' + authors.at(-1);
}

export default function PaperLibrary({ papers, fields, updated }) {
  const [filters, setFilters] = useState(emptyFilters);
  const journalNames = new Map(papers.map((paper) => [paper.venue, paper.venueShort]));
  const journals = [...journalNames].sort(([a], [b]) => a.localeCompare(b, 'en'));
  const years = [...new Set(papers.map(({ year }) => year))].filter(Boolean).sort((a, b) => b - a);
  const terms = searchKey(filters.search).trim().split(/\s+/).filter(Boolean);
  const results = papers.filter((paper) => {
    const haystack = searchKey([paper.title, ...paper.authors, paper.venue, paper.venueShort, paper.note].join(' '));
    return terms.every((term) => haystack.includes(term))
      && (!filters.field || paper.field === filters.field)
      && (!filters.venue || paper.venue === filters.venue)
      && (!filters.year || String(paper.year) === filters.year)
      && (!filters.status || paper.status === filters.status);
  });

  function bind(key) {
    return { value: filters[key], onChange: (event) => {
      const { value } = event.target;
      setFilters((current) => ({ ...current, [key]: value }));
    } };
  }

  return (
    <section className={styles.library} aria-label="Paper library">
      <label className={styles.search}>
        Search papers
        <input type="search" {...bind('search')} />
      </label>
      <div className={styles.filters}>
        {[
          ['field', 'Field', fields.map((field) => [field, field])],
          ['venue', 'Journal', journals],
          ['year', 'Year', years.map((year) => [year, year])],
          ['status', 'Type', Object.entries(types)],
        ].map(([key, label, options]) => (
          <label key={key}>
            {label}
            <select {...bind(key)}>
              <option value="">All</option>
              {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className={styles.summary}>
        <span aria-live="polite">{results.length} {results.length === 1 ? 'paper' : 'papers'}</span>
        <button type="button" onClick={() => setFilters(emptyFilters)}>Clear filters</button>
      </div>
      <p className={styles.updated}>Paper list updated {updated}</p>
      {!results.length && <p>No papers match your filters.</p>}
      {fields.map((field) => {
        const group = results.filter((paper) => paper.field === field);
        if (!group.length) return null;
        return (
          <div key={field}>
            <h2>{field}</h2>
            <ul>
              {group.map((paper) => (
                <li key={paper.id}>
                  <a href={paper.url} target="_blank" rel="noopener noreferrer">{paper.title}</a>
                  <div>
                    {formatAuthors(paper.authors)}{paper.year && ', ' + paper.year}
                    {' · '}<span title={paper.venue}>{paper.venueShort}</span>
                    {paper.status === 'working-paper' && ' · Working paper'}
                  </div>
                  {paper.note && <div>{paper.note}</div>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
