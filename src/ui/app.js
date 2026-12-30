import { $, $$, esc, state, keep, color, paint, source, isRead, isSaved, story, ago, say } from './core.js';
import { TOPICS, topicOf, pick, gist } from './pick.js';
import { show, mail, whatsapp } from './side.js';
import { explain } from './glossary.js';
import { glance, today as agenda } from './glance.js';
import { extras } from './extras.js';

const reader = $('#reader'), dialog = $('#dialog');
let pages = [], page = 0, topic = null, query = '', max = 40, note = '', fresh = false; // fresh: the daily recap has not been opened yet

/* The front page: seven stories that always fit the window */
const COUNT = 7;
let dealt = 0;
function choose(shown) {
  const { stories } = state.edition, { read, hidden } = state.settings;
  let set = pick(stories, { hidden, read: [...read, ...shown], count: COUNT });
  if (set.length < COUNT) set = pick(stories, { hidden, read: shown, count: COUNT }); // a full page matters more than an unread one
  // The biggest spot goes to the first story that has a picture.
  const lead = set.findIndex((s) => s.image);
  if (lead > 0) set.unshift(...set.splice(lead, 1));
  return set;
}
function deal() {
  const set = choose([]);
  pages = set.length ? [set] : [];
  page = 0; dealt = Date.now();
  today();
}
function more() {
  if (!pages.length) return;
  if (page + 1 < pages.length) page += 1;
  else {
    const set = choose(pages.flat().map((s) => s.id));
    if (set.length === COUNT) { pages.push(set); page += 1; } else page = 0;
  }
  today();
}
// Stories without a picture get a drawn one: a line with a bend, different for each story.
function art(s) {
  const n = parseInt(s.id.slice(0, 6), 16) || 7, a = 90 + (n % 150), up = n % 2 ? 1 : -1, y = 300 + up * 110;
  const d = `M-40 ${y}H${a}l220 ${-up * 220}H700`;
  return `<svg viewBox="0 0 500 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="var(--on)" stroke-width="54" stroke-linejoin="round"><path d="${d}" opacity=".16" transform="translate(0 150)"/><path d="${d}"/><path d="${d}" opacity=".16" transform="translate(0 -150)"/></g><circle cx="${a}" cy="${y}" r="50" fill="var(--c)" stroke="var(--on)" stroke-width="24"/></svg>`;
}
function today() {
  const box = $('#today'), line = pages[page] || [];
  masthead();
  $('#more').disabled = !line.length;
  if (!line.length) { box.innerHTML = `<p class="blank">${note || 'Fetching the news'}</p>`; return; }
  box.innerHTML = line.map((s, i) => `<button class="tile${i ? '' : ' lead'}${s.image ? '' : ' drawn'}${isRead(s) ? ' read' : ''}" data-id="${esc(s.id)}" style="${paint(s)}">
    <span class="pic">${s.image ? `<img src="${esc(s.image)}" alt="" referrerpolicy="no-referrer">` : art(s)}</span>
    <span class="words"><small>${topicOf(s).name}, ${ago(s.time).toLowerCase()}${s.follow?.length ? `. You follow ${esc(s.follow[0])}` : ''}</small><b>${esc(s.title)}</b><span class="gist">${esc(gist(s.summary))}</span><span class="go" aria-hidden="true">Read more</span></span></button>`).join('');
  $$('.tile', box).forEach((el, i) => {
    const img = $('img', el);
    if (!img) return;
    const draw = () => { el.classList.add('drawn'); $('.pic', el).innerHTML = art(line[i]); };
    img.onerror = draw;
    img.onload = () => { if (img.naturalWidth < (i ? 90 : 300)) draw(); };
  });
}
$('#today').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) open(b.dataset.id); };
$('#more').onclick = () => { if ($('#today').hidden || !reader.hidden) view('today'); else more(); };

/* Retro and Modern: the same page in two sets of clothes */
function masthead() {
  const { edition: ed } = state;
  $('#date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#ear').innerHTML = `<b>${ed.stories.length} stories</b><span>${ed.updated ? `Updated ${ago(ed.updated).toLowerCase()}` : 'Not updated yet'}</span>`;
  const n = {};
  for (const s of ed.stories) n[topicOf(s).id] = (n[topicOf(s).id] || 0) + 1;
  $('#strip').innerHTML = TOPICS.filter((t) => n[t.id] && !state.settings.hidden.includes(t.id)).map((t) => `<button data-t="${t.id}">${t.name}<b>${n[t.id]}</b></button>`).join('');
}
function look(name) {
  document.documentElement.dataset.look = name;
  $$('#look button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.to === name));
  // The day line lives in the masthead when there is one.
  $(name === 'retro' ? '#ear-day' : '#spot').prepend($('#glance'));
}
$('#look').onclick = (e) => { const b = e.target.closest('[data-to]'); if (b) { keep({ look: b.dataset.to }); look(b.dataset.to); } };
$('#strip').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { topic = b.dataset.t; max = 40; view('browse'); $('#list').scrollTop = 0; } };
$('#set-day').onclick = () => state.edition && settings('day');

/* Reading one story */
function open(id) {
  const s = story(id);
  if (!s) return;
  if (!isRead(s)) keep({ read: [...state.settings.read, id] });
  $$('.tile').forEach((t) => t.classList.toggle('read', t.dataset.id === id || t.classList.contains('read')));
  const words = explain(`${s.title} ${s.summary}`).slice(0, 2);
  const from = s.reports.find((r) => r.id === s.id)?.source || s.outlets[0];
  const others = s.reports.filter((r) => r.id !== s.id && r.url !== s.url).slice(0, 4);
  reader.style.cssText = paint(s);
  reader.innerHTML = `<div class="page"><div class="row"><span class="tag">${topicOf(s).name}</span><span class="soft">${esc(source(from))}, ${ago(s.time).toLowerCase()}</span><span style="flex:1"></span><button class="quiet" id="r-close">Close</button></div>
    <h1>${esc(s.title)}</h1>${s.image ? `<img src="${esc(s.image)}" alt="" referrerpolicy="no-referrer">` : ''}<div id="r-ai"></div>
    <div id="r-text">${s.summary ? `<p>${esc(s.summary)}</p>` : ''}<p class="soft" id="r-wait">Getting the full article</p></div>
    <div class="row"><button class="dark" id="r-open">Open the website</button><button id="r-save">${isSaved(s) ? 'Saved' : 'Save'}</button></div>
    ${words.map((w) => `<p class="soft"><strong>${esc(w.term)}:</strong> ${esc(w.note)}</p>`).join('')}
    ${others.length ? `<div><h2>Also covered by</h2><ul>${others.map((r) => `<li><button class="link" data-url="${esc(r.url)}">${esc(r.title)}</button> <span class="soft">${esc(source(r.source))}</span></li>`).join('')}</ul></div>` : ''}</div>`;
  reader.dataset.id = id;
  reader.hidden = false; reader.scrollTop = 0;
  const img = $('img', reader);
  if (img) img.onerror = () => img.remove();
  $('#r-close').onclick = close;
  $('#r-open').onclick = () => app.open(s.url);
  $('#r-save').onclick = (e) => {
    keep({ saved: isSaved(s) ? state.settings.saved.filter((x) => x.id !== id) : [s, ...state.settings.saved] });
    e.target.textContent = isSaved(s) ? 'Saved' : 'Save';
  };
  fullText(s);
  assistant(s);
  $$('[data-url]', reader).forEach((b) => { b.onclick = () => app.open(b.dataset.url); });
}
/* The recap: the same seven stories, a sentence each */
function recap(fresh) {
  if (fresh || !pages.length) deal();
  const line = pages[0];
  view('today');
  if (dialog.open) dialog.close();
  if (!line) return;
  const day = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  reader.style.cssText = '';
  reader.dataset.id = '';
  reader.innerHTML = `<div class="page"><div class="row"><span class="soft">${day}</span><span style="flex:1"></span><button class="quiet" id="r-say">Read aloud</button><button class="quiet" id="r-close">Close</button></div>
    <h1>Your recap</h1><div class="recap">${line.map((s) => `<button data-id="${esc(s.id)}" style="${paint(s)}"><i></i><span><b>${esc(s.title)}</b><span>${esc(gist(s.summary))}</span></span></button>`).join('')}</div></div>`;
  reader.hidden = false; reader.scrollTop = 0;
  $('#r-close').onclick = close;
  $$('.recap button', reader).forEach((b) => { b.onclick = () => { hush(); open(b.dataset.id); }; });
  $('#r-say').onclick = () => (speechSynthesis.speaking ? hush() : aloud());
}
function aloud() {
  const rows = $$('.recap button', reader), said = pages[0];
  $('#r-say').textContent = 'Stop';
  said.forEach((s, i) => {
    const u = new SpeechSynthesisUtterance(gist(s.summary).endsWith('…') ? s.title : `${s.title}. ${gist(s.summary)}`); // never read half a sentence
    u.lang = 'en';
    u.onstart = () => rows.forEach((r, k) => r.classList.toggle('now', k === i));
    u.onend = () => { if (i === said.length - 1) hush(); };
    speechSynthesis.speak(u);
  });
}
function hush() {
  speechSynthesis.cancel();
  if ($('#r-say')) $('#r-say').textContent = 'Read aloud';
  $$('.recap .now').forEach((r) => r.classList.remove('now'));
}
$('#recap').onclick = () => state.edition && recap(false);

const showing = (id) => !reader.hidden && reader.dataset.id === id;
async function fullText(s) {
  const blocks = await app.article(s.id).catch(() => null);
  if (!showing(s.id)) return;
  if (!blocks) { $('#r-wait').textContent = 'This one can only be read in full on its own website.'; return; }
  const tag = { p: 'p', h: 'h2', q: 'blockquote', code: 'pre' };
  $('#r-text').innerHTML = blocks.map((b) => (b.t === 'li' ? `<p class="li">${esc(b.text)}</p>` : `<${tag[b.t]}>${esc(b.text)}</${tag[b.t]}>`)).join('');
}

/* Sum up and ask */
async function assistant(s) {
  const ready = await app.aiReady().catch(() => false);
  if (!showing(s.id)) return;
  const el = $('#r-ai');
  if (!ready) {
    el.innerHTML = '<button class="quiet">Sum this up with AI</button>';
    $('button', el).onclick = () => settings('ai');
    return;
  }
  el.innerHTML = `<div class="talk"></div><form class="ask"><button type="button" class="quiet" id="ai-sum">Sum up</button><input id="ai-in" placeholder="Ask about this story" aria-label="Ask about this story" maxlength="2000" autocomplete="off"></form>`;
  const log = $('.talk', el), input = $('#ai-in'), sum = $('#ai-sum');
  const ask = async (question) => {
    const box = document.createElement('div');
    box.innerHTML = `${question ? `<b>${esc(question)}</b>` : ''}<p class="soft" role="status">Thinking</p>`;
    log.append(box);
    const out = $('p', box);
    let text = '';
    input.disabled = sum.disabled = true;
    hear = (m) => { if (m.id === s.id) { text += m.text; out.className = ''; out.textContent = text; } };
    try {
      const r = await app.aiAsk({ id: s.id, question });
      if (r.stopped) return;
      if (r.cut) out.textContent += '…';
      if (!text) out.textContent = 'No answer came back.';
      if (r.short) out.insertAdjacentHTML('afterend', '<small class="soft">From the short version. The full article could not be read here.</small>');
      if (!question) sum.remove();
    } catch (e) { out.className = 'err'; out.textContent = say(e); }
    input.disabled = sum.disabled = false;
    if (question && showing(s.id)) input.focus();
  };
  sum.onclick = () => ask(null);
  $('form', el).onsubmit = (e) => { e.preventDefault(); const q = input.value.trim(); if (q) { input.value = ''; ask(q); } };
}
let hear = () => {};

function close() {
  if (reader.hidden) return;
  app.aiEnd().catch(() => {});
  hush();
  reader.hidden = true;
  if (!$('#browse').hidden) browse();
}

/* Browse */
function browse() {
  if (topic === 'follow' && !state.settings.follow.length) topic = null;
  const topics = TOPICS.filter((t) => !state.settings.hidden.includes(t.id));
  $('#topics').innerHTML = `<button data-t="" aria-pressed="${!topic}">All</button>${state.settings.follow.length ? `<button data-t="follow" aria-pressed="${topic === 'follow'}">Following</button>` : ''}${topics.map((t) => `<button data-t="${t.id}" aria-pressed="${topic === t.id}"${topic === t.id ? ` style="${color(t)}"` : ''}>${t.name}</button>`).join('')}<button data-t="saved" aria-pressed="${topic === 'saved'}">Saved</button>`;
  let rows = topic === 'saved' ? state.settings.saved : state.edition.stories.filter((s) => topics.includes(topicOf(s)) && (!topic || (topic === 'follow' ? s.follow?.length : topicOf(s).id === topic)));
  const q = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (q.length) rows = rows.filter((s) => { const t = `${s.title} ${s.summary} ${s.outlets.map(source).join(' ')}`.toLowerCase(); return q.every((w) => t.includes(w)); });
  if (topic !== 'saved') rows = [...rows].sort((a, b) => b.time - a.time);
  $('#list').innerHTML = rows.slice(0, max).map((s) => `<button class="item${isRead(s) ? ' read' : ''}" data-id="${esc(s.id)}" style="${paint(s)}"><i title="${topicOf(s).name}"></i><span><b>${esc(s.title)}</b><small>${esc(source(s.outlets[0]))}, ${ago(s.time).toLowerCase()}</small></span>${s.image ? `<img src="${esc(s.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</button>`).join('')
    + (rows.length > max ? '<button id="list-more">Show more</button>' : '') || `<p class="empty">${q.length ? 'Nothing matches that search.' : topic === 'saved' ? 'Stories you save will be kept here.' : 'No stories yet.'}</p>`;
  $$('#list img').forEach((i) => { i.onerror = () => i.remove(); });
}
$('#topics').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { topic = b.dataset.t || null; max = 40; browse(); $('#list').scrollTop = 0; } };
$('#search').oninput = (e) => { query = e.target.value; max = 40; browse(); };
$('#list').onclick = (e) => {
  if (e.target.id === 'list-more') { max += 60; return browse(); }
  const b = e.target.closest('[data-id]');
  if (b) open(b.dataset.id);
};
function view(name) {
  hush();
  if (!reader.hidden) app.aiEnd().catch(() => {});
  reader.hidden = true;
  document.documentElement.dataset.page = name;
  for (const v of ['today', 'browse']) $('#' + v).hidden = v !== name;
  $$('[data-view]').forEach((b) => (b.dataset.view === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (name === 'browse') browse();
}
$$('[data-view]').forEach((b) => { b.onclick = () => {
  if (b.dataset.view === 'today' && page && !$('#today').hidden && reader.hidden) { page = 0; today(); }
  view(b.dataset.view);
}; });

/* Settings */
function settings(part) {
  const { settings: set, edition: ed } = state, open = $('#d-src', dialog)?.open;
  const check = (name, id, label, on) => `<label><input type="checkbox" name="${name}" value="${esc(id)}"${on ? ' checked' : ''}><span>${esc(label)}</span></label>`;
  dialog.innerHTML = `<div><h2>Settings</h2>
    <div><h3>Follow</h3><form class="add two" id="follow"><input id="follow-in" placeholder="React, Azure, Nvidia" aria-label="Topics to follow" maxlength="120"><button class="quiet">Add</button></form>
      ${set.follow.length ? `<div class="pills chips">${set.follow.map((t) => `<button class="quiet" data-unfollow="${esc(t)}" aria-label="Stop following ${esc(t)}">${esc(t)} ×</button>`).join('')}</div>` : ''}
      <label class="switch"><input type="checkbox" data-set="alerts"${set.alerts ? ' checked' : ''}><span>Alert me when something big happens on these</span></label></div>
    <div><h3>Every day</h3><label class="switch"><input type="checkbox" data-set="recap"${set.recap ? ' checked' : ''}><span>Tell me when my recap is ready, at</span><input type="time" id="recap-at" value="${esc(set.recapAt)}" aria-label="Recap time" required></label>
      <label class="switch"><input type="checkbox" data-set="background"${set.background ? ' checked' : ''}><span>Keep running by the clock when I close the window</span></label>
      <label class="switch"><input type="checkbox" data-set="atLogin"${set.atLogin ? ' checked' : ''}><span>Start with Windows</span></label>
      <p class="soft" id="bg-note"${set.background ? ' hidden' : ''}>Alerts and the recap need the app running, so they stop when you close it.</p></div>
    <div><h3>Colours</h3><div class="pills">${[['system', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, n]) => `<button data-theme="${k}" aria-pressed="${set.theme === k}">${n}</button>`).join('')}</div></div>
    <div><h3>Topics</h3><div class="checks">${TOPICS.map((t) => check('topic', t.id, t.name, !set.hidden.includes(t.id))).join('')}</div></div>
    <div id="extras"></div>
    <details id="d-src"${open ? ' open' : ''}><summary>Sources</summary><div class="checks">${ed.sources.map((s) => check('src', s.id, s.name + (ed.status[s.id]?.ok === false ? ' (not answering)' : ''), !set.off.includes(s.id))).join('')}</div></details>
    <div><h3>Add a feed</h3><form class="add" id="feed"><input id="feed-url" required placeholder="RSS address" aria-label="RSS address"><select id="feed-line" aria-label="Topic">${TOPICS.map((t) => `<option value="${t.id === 'tech' ? 'industry' : t.id}">${t.name}</option>`).join('')}</select><button class="quiet">Add</button></form><p id="feed-msg" role="status"></p>
    ${set.feeds.map((f) => `<button class="link" data-feed="${esc(f.id)}">Remove ${esc(f.name)}</button>`).join(' ')}</div>
    <div class="row"><button class="dark" id="done">Done</button><span class="soft">${ed.updated ? `Updated ${ago(ed.updated).toLowerCase()}` : 'Not updated yet'}</span></div></div>`;
  const off = (name) => $$(`[name=${name}]`, dialog).filter((c) => !c.checked).map((c) => c.value);
  const redo = async () => { state.edition = await app.edition(); refreshView(); };
  $$('[data-theme]', dialog).forEach((b) => { b.onclick = () => { keep({ theme: b.dataset.theme }); $$('[data-theme]', dialog).forEach((x) => x.setAttribute('aria-pressed', x === b)); }; });
  $$('[data-set]', dialog).forEach((c) => { c.onchange = () => { keep({ [c.dataset.set]: c.checked }); $('#bg-note').hidden = state.settings.background; }; });
  $('#recap-at').onchange = (e) => { if (e.target.value) keep({ recapAt: e.target.value }); };
  const follow = async (list) => {
    state.settings.follow = list;
    try { await app.save({ follow: list }); state.settings.follow = (await app.start()).settings.follow; await redo(); } catch (e) { console.error(e); }
    settings();
  };
  $('#follow').onsubmit = async (e) => {
    e.preventDefault();
    const add = $('#follow-in').value.split(',').map((t) => t.trim()).filter(Boolean);
    if (add.length) { await follow([...set.follow, ...add]); $('#follow-in').focus(); }
  };
  $$('[data-unfollow]', dialog).forEach((b) => { b.onclick = () => follow(set.follow.filter((t) => t !== b.dataset.unfollow)); });
  $$('[name=topic]', dialog).forEach((c) => { c.onchange = () => { keep({ hidden: off('topic') }); pages = []; refreshView(); }; });
  $$('[name=src]', dialog).forEach((c) => { c.onchange = async () => { keep({ off: off('src') }); await redo(); if (c.checked) refresh(); }; });
  $$('[data-feed]', dialog).forEach((b) => { b.onclick = async () => { keep({ feeds: set.feeds.filter((f) => f.id !== b.dataset.feed) }); await redo(); settings(); }; });
  $('#feed').onsubmit = async (e) => {
    e.preventDefault();
    const m = $('#feed-msg'), go = $('#feed button');
    m.className = 'soft'; m.textContent = 'Checking'; go.disabled = true;
    try {
      state.edition = await app.addFeed({ url: $('#feed-url').value.trim(), line: $('#feed-line').value });
      state.settings.feeds = (await app.start()).settings.feeds;
      refreshView(); settings();
    } catch (x) { m.className = 'err'; m.textContent = say(x); go.disabled = false; }
  };
  $('#done').onclick = () => dialog.close();
  extras($('#extras'), typeof part === 'string' ? part : null);
  if (!dialog.open) dialog.showModal();
}
$('#settings').onclick = () => state.edition && settings();
$('#glance').onclick = () => agenda(dialog);
dialog.addEventListener('close', () => { if (reader.dataset.id && !reader.hidden && $('#r-ai > button')) assistant(story(reader.dataset.id)); });

/* Keeping up to date. The page never changes under your eyes, only while you are away from it. */
function refreshView() {
  masthead();
  const away = document.hidden || !document.hasFocus();
  if (!pages.length || (away && reader.hidden && Date.now() - dealt > 30 * 60000)) { note = state.edition.updated ? 'You’ve read everything for now.' : 'No connection yet.'; deal(); }
  if (!$('#browse').hidden && reader.hidden) browse();
}
let busy = false;
async function refresh(turn) {
  if (busy) return;
  busy = true;
  try { state.edition = await app.refresh(); refreshView(); if (turn) deal(); } catch (e) { console.error(e); }
  busy = false;
}
addEventListener('keydown', (e) => {
  if (e.key === 'F5' || (e.ctrlKey && e.key === 'r')) { e.preventDefault(); refresh(true); return; }
  if (e.ctrlKey && e.key === 'k') { e.preventDefault(); view('browse'); $('#search').select(); return; }
  if (dialog.open || e.target.matches('input,select,webview')) return;
  if (e.key === 'Escape') { if (!reader.hidden) close(); else show(null); }
  if ($('#today').hidden || !reader.hidden) return;
  if (e.key === 'ArrowRight') more();
  if (e.key === 'ArrowLeft' && page) { page -= 1; today(); }
});

Object.assign(state, await app.start());
look(state.settings.look); mail(); whatsapp(); view('today');
if (Date.now() - state.edition.updated < 36e5) deal(); else today();
onPush((name, data) => {
  if (name === 'edition') { state.edition = data; refreshView(); }
  if (name === 'ai') hear(data);
  if (name === 'recap-ready') fresh = true;
  if (name === 'recap') { recap(fresh); fresh = false; }
  if (name === 'open') { if (dialog.open) dialog.close(); hush(); open(data); }
  if (name === 'panel') { if (dialog.open) dialog.close(); close(); show(data); }
});
glance();
setInterval(glance, 60000);
await refresh();
