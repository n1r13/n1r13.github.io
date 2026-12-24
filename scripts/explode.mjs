// Works out how the parts of an assembly move in an exploded view.
//
// It takes the assembly apart the way a person would: find a part that can slide out along
// an axis without hitting the others, remove it, and repeat. Parts that lock each other
// together move as a group. The largest part stays where it is.
const GRID = 28;          // samples across a part when checking what is in its way
const OVERLAP_OK = 0.2;   // ignore small clashes, such as a screw drawn larger than its hole
const MAX_PARTS = 400;    // above this, use a simple outward spread to keep builds quick
// Directions in the order we prefer them: up, front, right, down, back, left.
const DIRECTIONS = [[1, 1], [2, 1], [0, 1], [1, -1], [2, -1], [0, -1]];

/** `parts` is a list of parts, each a list of { position, index }. Returns one [x, y, z] move per part. */
export function explode(parts, onlyAxis = null) {
  const items = parts.map((meshes) => ({ meshes, ...bounds(meshes), move: [0, 0, 0] }));
  const n = items.length;
  if (n < 2) return items.map((i) => i.move);
  const lo = [0, 1, 2].map((k) => Math.min(...items.map((i) => i.min[k])));
  const hi = [0, 1, 2].map((k) => Math.max(...items.map((i) => i.max[k])));
  const size = Math.hypot(...hi.map((h, k) => h - lo[k]));
  const gap = size * 0.07;
  const directions = DIRECTIONS.filter(([axis]) => onlyAxis === null || axis === onlyAxis);
  if (n > MAX_PARTS) return spread(items, lo, hi, onlyAxis);

  // hits[d][a] lists the parts that a runs into when it moves in direction d.
  const hits = directions.map(() => items.map(() => []));
  for (const axis of new Set(directions.map(([a]) => a))) {
    for (let a = 0; a < n; a++) {
      const window = heightWindow(items[a], axis);
      for (let b = 0; b < n; b++) {
        if (a === b || shared(items[a], items[b], axis) <= 0) continue;
        const [forward, back] = blocked(window, items[b], size * 1e-4);
        directions.forEach(([ax, sign], d) => {
          if (ax === axis && (sign > 0 ? forward : back) > OVERLAP_OK) hits[d][a].push(b);
        });
      }
    }
  }

  const volume = ({ min, max }) => max.reduce((v, m, k) => v * (m - min[k] + size * 1e-3), 1);
  const volumes = items.map(volume);
  const core = volumes.indexOf(Math.max(...volumes));
  const twins = findTwins(items, size);
  const left = new Set(items.keys());
  const steps = [];
  while (left.size > 1) {
    let best = null;
    directions.forEach(([axis, sign], d) => {
      for (const a of left) {
        if (a === core) continue;
        // Copies of one part, such as a ring of bolts, leave together when nothing stops them.
        const set = twins[a].filter((i) => left.has(i) && i !== core);
        if (set.length > 1 && set[0] !== a && pushedBy(set, hits[d], left, core)?.length === set.length) continue;
        let group = pushedBy(set, hits[d], left, core);
        if (group?.length !== set.length) group = pushedBy([a], hits[d], left, core);
        if (!group) continue;
        const kinds = new Set(group.map((i) => twins[i])).size;
        const bulk = group.reduce((v, i) => v + volumes[i], 0);
        const rest = [...left].filter((i) => !group.includes(i));
        const travel = clearance(items, group, rest, axis, sign);
        const better = !best || kinds < best.kinds
          || (kinds === best.kinds && (bulk < best.bulk * 0.999
            || (bulk <= best.bulk * 1.001 && travel < best.travel - size * 1e-3)));
        if (better) best = { group, kinds, axis, sign, bulk, travel };
      }
    });
    if (!best) break; // everything left is locked together, so it stays as one piece
    best.group.forEach((i) => left.delete(i));
    steps.push(best);
  }
  if (!steps.length) return spread(items, lo, hi, onlyAxis);

  // Put the parts back in reverse order, leaving a gap each time.
  const placed = [...left];
  for (const { group, axis, sign } of steps.reverse()) {
    const host = findHost(items, group, placed, gap * 0.2);
    const base = host === undefined ? [0, 0, 0] : [...items[host].move];
    base[axis] = 0;
    for (const i of group) items[i].move = [...base];
    const travel = Math.max(0, clearance(items, group, placed, axis, sign)) + gap;
    for (const i of group) items[i].move[axis] = sign * travel;
    placed.push(...group);
  }
  return items.map((i) => i.move);
}

function bounds(meshes) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { position } of meshes) for (let i = 0; i < position.length; i++) {
    const k = i % 3;
    if (position[i] < min[k]) min[k] = position[i];
    if (position[i] > max[k]) max[k] = position[i];
  }
  return { min, max };
}

const across = (axis) => [(axis + 1) % 3, (axis + 2) % 3];

// How much of the smaller part's outline the two share, seen along `axis`. 0 is none, 1 is all.
function shared(a, b, axis) {
  let part = 1;
  for (const k of across(axis)) {
    const overlap = Math.min(a.max[k] + a.move[k], b.max[k] + b.move[k]) - Math.max(a.min[k] + a.move[k], b.min[k] + b.move[k]);
    if (overlap <= 0) return 0;
    part *= overlap / (Math.min(a.max[k] - a.min[k], b.max[k] - b.min[k]) || 1);
  }
  return part;
}

// How far `group` must travel to be past every part of `others` that lies in its path.
function clearance(items, group, others, axis, sign) {
  let travel = -Infinity;
  for (const a of group) for (const b of others) {
    if (shared(items[a], items[b], axis) < 0.12) continue;
    const [A, B] = [items[a], items[b]];
    travel = Math.max(travel, sign > 0 ? B.max[axis] + B.move[axis] - A.min[axis] : A.max[axis] - B.min[axis] - B.move[axis]);
  }
  return travel === -Infinity ? 0 : travel;
}

// Everything that has to move along when the `start` parts move, or null if that includes the core.
function pushedBy(start, hits, left, core) {
  const group = new Set(start);
  for (const a of group) for (const b of hits[a]) {
    if (!left.has(b)) continue;
    if (b === core) return null;
    group.add(b);
  }
  return [...group];
}

// Groups copies of the same part, recognised by their volume and surface area. Copies share one list.
export function findTwins(items, size) {
  const lists = [];
  return items.map(({ meshes }, i) => {
    let volume = 0, area = 0;
    for (const { position: p, index } of meshes) for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
      const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const [vx, vy, vz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      area += Math.hypot(x, y, z) / 2;
      volume += (p[a] * x + p[a + 1] * y + p[a + 2] * z) / 6;
    }
    const same = (x, y, unit) => Math.abs(x - y) <= 0.002 * Math.max(Math.abs(x), Math.abs(y)) + unit * 1e-9;
    let list = lists.find((l) => same(l.area, area, size ** 2) && same(l.volume, volume, size ** 3));
    if (!list) { list = Object.assign([], { area, volume }); lists.push(list); }
    list.push(i);
    return list;
  });
}

// The part already in place that the group sits in or on, so that the group follows it.
function findHost(items, group, placed, reach) {
  let best, most = 0;
  for (const b of placed) {
    let volume = 0;
    for (const a of group) {
      volume += [0, 1, 2].reduce((v, k) => v * Math.max(0, Math.min(items[a].max[k], items[b].max[k]) - Math.max(items[a].min[k], items[b].min[k]) + reach), 1);
    }
    if (volume > most) { most = volume; best = b; }
  }
  return best;
}

// Lowest and highest surface of `item` along `axis`, sampled on a grid over `frame`.
function heights(item, frame) {
  const { axis, u, v, u0, v0, du, dv } = frame;
  const low = new Float32Array(GRID * GRID).fill(Infinity), high = new Float32Array(GRID * GRID).fill(-Infinity);
  for (const { position: p, index } of item.meshes) for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ax = (p[a + u] - u0) / du, bx = (p[b + u] - u0) / du, cx = (p[c + u] - u0) / du;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(GRID - 1, Math.floor(Math.max(ax, bx, cx)));
    if (x0 > x1) continue;
    const ay = (p[a + v] - v0) / dv, by = (p[b + v] - v0) / dv, cy = (p[c + v] - v0) / dv;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(GRID - 1, Math.floor(Math.max(ay, by, cy)));
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (y0 > y1 || Math.abs(area) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const r = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area;
      const s = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area;
      if (r < 0 || s < 0 || r + s > 1) continue;
      const h = r * p[a + axis] + s * p[b + axis] + (1 - r - s) * p[c + axis], at = y * GRID + x;
      if (h < low[at]) low[at] = h;
      if (h > high[at]) high[at] = h;
    }
  }
  return { low, high };
}

function heightWindow(item, axis) {
  const [u, v] = across(axis);
  const du = (item.max[u] - item.min[u]) / GRID || 1, dv = (item.max[v] - item.min[v]) / GRID || 1;
  const frame = { axis, u, v, du, dv, u0: item.min[u] + du * 0.5, v0: item.min[v] + dv * 0.5 };
  return { frame, ...heights(item, frame) };
}

// The share of a part's outline that would hit `other` when moving forward and back along the axis.
function blocked({ frame, low, high }, other, slack) {
  const o = heights(other, frame);
  let cells = 0, forward = 0, back = 0;
  for (let i = 0; i < low.length; i++) {
    if (low[i] === Infinity) continue;
    cells++;
    if (o.low[i] === Infinity) continue;
    if (o.high[i] > low[i] + slack) forward++;
    if (o.low[i] < high[i] - slack) back++;
  }
  return cells ? [forward / cells, back / cells] : [0, 0];
}

// The simple version: every part moves away from the middle.
function spread(items, lo, hi, onlyAxis) {
  return items.map(({ min, max }) => [0, 1, 2].map((k) => (
    onlyAxis === null || onlyAxis === k ? (min[k] + max[k]) / 2 - (lo[k] + hi[k]) / 2 : 0)));
}
