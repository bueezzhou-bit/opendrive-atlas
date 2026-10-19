import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleRouteControls, applyRouteControls, finalizeRouteSurface} from '../src/domain/route-shape-edit.js';
import {createRoad} from '../src/domain/viewer-design.js';
import {parseXml, children} from '../src/domain/xml-lite.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {buildRouteGraph, snapRoutePoint, planRoute, laneCenter} from '../src/domain/viewer-route.js';

function fixture() {
  const dense = Array.from({length: 101}, (_, s) => ({roadId: 'main', section: 0, laneId: -1, s, position: [s, s * .02, 0], distance: s * Math.hypot(1, .02), bank: .02, speedLimitKmh: s < 50 ? 60 : 40, speedSource: 'road-speed'}));
  const route = {distance: dense.at(-1).distance, dense, waypoints: [dense[0], dense.at(-1)], laneChanges: [{roadId: 'main', fromLaneId: -1, toLaneId: -2}], segments: [{roadId: 'main', laneId: -1, from: 0, to: 100}], signalHeads: [{id: 'light-1', position: [30, .6, 3]}]};
  return {route, stops: [dense[0], dense[33], dense.at(-1)].map(p => ({roadId: p.roadId, laneId: p.laneId, section: p.section, s: p.s, position: [...p.position]}))};
}
const almost = (a, b, epsilon = 1e-8) => assert(Math.abs(a - b) < epsilon, `${a} differs from ${b}`);
const freeze = value => { if (value && typeof value === 'object') { Object.freeze(value); for (const v of Object.values(value)) freeze(v); } return value; };

test('route controls sample uniform arc stations and retain ordered mandatory stops without changing input', () => {
  const {route, stops} = fixture(), before = JSON.stringify({route, stops});
  freeze(route); freeze(stops);
  const controls = sampleRouteControls(route, stops, {count: 5});
  assert.equal(controls.length, 6);
  assert.deepEqual(controls.filter(p => p.kind === 'sample').map(p => Math.round(p.sourceDistance / Math.hypot(1, .02))), [25, 50, 75]);
  assert.deepEqual(controls.filter(p => p.mandatory).map(p => p.kind), ['start', 'via', 'end']);
  assert.deepEqual(controls.find(p => p.kind === 'via').position, stops[1].position);
  assert.equal(sampleRouteControls(route, [], {count: 3}).length, 3);
  assert.equal(sampleRouteControls(route, [], {count: 65}).length, 65);
  assert.equal(JSON.stringify({route, stops}), before);
});

test('free route smoothing preserves all edited anchors with real lateral coordinates and reference-only lane metadata', () => {
  const {route, stops} = fixture(), before = JSON.stringify(route), controls = sampleRouteControls(route, stops, {count: 5});
  controls.find(p => p.kind === 'via').position[2] = 8;
  controls.find(p => Math.abs(p.s - 50) < .01).position[2] = 12;
  const result = applyRouteControls(route, controls);
  for (const p of controls) {
    const actual = result.dense.find(q => Math.abs(q.sourceDistance - p.sourceDistance) < 1e-7);
    assert(actual); for (let i = 0; i < 3; i++) almost(actual.position[i], p.position[i]);
  }
  assert(result.dense.some(p => p.position[2] > 11.9));
  assert(result.distance > route.distance);
  assert.equal(result.geometryEdited, true);
  assert.equal(result.provenanceMode, 'reference-only');
  assert.equal(result.shapeEdit.geometry, 'free-horizontal-smooth');
  assert.deepEqual(result.laneChanges, []); assert.deepEqual(result.segments, []);
  assert.deepEqual(result.referenceLaneChanges, route.laneChanges);
  assert.deepEqual(result.referenceSegments, route.segments);
  assert(result.waypoints.some(p => p.position[2] > 11.9));
  assert(result.waypoints.length < result.dense.length / 2);
  assert.equal(result.shapeEdit.surfaceVerified, false);
  assert.equal(result.shapeEdit.unverifiedSurfaceSamples, result.dense.length);
  assert.equal(JSON.stringify(route), before);
  result.signalHeads[0].position[0] = -900;
  assert.equal(route.signalHeads[0].position[0], 30);
});

test('resampling follows the pending edited arc while retaining mandatory current positions', () => {
  const {route, stops} = fixture(), controls = sampleRouteControls(route, stops, {count: 5});
  controls.find(p => p.kind === 'via').position[2] = 5;
  controls.find(p => Math.abs(p.s - 50) < .01).position[2] = 18;
  const pending = applyRouteControls(route, controls), sampled = sampleRouteControls(route, stops, {count: 9, controls});
  assert(sampled.some(p => p.position[2] > 17));
  assert.deepEqual(sampled.find(p => p.kind === 'via').position, controls.find(p => p.kind === 'via').position);
  const uniform = sampled.filter(p => !p.mandatory);
  for (const p of uniform) {
    const i = pending.dense.findIndex(q => q.sourceDistance >= p.sourceDistance), a = pending.dense[Math.max(0, i - 1)], b = pending.dense[Math.max(0, i)];
    const t = (p.sourceDistance - a.sourceDistance) / Math.max(1e-12, b.sourceDistance - a.sourceDistance);
    const distance = a.distance + t * (b.distance - a.distance);
    almost(distance / pending.distance * 8, Math.round(distance / pending.distance * 8), 1e-5);
  }
  const appliedAgain = sampleRouteControls(pending, stops, {count: 7});
  assert.deepEqual(appliedAgain.find(p => p.kind === 'via').position, controls.find(p => p.kind === 'via').position);
});

test('route smoothing preserves source heights and ordered provenance, bounds samples, and recomputes speed intervals', () => {
  const {route, stops} = fixture(), controls = sampleRouteControls(route, stops, {count: 5});
  controls[2].position[2] = 9;
  const result = applyRouteControls(route, controls, {step: .6});
  let previous = null;
  for (const p of result.dense) {
    almost(p.position[1], p.sourceDistance / Math.hypot(1, .02) * .02);
    assert.equal(p.roadId, 'main'); assert.equal(p.laneId, -1);
    if (previous) { assert(p.sourceDistance > previous.sourceDistance); assert(p.distance > previous.distance); assert(Math.hypot(...p.position.map((v, i) => v - previous.position[i])) <= .6007); }
    previous = p;
  }
  almost(result.speedLimits.at(-1).toDistance, result.distance);
  assert.deepEqual(result.speedLimits.map(p => p.kmh), [60, 40]);
  assert(result.speedLimits.every(p => p.referenceOnly));
});

test('surface finalization preserves horizontal shape, rebuilds distances, and explicitly reports off-road and other decks', () => {
  const {route} = fixture(), controls = sampleRouteControls(route, [], {count: 5});
  controls[2].position[2] = 5;
  const candidate = applyRouteControls(route, controls), before = JSON.stringify(candidate);
  const grounded = finalizeRouteSurface(candidate, (position, {reference}) => position[0] < 20 ? {status: 'outside'} : position[0] > 80 ? {status: 'inside', height: reference.position[1] + 8, roadId: 'upper'} : {status: 'inside', height: reference.position[1] + .3, roadId: 'main-mesh'});
  assert.equal(JSON.stringify(candidate), before);
  for (const [i, p] of grounded.dense.entries()) { almost(p.position[0], candidate.dense[i].position[0]); almost(p.position[2], candidate.dense[i].position[2]); if (p.surfaceVerified) assert.deepEqual(p.surfaceRoads, ['main-mesh']); }
  assert(grounded.shapeEdit.outsideSurfaceSamples > 0);
  assert(grounded.shapeEdit.differentLevelSamples > 0);
  assert.equal(grounded.shapeEdit.surfaceVerified, false);
  assert.deepEqual(grounded.shapeEdit.surfaceRoads, ['main-mesh']);
  assert(grounded.shapeEdit.surfaceChecks.some(p => p.status === 'different-level'));
  almost(grounded.speedLimits.at(-1).toDistance, grounded.distance);
  const full = finalizeRouteSurface(candidate, (_position, {reference}) => ({status: 'inside', height: reference.position[1] + .1, roadId: 'main'}));
  assert.equal(full.shapeEdit.surfaceVerified, true);
  assert(full.dense.every(p => p.surfaceVerified));
});

test('route shape editing rejects bad station order, nonfinite or repeated points and unbounded workloads', () => {
  const {route, stops} = fixture();
  for (const count of [2, 66, 3.5, NaN]) assert.throws(() => sampleRouteControls(route, stops, {count}), /3–65/);
  const controls = sampleRouteControls(route, stops, {count: 5});
  let invalid = structuredClone(controls); invalid[2].sourceDistance = invalid[1].sourceDistance;
  assert.throws(() => applyRouteControls(route, invalid), /站序/);
  invalid = structuredClone(controls); invalid[2].position[0] = NaN;
  assert.throws(() => applyRouteControls(route, invalid), /坐标/);
  invalid = structuredClone(controls); invalid[2].position = [...invalid[1].position];
  assert.throws(() => applyRouteControls(route, invalid), /过近/);
  invalid = structuredClone(controls); invalid[0].sourceDistance += 1;
  assert.throws(() => applyRouteControls(route, invalid), /完整/);
  invalid = structuredClone(controls); invalid[2].position[2] = 1e8;
  assert.throws(() => applyRouteControls(route, invalid), /300000/);
  assert.throws(() => applyRouteControls(route, controls, {surface: () => ({height: 20})}), /跨层/);
  const badStops = structuredClone(stops); badStops[1].position[2] = 6;
  assert.throws(() => sampleRouteControls(route, badStops), /途经点/);
});

test('shape edits consume an actual planned route without running another lane search or changing its stops', () => {
  const xml = createRoad('<OpenDRIVE><header revMajor="1" revMinor="6"/></OpenDRIVE>', [{x: 0, y: 0, z: 3}, {x: 100, y: 0, z: 5}], {type: 'town', shoulder: 0, curb: 0, median: 0, sections: [{s: 0, left: 0, right: 2, width: 3.5, endWidth: 3.5, mark: 'broken'}]}).xml;
  const root = parseXml(xml), roads = children(root, 'road').map(parseViewerRoad), graph = buildRouteGraph(roads), road = roads[0];
  const stops = [5, 33, 95].map(s => snapRoutePoint(graph, road.id, laneCenter(road, 0, -1, s))), before = JSON.stringify(stops);
  const route = planRoute(graph, stops), controls = sampleRouteControls(route, stops, {count: 7});
  controls.find(p => p.kind === 'sample').position[2] += .8;
  const result = applyRouteControls(route, controls);
  assert(result.waypoints.some(p => Math.abs(p.position[2] - laneCenter(road, p.section, p.laneId, p.s)[2]) > .75));
  assert.equal(JSON.stringify(stops), before);
  assert.deepEqual(result.signalHeads, route.signalHeads);
  assert(result.dense.every(p => Number.isFinite(p.s) && Number.isFinite(p.bank) && Number.isFinite(p.speedLimitKmh)));
});

test('centripetal interpolation meets edited controls with continuous horizontal tangent directions', () => {
  const {route} = fixture(), controls = sampleRouteControls(route, [], {count: 7});
  for (let i = 1; i < controls.length - 1; i++) controls[i].position[2] = Math.sin(i * 1.7) * 6;
  const result = applyRouteControls(route, controls, {step: .05});
  for (const control of controls.slice(1, -1)) {
    const i = result.dense.findIndex(p => Math.abs(p.sourceDistance - control.sourceDistance) < 1e-7), p = result.dense[i - 1].position, q = result.dense[i].position, r = result.dense[i + 1].position;
    const a = [q[0] - p[0], q[2] - p[2]], b = [r[0] - q[0], r[2] - q[2]];
    const cosine = (a[0] * b[0] + a[1] * b[1]) / Math.hypot(...a) / Math.hypot(...b);
    assert(cosine > .9999, `tangent discontinuity at ${control.sourceDistance}: ${cosine}`);
  }
});
