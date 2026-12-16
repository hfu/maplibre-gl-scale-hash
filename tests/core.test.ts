import { test } from "vitest";
import assert from "node:assert/strict";
import { radii, localDistance } from "../src/ellipsoid.ts";
import { CSS_PIXEL_METERS, STANDARD_PIXEL_METERS, denominator } from "../src/scale.ts";
import { bindCameraHash, type CameraAdapter } from "../src/adapter.ts";
import { parseHash, writeHash } from "../src/hash.ts";

test("GRS80 radii at 0° and 45° within 1 mm", () => {
  for (const [lat, M, N] of [[0, 6335439.3271, 6378137], [45, 6367381.8156, 6388838.2902]]) {
    const actual = radii(lat);
    assert.ok(Math.abs(actual.M - M) < 0.001);
    assert.ok(Math.abs(actual.N - N) < 0.001);
  }
  assert.ok(localDistance({lng: 179.999, lat: 0}, {lng: -179.999, lat: 0}) < 223);
});

test("scale hash round trip on a 100-point grid and input validation", () => {
  for (let row = 0; row < 10; row++) for (let col = 0; col < 10; col++) {
    const input = { denominator: 2514 + row * 10 + col, lat: -85 + row * 170 / 9,
      lng: -175 + col * 350 / 9, bearing: 32, pitch: 40 };
    const output = parseHash(writeHash(input))!;
    assert.ok("denominator" in output && output.denominator === input.denominator);
    assert.ok(Math.abs(output.lat - input.lat) < 1e-11 && Math.abs(output.lng - input.lng) < 1e-11);
    assert.equal(output.bearing, input.bearing);
    assert.equal(output.pitch, input.pitch);
  }
  for (const input of ["#S0/0/0", "#S-1/0/0", "#Sabc/0/0", "#S1/86/0", "#S1/NaN/0", "#S1//0", "#S1/0/181", "#S1/0/0/1/NaN"]) assert.equal(parseHash(input), null);
  assert.deepEqual(parseHash("#s25000/43/141"), { denominator: 25000, lat: 43, lng: 141 });
  assert.deepEqual(parseHash("#12.8/43/141"), { zoom: 12.8, lat: 43, lng: 141 });
});

test("legacy navigation normalizes once and does not revisit its own hash", () => {
  let current = "#12/43/141";
  let changed = () => {};
  let moved = () => {};
  let writes = 0;
  let jumps = 0;
  let camera = { lng: 141, lat: 43, zoom: 10, bearing: 0, pitch: 0 };
  const adapter: CameraAdapter = {
    getScreenCenter: () => ({x: 0, y: 0}),
    unproject: p => ({ lng: camera.lng + p.x / 2 ** camera.zoom, lat: camera.lat }),
    getCamera: () => camera,
    jumpTo: next => { camera = next; jumps++; moved(); },
    onMoveEnd: fn => { moved = fn; return () => { moved = () => {}; }; },
  };
  const controller = bindCameraHash(adapter, { read: () => current, replace: value => {
    current = value; writes++; changed();
  }, onChange: fn => { changed = fn; return () => { changed = () => {}; }; } }, "scale");
  moved();
  changed();
  assert.equal(writes, 1);
  assert.equal(jumps, 1);
  const view = { ...camera };
  controller.setMode("zoom");
  assert.equal(current, "#12/43/141");
  assert.deepEqual(camera, view);
  assert.equal(jumps, 1);
  controller.setMode("scale");
  assert.match(current, /^#S\d+\/43\/141$/);
  controller.detach();
  controller.setMode("zoom");
  moved();
  changed();
  assert.equal(writes, 3);
  assert.equal(jumps, 1);
});

test("standard pixel and CSS reference pixel", () => {
  const mpp = 25000 * STANDARD_PIXEL_METERS;
  assert.ok(Math.abs(mpp - 7) < 1e-12);
  assert.equal(denominator(mpp), 25000);
  assert.equal(denominator(mpp, CSS_PIXEL_METERS), 26457);
  assert.deepEqual(parseHash("#-1/43/141/20"), { zoom: -1, lat: 43, lng: 141, bearing: 20, pitch: 0 });
  assert.ok(parseHash(writeHash({ denominator: 25000, lng: 180, lat: 85.0511287798066 })));
});
