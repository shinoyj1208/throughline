import test from 'node:test';
import assert from 'node:assert';
import { layoutMap, yAt, HOUR } from '../src/ui/layout.js';

const lines = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
const stories = Array.from({ length: 160 }, (_, i) => ({ id: 's' + i, title: 'word '.repeat(4 + (i % 9)), time: ((i * 7919) % 2400) / 100 * HOUR, line: 'abcd'[i % 4], also: i % 5 ? null : 'abcd'[(i + 1) % 4], outlets: i % 7 ? ['x'] : ['x', 'y'], heat: i % 5, rank: 200 - i }));
const map = layoutMap({ stories, lines, from: 0, to: 24 * HOUR, pxPerHour: 60, gap: 80, top: 60, measure: (t) => t.length * 7 });

test('labels never overlap each other, a line or another station', () => {
  const labels = map.nodes.filter((n) => n.label).map((n) => ({ n, ...n.label }));
  assert.ok(labels.length > 15);
  labels.forEach((p, i) => labels.slice(i + 1).forEach((q) => assert.ok(!(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h))));
  for (const l of labels) {
    for (const t of map.tracks) for (let x = l.x; x <= l.x + l.w; x += 4) { const y = yAt(t, x); assert.ok(y <= l.y || y >= l.y + l.h); }
  }
});
test('bends are 45 degrees and only run forwards', () => {
  let bends = 0;
  for (const { points } of map.tracks) for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0], dy = Math.abs(points[i][1] - points[i - 1][1]);
    assert.ok(dx >= 0);
    if (dy) { bends++; assert.ok(Math.abs(dx - dy) < 1e-6); }
  }
  assert.ok(bends > 0);
});
test('every station sits on its own line', () => {
  for (const n of map.nodes) assert.ok(Math.abs(yAt(map.tracks.find((t) => t.id === n.s.line), n.x) - n.y) < 1e-6);
});
