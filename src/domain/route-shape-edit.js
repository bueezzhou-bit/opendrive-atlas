const MAX_POINTS = 300000;
const MAX_CONTROLS = 87;
const EPS = 1e-7;
const clone = value => structuredClone(value);
const length = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const horizontalLength = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const validPosition = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
const stationOf = p => p.sourceDistance ?? p.distance;

function sourceRoute(route) {
  if (!route || !Array.isArray(route.dense) || route.dense.length < 2 || route.dense.length > MAX_POINTS) throw Error('路线采样数据无效');
  let previousDistance = -Infinity, previousSource = -Infinity;
  for (const p of route.dense) {
    if (!validPosition(p.position) || !Number.isFinite(p.distance) || p.distance < previousDistance || !Number.isFinite(stationOf(p)) || stationOf(p) < previousSource) throw Error('路线坐标或站序无效');
    previousDistance = p.distance;
    previousSource = stationOf(p);
  }
  const first = route.dense[0], last = route.dense.at(-1);
  if (Math.abs(first.distance) > EPS || last.distance - first.distance < .1 || stationOf(last) - stationOf(first) < .1) throw Error('路线长度无效');
  return {route, points: route.dense, first: stationOf(first), last: stationOf(last), distance: last.distance};
}

function interpolate(points, value, field = 'distance') {
  const get = field === 'sourceDistance' ? stationOf : p => p[field];
  let lo = 0, hi = points.length - 1;
  if (value <= get(points[0])) return {...clone(points[0]), sourceDistance: stationOf(points[0])};
  if (value >= get(points[hi])) return {...clone(points[hi]), sourceDistance: stationOf(points[hi])};
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (get(points[mid]) <= value) lo = mid; else hi = mid;
  }
  const a = points[lo], b = points[hi], t = (value - get(a)) / Math.max(EPS, get(b) - get(a));
  const reference = clone(t < .5 ? a : b);
  reference.position = mix(a.position, b.position, t);
  reference.distance = a.distance + (b.distance - a.distance) * t;
  reference.sourceDistance = stationOf(a) + (stationOf(b) - stationOf(a)) * t;
  if (a.roadId === b.roadId && a.section === b.section && a.laneId === b.laneId && Number.isFinite(a.s) && Number.isFinite(b.s)) reference.s = a.s + (b.s - a.s) * t;
  if (Number.isFinite(a.bank) && Number.isFinite(b.bank)) reference.bank = a.bank + (b.bank - a.bank) * t;
  return reference;
}

function controlAt(points, distance, extra = {}) {
  const p = interpolate(points, distance);
  delete p.distance;
  delete p.transition;
  delete p.toLaneId;
  return {...p, id: `route-shape-${p.sourceDistance.toFixed(9)}`, kind: 'sample', mandatory: false, ...extra};
}

function stopStation(base, stop, after) {
  if (!validPosition(stop?.position)) throw Error('路线选点坐标无效');
  if (Number.isFinite(stop.sourceDistance) && stop.sourceDistance > after + EPS && stop.sourceDistance < base.last - EPS) return stop.sourceDistance;
  let best = null;
  for (let i = 1; i < base.points.length; i++) {
    const a = base.points[i - 1], b = base.points[i];
    if (stationOf(b) <= after + EPS) continue;
    if (stop.roadId !== undefined && a.roadId !== stop.roadId && b.roadId !== stop.roadId) continue;
    if (stop.laneId !== undefined && a.laneId !== stop.laneId && b.laneId !== stop.laneId) continue;
    const v = b.position.map((n, j) => n - a.position[j]), vv = v.reduce((sum, n) => sum + n * n, 0);
    const t = vv ? Math.max(0, Math.min(1, v.reduce((sum, n, j) => sum + (stop.position[j] - a.position[j]) * n, 0) / vv)) : 0;
    const station = stationOf(a) + (stationOf(b) - stationOf(a)) * t;
    if (station <= after + EPS || station >= base.last - EPS) continue;
    const gap = length(stop.position, mix(a.position, b.position, t));
    if (!best || gap < best.gap - EPS || Math.abs(gap - best.gap) < EPS && station < best.station) best = {station, gap};
  }
  if (!best || best.gap > .05) throw Error('途经点不在原路线的有序采样中，请重新规划');
  return best.station;
}

function mandatoryControls(base, stops) {
  const saved = base.route.shapeEdit?.controls?.filter(p => p.mandatory);
  if (saved?.length >= 2) return clone(saved);
  if (!Array.isArray(stops) || stops.length > 22 || stops.length === 1) throw Error('路线选点数量无效');
  const start = controlAt(base.points, 0, {kind: 'start', mandatory: true, stopIndex: 0});
  const end = controlAt(base.points, base.distance, {kind: 'end', mandatory: true, stopIndex: Math.max(1, stops.length - 1)});
  const result = [start];
  let previous = base.first;
  for (let i = 1; i < stops.length - 1; i++) {
    const sourceDistance = stopStation(base, stops[i], previous);
    const p = interpolate(base.points, sourceDistance, 'sourceDistance');
    result.push({...controlAt(base.points, p.distance), position: [...stops[i].position], kind: 'via', mandatory: true, stopIndex: i, sourceDistance});
    previous = sourceDistance;
  }
  result.push(end);
  return result;
}

function checkedControls(base, controls) {
  if (!Array.isArray(controls) || controls.length < 2 || controls.length > MAX_CONTROLS) throw Error('路线控制点数量无效');
  let previous = -Infinity;
  for (const [i, p] of controls.entries()) {
    if (!validPosition(p.position) || !Number.isFinite(p.sourceDistance) || p.sourceDistance <= previous + EPS) throw Error('控制点坐标或原始站序无效，不允许重排控制点');
    if (i && horizontalLength(controls[i - 1].position, p.position) < .001) throw Error('相邻控制点的水平位置过近');
    previous = p.sourceDistance;
  }
  if (Math.abs(controls[0].sourceDistance - base.first) > EPS || Math.abs(controls.at(-1).sourceDistance - base.last) > EPS) throw Error('控制点必须覆盖完整原路线');
  return controls;
}

/** Sample current arc length; sourceDistance remains the original ordered provenance. */
export function sampleRouteControls(route, stops = [], {count = 9, controls} = {}) {
  if (!Number.isInteger(count) || count < 3 || count > 65) throw Error('采样控制点数量应为 3–65（含起终点）');
  const base = sourceRoute(route);
  const pending = controls ? applyRouteControls(route, controls) : route;
  const working = sourceRoute(pending);
  const mandatory = controls ? clone(checkedControls(base, controls).filter(p => p.mandatory)) : mandatoryControls(base, stops);
  if (mandatory.length < 2 || !mandatory.some(p => Math.abs(p.sourceDistance - base.first) < EPS) || !mandatory.some(p => Math.abs(p.sourceDistance - base.last) < EPS)) throw Error('必须保留起终点控制点');
  const result = Array.from({length: count}, (_, i) => controlAt(working.points, working.distance * i / (count - 1)));
  for (const p of mandatory) {
    const index = result.findIndex(q => Math.abs(q.sourceDistance - p.sourceDistance) < EPS);
    if (index >= 0) result[index] = clone(p); else result.push(clone(p));
  }
  result.sort((a, b) => a.sourceDistance - b.sourceDistance);
  return clone(checkedControls(base, result));
}

function bezierSpan(controls, index) {
  const p1 = controls[index].position, p2 = controls[index + 1].position;
  const p0 = controls[index - 1]?.position ?? p1.map((v, i) => 2 * v - p2[i]);
  const p3 = controls[index + 2]?.position ?? p2.map((v, i) => 2 * v - p1[i]);
  const d0 = Math.sqrt(horizontalLength(p0, p1)), d1 = Math.sqrt(horizontalLength(p1, p2)), d2 = Math.sqrt(horizontalLength(p2, p3));
  // Centripetal tangents avoid the short-span loops of uniform Catmull-Rom.
  const m1 = p1.map((v, i) => d1 * ((v - p0[i]) / d0 - (p2[i] - p0[i]) / (d0 + d1) + (p2[i] - v) / d1));
  const m2 = p1.map((v, i) => d1 * ((p2[i] - v) / d1 - (p3[i] - v) / (d1 + d2) + (p3[i] - p2[i]) / d2));
  return [p1, p1.map((v, i) => v + m1[i] / 3), p2.map((v, i) => v - m2[i] / 3), p2];
}

function evaluate(span, t) {
  const u = 1 - t;
  return span[0].map((v, i) => u ** 3 * v + 3 * u ** 2 * t * span[1][i] + 3 * u * t ** 2 * span[2][i] + t ** 3 * span[3][i]);
}

function simplify(points, anchors, tolerance) {
  const keep = new Set(anchors), stack = anchors.slice(1).map((b, i) => [anchors[i], b]);
  while (stack.length) {
    const [a, b] = stack.pop(), p = points[a].position, q = points[b].position, v = q.map((n, i) => n - p[i]), vv = v.reduce((sum, n) => sum + n * n, 0);
    let maximum = tolerance, index = -1;
    for (let i = a + 1; i < b; i++) {
      const r = points[i].position, t = vv ? Math.max(0, Math.min(1, r.reduce((sum, n, j) => sum + (n - p[j]) * v[j], 0) / vv)) : 0;
      const gap = length(r, p.map((n, j) => n + t * v[j]));
      if (gap > maximum) { maximum = gap; index = i; }
    }
    if (index >= 0) { keep.add(index); stack.push([a, index], [index, b]); }
  }
  return [...keep].sort((a, b) => a - b).map(i => clone(points[i]));
}

function speedIntervals(points) {
  const result = [];
  for (const p of points) {
    const previous = result.at(-1), kmh = Number.isFinite(p.speedLimitKmh) ? p.speedLimitKmh : 60, source = p.speedSource ?? 'reference-fallback';
    if (previous && previous.roadId === p.roadId && previous.laneId === p.laneId && previous.kmh === kmh && previous.source === source) previous.toDistance = p.distance;
    else result.push({roadId: p.roadId, laneId: p.laneId, fromDistance: p.distance, toDistance: p.distance, kmh, source, referenceOnly: true});
  }
  return result;
}

/** Free horizontal shape edit. Lane IDs and limits are source references, not new lane claims. */
export function applyRouteControls(route, controls, {surface = null, step = .75, tolerance = .08, maxSurfaceDelta = 3} = {}) {
  if (!Number.isFinite(step) || step < .05 || step > 5 || !Number.isFinite(tolerance) || tolerance <= 0 || tolerance > 1 || !Number.isFinite(maxSurfaceDelta) || maxSurfaceDelta < 0 || surface !== null && typeof surface !== 'function') throw Error('路线平滑配置无效');
  const base = sourceRoute(route);
  checkedControls(base, controls);
  const dense = [], anchors = [], referenceHeights = controls.map(p => interpolate(base.points, p.sourceDistance, 'sourceDistance').position[1]);
  let total = 0, unverified = 0;
  function point(index, t, span) {
    const a = controls[index], b = controls[index + 1], sourceDistance = a.sourceDistance + (b.sourceDistance - a.sourceDistance) * t;
    const reference = interpolate(base.points, sourceDistance, 'sourceDistance'), position = evaluate(span, t);
    // Keep the source vertical profile, including grades/decks, rather than smoothing across heights.
    position[1] = reference.position[1] + (a.position[1] - referenceHeights[index]) * (1 - t) + (b.position[1] - referenceHeights[index + 1]) * t;
    if (t === 0) position.splice(0, 3, ...a.position);
    if (t === 1) position.splice(0, 3, ...b.position);
    let bank = reference.bank;
    if (surface) {
      const hit = surface([...position], {sourcePosition: [...reference.position], sourceDistance, reference: clone(reference)});
      if (hit === null || hit === undefined) { reference.surfaceVerified = false; reference.surfaceRoads = []; }
      else {
        const height = typeof hit === 'number' ? hit : hit.height;
        if (!Number.isFinite(height) || typeof hit === 'object' && hit.bank !== undefined && !Number.isFinite(hit.bank)) throw Error('路面高度采样无效');
        if (Math.abs(height - reference.position[1]) > maxSurfaceDelta) throw Error('路面高度跨层，无法自动确认同层道路');
        position[1] = height;
        reference.surfaceVerified = true;
        if (typeof hit === 'object' && hit.roadId !== undefined) reference.surfaceRoads = [String(hit.roadId)];
        if (typeof hit === 'object' && hit.bank !== undefined) bank = hit.bank;
      }
    } else { reference.surfaceVerified = false; reference.surfaceRoads = []; }
    const p = {...reference, position, bank, sourceDistance};
    delete p.transition;
    delete p.toLaneId;
    return p;
  }
  function append(p) {
    if (dense.length >= MAX_POINTS) throw Error('平滑路线超过 300000 个采样点，请缩小编辑范围');
    if (dense.length) total += length(dense.at(-1).position, p.position);
    if (!p.surfaceVerified) unverified++;
    dense.push({...p, distance: total});
  }
  for (let index = 0; index < controls.length - 1; index++) {
    const span = bezierSpan(controls, index);
    const derivativeBound = 3 * Math.max(...span.slice(1).map((p, i) => horizontalLength(p, span[i])));
    const count = Math.max(1, Math.ceil(Math.max(derivativeBound, controls[index + 1].sourceDistance - controls[index].sourceDistance) / step));
    if (!Number.isSafeInteger(count) || dense.length + count + 1 > MAX_POINTS) throw Error('平滑路线超过 300000 个采样点，请缩小编辑范围');
    if (index === 0) { append(point(index, 0, span)); anchors.push(0); }
    for (let j = 1; j <= count; j++) {
      const end = point(index, j / count, span), previousT = (j - 1) / count;
      // Large grades or changed surface heights may need extra subdivisions beyond XY spacing.
      const pending = [{from: previousT, to: j / count, end, depth: 0}];
      while (pending.length) {
        const part = pending.pop(), previous = dense.at(-1);
        if (length(previous.position, part.end.position) > step * 1.001 && part.depth < 20) {
          const middle = (part.from + part.to) / 2;
          pending.push({from: middle, to: part.to, end: part.end, depth: part.depth + 1}, {from: part.from, to: middle, end: point(index, middle, span), depth: part.depth + 1});
        } else {
          if (length(previous.position, part.end.position) > step * 1.001) throw Error('路面高度不连续，无法平滑连接');
          append(part.end);
        }
      }
    }
    anchors.push(dense.length - 1);
  }
  if (!Number.isFinite(total) || total < .1) throw Error('平滑路线长度无效');
  return {
    ...clone(route), distance: total, dense, waypoints: simplify(dense, anchors, tolerance), segments: [], laneChanges: [], speedLimits: speedIntervals(dense),
    geometryEdited: true, provenanceMode: 'reference-only', speedLimitsReferenceOnly: true,
    referenceSegments: clone(route.referenceSegments ?? route.segments ?? []), referenceLaneChanges: clone(route.referenceLaneChanges ?? route.laneChanges ?? []),
    shapeEdit: {version: 1, geometry: 'free-horizontal-smooth', interpolation: 'centripetal-catmull-rom', requestedStep: step, simplifyTolerance: tolerance, sourceDistance: [base.first, base.last], controls: clone(controls), surfaceVerified: unverified === 0, unverifiedSurfaceSamples: unverified,
      warnings: [...(unverified ? ['部分路面高度未验证，保留原路线高度参考；未自动跨层吸附。'] : []), '道路、车道、限速及信号沿用原路线参考；自由编辑结果未重新验证路权、碰撞或道路边界。']}
  };
}

/** Resolve current road-mesh heights after worker smoothing without changing horizontal shape. */
export function finalizeRouteSurface(route, surface, {maxSurfaceDelta = 2} = {}) {
  sourceRoute(route);
  if (!route.geometryEdited || !route.shapeEdit || typeof surface !== 'function' || !Number.isFinite(maxSurfaceDelta) || maxSurfaceDelta < 0) throw Error('路线贴地配置无效');
  const result = clone(route), checks = [], roads = new Set();
  let distance = 0, outside = 0, unverified = 0, differentLevel = 0;
  for (const [index, p] of result.dense.entries()) {
    const original = route.dense[index], hit = surface([...p.position], {reference: clone(original), sourceDistance: p.sourceDistance});
    let status = hit?.status ?? 'unavailable';
    if (status === 'inside') {
      if (!Number.isFinite(hit.height)) throw Error('路面高度采样无效');
      if (Math.abs(hit.height - original.position[1]) > maxSurfaceDelta) { status = 'different-level'; differentLevel++; unverified++; }
      else {
        p.position[1] = hit.height;
        p.surfaceVerified = true;
        if (Number.isFinite(hit.bank)) p.bank = hit.bank;
        if (hit.roadId !== undefined) { roads.add(String(hit.roadId)); p.surfaceRoads = [String(hit.roadId)]; }
      }
    } else { unverified++; if (status === 'outside') outside++; }
    if (status !== 'inside') { p.surfaceVerified = false; p.surfaceRoads = []; }
    checks.push({index, status, ...(hit?.roadId !== undefined ? {roadId: String(hit.roadId)} : {})});
    if (index) distance += length(result.dense[index - 1].position, p.position);
    p.distance = distance;
  }
  if (!Number.isFinite(distance) || distance < .1) throw Error('贴地后路线长度无效');
  const anchors = new Set([0, result.dense.length - 1]);
  for (const control of result.shapeEdit.controls) {
    let lo = 0, hi = result.dense.length - 1;
    while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (result.dense[mid].sourceDistance <= control.sourceDistance) lo = mid; else hi = mid; }
    const index = Math.abs(result.dense[lo].sourceDistance - control.sourceDistance) < Math.abs(result.dense[hi].sourceDistance - control.sourceDistance) ? lo : hi;
    anchors.add(index);
    control.position[1] = result.dense[index].position[1];
  }
  result.distance = distance;
  result.speedLimits = speedIntervals(result.dense);
  result.waypoints = simplify(result.dense, [...anchors].sort((a, b) => a - b), result.shapeEdit.simplifyTolerance ?? .08);
  result.shapeEdit.surfaceVerified = unverified === 0;
  result.shapeEdit.surfaceChecks = checks;
  result.shapeEdit.surfaceRoads = [...roads];
  result.shapeEdit.outsideSurfaceSamples = outside;
  result.shapeEdit.unverifiedSurfaceSamples = unverified;
  result.shapeEdit.differentLevelSamples = differentLevel;
  result.shapeEdit.warnings = [
    ...(outside ? [`${outside} 个路线采样点超出道路覆盖，保留候选位置供调整。`] : []),
    ...(differentLevel ? [`${differentLevel} 个路线采样点存在道路跨层，未自动吸附。`] : []),
    ...(unverified > outside + differentLevel ? ['部分路面缺少覆盖，保留原高度参考。'] : []),
    '道路、车道、限速及信号沿用原路线参考；自由编辑结果未重新验证路权或碰撞。'
  ];
  return result;
}
