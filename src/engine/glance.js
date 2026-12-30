// Weather and the next meetings.
const ICAL = require('ical.js').default || require('ical.js');

const getJson = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error('The weather service did not answer.');
  return res.json();
};

async function findCity(name) {
  const { results = [] } = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=5&name=${encodeURIComponent(name)}`);
  return results.map((r) => ({ name: r.name, area: [r.admin1, r.country].filter((x) => x && x !== r.name).join(', '), lat: r.latitude, lon: r.longitude }));
}

function sky(code) {
  if (code === 0) return 'clear';
  if (code <= 2) return 'partly cloudy';
  if (code === 3) return 'cloudy';
  if (code <= 48) return 'fog';
  if (code <= 57) return 'drizzle';
  if (code <= 67 || (code >= 80 && code <= 82)) return 'rain';
  if (code <= 77 || code === 85 || code === 86) return 'snow';
  return 'thunderstorms';
}

async function weather(city, fahrenheit) {
  const d = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${+city.lat}&longitude=${+city.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=auto${fahrenheit ? '&temperature_unit=fahrenheit' : ''}`);
  return { city: city.name, now: Math.round(d.current.temperature_2m), sky: sky(d.current.weather_code), high: Math.round(d.daily.temperature_2m_max[0]), low: Math.round(d.daily.temperature_2m_min[0]), rain: d.daily.precipitation_probability_max[0] };
}

/** Events between two times, with repeats worked out, moved ones moved and cancelled ones gone. */
function eventsBetween(ics, from, to) {
  let root;
  try { root = new ICAL.Component(ICAL.parse(ics)); } catch { throw new Error('That link is not a calendar.'); }
  if (root.name !== 'vcalendar') throw new Error('That link is not a calendar.');
  const zones = new Map(root.getAllSubcomponents('vtimezone').map((z) => { const t = new ICAL.Timezone(z); return [t.tzid, t]; }));
  const ms = (time, prop) => {
    if (time.isDate) return +new Date(time.year, time.month - 1, time.day);
    const tzid = prop?.getParameter('tzid');
    if (tzid && zones.has(tzid)) { const t = time.clone(); t.zone = zones.get(tzid); return t.toUnixTime() * 1000; }
    if (tzid && time.zone === ICAL.Timezone.localTimezone) return inZone(time, tzid);
    return +time.toJSDate();
  };
  const all = root.getAllSubcomponents('vevent');
  const moved = new Map();
  for (const c of all) if (c.hasProperty('recurrence-id')) {
    const uid = c.getFirstPropertyValue('uid');
    if (!moved.has(uid)) moved.set(uid, new Map());
    moved.get(uid).set(ms(c.getFirstPropertyValue('recurrence-id'), c.getFirstProperty('recurrence-id')), c);
  }
  const out = [];
  const add = (c, start, length, allDay) => {
    if (c.getFirstPropertyValue('status') === 'CANCELLED' || start + length <= from || start >= to) return;
    out.push({ title: c.getFirstPropertyValue('summary') || 'Busy', start, end: start + length, allDay, place: c.getFirstPropertyValue('location') || '' });
  };
  const span = (c) => {
    const p = c.getFirstProperty('dtstart'), s = p.getFirstValue(), start = ms(s, p), e = c.getFirstProperty('dtend');
    const d = c.getFirstPropertyValue('duration');
    return { s, p, start, length: e ? ms(e.getFirstValue(), e) - start : d ? d.toSeconds() * 1000 : s.isDate ? 864e5 : 0 };
  };
  for (const c of all) {
    if (!c.hasProperty('dtstart')) continue;
    const { s, p, start, length } = span(c);
    if (c.hasProperty('recurrence-id')) { add(c, start, length, s.isDate); continue; }
    if (!c.hasProperty('rrule') && !c.hasProperty('rdate')) { add(c, start, length, s.isDate); continue; }
    const except = moved.get(c.getFirstPropertyValue('uid'));
    const steps = new ICAL.RecurExpansion({ component: c, dtstart: s });
    for (let n = 0, t; n < 20000 && (t = steps.next()); n++) {
      const at = ms(t, p);
      if (at >= to) break;
      if (!except?.has(at)) add(c, at, length, s.isDate);
    }
  }
  return out.sort((a, b) => b.allDay - a.allDay || a.start - b.start);
}

/** Local clock time in a named zone the calendar did not define itself. */
function inZone(time, tzid) {
  const wall = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tzid, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    const offset = (t) => { const o = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, +x.value])); return Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - t; };
    return wall - offset(wall - offset(wall));
  } catch { return +time.toJSDate(); }
}

function calendarUrl(link) {
  let u;
  try { u = new URL(String(link).trim().replace(/^webcals?:/i, 'https:')); } catch { throw new Error('That is not a web address.'); }
  if (u.protocol !== 'https:') throw new Error('The link must start with https.');
  return u.href;
}
async function readCalendar(url) {
  let res;
  try { res = await fetch(url, { signal: AbortSignal.timeout(20000) }); } catch { throw new Error('The calendar could not be reached.'); }
  if (!res.ok) throw new Error('The calendar link did not work. Check that you copied all of it.');
  const text = await res.text();
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) throw new Error('That link is not a calendar. Use the one that ends in .ics.');
  return text;
}
function agenda(ics, now = Date.now()) {
  const day = new Date(now);
  return eventsBetween(ics, new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime(), new Date(day.getFullYear(), day.getMonth(), day.getDate() + 2).getTime());
}

module.exports = { findCity, weather, sky, eventsBetween, agenda, calendarUrl, readCalendar };
