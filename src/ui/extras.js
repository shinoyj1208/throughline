import { $, $$, esc, state, say } from './core.js';
import { glance } from './glance.js';

const KEYS = 'https://platform.claude.com/settings/keys';
const HELP = {
  google: ['Google Calendar', 'https://calendar.google.com/calendar/u/0/r/settings', 'Pick your calendar on the left, then copy “Secret address in iCal format”.'],
  outlook: ['Outlook', 'https://outlook.live.com/calendar/0/options/calendar/SharedCalendars', 'Under “Publish a calendar”, publish yours and copy the ICS link.'],
};

/** The weather, calendar and AI parts of Settings. */
export async function extras(el, open) {
  const [ai, day] = await Promise.all([app.aiReady().catch(() => false), app.glance().catch(() => ({ calendar: false }))]);
  if (!el.isConnected) return;
  const { city } = state.settings;
  el.innerHTML = `<details${open === 'day' ? ' open' : ''}><summary>Weather and calendar</summary><div class="in">
      ${city ? `<div class="row"><span>Weather for ${esc(city.name)}</span><button class="quiet" id="x-city-off">Remove</button></div>`
    : '<form class="add two" id="x-city"><input id="x-city-in" required placeholder="Your city" aria-label="Your city" maxlength="80"><button class="quiet">Find</button></form><div class="pills" id="x-cities"></div>'}
      ${day.calendar ? '<div class="row"><span>Your calendar is connected</span><button class="quiet" id="x-cal-off">Remove</button></div>'
    : `<form class="add two" id="x-cal"><input id="x-cal-in" type="password" required placeholder="Private calendar link" aria-label="Private calendar link" autocomplete="off"><button class="quiet">Connect</button></form>
      ${Object.entries(HELP).map(([k, [name, , how]]) => `<p class="soft"><button type="button" class="link" data-help="${k}"><u>${name}</u></button>: ${how}</p>`).join('')}`}
      <p class="err" id="x-day-err" role="alert"></p><p class="soft">Weather by Open-Meteo, which receives your city’s position. The calendar link is encrypted on this PC and only read.</p></div></details>
    <details id="d-ai"${open === 'ai' ? ' open' : ''}><summary>AI summaries and questions</summary><div class="in">
      ${ai ? '<div class="row"><span>Your key is working</span><button class="quiet" id="x-ai-off">Remove</button></div>'
    : '<form class="add two" id="x-ai"><input id="x-ai-in" type="password" required placeholder="Claude API key" aria-label="Claude API key" autocomplete="off"><button class="quiet">Add</button></form><p class="soft"><button type="button" class="link" id="x-ai-help"><u>Get a key</u></button> from Anthropic. It is pay as you go.</p>'}
      <p class="err" id="x-ai-err" role="alert"></p><p class="soft">Nothing is sent until you press Sum up or ask something. Then the article and your question go to Anthropic. The key is encrypted on this PC.</p></div></details>`;
  const again = (part) => { extras(el, part); glance(); };
  const run = (form, err, busy, work) => {
    if (!$(form)) return;
    $(form).onsubmit = async (e) => {
      e.preventDefault();
      const go = $('button', $(form)), was = go.textContent;
      go.disabled = true; go.textContent = busy; $(err).textContent = '';
      try { await work($('input', $(form)).value.trim()); } catch (x) { if ($(err)) $(err).textContent = say(x); }
      if (go.isConnected) { go.disabled = false; go.textContent = was; }
    };
  };
  run('#x-city', '#x-day-err', 'Finding', async (name) => {
    const found = await app.findCity(name);
    if (!found.length) throw new Error('No city by that name was found.');
    $('#x-cities').innerHTML = found.map((c, i) => `<button type="button" class="quiet" data-c="${i}">${esc(c.name)}${c.area ? `, ${esc(c.area)}` : ''}</button>`).join('');
    $$('#x-cities button').forEach((b) => { b.onclick = async () => { state.settings.city = await app.setCity(found[+b.dataset.c]); again('day'); }; });
  });
  run('#x-cal', '#x-day-err', 'Checking', async (link) => { await app.setCalendar(link); again('day'); });
  run('#x-ai', '#x-ai-err', 'Checking', async (key) => { await app.aiKey(key); again('ai'); });
  const off = (id, work, part) => { if ($(id)) $(id).onclick = async () => { await work(); again(part); }; };
  off('#x-city-off', async () => { state.settings.city = await app.setCity(null); }, 'day');
  off('#x-cal-off', () => app.setCalendar(null), 'day');
  off('#x-ai-off', () => app.aiKey(null), 'ai');
  $$('[data-help]', el).forEach((b) => { b.onclick = () => app.open(HELP[b.dataset.help][1]); });
  if ($('#x-ai-help')) $('#x-ai-help').onclick = () => app.open(KEYS);
  if (open) $(open === 'ai' ? '#d-ai' : 'details', el).scrollIntoView({ block: 'center' });
}
