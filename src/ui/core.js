export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const state = { settings: null, edition: null, mail: null, view: 'map', open: null };
export const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => bus.addEventListener(name, (e) => fn(e.detail));

export const line = (id) => state.edition.lines.find((l) => l.id === id);
export const source = (id) => state.edition.sources.find((s) => s.id === id)?.name || id;
export const paint = (id) => `--c:var(--${id})${id === 'security' ? ';--on:#10131a' : ''}`;
export const chip = (id) => `<span class="chip" style="${paint(id)}">${esc(line(id).name)}</span>`;
export const story = (id) => state.edition.stories.find((s) => s.id === id) || state.settings.saved.find((s) => s.id === id);
export const isRead = (s) => state.settings.read.includes(s.id);
export const isSaved = (s) => state.settings.saved.some((x) => x.id === s.id);
export const visible = () => state.edition.stories.filter((s) => !state.settings.hidden.includes(s.line));

export function keep(patch) {
  Object.assign(state.settings, patch);
  app.save(patch).catch((e) => console.error(e));
}
const safeRe = (t) => new RegExp(`(^|[^\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu');
export const mentions = (text, terms) => terms.filter((t) => safeRe(t).test(text));
export const watched = (s) => mentions(`${s.title} ${s.summary}`, state.settings.watch);

export function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 36 * 60) return `${Math.round(m / 60)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
export const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
export const stamp = (t) => (new Date(t).toDateString() === new Date().toDateString() ? clock(t) : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }));
export const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const say = (err) => String(err?.message || err).replace(/^Error: /, '');
