import { test } from "vitest";
import assert from "node:assert/strict";
import { radii, localDistance } from "../src/ellipsoid.ts";
import { CSS_PIXEL_METERS, STANDARD_PIXEL_METERS, cameraMetersPerPx, denominator, metersPerPx } from "../src/scale.ts";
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

test("camera scale equals the sampled scale of a flat view from above, at any bearing", () => {
  for (const [lat, zoom, bearing] of [[0, 3, 0], [43.0621, 12.8, 35], [-69, 16, -120]]) {
    const R = 6378137, rad = Math.PI / 180, world = 512 * 2 ** zoom;
    const y0 = R * Math.log(Math.tan(Math.PI / 4 + lat * rad / 2)), perPx = 2 * Math.PI * R / world;
    // Web Mercator, turned by the bearing: screen x points to (cos, -sin) in (east, north).
    const unproject = ({ x, y }: { x: number; y: number }) => {
      const east = (x * Math.cos(bearing * rad) - y * Math.sin(bearing * rad)) * perPx;
      const north = (-x * Math.sin(bearing * rad) - y * Math.cos(bearing * rad)) * perPx;
      return { lng: east / R / rad, lat: (2 * Math.atan(Math.exp((y0 + north) / R)) - Math.PI / 2) / rad };
    };
    const sampled = metersPerPx(unproject, { x: 0, y: 0 });
    assert.ok(Math.abs(cameraMetersPerPx(lat, zoom, bearing) / sampled - 1) < 1e-4, `${lat} ${zoom} ${bearing}`);
  }
});

test("positions, zoom, bearing and pitch are rounded as in MapLibre's hash", () => {
  const view = { lat: 43.062098765432, lng: 141.354412345678, bearing: 35.04999, pitch: 59.6 };
  assert.equal(writeHash({ ...view, zoom: 14.2034567 }), "#14.2/43.0621/141.35441/35/60");
  assert.equal(writeHash({ ...view, zoom: 14.2034567, denominator: 10830 }), "#S10830/43.0621/141.35441/35/60");
  assert.equal(writeHash({ ...view, zoom: 3.21, bearing: 0, pitch: 0 }), "#3.21/43.06/141.35");
  assert.equal(writeHash({ ...view, zoom: 0, bearing: 0, pitch: 0.2 }), "#0/43.1/141.4");
});

test("setScale zooms to the denominator about the same centre and writes the hash", () => {
  let camera = { lat: 43, lng: 141, zoom: 12, bearing: 0, pitch: 0 };
  let current = "";
  let moved = () => {};
  const controller = bindCameraHash({
    getScreenCenter: () => ({x: 0, y: 0}),
    unproject: p => ({ lng: camera.lng + p.x / 2 ** camera.zoom, lat: camera.lat }),
    getCamera: () => camera,
    jumpTo: next => { camera = { lat: next.lat, lng: next.lng, zoom: next.zoom, bearing: next.bearing, pitch: next.pitch }; moved(); },
    onMoveEnd: fn => { moved = fn; return () => { moved = () => {}; }; },
  }, { read: () => current, replace: value => { current = value; }, onChange: () => () => {} }, "scale");
  controller.setScale(25000);
  assert.equal(controller.getScale().denominator, 25000);
  assert.equal(current, "#S25000/43/141");
  assert.equal(camera.lat, 43);
  assert.equal(camera.lng, 141);
  assert.throws(() => controller.setScale(0), RangeError);
  controller.detach();
  const zoom = camera.zoom;
  controller.setScale(50000);
  assert.equal(camera.zoom, zoom);
});
