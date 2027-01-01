import { parseHash, writeHash, type HashView } from "./hash.js";
import { denominator, metersPerPx, STANDARD_PIXEL_METERS, zoomForDenominator, type Point, type Unproject } from "./scale.js";
import type { Coordinate } from "./ellipsoid.js";

export type ScaleHashMode = "scale" | "zoom";
type Camera = Coordinate & { zoom: number; bearing: number; pitch: number };
export type CameraAdapter = {
  getScreenCenter(): Point;
  unproject: Unproject;
  getCamera(): Camera;
  jumpTo(camera: Camera): void;
  onMoveEnd(listener: () => void): () => void;
  /** Metres per CSS pixel taken from the camera, where sampling the ground would mislead; null to sample. */
  cameraScale?(): number | null;
  /** The ground under the centre got another height while the camera rested, as when elevation tiles arrive. */
  onGroundChange?(listener: () => void): () => void;
};
type HashLocation = {
  read(): string;
  replace(hash: string): void;
  onChange(listener: () => void): () => void;
};

function sampleScale(camera: CameraAdapter, pixelMeters: number) {
  const metersPerCssPixel = camera.cameraScale?.() ?? metersPerPx(camera.unproject, camera.getScreenCenter());
  return { metersPerCssPixel, denominator: denominator(metersPerCssPixel, pixelMeters) };
}

function sameCamera(a: Camera, b: Camera) {
  return a.lng === b.lng && a.lat === b.lat && a.zoom === b.zoom && a.bearing === b.bearing && a.pitch === b.pitch;
}

function applyView(camera: CameraAdapter, view: HashView, pixelMeters: number) {
  const next = { ...view, zoom: camera.getCamera().zoom, bearing: view.bearing ?? 0, pitch: view.pitch ?? 0 };
  if (!("denominator" in view)) {
    camera.jumpTo({ ...next, zoom: view.zoom });
    return;
  }
  zoomForDenominator(view.denominator, next.zoom, zoom => {
    camera.jumpTo({ ...next, zoom });
    return sampleScale(camera, pixelMeters).metersPerCssPixel;
  }, pixelMeters);
}

export function bindCameraHash(camera: CameraAdapter, location: HashLocation, initialMode: ScaleHashMode, pixelMeters = STANDARD_PIXEL_METERS) {
  let applying = false;
  let attached = true;
  let mode = initialMode;
  let lastWritten: string | undefined;
  // The scale asked for last, as long as the camera stays where it was put for it.
  let asked: { denominator: number; camera: Camera } | undefined;

  function apply(view: HashView) {
    applying = true;
    try { applyView(camera, view, pixelMeters); }
    finally { applying = false; }
    asked = "denominator" in view ? { denominator: view.denominator, camera: camera.getCamera() } : undefined;
    commit();
  }

  function moved() {
    if (applying) return;
    if (asked && !sameCamera(asked.camera, camera.getCamera())) asked = undefined;
    commit();
  }

  function groundChanged() {
    if (applying || !attached) return;
    if (asked && sampleScale(camera, pixelMeters).denominator !== asked.denominator) {
      apply({ ...camera.getCamera(), denominator: asked.denominator });
    } else commit();
  }

  function commit() {
    if (applying || !attached) return;
    const view = camera.getCamera();
    const hash = writeHash(mode === "scale" ? { ...view, ...sampleScale(camera, pixelMeters) } : view);
    if (hash === location.read()) return;
    lastWritten = hash;
    location.replace(hash);
  }

  function read() {
    if (!attached || location.read() === lastWritten) return;
    lastWritten = undefined;
    const view = parseHash(location.read());
    if (view) apply(view);
  }

  // Apply the incoming view before listening to camera events triggered by the jump.
  read();
  const stopMove = camera.onMoveEnd(moved);
  const stopGround = camera.onGroundChange?.(groundChanged);
  const stopHash = location.onChange(read);
  return {
    get mode() { return mode; },
    setMode(next: ScaleHashMode) {
      if (!attached || next === mode) return;
      mode = next;
      commit();
    },
    getScale: () => sampleScale(camera, pixelMeters),
    /** Zooms so that the view has this scale denominator, keeping the centre, bearing and pitch. */
    setScale(target: number) {
      if (!attached) return;
      apply({ ...camera.getCamera(), denominator: target });
    },
    detach() {
      if (!attached) return;
      attached = false;
      stopMove();
      stopGround?.();
      stopHash();
    },
  };
}
