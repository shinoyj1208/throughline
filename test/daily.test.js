const test = require('node:test');
const assert = require('node:assert');
const { cleanFollow, mentions, alertsFor, recapDue, dayOf } = require('../src/engine/daily');
const at = (h, m = 0, d = 29) => +new Date(2026, 11, d, h, m);

test('follow matches whole words, any case, and symbols', () => {
  assert.deepEqual(mentions('JavaScript gets faster', ['Java']), []);
  assert.deepEqual(mentions('New C++ and .NET releases, says azure', ['C++', '.net', 'Azure']), ['C++', '.net', 'Azure']);
  assert.deepEqual(cleanFollow([' React ', 'react', '', 'Go']), ['React', 'Go']);
});
test('alerts only for new, big, followed stories, once', () => {
  const s = (id, more) => ({ id, title: 'Azure outage', time: at(9), outlets: ['a', 'b'], points: 0, reports: [{ id }], ...more });
  const list = [s('1'), s('2', { outlets: ['a'] }), s('3', { time: at(9, 0, 27) }), s('4', { title: 'Other' }), s('5'), s('6', { outlets: ['a'], points: 150 })];
  assert.deepEqual(alertsFor(list, { follow: ['azure'], alerted: ['5'], now: at(10) }).map((x) => x.id), ['1', '6']);
  assert.deepEqual(alertsFor([s('9', { reports: [{ id: 'old' }, { id: '9' }] })], { follow: ['azure'], alerted: ['old'], now: at(10) }), []);
  assert.deepEqual(alertsFor(list, { follow: [], alerted: [], now: at(10) }), []);
});
test('recap: once a day, from its time, up to six hours late', () => {
  const r = (now, more) => recapDue({ recap: true, recapAt: '08:00', lastRecap: null, now, ...more });
  assert.equal(r(at(7, 59)), false);
  assert.equal(r(at(8)), true);
  assert.equal(r(at(13, 59)), true);
  assert.equal(r(at(14)), false);
  assert.equal(r(at(9), { lastRecap: dayOf(at(9)) }), false);
  assert.equal(r(at(9), { lastRecap: dayOf(at(9, 0, 28)) }), true);
  assert.equal(r(at(9), { recap: false }), false);
});
