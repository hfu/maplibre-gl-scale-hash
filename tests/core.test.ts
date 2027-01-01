import { test } from "vitest";
import assert from "node:assert/strict";
import { radii, localDistance } from "../src/ellipsoid.ts";
import { CSS_PIXEL_METERS, STANDARD_PIXEL_METERS, TILT_BLEND_END, cameraDistance, cameraMetersPerPx, denominator, metersPerPx, terrainMetersPerPx, zoomForDenominator } from "../src/scale.ts";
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

/** MapLibre's camera over terrain, 800 px high: the centre lies on the ground, `heightAt` the centre. */
function terrainCamera(heightAt: (lng: number) => number, start: { lng: number; zoom: number; pitch?: number }) {
  const pixels = 400 / Math.tan(36.87 * Math.PI / 360);
  let camera = { lat: 42.8, bearing: 0, pitch: 0, ...start };
  let loaded = true;
  let moved = () => {}, ground = () => {};
  const elevation = () => loaded ? heightAt(camera.lng) : 0;
  const distance = () => cameraDistance(camera.lat, camera.zoom, pixels);
  const adapter: CameraAdapter = {
    getScreenCenter: () => ({ x: 0, y: 0 }),
    unproject: () => { throw new Error("not over terrain"); },
    cameraScale: () => terrainMetersPerPx(cameraMetersPerPx(camera.lat, camera.zoom), { pitch: camera.pitch, elevation: elevation(), distance: distance() }),
    getCamera: () => camera,
    jumpTo: next => { camera = { lat: next.lat, lng: next.lng, zoom: Math.min(22, next.zoom), bearing: next.bearing, pitch: next.pitch }; moved(); },
    onMoveEnd: fn => { moved = fn; return () => {}; },
    onGroundChange: fn => { ground = fn; return () => {}; },
  };
  let hash = "";
  const location = { read: () => hash, replace: (value: string) => { hash = value; }, onChange: () => () => {} };
  return {
    adapter, location, get camera() { return camera; }, get hash() { return hash; }, set hash(value) { hash = value; },
    /** What a drag leaves: the camera keeps its height, so over higher ground the centre is nearer and the zoom larger. */
    drag(lng: number) {
      const tilt = Math.cos(camera.pitch * Math.PI / 180);
      const height = distance() * tilt + elevation();
      const from = distance();
      camera = { ...camera, lng };
      camera.zoom += Math.log2(from / ((height - elevation()) / tilt));
      moved();
    },
    load(value: boolean) { loaded = value; ground(); },
  };
}
const mountain = (lng: number) => 1898 * Math.max(0, 1 - Math.abs(lng - 140.81) / 0.1); // a cone as high as Mt. Yotei

test("seen from above, dragging over a mountain keeps the scale, though the zoom changes", () => {
  const view = terrainCamera(mountain, { lng: 140.6, zoom: 13 });
  const controller = bindCameraHash(view.adapter, view.location, "scale");
  controller.setScale(25000);
  const zoom = view.camera.zoom;
  for (const lng of [140.72, 140.75, 140.81, 140.86, 140.6]) {
    view.drag(lng);
    assert.equal(controller.getScale().denominator, 25000, `at ${lng}`);
    assert.match(view.hash, /^#S25000\//);
  }
  assert.ok(Math.abs(view.camera.zoom - zoom) < 1e-9);
  view.drag(140.81);
  assert.ok(view.camera.zoom - zoom > 0.35); // a scale from the zoom would read 1:19,400 here
});

test("the terrain scale: sea level from above, the ground at the centre when tilted, and no step in between", () => {
  const ground = 7, distance = 8400;
  const at = (pitch: number, elevation = 1898) => terrainMetersPerPx(ground, { pitch, elevation, distance });
  assert.equal(at(0, 0), ground);
  assert.ok(Math.abs(at(0) / (ground * (distance + 1898) / distance) - 1) < 1e-12);
  for (const pitch of [TILT_BLEND_END, 45, 60, 85]) assert.equal(at(pitch), ground);
  assert.equal(at(0, -100), ground); // below the sea
  for (let pitch = 0; pitch < TILT_BLEND_END; pitch += 0.5) {
    const ratio = at(pitch + 0.5) / at(pitch);
    assert.ok(ratio < 1 && ratio > 0.98, `${pitch}: ${ratio}`);
  }
});

test("zooming in always lowers the denominator, and close to high ground it is the ground's", () => {
  for (const pitch of [0, 10, 20, 29]) for (const elevation of [0, 20, 1898, 3776]) {
    const at = (zoom: number) => terrainMetersPerPx(cameraMetersPerPx(43, zoom), { pitch, elevation, distance: cameraDistance(43, zoom, 1200) });
    for (let zoom = 2; zoom < 22; zoom += 0.1) assert.ok(at(zoom + 0.1) < at(zoom));
    if (elevation > 1000) assert.equal(at(18), cameraMetersPerPx(43, 18));
  }
});

test("a zoom is found for every scale, and the hash reopens the view", () => {
  for (const pitch of [0, 7, 15, 25, 40]) for (const lng of [140.6, 140.76, 140.81]) {
    for (const target of [500, 2500, 5000, 8000, 10000, 25000, 200000, 20000000]) {
      const view = terrainCamera(mountain, { lng, zoom: 10, pitch });
      const controller = bindCameraHash(view.adapter, view.location, "scale");
      controller.setScale(target);
      assert.equal(controller.getScale().denominator, target, `${target} at ${lng}, pitch ${pitch}`);
      const again = terrainCamera(mountain, { lng: 0, zoom: 3 });
      again.hash = view.hash;
      bindCameraHash(again.adapter, again.location, "scale");
      assert.equal(again.hash, view.hash);
      assert.ok(Math.abs(again.camera.zoom - view.camera.zoom) < 1e-3);
    }
  }
  const limited = zoomForDenominator(100, 10, zoom => cameraMetersPerPx(43, Math.min(14, zoom)));
  assert.equal(limited.converged, false);
  assert.ok(limited.iterations <= 3);
});

test("a scale opened before the elevation has arrived is solved again when it does, until the camera moves", () => {
  const open = () => {
    const view = terrainCamera(mountain, { lng: 0, zoom: 3 });
    view.load(false);
    view.hash = "#S25000/42.8/140.81";
    return { view, controller: bindCameraHash(view.adapter, view.location, "scale") };
  };
  const rest = open();
  const before = rest.view.camera.zoom;
  rest.view.load(true);
  assert.equal(rest.controller.getScale().denominator, 25000);
  assert.equal(rest.view.hash, "#S25000/42.8/140.81");
  assert.ok(rest.view.camera.zoom > before + 0.35);

  const gone = open();
  gone.view.drag(140.8);
  const { zoom } = gone.view.camera;
  gone.view.load(true);
  assert.equal(gone.view.camera.zoom, zoom); // the user's view stays; only the URL follows
  assert.equal(gone.view.hash, `#S${gone.controller.getScale().denominator}/42.8/140.8`);
  assert.ok(gone.controller.getScale().denominator > 30000);
});
