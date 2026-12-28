export const SITE_URL = 'https://www.chenyangfinance.com';
export const SITE_NAME = 'Chen Yang';
export const SITE_TITLE = 'Chen Yang | Assistant Professor of Finance, UCD Smurfit';
export const SITE_DESCRIPTION =
  'Chen Yang (杨晨) is an Assistant Professor at UCD Michael Smurfit Graduate Business School. Research, publications and teaching in finance.';

const PAGE_DESCRIPTIONS = {
  research: 'Publications, working papers, funding and seminar presentations by Chen Yang, UCD Smurfit.',
  teaching: 'Courses taught by Chen Yang at UCD, Glasgow, Durham and East China Normal University.',
  ailiterature: 'A reading list on artificial intelligence in finance, accounting, economics, management and business education.',
  cnabout: '杨晨，都柏林大学学院（UCD）银行与金融系助理教授。'
};

export const descriptionFor = (slug) => PAGE_DESCRIPTIONS[slug] || SITE_DESCRIPTION;

export const pageMetadata = ({ title, description, path }) => ({
  title,
  description,
  alternates: { canonical: path },
  openGraph: { title, description, url: path, siteName: SITE_NAME, type: 'website' }
});
