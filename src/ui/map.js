import { layoutMap, HOUR } from './layout.js';
import { $, $$, esc, state, on, emit, paint, isRead, watched, source, ago, plural, keep, line } from './core.js';

const NAMES = 118, TOP = 74, STEPS = [6, 9, 14, 21, 32, 48, 72, 108, 160];
const box = $('#map'), hover = $('#hover');
let zoom = 5, shift = null, map = null, solo = null, at = null, from = 0, to = 0;

const pen = document.createElement('canvas').getContext('2d');
function measure(text, big) { pen.font = `${big ? 700 : 400} 13px Overpass, "Segoe UI", sans-serif`; return pen.measureText(text).width; }

const room = () => Math.max(100, box.clientWidth - NAMES);
const minShift = () => Math.min(0, room() - map.width - 46);
function pan(x) {
  shift = Math.max(minShift(), Math.min(0, x));
  const w = $('.world', box);
  if (w) w.style.transform = `translateX(${NAMES + shift}px)`;
}

export function draw(anchor) {
  if (!state.edition || !box.clientWidth) return;
  const lines = state.edition.lines.filter((l) => !state.settings.hidden.includes(l.id));
  const px = STEPS[zoom], atNow = shift === null || !map || shift <= minShift() + 2;
  let holdT, holdX;
  if (map && !atNow) { holdX = anchor ?? room() / 2; holdT = from + ((holdX - shift) / map.px) * HOUR; }
  to = Date.now();
  from = new Date(to - 6 * 24 * HOUR).setHours(0, 0, 0, 0);
  const gap = Math.max(66, Math.min(112, (box.clientHeight - TOP - 34) / Math.max(1, lines.length - 0.35)));
  const height = Math.max(box.clientHeight, TOP + gap * (lines.length - 0.35) + 20);
  map = layoutMap({ stories: state.edition.stories, lines, from, to, pxPerHour: px, gap, top: TOP, measure });
  map.px = px;

  const every = [1, 2, 3, 6, 12, 24].find((h) => h * px >= 62);
  const ticks = [];
  for (const d = new Date(from); +d < to; d.setHours(d.getHours() + every)) {
    const day = d.getHours() === 0;
    ticks.push({ x: map.X(+d), day, text: day ? d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : `${String(d.getHours()).padStart(2, '0')}:00` });
  }
  const dim = (id) => (solo && solo !== id ? ' dim' : '');
  const station = (n) => {
    const { s, x, y } = n;
    const ring = watched(s).length ? `<circle class="halo" cx="${x}" cy="${y}" r="${n.r + 6}"/>` : '';
    const link = n.meet === null ? '' : `<rect x="${x - n.r}" y="${Math.min(y, n.meet) - n.r}" width="${n.r * 2}" height="${Math.abs(y - n.meet) + n.r * 2}" rx="${n.r}"/>`;
    return `<g class="st${n.many || n.meet !== null ? '' : ' one'}${isRead(s) ? ' read' : ''}${watched(s).length ? ' watch' : ''}${s.id === state.open ? ' at' : ''}${dim(s.line)}" data-id="${esc(s.id)}" style="${paint(s.line)}">${link}<circle cx="${x}" cy="${y}" r="${n.r}"/>${n.many ? `<text x="${x}" y="${y + 4.5}">${s.outlets.length}</text>` : ''}${ring}</g>`;
  };
  box.innerHTML = `<div class="canvas" style="height:${height}px"><div class="world">
    <svg width="${map.width + 46}" height="${height}" aria-hidden="true">
      ${ticks.map((t) => `<line class="tick${t.day ? ' day' : ''}" x1="${t.x}" x2="${t.x}" y1="8" y2="${height}"/>`).join('')}
      ${map.tracks.map((t) => `<path class="track${dim(t.id)}" style="stroke:var(--${esc(t.id)})" d="M${t.points.map((p) => p.join(' ')).join('L')}"/><path class="${dim(t.id)}" d="M${map.width} ${t.points.at(-1)[1] - 11}v22" stroke="var(--${esc(t.id)})" stroke-width="6"/>`).join('')}
      ${[...map.nodes].reverse().map(station).join('')}
    </svg>
    ${ticks.filter((t) => t.day || !ticks.some((d) => d.day && t.x > d.x && t.x - d.x < 96)).map((t) => `<span class="t${t.day ? ' day' : ''}" style="left:${t.x}px;top:9px">${esc(t.text)}</span>`).join('')}
    <span class="t day" style="left:${map.width - 6}px;top:9px;background:var(--bg)">Now</span>
    ${map.nodes.filter((n) => n.label).map(({ s, label: l }) => `<div class="lab${l.big ? ' big' : ''}${isRead(s) ? ' read' : ''}${s.id === state.open ? ' at' : ''}${dim(s.line)}" data-id="${esc(s.id)}" style="left:${l.x}px;top:${l.y}px;width:${l.w}px;-webkit-line-clamp:${l.rows}">${esc(s.title)}</div>`).join('')}
  </div><div class="names" style="height:${height}px">${lines.map((l, i) => `<button class="badge${solo && solo !== l.id ? ' off' : ''}" data-line="${l.id}" aria-pressed="${solo === l.id}" title="Follow only ${esc(l.name)}" style="top:${TOP + i * gap}px;${paint(l.id)}">${esc(l.name)}</button>`).join('')}</div></div>`;
  if (!lines.length) box.innerHTML = '<p class="empty" style="padding:24px">Every line is hidden. Turn some back on in Settings.</p>';
  pan(holdT === undefined ? -1e9 : holdX - ((holdT - from) / HOUR) * px);
  const h = room() / px;
  $('#span').textContent = h < 36 ? `${Math.round(h)} h` : `${(h / 24).toFixed(1)} days`;
  $('#in').disabled = zoom === STEPS.length - 1;
  $('#out').disabled = zoom === 0;
}

function setZoom(z, anchor) {
  z = Math.max(0, Math.min(STEPS.length - 1, z));
  if (z !== zoom) { zoom = z; draw(anchor); }
}
function reveal(n) {
  const x = n.x + shift;
  if (x < 60 || x > room() - 220) pan(room() * 0.45 - n.x);
  if (n.y < box.scrollTop + 40 || n.y > box.scrollTop + box.clientHeight - 80) box.scrollTop = n.y - box.clientHeight / 2;
}
export function goTo(id) {
  const n = map?.nodes.find((k) => k.s.id === id);
  if (n) reveal(n);
}
function mark(id) { $$('.at', box).forEach((e) => e.classList.remove('at')); $$(`[data-id="${id}"]`, box).forEach((e) => e.classList.add('at')); }

function peek(id, x, y) {
  const s = map.nodes.find((n) => n.s.id === id)?.s;
  if (!s) return (hover.hidden = true);
  const second = s.also ? ` and ${line(s.also).name}` : '';
  hover.innerHTML = `<b>${esc(s.title)}</b><small>${esc(line(s.line).name + second)}. ${esc(s.outlets.map(source).join(', '))}, ${ago(s.time)}${s.points ? `, ${plural(s.points, 'point')}` : ''}</small>`;
  hover.hidden = false;
  hover.style.left = `${Math.min(x + 16, innerWidth - 326)}px`;
  hover.style.top = `${y + 20 + hover.offsetHeight > innerHeight ? y - hover.offsetHeight - 14 : y + 20}px`;
}

let drag = null, moved = false;
box.addEventListener('pointerdown', (e) => { if (e.button === 0 && map && !e.target.closest('.names button')) { drag = { x: e.clientX, y: e.clientY, shift, top: box.scrollTop }; moved = false; } });
addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
  moved = true; hover.hidden = true; box.classList.add('drag');
  pan(drag.shift + e.clientX - drag.x); box.scrollTop = drag.top - (e.clientY - drag.y);
});
addEventListener('pointerup', () => { drag = null; box.classList.remove('drag'); });
box.addEventListener('mousemove', (e) => { const t = !drag && e.target.closest('[data-id]'); if (t) peek(t.dataset.id, e.clientX, e.clientY); else hover.hidden = true; });
box.addEventListener('mouseleave', () => { hover.hidden = true; });
box.addEventListener('click', (e) => {
  if (moved) { moved = false; return; }
  const l = e.target.closest('[data-line]');
  if (l) { solo = solo === l.dataset.line ? null : l.dataset.line; draw(); return; }
  const t = e.target.closest('[data-id]');
  hover.hidden = true;
  if (t) emit('open', t.dataset.id);
});
box.addEventListener('wheel', (e) => {
  if (!map) return;
  if (e.shiftKey) return; // the browser scrolls up and down
  e.preventDefault(); hover.hidden = true;
  if (e.ctrlKey) setZoom(zoom + (e.deltaY < 0 ? 1 : -1), e.clientX - box.getBoundingClientRect().left - NAMES);
  else pan(shift - (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY));
}, { passive: false });
box.addEventListener('keydown', (e) => {
  if (!map?.nodes.length || e.target !== box) return;
  if (e.key === '+' || e.key === '=') return setZoom(zoom + 1);
  if (e.key === '-') return setZoom(zoom - 1);
  const cur = map.nodes.find((n) => n.s.id === at);
  if (e.key === 'Enter' && cur) return emit('open', at);
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d) return;
  e.preventDefault();
  let next;
  if (!cur) next = [...map.nodes].sort((a, b) => b.x - a.x)[0];
  else if (d[0]) next = map.nodes.filter((n) => n.s.line === cur.s.line && (n.x - cur.x) * d[0] > 0).sort((a, b) => (a.x - b.x) * d[0])[0];
  else {
    const order = map.tracks.map((t) => t.id);
    for (let i = order.indexOf(cur.s.line) + d[1]; order[i] && !next; i += d[1]) next = map.nodes.filter((n) => n.s.line === order[i]).sort((a, b) => Math.abs(a.x - cur.x) - Math.abs(b.x - cur.x))[0];
  }
  if (!next) return;
  at = next.s.id; reveal(next); mark(at);
  const r = box.getBoundingClientRect();
  peek(at, r.left + NAMES + shift + next.x, r.top + next.y - box.scrollTop);
});
$('#in').onclick = () => setZoom(zoom + 1);
$('#out').onclick = () => setZoom(zoom - 1);
$('#now').onclick = () => { if (map) pan(-1e9); };
let timer;
new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(draw, 60); }).observe(box);
on('draw', () => draw());
on('opened', (id) => { at = id; mark(id); $$(`.st[data-id="${id}"],.lab[data-id="${id}"]`, box).forEach((e) => e.classList.add('read')); });
