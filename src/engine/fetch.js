const { XMLParser } = require('fast-xml-parser');
const crypto = require('node:crypto');
const { classify } = require('./analyse');

const UA = 'Throughline/1.0 (desktop news reader)';
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#', processEntities: false, htmlEntities: false, trimValues: true });

const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (x) => (x == null ? '' : typeof x === 'object' ? text(Array.isArray(x) ? x[0] : x['#']) : String(x));
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', eacute: 'é', pound: '£', euro: '€', copy: '©', reg: '®', trade: '™', bull: '•', middot: '·' };

function decode(s) {
  return s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}

/** Feed HTML to plain text. Decoded twice because feeds often escape their own markup. */
function plain(html) {
  const strip = (s) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<(script|style|figure)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|li|div|h\d)>/gi, '\u0001').replace(/<\/?[a-z!][^>]*>/gi, ' ');
  // A paragraph or list item that ends without punctuation still ends a sentence.
  return decode(strip(decode(strip(html)))).replace(/[\s\u0001]+$/, '').replace(/([^\s\u0001])[\s\u0001]*\u0001[\s\u0001]*/g, (_m, c) => (/[.!?:;,…”"’)]/.test(c) ? `${c} ` : `${c}. `)).replace(/\u0001/g, ' ').replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim();
}

function shorten(s, max = 420) {
  s = s.replace(/\s*(The post .+ appeared first on .+|Continue reading\.*|Read more\.*|Read full article|\[(…|&#8230;|\.\.\.)\])\s*$/i, '').trim();
  if (/^(comments|article url:)/i.test(s)) return '';
  if (s.length <= max) return /[\p{L}\p{N},;:-]$/u.test(s) && s.length > 120 ? s.replace(/[,;:-]$/, '') + '…' : s;
  const cut = s.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > max * 0.45 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…';
}

const webUrl = (u) => {
  try {
    const p = new URL(decode(String(u).trim()));
    return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : null;
  } catch { return null; }
};

async function get(url, ms = 15000) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

function imageOf(e, html) {
  const media = [...arr(e['media:content']), ...arr(e['media:thumbnail']), ...arr(e['media:group']?.['media:content']), ...arr(e.enclosure)]
    .filter((m) => m && m['@url'] && !/^(audio|video)/.test(m['@type'] || ''))
    .sort((a, b) => (+b['@width'] || 0) - (+a['@width'] || 0));
  let u = media[0]?.['@url'] || decode(html).match(/<img[^>]+src=["']([^"']+)/i)?.[1];
  u = u && webUrl(u);
  // The BBC feed links tiny thumbnails; the same picture is served larger.
  u = u && u.replace(/(ichef\.bbci\.co\.uk\/ace\/(?:standard|ws))\/\d+\//, '$1/1024/');
  return u && u.startsWith('https:') && !/(pixel|tracker|feedburner|\/1x1)/i.test(u) ? u : null;
}

function parseFeed(xml) {
  const doc = parser.parse(xml);
  const entries = arr(doc.rss?.channel?.item ?? doc.feed?.entry ?? doc['rdf:RDF']?.item);
  if (!entries.length && !doc.rss && !doc.feed && !doc['rdf:RDF']) throw new Error('Not an RSS or Atom feed');
  return entries.map((e) => {
    const html = text(e.description) || text(e.summary) || text(e['content:encoded']) || text(e.content);
    const full = text(e['content:encoded']) || text(e.content) || html;
    const links = arr(e.link);
    const alt = links.find((l) => typeof l === 'object' && (!l['@rel'] || l['@rel'] === 'alternate')) || links[0];
    return {
      title: plain(text(e.title)),
      url: typeof alt === 'object' && alt ? alt['@href'] || text(alt) : text(alt) || text(e.guid),
      summary: shorten(plain(html)),
      time: Date.parse(text(e.pubDate) || text(e.published) || text(e['dc:date']) || text(e.updated)),
      image: imageOf(e, full),
    };
  });
}

const readers = {
  rss: async (s) => parseFeed(await (await get(s.url)).text()),
  hn: async (s) => (await (await get(s.url)).json()).hits.map((h) => ({
    title: h.title, url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`, summary: h.story_text ? shorten(plain(h.story_text)) : '',
    time: h.created_at_i * 1000, points: h.points, comments: h.num_comments, hnId: h.objectID, discussion: true,
  })),
  lobsters: async (s) => (await (await get(s.url)).json()).map((h) => ({
    title: h.title, url: h.url || h.comments_url, summary: shorten(h.description_plain || ''),
    time: Date.parse(h.created_at), points: h.score, comments: h.comment_count, discussion: true,
  })),
  devto: async (s) => (await (await get(s.url)).json()).map((a) => ({
    title: a.title, url: a.url, summary: shorten(a.description || ''), time: Date.parse(a.published_at),
    points: a.public_reactions_count, comments: a.comments_count, image: a.cover_image,
  })),
};

async function readSource(source, now = Date.now()) {
  const rows = await readers[source.kind](source);
  return rows.flatMap((r) => {
    const url = r.url && webUrl(r.url);
    if (!url || !r.title || !Number.isFinite(r.time)) return [];
    const item = { ...r, url, time: Math.min(r.time, now), source: source.id, id: crypto.createHash('sha1').update(source.id + url).digest('hex').slice(0, 12) };
    return [{ ...item, ...classify(item, source) }];
  });
}

async function readAll(sources) {
  const status = {};
  const got = await Promise.all(sources.map(async (s) => {
    try {
      const items = await readSource(s);
      status[s.id] = { ok: true, count: items.length };
      return items;
    } catch (err) {
      status[s.id] = { ok: false, error: err.name === 'TimeoutError' ? 'Timed out' : err.cause?.code || err.message };
      return [];
    }
  }));
  return { items: got.flat(), status };
}

module.exports = { readAll, readSource, parseFeed, plain, shorten, webUrl };
