import { topicOf } from './pick.js';
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const state = { settings: null, edition: null, mail: null };
export const color = (t) => `--c:var(--${t.id});--on:${t.dark ? '#141414' : '#fff'}`;
export const paint = (s) => color(topicOf(s));
export const source = (id) => state.edition.sources.find((s) => s.id === id)?.name || id;
export const isRead = (s) => state.settings.read.includes(s.id);
export const isSaved = (s) => state.settings.saved.some((x) => x.id === s.id);
export const story = (id) => state.edition.stories.find((s) => s.id === id) || state.settings.saved.find((s) => s.id === id);
export function keep(patch) {
  Object.assign(state.settings, patch);
  app.save(patch).catch((e) => console.error(e));
}
export function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return m < 2 ? 'Just now' : `${m} min ago`;
  if (m < 36 * 60) return `${Math.round(m / 60)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
export const stamp = (t) => (new Date(t).toDateString() === new Date().toDateString()
  ? new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }));
export const say = (err) => String(err?.message || err).replace(/^Error: /, '');
