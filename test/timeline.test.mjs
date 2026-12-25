import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CUT, DEFAULTS, PALETTES, bezier, stateAt } from '../dist/timeline.js';

test('starts and ends with a clear picture', () => {
  const a = stateAt(0), b = stateAt(1);
  assert.deepEqual([a.incoming, a.wipe, a.blur, a.scale, a.ring], [false, 1, 0, 1, 0]);
  assert.deepEqual([b.incoming, b.wipe, b.blur, b.scale], [true, 1, 0, 1]);
});

test('the picture is fully covered on both sides of the cut', () => {
  const before = stateAt(CUT - 1e-9), after = stateAt(CUT);
  assert.equal(before.incoming, false);
  assert.equal(after.incoming, true);
  assert.ok(before.wipe < 1e-3 && after.wipe < 1e-3);
  assert.ok(Math.abs(before.blur - 50) < 0.01 && Math.abs(before.scale - 1.27) < 1e-3);
  assert.ok(Math.abs(after.blur - 45) < 0.01 && Math.abs(after.scale - 1.2) < 1e-3);
});

test('the wipe only moves one way in each half', () => {
  for (const [from, to, sign] of [[0, CUT - 1e-6, -1], [CUT, 1, 1]]) {
    let last = stateAt(from).wipe;
    for (let i = 1; i <= 200; i++) { const now = stateAt(from + ((to - from) * i) / 200).wipe; assert.ok((now - last) * sign >= -1e-9); last = now; }
  }
});

test('progress outside 0 to 1 is held at the ends', () => {
  assert.deepEqual(stateAt(-3), stateAt(0));
  assert.deepEqual(stateAt(9), stateAt(1));
});

test('settings change the state', () => {
  const s = { ...DEFAULTS, blur: 0, zoom: 0, bands: 8 };
  const at = stateAt(CUT, s);
  assert.equal(at.blur, 0); assert.equal(at.scale, 1); assert.equal(stateAt(1, s).cycles, 8);
});

test('bezier matches a straight line, and palettes have six colours', () => {
  const line = bezier(1 / 3, 1 / 3, 2 / 3, 2 / 3);
  for (const p of [0, 0.2, 0.5, 0.9, 1]) assert.ok(Math.abs(line(p) - p) < 1e-6);
  for (const p of Object.values(PALETTES)) assert.equal(p.length, 6);
});
