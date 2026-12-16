import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { preview } from "vite";
import { attachScaleHash } from "maplibre-gl-scale-hash";

assert.equal(typeof attachScaleHash, "function");
const require = createRequire(import.meta.url);
assert.equal(typeof require("maplibre-gl-scale-hash").attachScaleHash, "function");

const path = "/maplibre-gl-scale-hash/";
const server = await preview({
  configFile: "vite.config.example.ts",
  base: path,
  preview: { host: "127.0.0.1", port: 0 },
});
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const license = await fetch(`${origin}${path}LICENSE.txt`);
  assert.ok(license.ok);
  const licenseText = await license.text();
  assert.match(licenseText, /CC0 1\.0 Universal/);
  assert.equal(licenseText, await readFile(new URL("../LICENSE", import.meta.url), "utf8"));
  const notices = await fetch(`${origin}${path}THIRD-PARTY-LICENSES.md`);
  assert.ok(notices.ok);
  assert.match(await notices.text(), /MapLibre contributors/);
  const page = await browser.newPage();
  // This smoke test checks the built site and its asset paths.
  await page.route("https://tile.openstreetmap.org/**", route => route.fulfill({ path: "tests/fixtures/raster.png" }));
  const errors = [];
  const assets = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === origin && url.pathname.includes("/assets/")) {
      assets.push({ pathname: url.pathname, status: response.status() });
    }
  });
  const response = await page.goto(`${origin}${path}#s25000/43.0621/141.3544`);
  assert.ok(response.ok());
  await page.waitForFunction(() => location.hash === "#S25000/43.0621/141.3544");
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  assert.match(await page.locator("#scale").textContent(), /25,000.*0\.28 mm reference.*Zoom/);
  const projection = page.getByRole("combobox", { name: "Projection", exact: true });
  assert.equal(await projection.inputValue(), "mercator");
  assert.deepEqual(await projection.locator("option").allTextContents(), ["Web Mercator", "Globe (adaptive)"]);
  await page.getByRole("radio", { name: "Zoom", exact: true }).check();
  assert.match(new URL(page.url()).hash, /^#\d/);
  await page.getByRole("radio", { name: "Scale denominator", exact: true }).check();
  assert.equal(new URL(page.url()).hash, "#S25000/43.0621/141.3544");
  await projection.selectOption("globe");
  await page.waitForURL(url => url.searchParams.get("projection") === "globe");
  await page.waitForFunction(() => document.querySelector("#scale").textContent.includes("25,000"));
  assert.equal(await projection.inputValue(), "globe");
  assert.equal(new URL(page.url()).hash, "#S25000/43.0621/141.3544");
  assert.deepEqual(errors, []);
  assert.ok(assets.length >= 2);
  assert.ok(assets.every(asset => asset.pathname.startsWith(path) && [200, 304].includes(asset.status)));
  console.log(`GitHub Pages smoke test passed at ${path}`);
} finally {
  await browser.close();
  await server.close();
}
