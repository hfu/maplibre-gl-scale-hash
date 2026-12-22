import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({ configFile: "vite.config.example.ts", mode: "test", server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  async function stubRaster(tab) {
    if (process.env.SCALE_HASH_LIVE_TILES) return;
    await tab.context().route("https://tile.openstreetmap.org/**", route => route.fulfill({
      path: "tests/fixtures/raster.png",
    }));
  }
  await stubRaster(page);
  const osm = page.waitForResponse(response => response.url().startsWith("https://tile.openstreetmap.org/") && response.ok());
  await page.goto(`${base}#s25000/43.0621/141.3544`);
  await page.waitForFunction(() => window.demo?.scaleHash.getScale().denominator === 25000);
  await osm;
  const camera = () => page.evaluate(() => {
    const { map } = window.demo;
    return [map.getZoom(), map.getCenter().lng, map.getCenter().lat, map.getBearing(), map.getPitch()];
  });
  const sapporo = await camera();
  await page.getByRole("radio", { name: "Zoom", exact: true }).check();
  assert.match(new URL(page.url()).hash, /^#\d/);
  assert.deepEqual(await camera(), sapporo);
  await page.getByRole("radio", { name: "Scale denominator", exact: true }).check();
  assert.equal(new URL(page.url()).hash, "#S25000/43.0621/141.3544");
  assert.deepEqual(await camera(), sapporo);
  await page.getByRole("button", { name: "Syowa Station 1:25,000" }).click();
  await page.waitForFunction(() => window.demo.map.getCenter().lat < 0);
  const syowa = await camera();
  assert.ok(Math.abs(sapporo[0] - syowa[0]) > 1);
  assert.equal(await page.evaluate(() => window.demo.scaleHash.getScale().denominator), 25000);

  const dpi = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await stubRaster(dpi);
  await dpi.goto(`${base}?dpi=96#${sapporo[0]}/43.0621/141.3544`);
  await dpi.waitForFunction(() => location.hash.startsWith("#S26457/"));
  assert.ok(Math.abs(await dpi.evaluate(() => window.demo.map.getZoom()) - sapporo[0]) < 1e-10);
  await dpi.evaluate(() => { location.hash = "#S25000/43.0621/141.3544/30/45"; });
  await dpi.waitForFunction(() => window.demo.map.getPitch() === 45);
  assert.equal(await dpi.evaluate(() => window.demo.scaleHash.getScale().denominator), 25000);
  assert.equal(await dpi.evaluate(() => window.demo.map.getBearing()), 30);
  const pitched = await dpi.evaluate(() => window.demo.scaleHash.getScale());

  const globe = await browser.newPage();
  await stubRaster(globe);
  await globe.goto(`${base}?projection=globe#S50000000/43.0621/141.3544`);
  await globe.waitForFunction(() => window.demo?.map.getProjection().type === "globe");
  const globeScale = await globe.evaluate(() => window.demo.scaleHash.getScale());
  assert.ok(Math.abs(globeScale.denominator - 50000000) <= 2, JSON.stringify({ globeScale, url: globe.url() }));
  assert.equal(new URL(globe.url()).hash, `#S${globeScale.denominator}/43.06/141.35`); // zoomed far out: two decimals, as MapLibre writes

  // Mapbox RGB-DEM encoding for a synthetic level surface 100 m above sea level.
  const terrainPng = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "rgb(1,138,136)";
    ctx.fillRect(0, 0, 256, 256);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await dpi.route("**/test-dem/*.png", route => route.fulfill({ contentType: "image/png", body: Buffer.from(terrainPng, "base64") }));
  await dpi.evaluate(({ base }) => {
    const { map } = window.demo;
    map.addSource("dem", { type: "raster-dem", tiles: [base + "test-dem/{z}-{x}-{y}.png"], tileSize: 256 });
    map.setTerrain({ source: "dem" });
  }, { base });
  await dpi.waitForFunction(() => Math.abs(window.demo.map.queryTerrainElevation(window.demo.map.getCenter()) - 100) < 0.1);
  await dpi.evaluate(() => { location.hash = "#S20000/43.0621/141.3544/30/45"; });
  await dpi.waitForFunction(() => window.demo.scaleHash.getScale().denominator === 20000);
  const terrain = await dpi.evaluate(() => window.demo.scaleHash.getScale());

  // Tilted over terrain, MapLibre finds the ground under a pixel only coarsely, too coarsely for a one-pixel
  // sample. The scale must then not depend on the terrain: the same camera, with or without it, gives the same scale.
  const rampPng = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const v = 100100 + 100 * Math.abs(x - 128) + 100 * Math.abs(y - 128); // Mapbox RGB, 0.1 m steps: steep ridges
      ctx.fillStyle = `rgb(${v >> 16},${(v >> 8) & 255},${v & 255})`;
      ctx.fillRect(x, y, 1, 1);
    }
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const hill = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await stubRaster(hill);
  await hill.route("**/ramp-dem/*.png", route => route.fulfill({ contentType: "image/png", body: Buffer.from(rampPng, "base64") }));
  await hill.goto(`${base}#15/43.0621/141.3544/35/60`);
  await hill.waitForFunction(() => window.demo?.map.loaded() && window.demo.map.getPitch() === 60);
  const places = [[141.3544, 43.0621], [141.3601, 43.0650], [141.3502, 43.0587]];
  const scales = () => hill.evaluate(async places => {
    const { map, scaleHash } = window.demo, out = [];
    for (const center of places) {
      map.jumpTo({ center, zoom: 15 });
      await new Promise(resolve => setTimeout(resolve, 400));
      out.push(scaleHash.getScale().denominator);
    }
    return out;
  }, places);
  const without = await scales();
  await hill.evaluate(base => {
    const { map } = window.demo;
    map.addSource("dem", { type: "raster-dem", tiles: [base + "ramp-dem/{z}-{x}-{y}.png"], tileSize: 256, maxzoom: 13 });
    map.setTerrain({ source: "dem" });
  }, base);
  await hill.waitForFunction(() => window.demo.map.queryTerrainElevation(window.demo.map.getCenter()) > 1);
  const over = await scales();
  console.log(JSON.stringify({ without, over }));
  assert.ok(over.every((n, i) => Math.abs(n - without[i]) <= 1), `over terrain ${over}, without ${without}`);

  const detach = await page.evaluate(() => {
    const { map, scaleHash, attachScaleHash } = window.demo;
    scaleHash.detach();
    const before = location.hash;
    map.setZoom(map.getZoom() - 0.5);
    const untouched = location.hash === before;
    const next = attachScaleHash(map, { mode: "zoom" });
    map.remove();
    return { untouched, mode: next.mode };
  });
  assert.deepEqual(detach, { untouched: true, mode: "zoom" });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ sapporoZoom: sapporo[0], syowaZoom: syowa[0], pitched, globeScale, terrain }, null, 2));
} finally {
  await browser.close();
  await server.close();
}
