const { Readability } = require('@mozilla/readability');
const { parseHTML } = require('linkedom');

const UA = 'Throughline/1.0 (desktop news reader)';
const KIND = { P: 'p', H1: 'h', H2: 'h', H3: 'h', H4: 'h', H5: 'h', H6: 'h', LI: 'li', BLOCKQUOTE: 'q', PRE: 'code' };

/** Pages that say they are for subscribers are left on their own site. */
function isPaid(html) {
  return /"isAccessibleForFree"\s*:\s*"?false/i.test(html);
}

/** The readable part of a page as plain text blocks. No markup from the page is kept. */
function extract(html) {
  if (isPaid(html)) return null;
  const { document } = parseHTML(html);
  const found = new Readability(document, { charThreshold: 400 }).parse();
  if (!found?.content) return null;
  const { document: clean } = parseHTML(`<html><body>${found.content}</body></html>`);
  const blocks = [];
  const walk = (node) => {
    for (const el of node.children) {
      const t = KIND[el.tagName];
      if (!t) { if (!['FIGURE', 'TABLE', 'BUTTON', 'FORM'].includes(el.tagName)) walk(el); continue; }
      const text = t === 'code' ? el.textContent.replace(/\s+$/, '') : el.textContent.replace(/\s+/g, ' ').trim();
      if (text && text !== blocks.at(-1)?.text) blocks.push({ t, text });
    }
  };
  walk(clean.body);
  while (blocks.at(-1)?.t === 'h') blocks.pop();
  return blocks.reduce((n, b) => n + b.text.length, 0) >= 600 ? blocks : null;
}

async function readArticle(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok || !/html/i.test(res.headers.get('content-type') || '')) return null;
  if (+res.headers.get('content-length') > 6e6) return null;
  const html = await res.text();
  return html.length > 6e6 ? null : extract(html);
}

module.exports = { extract, readArticle };
