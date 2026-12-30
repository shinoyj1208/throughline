// Followed topics, which stories deserve an alert, and when the recap is due. Pure functions.
const HOUR = 3600e3;

const cleanFollow = (list) => [...new Map((Array.isArray(list) ? list : []).map((t) => String(t).trim().slice(0, 40)).filter(Boolean).reverse().map((t) => [t.toLowerCase(), t])).values()].reverse().slice(0, 30);

/** Whole words only, so following "Java" does not bring in "JavaScript". */
function mentions(text, terms) {
  return terms.filter((t) => new RegExp(`(^|[^\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(text));
}

/** Big means more than one outlet has it, or developers are talking about it. */
const isBig = (s) => s.outlets.length > 1 || s.points >= 100;

/** New, big stories with a followed topic in the headline that have not been alerted before. */
function alertsFor(stories, { follow, alerted, now = Date.now() }) {
  const done = new Set(alerted);
  return stories.filter((s) => now - s.time < 12 * HOUR && isBig(s) && mentions(s.title, follow).length && !s.reports.some((r) => done.has(r.id)));
}

const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

function recapPassed(now, at) {
  const [h, m] = at.split(':').map(Number);
  return now - new Date(now).setHours(h, m, 0, 0);
}
/** Due once a day from the chosen time. If the PC was off, it can arrive up to six hours late. */
function recapDue({ recap, recapAt, lastRecap, now = Date.now() }) {
  if (!recap || lastRecap === dayOf(now)) return false;
  const late = recapPassed(now, recapAt);
  return late >= 0 && late < 6 * HOUR;
}

module.exports = { cleanFollow, mentions, alertsFor, recapDue, recapPassed, dayOf };
