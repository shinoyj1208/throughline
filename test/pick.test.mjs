import test from 'node:test';
import assert from 'node:assert';
import { pick, topicOf, gist } from '../src/ui/pick.js';
const now = 1e12;
const s = (id, line, rank, more = {}) => ({ id, line, rank, summary: 'x', image: null, time: now - 1000, ...more });
const many = ['sport', 'world', 'business', 'science', 'ai', 'code', 'cloud', 'systems', 'industry', 'security'].flatMap((l, i) => [0, 1, 2, 3].map((k) => s(l + k, l, 20 - i - k)));

test('seven stories, mostly tech, no topic more than twice, no neighbours alike', () => {
  const got = pick(many, { now }).map((x) => topicOf(x));
  assert.equal(got.length, 7);
  assert.ok(got.filter((t) => t.tech).length >= 4);
  for (const t of got) assert.ok(got.filter((x) => x === t).length <= 2);
  got.forEach((t, i) => assert.ok(!i || got[i - 1] !== t));
});
test('skips read, hidden, old and headline-only stories', () => {
  const got = pick([s('a', 'ai', 9), s('b', 'ai', 8), s('c', 'sport', 7), s('d', 'ai', 6, { summary: '' }), s('e', 'ai', 5, { time: now - 1e9 })], { now, read: ['a'], hidden: ['sport'] });
  assert.deepEqual(got.map((x) => x.id), ['b']);
});
test('fills up from one topic when that is all there is', () => assert.equal(pick(many.filter((x) => x.line === 'ai').concat(many.filter((x) => x.line === 'code')), { now }).length, 7));

test('followed stories come first, three at most', () => {
  const got = pick([...many, ...[1, 2, 3, 4].map((k) => s('f' + k, 'sport', k, { follow: ['x'] }))], { now });
  assert.deepEqual(got.slice(0, 3).map((x) => x.id), ['f4', 'f3', 'f2']);
  assert.equal(got.length, 7);
  assert.ok(!got.slice(3).some((x) => x.follow && x.id !== 'f1'));
});
test('gist takes one sentence and survives abbreviations', () => {
  assert.equal(gist('The U.S. agency said on Monday that the flaw was fixed. More details follow soon.'), 'The U.S. agency said on Monday that the flaw was fixed.');
  assert.equal(gist('Short one'), 'Short one');
  assert.ok(gist('word '.repeat(90)).length < 182);
});
