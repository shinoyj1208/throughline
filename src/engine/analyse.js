// Pure functions: which line a story belongs to, which reports are the same story, what is rising.
const RULES = {
  ai: /\b(a\.?i\.?|artificial intelligence|llms?|gpt[-\w.]*|chatgpt|openai|anthropic|claude|gemini|copilot|mistral|deepseek|llama|machine learning|neural|agentic|ai agents?|chatbots?|diffusion model|transformers?|inference|hugging ?face|rag|mcp|prompt(s|ing)?)\b/gi,
  code: /\b(javascript|typescript|python|rust|golang|java|kotlin|swift|c\+\+|c#|ruby|php|zig|haskell|elixir|lisp|webassembly|wasm|compilers?|react|vue|svelte|angular|next\.js|node\.?js|deno|bun|npm|framework|programming|programmers?|developers?|coding|codebase|refactor\w*|debug\w*|git|github|ide|vs ?code|vim|emacs|css|html|api|sdk|library|open[- ]source|type system|algorithm|regex)\b/gi,
  cloud: /\b(cloud|aws|azure|gcp|google cloud|kubernetes|k8s|docker|containers?|serverless|terraform|devops|sre|observability|opentelemetry|microservices?|postgres\w*|mysql|sqlite|redis|kafka|databases?|data ?cent(?:er|re)s?|cloudflare|outage|platform engineering|ci\/cd|latency)\b/gi,
  security: /\b(security|vulnerabilit\w+|cve-\d+-\d+|exploit\w*|malware|ransomware|phishing|breach\w*|hack(?:ed|ers?|ing)|zero[- ]day|backdoor|botnet|infostealer|encryption|passkeys?|passwords?|spyware|cyber\w*|supply[- ]chain attack|data leak|patch(?:es|ed)?)\b/gi,
  systems: /\b(linux|kernel|windows 1\d|macos|android|ios|ubuntu|debian|fedora|bsd|firmware|driver|cpus?|gpus?|risc-v|arm64|nvidia|amd|intel|tsmc|semiconductors?|chips?|chipmakers?|ram|ssd|raspberry pi|wayland|laptops?|smartphones?|processors?|hardware|quantum comput\w+)\b/gi,
  industry: /\b(startups?|funding|series [a-e]|acqui\w+|layoffs?|ipo|antitrust|apple|google|microsoft|meta|amazon|tesla|spacex|tiktok|valuation|venture|ceo|big tech)\b/gi,
  business: /\b(econom\w+|inflation|interest rates?|stocks?|shares|markets?|tariffs?|banks?|gdp|unemployment|oil prices?|trade deal|retail\w*)\b/gi,
  world: /\b(president|prime minister|election|parliament|war|ceasefire|troops|sanctions|minister|diplomat\w*|united nations|protest\w*|congress|senate|supreme court)\b/gi,
  science: /\b(scientists?|researchers|nasa|space|telescope|planet|climate|physics|biology|species|fossil|vaccine|disease|astronom\w+|genom\w+|dinosaur\w*)\b/gi,
};
// Link sites point at other people's reporting, so they never count as an extra outlet.
const LINK_SITES = new Set(['hn', 'lobsters']);
const publisher = (source) => source.replace(/^(bbc|guardian)-.*/, '$1');
const TECH = new Set(['ai', 'code', 'cloud', 'security', 'systems', 'industry']);

const STOP = new Set(('the a an and or but of to in on for with at by from as is are was were be been being it its this that these those he she they we you i his her their our your my ' +
  'not no new says say said after before over under how why what when where who which will would can could should may might has have had do does did up down out off into about more most than then now just ' +
  'all any some one two three first last year years day days week weeks month time people via use using used get gets make makes made show hn ask vs amid still back set here there also only other so if while ' +
  'your like want need going own way ways good best big top live latest update news report reports inside gets us uk through against between during per across without within ever never every ' +
  'longer remove removes removed urge urges adds added released release releases due user users code system device devices tool tools data app apps software company build building work working review video watch know things thing world today tonight tomorrow yesterday').split(' '));

function tokens(text) {
  return (text.toLowerCase().replace(/[’']s\b/g, '').match(/[a-z0-9][a-z0-9.+#-]*[a-z0-9+#]|[a-z0-9]/g) || [])
    .filter((t) => t.length > 1 && !STOP.has(t) && !/^\d{1,2}$/.test(t))
    .map((t) => (t.length > 4 && t.endsWith('s') && !/(ss|us|is)$/.test(t) ? t.slice(0, -1) : t));
}

function classify(item, source) {
  const score = {};
  for (const [line, re] of Object.entries(RULES)) {
    // Set, not count: one word repeated ten times is still one signal.
    const inTitle = new Set((item.title.match(re) || []).map((s) => s.toLowerCase())).size;
    const inBody = new Set(((item.summary || '').slice(0, 400).match(re) || []).map((s) => s.toLowerCase())).size;
    score[line] = inTitle * 3 + Math.min(inBody, 3);
  }
  const home = source.line;
  let line = home;
  if (!source.fixed) {
    const pool = Object.keys(score).filter((l) => TECH.has(l) || source.kind === 'hn');
    score[home] = (score[home] || 0) + 1.5;
    line = pool.reduce((a, b) => (score[b] > score[a] ? b : a), home);
  }
  // A second line needs a clear signal in the headline itself.
  const also = Object.keys(score)
    .filter((l) => l !== line && score[l] >= 3)
    .sort((a, b) => score[b] - score[a])[0] || null;
  return { line, also };
}

function vectors(items) {
  const docs = items.map((it) => {
    const tf = new Map();
    for (const t of tokens(it.title)) tf.set(t, (tf.get(t) || 0) + 2);
    for (const t of tokens((it.summary || '').slice(0, 220))) tf.set(t, (tf.get(t) || 0) + 0.5);
    return tf;
  });
  const df = new Map();
  for (const d of docs) for (const t of d.keys()) df.set(t, (df.get(t) || 0) + 1);
  const n = items.length || 1;
  return docs.map((d) => {
    let norm = 0;
    const v = new Map();
    for (const [t, f] of d) {
      const w = f * Math.log(1 + n / df.get(t));
      v.set(t, w);
      norm += w * w;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [t, w] of v) v.set(t, w / norm);
    return v;
  });
}

function cosine(a, b) {
  if (a.size > b.size) [a, b] = [b, a];
  let s = 0;
  for (const [t, w] of a) if (b.has(t)) s += w * b.get(t);
  return s;
}

const HOUR = 3600e3;

/** Merge reports of the same event, from different outlets, into one story. */
function cluster(items, { threshold = 0.36, windowMs = 48 * HOUR } = {}) {
  const sorted = [...items].sort((a, b) => a.time - b.time);
  const vecs = vectors(sorted);
  const titles = sorted.map((it) => new Set(tokens(it.title)));
  const groups = [];
  const byUrl = new Map();
  sorted.forEach((item, i) => {
    let best = null;
    let bestSim = threshold;
    const key = item.url.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '');
    if (byUrl.has(key) && key.includes('/')) best = byUrl.get(key);
    else {
      for (const g of groups) {
        if (item.time - sorted[g.idx[g.idx.length - 1]].time > windowMs) continue;
        // Compare with the first report only, so stories cannot drift into each other.
        const lead = g.idx[0];
        const sim = cosine(vecs[i], vecs[lead]);
        if (sim <= bestSim) continue;
        let shared = 0;
        for (const t of titles[i]) if (titles[lead].has(t)) shared++;
        if (shared < 2) continue;
        bestSim = sim;
        best = g;
      }
    }
    if (best) best.idx.push(i);
    else groups.push((best = { idx: [i] }));
    if (!byUrl.has(key)) byUrl.set(key, best);
  });
  return groups.map((g) => g.idx.map((i) => sorted[i]));
}

function toStory(reports, now) {
  const own = reports.filter((r) => !LINK_SITES.has(r.source));
  const outlets = [...new Map((own.length ? own : reports.slice(0, 1)).map((r) => [publisher(r.source), r.source])).values()];
  // Lead with the report that explains the most.
  const aggregator = (r) => (r.discussion && !r.summary ? 1 : 0);
  const lead = [...reports].sort((a, b) => aggregator(a) - aggregator(b) || Math.min((b.summary || '').length, 200) - Math.min((a.summary || '').length, 200) || a.time - b.time)[0];
  const votes = {};
  reports.forEach((r) => { votes[r.line] = (votes[r.line] || 0) + 1; });
  const line = Object.keys(votes).sort((a, b) => votes[b] - votes[a] || (b === lead.line) - (a === lead.line))[0];
  const also = [...new Set(reports.flatMap((r) => [r.line, r.also]))].filter((l) => l && l !== line)[0] || null;
  const points = Math.max(0, ...reports.map((r) => r.points || 0));
  const comments = Math.max(0, ...reports.map((r) => r.comments || 0));
  const discussion = reports.find((r) => r.hnId);
  const time = Math.min(...reports.map((r) => r.time));
  const ageH = Math.max(0, now - time) / HOUR;
  const heat = (outlets.length - 1) * 3 + Math.log10(1 + points) * 1.6 + (lead.image ? 0.4 : 0) + (lead.summary ? 0.6 : 0);
  return {
    id: lead.id, title: lead.title, summary: lead.summary, url: lead.url, image: lead.image || reports.find((r) => r.image)?.image || null,
    time, line, also, outlets, points, comments, hnId: discussion?.hnId || null,
    heat: +heat.toFixed(2),
    rank: +((heat + 1.5) * Math.pow(0.5, ageH / 30)).toFixed(3),
    reports: reports.map(({ id, title, url, source, time: t }) => ({ id, title, url, source, time: t })).sort((a, b) => a.time - b.time),
  };
}

/** Up to four related stories, each with the words that link it. */
function relate(stories) {
  const vecs = vectors(stories);
  stories.forEach((s, i) => {
    s.related = stories
      .map((o, j) => ({ j, sim: i === j ? 0 : cosine(vecs[i], vecs[j]) }))
      .filter((x) => x.sim > 0.1)
      .sort((a, b) => b.sim - a.sim)
      .slice(0, 4)
      .map(({ j }) => ({
        id: stories[j].id,
        shared: [...vecs[i].keys()].filter((t) => vecs[j].has(t)).sort((a, b) => vecs[i].get(b) * vecs[j].get(b) - vecs[i].get(a) * vecs[j].get(a)).slice(0, 2),
      }));
  });
  return stories;
}

/** Terms in more tech headlines in the last 24 hours than their earlier daily average. */
function rising(items, now, lineOf) {
  const recent = new Map();
  const before = new Map();
  let oldest = now;
  for (const it of items) {
    if (!TECH.has(lineOf(it))) continue;
    oldest = Math.min(oldest, it.time);
    const into = now - it.time < 24 * HOUR ? recent : before;
    for (const t of new Set(tokens(it.title))) into.set(t, (into.get(t) || 0) + 1);
  }
  const days = Math.max(1, (now - oldest) / (24 * HOUR) - 1);
  return [...recent]
    .filter(([t, n]) => n >= 2 && t.length > 2 && !/^\d/.test(t))
    .map(([term, n]) => ({ term, now: n, usual: +((before.get(term) || 0) / days).toFixed(1) }))
    .filter((r) => r.now > r.usual)
    .sort((a, b) => b.now - b.usual - (a.now - a.usual) || b.now - a.now)
    .slice(0, 12);
}

function build(items, now = Date.now()) {
  const stories = cluster(items).map((r) => toStory(r, now)).sort((a, b) => b.rank - a.rank);
  relate(stories);
  return { stories, rising: rising(items, now, (it) => it.line) };
}

module.exports = { tokens, classify, cluster, toStory, relate, rising, build, HOUR };
