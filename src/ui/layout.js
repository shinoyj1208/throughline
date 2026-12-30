// Map geometry with no DOM: where each line runs, where stories sit, which labels fit.
export const HOUR = 3600e3;
const LABEL_W = 186, LH = 16;

/** Height of a line at x. `bends` are sorted [x, y] corners. */
export function yAt(track, x) {
  const p = track.points;
  for (let i = 1; i < p.length; i++) if (x <= p[i][0]) {
    const [x0, y0] = p[i - 1], [x1, y1] = p[i];
    return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return p[p.length - 1][1];
}

export function layoutMap({ stories, lines, from, to, pxPerHour, gap, top, measure }) {
  const width = ((to - from) / HOUR) * pxPerHour;
  const X = (t) => ((t - from) / HOUR) * pxPerHour;
  const row = new Map(lines.map((l, i) => [l.id, i]));
  const home = (id) => top + row.get(id) * gap;
  const shown = stories.filter((s) => row.has(s.line) && s.time >= from).sort((a, b) => b.rank - a.rank);

  // Interchanges: where a story belongs to two lines, the second line bends over to meet the first.
  const bends = new Map(lines.map((l) => [l.id, []]));
  const pinned = new Map(lines.map((l) => [l.id, []]));
  const free = (list, a, b) => list.every(([c, d]) => b < c || a > d);
  const meets = new Map();
  for (const s of shown) {
    if (!s.also || !row.has(s.also)) continue;
    const x = X(s.time), step = row.get(s.line) - row.get(s.also);
    if (Math.abs(step) > 2) continue;
    const y = home(s.line) - Math.sign(step) * 9;
    const run = Math.abs(y - home(s.also)), a = x - run - 26, b = x + run + 26;
    if (a < 0 || b > width) continue;
    if (!free(bends.get(s.also).map((d) => [d.a - 12, d.b + 12]), a, b) || !free(pinned.get(s.also), a, b) || !free(bends.get(s.line).map((d) => [d.a, d.b]), x - 40, x + 40)) continue;
    bends.get(s.also).push({ a, b, run, y });
    pinned.get(s.line).push([x - 40, x + 40]);
    meets.set(s.id, y);
  }
  const tracks = new Map(lines.map((l) => {
    const y = home(l.id), points = [[-400, y]];
    for (const d of bends.get(l.id).sort((p, q) => p.a - q.a)) points.push([d.a, y], [d.a + d.run, d.y], [d.b - d.run, d.y], [d.b, y]);
    points.push([width, y]);
    return [l.id, { id: l.id, points }];
  }));

  const nodes = [];
  for (const s of shown) {
    const x = Math.min(X(s.time), width - 4), y = yAt(tracks.get(s.line), x);
    const many = s.outlets.length > 1, r = many ? 10 : 5.5;
    if (nodes.some((n) => Math.abs(n.x - x) < n.r + r + 1 && Math.abs(n.y - y) < n.r + r)) continue; // appears on zooming in
    nodes.push({ s, x, y, r, many, meet: meets.get(s.id) ?? null });
  }

  const boxes = [];
  const all = [...tracks.values()];
  for (const n of nodes) {
    const big = n.many || n.s.heat > 3.2;
    const rows = Math.min(3, Math.ceil(measure(n.s.title, big) / (LABEL_W * 0.88)));
    const w = rows === 1 ? Math.min(LABEL_W, measure(n.s.title, big) + 8) : LABEL_W, h = rows * LH;
    const lo = Math.max(n.y, n.meet ?? n.y) + n.r + 4, hi = Math.min(n.y, n.meet ?? n.y) - n.r - 4 - h;
    for (const [lx, ly] of [[n.x - 6, lo], [n.x - 6, hi], [n.x - w + 8, lo], [n.x - w + 8, hi]]) {
      const box = { x: lx, y: ly, w, h };
      if (lx < 0 || ly < 24 || lx + w > width + 40) continue;
      if (boxes.some((b) => lx < b.x + b.w + 12 && b.x < lx + w + 12 && ly < b.y + b.h + 3 && b.y < ly + h + 3)) continue;
      if (nodes.some((o) => o !== n && o.x + o.r > lx && o.x - o.r < lx + w && o.y + o.r > ly && o.y - o.r < ly + h)) continue;
      let crossed = false;
      for (const t of all) for (let q = lx; q <= lx + w && !crossed; q += 8) { const y = yAt(t, q); crossed = y > ly - 5 && y < ly + h + 5; }
      if (crossed) continue;
      boxes.push(box);
      n.label = { ...box, rows, big };
      break;
    }
  }
  return { width, tracks: all, nodes, X };
}
