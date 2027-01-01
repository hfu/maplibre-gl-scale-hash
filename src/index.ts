import type { Map } from "maplibre-gl";
import { bindCameraHash, type ScaleHashMode } from "./adapter.js";
import { cameraDistance, cameraMetersPerPx, STANDARD_PIXEL_METERS, terrainMetersPerPx } from "./scale.js";

export type { ScaleHashMode } from "./adapter.js";
export { STANDARD_PIXEL_METERS } from "./scale.js";

const linkedWindows = new WeakSet<Window>();

export type ScaleHashOptions = {
  mode?: ScaleHashMode;
  /** Reference DPI for the scale denominator. The default is the OGC 0.28 mm pixel. */
  dpi?: number;
};

/** Attach to a map created with its built-in hash disabled. */
export function attachScaleHash(map: Map, { mode = "scale", dpi }: ScaleHashOptions = {}) {
  const pixelMeters = dpi === undefined ? STANDARD_PIXEL_METERS : 0.0254 / dpi;
  if (!(pixelMeters > 0) || !Number.isFinite(pixelMeters)) throw new RangeError("dpi must be finite and positive");
  const owner = map.getContainer().ownerDocument.defaultView;
  if (!owner) throw new Error("ScaleHash requires a browser window");
  const browser: Window = owner;
  if (linkedWindows.has(browser)) throw new Error("A ScaleHash controller is already attached to this window");

  const controller = bindCameraHash({
    getScreenCenter: () => {
      const canvas = map.getCanvas();
      return { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
    },
    unproject: ({ x, y }) => map.unproject([x, y]),
    // Over terrain two ground hits lie at different depths on any slope across the view, and before the elevation has
    // arrived they are elsewhere again: the scale would depend on the slope, and a hash written with it would not
    // reopen the view. Take it from the camera there.
    cameraScale: () => {
      if (!map.getTerrain() || (map.getProjection()?.type ?? "mercator") !== "mercator") return null;
      const { lat } = map.getCenter();
      const zoom = map.getZoom();
      const pixels = map.getCanvas().clientHeight / 2 / Math.tan(map.getVerticalFieldOfView() * Math.PI / 360);
      return terrainMetersPerPx(cameraMetersPerPx(lat, zoom, map.getBearing()), {
        pitch: map.getPitch(), elevation: map.getCenterElevation(), distance: cameraDistance(lat, zoom, pixels),
      });
    },
    onGroundChange: listener => {
      let last = map.getCenterElevation();
      const check = () => {
        const elevation = map.getCenterElevation();
        if (elevation === last || map.isMoving()) return;
        last = elevation;
        listener();
      };
      map.on("render", check);
      return () => { map.off("render", check); };
    },
    getCamera: () => {
      const { lng, lat } = map.getCenter();
      return { lng, lat, zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
    },
    jumpTo: ({ lng, lat, zoom, bearing, pitch }) => map.jumpTo({ center: [lng, lat], zoom, bearing, pitch }),
    onMoveEnd: listener => {
      map.on("moveend", listener);
      return () => { map.off("moveend", listener); };
    },
  }, {
    read: () => browser.location.hash,
    replace: hash => browser.history.replaceState(browser.history.state, "", hash),
    onChange: listener => {
      browser.addEventListener("hashchange", listener);
      return () => browser.removeEventListener("hashchange", listener);
    },
  }, mode, pixelMeters);

  linkedWindows.add(browser);
  let active = true;
  function detach() {
    if (!active) return;
    controller.detach();
    map.off("remove", detach);
    linkedWindows.delete(browser);
    active = false;
  }

  map.on("remove", detach);
  return {
    get mode() { return controller.mode; },
    setMode: controller.setMode,
    getScale: controller.getScale,
    setScale: controller.setScale,
    detach,
  };
}
