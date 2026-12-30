import { $, esc, say } from './core.js';

const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
let last = null;

/** One quiet line at the top: the next meeting and the weather. Nothing at all until one is set up. */
export async function glance() {
  try { last = await app.glance(); } catch (e) { console.error(e); return; }
  const now = Date.now(), next = nextUp(last.events, now), w = last.weather, parts = [];
  if (next) {
    const min = Math.ceil((next.start - now) / 60000);
    parts.push(`<span class="name">${esc(next.title)}</span><span>${min <= 0 ? 'now' : min < 60 ? `in ${min} min` : clock(next.start)}</span>`);
  } else if (last.calendar) parts.push(`<span class="name">${last.trouble ? 'Calendar not updating' : 'No more meetings today'}</span>`);
  if (w) parts.push(`<span class="sky">${w.now}° ${esc(w.sky)}</span>`);
  const el = $('#glance');
  el.hidden = !parts.length;
  el.innerHTML = parts.join('');
}
export function nextUp(events, now) {
  const end = new Date(now).setHours(24, 0, 0, 0);
  return events.filter((e) => !e.allDay && e.end > now && e.start < end).sort((a, b) => a.start - b.start)[0];
}

/** The day at a glance, opened from that line. */
export function today(dialog) {
  if (!last) return;
  const mid = new Date().setHours(24, 0, 0, 0), w = last.weather;
  const list = (title, rows) => `<div><h3>${title}</h3>${rows.map((e) => `<div class="ev${e.end < Date.now() ? ' past' : ''}"><span>${e.allDay ? 'All day' : clock(e.start)}</span><span><b>${esc(e.title)}</b>${e.place && !/^https?:/.test(e.place) ? `<small>${esc(e.place)}</small>` : ''}</span></div>`).join('') || '<p class="soft">Nothing planned.</p>'}</div>`;
  dialog.innerHTML = `<div><h2>${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    ${w ? `<p>${esc(w.city)}: ${w.now}° and ${w.sky}. High ${w.high}°, low ${w.low}°, ${w.rain}% chance of rain.</p>` : ''}
    ${last.trouble ? `<p class="err">${esc(last.trouble)}</p>` : ''}
    ${last.calendar ? list('Today', last.events.filter((e) => e.start < mid)) + list('Tomorrow', last.events.filter((e) => e.end > mid && (e.start >= mid || e.allDay))) : ''}
    <div class="row"><button class="dark" id="done">Done</button></div></div>`;
  $('#done').onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
}
