import { Map, NavigationControl, ScaleControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { attachScaleHash } from "../src/index.ts";

setWorkerUrl(workerUrl);
const params = new URLSearchParams(location.search);
const projection = params.get("projection") === "globe" ? "globe" : "mercator";
const dpiParameter = Number(params.get("dpi"));
const dpi = Number.isFinite(dpiParameter) && dpiParameter > 0 ? dpiParameter : undefined;
if (!location.hash) history.replaceState(history.state, "", "#S25000/43.0621/141.3544");

const map = new Map({
  container: "map",
  hash: false,
  center: [141.3544, 43.0621],
  zoom: 13,
  style: {
    version: 8,
    projection: { type: projection },
    sources: {},
    layers: [{ id: "background", type: "background", paint: { "background-color": "#e9f0f5" } }],
  },
});

map.addControl(new NavigationControl());
map.addControl(new ScaleControl({ maxWidth: 140 }), "bottom-left");

map.once("load", () => {
  const scaleHash = attachScaleHash(map, { dpi });
  const readout = document.querySelector<HTMLOutputElement>("#scale")!;
  const url = document.querySelector<HTMLAnchorElement>("#camera-url")!;
  const tilt = document.querySelector<HTMLButtonElement>("#tilt")!;
  function updateReadout() {
    const { denominator } = scaleHash.getScale();
    const referencePixel = dpi === undefined ? "0.28 mm" : `${dpi} dpi`;
    readout.value = `1:${denominator.toLocaleString("en-US")} (${referencePixel} reference) · Zoom ${map.getZoom().toFixed(3)}`;
    url.textContent = url.href = location.href;
    tilt.textContent = map.getPitch() > 0 ? "Reset tilt" : "Tilt 45°";
  }

  for (const input of document.querySelectorAll<HTMLInputElement>("input[name=hash-mode]")) {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      scaleHash.setMode(input.value === "zoom" ? "zoom" : "scale");
      updateReadout();
    });
  }

  document.querySelector("#sapporo")!.addEventListener("click", () => { location.hash = "#S25000/43.0621/141.3544"; });
  document.querySelector("#syowa")!.addEventListener("click", () => { location.hash = "#S25000/-69.0044/39.5817"; });

  map.on("moveend", () => queueMicrotask(updateReadout));
  window.addEventListener("hashchange", updateReadout);
  updateReadout();

  const select = document.querySelector<HTMLSelectElement>("#projection")!;
  select.value = projection;
  select.addEventListener("change", () => {
    const next = new URL(location.href);
    next.searchParams.set("projection", select.value);
    location.assign(next.href);
  });
  tilt.addEventListener("click", () => {
    map.easeTo({ pitch: map.getPitch() > 0 ? 0 : 45 });
  });

  if (import.meta.env.MODE === "test") {
    Object.assign(window, { demo: { map, scaleHash, attachScaleHash } });
  }

  map.addSource("osm", {
    type: "raster",
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    tileSize: 256,
    maxzoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  });
  map.addLayer({ id: "osm", type: "raster", source: "osm" });
});
