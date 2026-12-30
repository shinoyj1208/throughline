import { $, $$, esc, state, line, paint, source, ago, plural, visible, isRead, isSaved, emit } from './core.js';
import { explain } from './glossary.js';

const page = $('#journey');
let stops = [], i = 0, voice = false;

export function plan(stories, count, only) {
  // Best story first, but no line may take more than a third of the ride while others still have news.
  const pool = stories.filter((s) => only.includes(s.line) && !isRead(s) && s.summary);
  const cap = Math.max(1, Math.ceil(count / Math.min(3, only.length || 1)));
  const used = {}, picked = [];
  for (const s of pool) { if (picked.length === count) break; if ((used[s.line] || 0) < cap) { picked.push(s); used[s.line] = (used[s.line] || 0) + 1; } }
  const order = state.edition.lines.map((l) => l.id);
  return picked.sort((a, b) => order.indexOf(a.line) - order.indexOf(b.line) || b.rank - a.rank);
}

export function choose() {
  const d = $('#dialog'), lines = state.edition.lines.filter((l) => !state.settings.hidden.includes(l.id));
  const tech = lines.filter((l) => l.tech).map((l) => l.id);
  d.innerHTML = `<form method="dialog" class="sheet"><h2>Where do you want to go?</h2><p>A ride takes you through the biggest stories you have not read, one at a time, and then it ends.</p>
    <fieldset><h3>Lines</h3><div class="row"><button type="button" class="line" data-set="tech">Tech only</button><button type="button" class="line" data-set="all">Everything</button></div>
    <div class="sources">${lines.map((l) => `<label><input type="checkbox" name="l" value="${l.id}" checked>${esc(l.name)}</label>`).join('')}</div></fieldset>
    <fieldset><h3>Stops</h3><div class="seg" style="justify-self:start">${[5, 8, 12].map((n) => `<button type="button" data-n="${n}" aria-pressed="${n === 8}">${n}</button>`).join('')}</div>
    <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="aloud"${voice ? ' checked' : ''}>Read it aloud to me</label></fieldset>
    <p class="err" hidden>There are no unread stories on those lines right now.</p>
    <div class="row"><button type="button" class="solid" id="go">Start the ride</button><button value="x" class="line">Cancel</button></div></form>`;
  let n = 8;
  $$('[data-n]', d).forEach((b) => { b.onclick = () => { n = +b.dataset.n; $$('[data-n]', d).forEach((x) => x.setAttribute('aria-pressed', x === b)); }; });
  $$('[data-set]', d).forEach((b) => { b.onclick = () => $$('[name=l]', d).forEach((c) => { c.checked = b.dataset.set === 'all' || tech.includes(c.value); }); });
  $('#go').onclick = () => {
    const only = $$('[name=l]:checked', d).map((c) => c.value);
    stops = plan(visible(), n, only);
    if (!stops.length) { $('.err', d).hidden = false; return; }
    voice = $('#aloud').checked; i = 0; d.close(); page.hidden = false; show();
  };
  d.showModal();
}

function speak(s) {
  speechSynthesis.cancel();
  if (!voice) return;
  const u = new SpeechSynthesisUtterance(`${s.title}. ${s.summary}`);
  u.lang = 'en';
  u.onend = () => { if (voice && !page.hidden && stops[i] === s) move(1); };
  speechSynthesis.speak(u);
}
function move(d) { i = Math.max(0, Math.min(stops.length, i + d)); show(); }
export function leave() { if (page.hidden) return; speechSynthesis.cancel(); page.hidden = true; emit('refreshView'); }

function show() {
  const s = stops[i];
  page.style.cssText = paint((s || stops.at(-1)).line);
  const rail = `<div class="drag"></div><div class="rail"><ol class="stops">${stops.map((x, k) => `<li class="${k < i ? 'done' : k === i ? 'here' : ''}"><button data-k="${k}"${k === i ? ' aria-current="step"' : ''}>${esc(x.title)}</button></li>`).join('')}</ol></div>`;
  if (!s) {
    speechSynthesis.cancel();
    const lines = [...new Set(stops.map((x) => line(x.line).name))];
    page.innerHTML = `${rail}<div class="stage"><h2>End of the line</h2><p>You are up to date on ${plural(stops.length, 'story', 'stories')} from ${esc(lines.join(', '))}. Anything you skipped past is in the list on the left.</p><div class="row"><button class="go" data-do="leave">Back to the dashboard</button><button data-do="again">Take another ride</button></div></div>`;
  } else {
    emit('seen', s.id);
    const words = explain(`${s.title} ${s.summary}`).slice(0, 2);
    page.innerHTML = `${rail}<div class="stage"><p>${esc(line(s.line).name)}${s.also ? `, change here for ${esc(line(s.also).name)}` : ''}. ${esc(s.outlets.map(source).join(', '))}, ${ago(s.time)}</p><h2>${esc(s.title)}</h2><p>${esc(s.summary)}</p>${words.map((w) => `<p><strong>${esc(w.term)}:</strong> ${esc(w.note)}</p>`).join('')}
      <div class="row"><button class="go" data-do="next">${i === stops.length - 1 ? 'Finish' : 'Next stop'}</button>${i ? '<button data-do="back">Back</button>' : ''}<button data-do="open">Read the original</button><button data-do="save">${isSaved(s) ? 'Saved' : 'Save'}</button><button data-do="voice">${voice ? 'Stop reading aloud' : 'Read aloud'}</button><button data-do="leave">Leave</button></div></div>`;
    speak(s);
  }
  $$('[data-k]', page).forEach((b) => { b.onclick = () => { i = +b.dataset.k; show(); }; });
  $('.go', page).focus({ focusVisible: false });
}
page.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (!b) return;
  const s = stops[i];
  ({ next: () => move(1), back: () => move(-1), leave, again: () => { leave(); choose(); }, open: () => app.open(s.url),
    save: () => { emit('save', s.id); b.textContent = isSaved(s) ? 'Saved' : 'Save'; },
    voice: () => { voice = !voice; b.textContent = voice ? 'Stop reading aloud' : 'Read aloud'; speak(s); } })[b.dataset.do]();
});
addEventListener('keydown', (e) => {
  if (page.hidden) return;
  if (e.key === 'ArrowRight') move(1);
  else if (e.key === 'ArrowLeft') move(-1);
  else if (e.key === 'Escape') leave();
});
