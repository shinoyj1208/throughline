import { $, $$, esc, state, on, emit, keep, line, source, paint, chip, story, isRead, isSaved, visible, watched, mentions, ago, stamp, plural, say } from './core.js';
import { goTo } from './map.js';
import { layoutDock, mail, whatsapp } from './dock.js';
import { choose, leave } from './journey.js';
import { explain } from './glossary.js';

const reader = $('#reader'), dialog = $('#dialog');
let sort = 'new', query = '', boardLine = null, since = 0, boardMax = 150;

/* Views */
function view(name) {
  state.view = name;
  $$('[data-view]').forEach((b) => (b.dataset.view === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  for (const v of ['map', 'board', 'workshop']) $(`#view-${v}`).hidden = v !== name;
  render();
}
function render() {
  if (!state.edition) return;
  if (state.view === 'map') { brief(); emit('draw'); }
  if (state.view === 'board') board();
  if (state.view === 'workshop') workshop();
}
$$('[data-view]').forEach((b) => { b.onclick = () => { close(); view(b.dataset.view); }; });

function brief() {
  const all = visible(), fresh = all.filter((s) => s.time > since).length, top = all[0];
  const p = $('#brief');
  if (!top) { p.textContent = state.edition.updated ? 'No stories on your lines yet.' : 'Collecting the first stories.'; return; }
  const n = top.outlets.length;
  p.innerHTML = `${since && fresh ? `<span><b>${plural(fresh, 'new story', 'new stories')}</b> since your last visit.</span>` : ''}<span>Biggest now:</span><button class="link"><b>${esc(top.title)}</b></button>${n > 1 ? `<span>(${n} outlets)</span>` : ''}`;
  $('button', p).onclick = () => { goTo(top.id); open(top.id); };
}

/* Reader */
function see(id) {
  if (!state.settings.read.includes(id)) keep({ read: [...state.settings.read, id] });
}
function toggleSave(id) {
  const s = story(id);
  keep({ saved: isSaved(s) ? state.settings.saved.filter((x) => x.id !== id) : [s, ...state.settings.saved] });
}
function open(id) {
  const s = story(id);
  if (!s) return;
  state.open = id;
  see(id);
  const words = explain(`${s.title} ${s.summary}`), mine = watched(s);
  const related = (s.related || []).map((r) => ({ ...r, s: story(r.id) })).filter((r) => r.s);
  reader.style.cssText = paint(s.line);
  reader.innerHTML = `<div class="top">${esc(line(s.line).name)}${s.also ? ` and ${esc(line(s.also).name)}` : ''}<span class="grow"></span><button id="r-close">Close</button></div>
    ${s.image ? `<img src="${esc(s.image)}" alt="" referrerpolicy="no-referrer">` : ''}
    <div class="story"><h2>${esc(s.title)}</h2>
    <p class="meta">${esc(source(s.reports.find((r) => r.id === s.id)?.source || s.outlets[0]))}, ${ago(s.time)}${s.points ? `. ${plural(s.points, 'point')}, ${plural(s.comments, 'comment')}` : ''}${mine.length ? `. In your stack: ${esc(mine.join(', '))}` : ''}</p>
    ${s.summary ? `<p>${esc(s.summary)}</p>` : '<p class="meta">This source sent only a headline.</p>'}
    <div class="row"><button class="solid" id="r-open">Read the original</button><button class="line" id="r-save">${isSaved(s) ? 'Saved' : 'Save'}</button><button class="line" id="r-say">Read aloud</button></div>
    ${words.length ? `<h3>In plain words</h3><dl>${words.map((w) => `<div><dt>${esc(w.term)}</dt><dd>${esc(w.note)}</dd></div>`).join('')}</dl>` : ''}
    ${s.reports.length > 1 ? `<h3>How each one told it</h3><ol class="stops">${s.reports.map((r) => `<li><button class="link" data-url="${esc(r.url)}">${esc(r.title)}</button><small>${esc(source(r.source))}, ${stamp(r.time)}</small></li>`).join('')}</ol>` : ''}
    ${s.hnId ? '<h3>What developers are saying</h3><div id="r-talk"><button class="line">Load the discussion</button></div>' : ''}
    ${related.length ? `<h3>Continue along</h3><ol class="stops">${related.map((r) => `<li style="${paint(r.s.line)}"><button class="link" data-go="${esc(r.id)}">${esc(r.s.title)}</button><small>${esc(line(r.s.line).name)}. Shares “${r.shared.map(esc).join('” and “')}”</small></li>`).join('')}</ol>` : ''}</div>`;
  reader.hidden = false;
  reader.scrollTop = 0;
  const img = $('img', reader);
  if (img) img.onerror = () => img.remove();
  $('#r-close').onclick = close;
  $('#r-open').onclick = () => app.open(s.url);
  $('#r-save').onclick = (e) => { toggleSave(id); e.target.textContent = isSaved(s) ? 'Saved' : 'Save'; };
  $('#r-say').onclick = (e) => {
    if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
    const u = new SpeechSynthesisUtterance(`${s.title}. ${s.summary}`), b = e.target;
    u.lang = 'en'; b.textContent = 'Stop reading';
    u.onend = u.onerror = () => { b.textContent = 'Read aloud'; };
    speechSynthesis.speak(u);
  };
  $$('[data-url]', reader).forEach((b) => { b.onclick = () => app.open(b.dataset.url); });
  $$('[data-go]', reader).forEach((b) => { b.onclick = () => { if (state.view === 'map') goTo(b.dataset.go); open(b.dataset.go); }; });
  if (s.hnId) $('#r-talk button').onclick = () => talk(s);
  emit('opened', id);
  if (state.view === 'board') $(`#board [data-id="${id}"]`)?.classList.add('read');
}
async function talk(s) {
  const el = $('#r-talk');
  el.textContent = 'Loading';
  try {
    const list = await app.discussion(s.hnId);
    el.innerHTML = `${list.map((c) => `<div class="say">${esc(c.text)}<br><small>${esc(c.by)}${c.replies ? `, ${plural(c.replies, 'reply', 'replies')}` : ''}</small></div>`).join('') || '<p class="meta">No comments yet.</p>'}<button class="line">Open on Hacker News</button>`;
    $('.line', el).onclick = () => app.open(`https://news.ycombinator.com/item?id=${s.hnId}`);
  } catch (e) { el.innerHTML = `<p class="err">The discussion did not load. ${esc(say(e))}</p>`; }
}
function close() {
  if (reader.hidden) return;
  speechSynthesis.cancel();
  reader.hidden = true; state.open = null;
  $$('#map .at').forEach((e) => e.classList.remove('at'));
}

/* Departures */
function board() {
  const { settings, edition } = state;
  $$('#sort button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.sort === sort));
  $('#boardlines').innerHTML = edition.lines.filter((l) => !settings.hidden.includes(l.id)).map((l) => `<button class="chip${boardLine && boardLine !== l.id ? ' off' : ''}" data-l="${l.id}" aria-pressed="${boardLine === l.id}" style="${paint(l.id)}">${esc(l.name)}</button>`).join('');
  $$('#boardlines button').forEach((b) => { b.onclick = () => { boardLine = boardLine === b.dataset.l ? null : b.dataset.l; boardMax = 150; board(); }; });
  let rows = sort === 'saved' ? [...settings.saved] : visible();
  if (boardLine) rows = rows.filter((s) => s.line === boardLine || s.also === boardLine);
  if (sort === 'stack') rows = rows.filter((s) => watched(s).length);
  const q = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (q.length) rows = rows.filter((s) => { const t = `${s.title} ${s.summary} ${s.reports.map((r) => source(r.source) + ' ' + r.title).join(' ')}`.toLowerCase(); return q.every((w) => t.includes(w)); });
  if (sort !== 'big' && sort !== 'saved') rows.sort((a, b) => b.time - a.time);
  const none = q.length ? 'No stories match that search.' : sort === 'saved' ? 'Stories you save will wait here, even after they leave the map.'
    : sort === 'stack' ? (settings.watch.length ? 'Nothing about your stack right now.' : 'Tell the Workshop what you work with, and stories about it will gather here.') : 'No stories on this line yet.';
  const note = (s) => (s.outlets.length > 1 ? `${s.outlets.length} outlets` : s.points ? plural(s.points, 'point') : Date.now() - s.time < 36e5 ? '<i class="new">Just in</i>' : '');
  $('#board').innerHTML = rows.slice(0, boardMax).map((s) => `<button class="dep${isRead(s) ? ' read' : ''}" data-id="${esc(s.id)}"><time>${stamp(s.time)}</time><span>${chip(s.line)}</span><b>${esc(s.title)}<small>${esc(s.outlets.map(source).join(', '))}</small></b><span>${note(s)}</span></button>`).join('')
    + (rows.length > boardMax ? `<button class="dep" id="more"><time></time><span></span><b>Show more (${rows.length - boardMax} left)</b></button>` : '') || `<p class="empty">${none}</p>`;
}
$('#board').onclick = (e) => {
  if (e.target.closest('#more')) { boardMax += 200; board(); return; }
  const b = e.target.closest('[data-id]');
  if (b) open(b.dataset.id);
};
$$('#sort button').forEach((b) => { b.onclick = () => { sort = b.dataset.sort; boardMax = 150; board(); }; });
$('#search').oninput = (e) => { query = e.target.value; boardMax = 150; board(); };

/* Workshop */
const shop = {};
function workshop() {
  const el = $('#view-workshop'), { watch } = state.settings;
  const mineIn = (t) => mentions(t, watch).length > 0;
  const part = (k, draw) => (shop[k]?.error ? `<p class="err">This did not load. ${esc(shop[k].error)}</p>` : shop[k]?.rows ? shop[k].rows.map(draw).join('') : '<p class="empty">Loading</p>');
  const today = new Date().toLocaleDateString('en-CA');
  el.innerHTML = `
    <section><h2>Your stack</h2><p class="note">Name what you work with. Stories about it get a dashed ring on the map, and matches below are marked.</p>
      <form class="row" id="stack">${watch.map((t) => `<button type="button" class="line" data-drop="${esc(t)}" title="Remove ${esc(t)}">${esc(t)} ×</button>`).join('')}<input id="stack-in" style="width:210px" placeholder="Postgres, React, Citrix" aria-label="Add to your stack" maxlength="60"><button class="solid">Add</button></form></section>
    <section><h2>On everyone’s lips today</h2><p class="note">Words in the most tech headlines over the last 24 hours. Pick one to see its stories.</p>
      <div class="words">${state.edition.rising.map((r) => `<button data-word="${esc(r.term)}">${esc(r.term)}<b>${r.now}</b></button>`).join('') || '<p class="empty">Not enough headlines yet.</p>'}</div></section>
    <div class="pair"><section><h2>Being attacked now</h2><p class="note">Flaws the US agency CISA has confirmed are in use by attackers, newest first.</p>
      ${part('exploited', (v) => `<div class="item"><button class="link" data-url="https://nvd.nist.gov/vuln/detail/${esc(encodeURIComponent(v.cve))}">${esc(v.vendor)} ${esc(v.product)}</button><span class="${v.due <= today ? 'hot' : ''}">Fix by ${esc(v.due)}</span><p>${mineIn(`${v.vendor} ${v.product}`) ? '<b class="mine">Your stack</b> ' : ''}${v.ransomware ? '<b class="hot">Used in ransomware.</b> ' : ''}${esc(v.about)}</p></div>`)}</section>
    <section><h2>New on GitHub this week</h2><p class="note">Projects created in the last seven days, by stars. Stars can be bought, so look before you install.</p>
      ${part('repos', (r) => `<div class="item"><button class="link" data-url="${esc(r.url)}">${esc(r.name)}</button><span>${r.stars.toLocaleString()} stars</span><p>${r.language ? `<b>${esc(r.language)}.</b> ` : ''}${esc(r.about)}</p></div>`)}</section></div>`;
  $$('[data-url]', el).forEach((b) => { b.onclick = () => app.open(b.dataset.url); });
  $$('[data-drop]', el).forEach((b) => { b.onclick = () => { keep({ watch: watch.filter((t) => t !== b.dataset.drop) }); workshop(); }; });
  $$('[data-word]', el).forEach((b) => { b.onclick = () => { query = b.dataset.word; $('#search').value = query; sort = 'new'; boardLine = null; view('board'); }; });
  $('#stack').onsubmit = (e) => {
    e.preventDefault();
    const add = $('#stack-in').value.split(',').map((t) => t.trim()).filter((t) => t && !watch.some((w) => w.toLowerCase() === t.toLowerCase()));
    if (add.length) { keep({ watch: [...watch, ...new Set(add)] }); workshop(); $('#stack-in').focus(); }
  };
  for (const [k, call] of [['exploited', app.exploited], ['repos', app.newRepos]]) {
    if (shop[k] && (shop[k].busy || Date.now() - shop[k].at < 18e5)) continue;
    shop[k] = { ...shop[k], busy: true };
    call().then((rows) => { shop[k] = { rows, at: Date.now() }; }, (e) => { shop[k] = { error: say(e), at: Date.now() - 174e4 }; })
      .then(() => { if (state.view === 'workshop' && document.activeElement?.id !== 'stack-in') workshop(); });
  }
}

/* Settings */
function settingsSheet() {
  const { settings: set, edition: ed } = state;
  const box = (name, id, label, checked, extra = '') => `<label><input type="checkbox" name="${name}" value="${esc(id)}"${checked ? ' checked' : ''}><span>${esc(label)}${extra}</span></label>`;
  dialog.innerHTML = `<div class="sheet"><h2>Settings</h2>
    <fieldset><h3>Appearance</h3><div class="seg" style="justify-self:start">${[['system', 'Match Windows'], ['light', 'Light'], ['dark', 'Dark']].map(([k, n]) => `<button data-theme="${k}" aria-pressed="${set.theme === k}">${n}</button>`).join('')}</div></fieldset>
    <fieldset><h3>Lines on the map</h3><div class="sources">${ed.lines.map((l) => box('line', l.id, l.name, !set.hidden.includes(l.id))).join('')}</div></fieldset>
    <fieldset><h3>Sources</h3><div class="sources">${ed.sources.map((s) => { const st = ed.status[s.id]; return box('src', s.id, s.name, !set.off.includes(s.id), st && !st.ok ? `<small>${esc(st.error)}</small>` : ''); }).join('')}</div></fieldset>
    <fieldset><h3>Add your own feed</h3><form class="add" id="feed"><input id="feed-url" required placeholder="Address of an RSS or Atom feed" aria-label="Feed address"><select id="feed-line" aria-label="Line">${ed.lines.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select><button class="solid">Add</button></form><p id="feed-msg" role="status" hidden></p>
    ${set.feeds.length ? `<div class="row">${set.feeds.map((f) => `<button class="line" data-feed="${esc(f.id)}">Remove ${esc(f.name)}</button>`).join('')}</div>` : ''}</fieldset>
    <div class="row"><button class="solid" id="done">Done</button></div></div>`;
  const off = (name) => $$(`[name=${name}]`, dialog).filter((c) => !c.checked).map((c) => c.value);
  $$('[data-theme]', dialog).forEach((b) => { b.onclick = () => { keep({ theme: b.dataset.theme }); $$('[data-theme]', dialog).forEach((x) => x.setAttribute('aria-pressed', x === b)); }; });
  $$('[name=line]', dialog).forEach((c) => { c.onchange = () => { keep({ hidden: off('line') }); render(); }; });
  $$('[name=src]', dialog).forEach((c) => { c.onchange = async () => { keep({ off: off('src') }); state.edition = await app.edition(); render(); if (c.checked) refresh(); }; });
  $$('[data-feed]', dialog).forEach((b) => { b.onclick = async () => { keep({ feeds: set.feeds.filter((f) => f.id !== b.dataset.feed) }); state.edition = await app.edition(); render(); settingsSheet(); }; });
  $('#feed').onsubmit = async (e) => {
    e.preventDefault();
    const m = $('#feed-msg'), go = $('#feed button');
    m.hidden = false; m.className = ''; m.textContent = 'Checking the feed'; go.disabled = true;
    try { const ed2 = await app.addFeed({ url: $('#feed-url').value.trim(), line: $('#feed-line').value }); state.settings.feeds = (await app.start()).settings.feeds; state.edition = ed2; render(); settingsSheet(); } catch (x) { m.className = 'err'; m.textContent = say(x); go.disabled = false; }
  };
  $('#done').onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
}

/* Refresh */
let busy = false;
async function refresh() {
  if (busy) return;
  busy = true; $('#fresh').textContent = 'Updating';
  try { state.edition = await app.refresh(); if (state.view !== 'workshop') render(); } catch (e) { console.error(e); }
  busy = false; freshness();
}
function freshness() {
  if (busy) return;
  const { updated, status } = state.edition, failed = Object.values(status).filter((s) => !s.ok).length;
  const offline = failed && failed === Object.keys(status).length;
  $('#fresh').textContent = offline ? (updated ? `Offline, last updated ${ago(updated)}` : 'Offline') : updated ? `Updated ${ago(updated)}` : 'Not updated yet';
  $('#refresh').title = failed && !offline ? `Refresh (F5). ${plural(failed, 'source')} did not answer; see Settings.` : 'Refresh (F5)';
}

$('#refresh').onclick = refresh;
$('#settings').onclick = () => state.edition && settingsSheet();
$('#ride').onclick = () => { if (state.edition) { close(); choose(); } };
on('open', open); on('seen', see); on('save', toggleSave); on('refreshView', render);
addEventListener('keydown', (e) => {
  if (e.key === 'F5' || (e.ctrlKey && e.key === 'r')) { e.preventDefault(); refresh(); }
  if (e.ctrlKey && e.key === 'k') { e.preventDefault(); leave(); view('board'); $('#search').select(); }
  if (e.key === 'Escape' && !dialog.open) close();
});
new ResizeObserver(([r]) => $('#news').classList.toggle('slim', r.contentRect.width < 620)).observe($('#news'));

const first = await app.start();
Object.assign(state, first);
since = state.settings.lastSeen;
await document.fonts.load('700 13px Overpass');
layoutDock(); mail(); whatsapp();
view('map');
freshness();
await refresh();
keep({ lastSeen: Date.now() });
setInterval(refresh, 10 * 60000);
setInterval(freshness, 30000);
