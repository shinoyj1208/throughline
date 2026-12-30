// Which stories make up today's line. No DOM, so it can be tested.
export const TOPICS = [
  { id: 'ai', name: 'AI', tech: true, dark: true },
  { id: 'code', name: 'Code', tech: true },
  { id: 'security', name: 'Security', tech: true, dark: true },
  { id: 'tech', name: 'Tech', tech: true, dark: true },
  { id: 'world', name: 'World' },
  { id: 'business', name: 'Business', dark: true },
  { id: 'science', name: 'Science', dark: true },
  { id: 'sport', name: 'Sport', dark: true },
];
const FOLD = { cloud: 'code', systems: 'tech', industry: 'tech' };
export const topicOf = (s) => TOPICS.find((t) => t.id === (FOLD[s.line] || s.line));

/** Seven unread stories. Up to three you follow come first, then at least four about tech where possible, and no topic more than twice. */
export function pick(stories, { read = [], hidden = [], now = Date.now(), count = 7 } = {}) {
  const seen = new Set(read);
  const pool = stories
    .filter((s) => s.summary && !seen.has(s.id) && !hidden.includes(topicOf(s).id) && now - s.time < 72 * 3600e3)
    .sort((a, b) => b.rank + (b.image ? 0.8 : 0) - a.rank - (a.image ? 0.8 : 0));
  const out = [], used = {};
  const take = (test, limit, cap) => {
    for (const s of pool) {
      if (out.length >= limit) return;
      const t = topicOf(s);
      if (out.includes(s) || !test(t) || (used[t.id] || 0) >= cap) continue;
      out.push(s); used[t.id] = (used[t.id] || 0) + 1;
    }
  };
  for (const s of pool) if (s.follow?.length && out.length < Math.min(3, count)) { out.push(s); used[topicOf(s).id] = (used[topicOf(s).id] || 0) + 1; }
  const first = out.length;
  take((t) => t.tech, Math.max(4, first), 2);
  take((t) => !t.tech, count, 1);
  take(() => true, count, 2);
  take(() => true, count, count);
  // Mix the topics so two stops in a row rarely share a colour.
  const left = out.slice(first).sort((a, b) => b.rank - a.rank), line = out.slice(0, first);
  while (left.length) {
    const last = line.length ? topicOf(line[line.length - 1]).id : null;
    const i = Math.max(0, left.findIndex((s) => topicOf(s).id !== last));
    line.push(...left.splice(i, 1));
  }
  return line;
}

/** The first sentence, for the recap. */
export function gist(text) {
  const m = text.match(/^.{40,260}?[.!?](?=\s+[\p{Lu}“"‘]|$)/u);
  if (m) return m[0];
  return text.length <= 200 ? text : `${text.slice(0, text.lastIndexOf(' ', 175)).replace(/[,;:]$/, '')}…`;
}
