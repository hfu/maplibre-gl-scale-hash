import { localDistance, radii, type Coordinate } from "./ellipsoid.js";

export const STANDARD_PIXEL_METERS = 0.00028;
export const CSS_PIXEL_METERS = 0.0254 / 96;
export type Point = { x: number; y: number };
export type Unproject = (point: Point) => Coordinate;

export function metersPerPx(unproject: Unproject, { x, y }: Point) {
  return localDistance(unproject({ x: x - 0.5, y }), unproject({ x: x + 0.5, y }));
}

/**
 * Horizontal metres per CSS pixel at the centre of a Web Mercator view, from the camera alone: the parallel through
 * the centre at this zoom (512 px tiles), turned by the bearing. For a view from straight above without terrain this
 * is what `metersPerPx` measures.
 */
export function cameraMetersPerPx(latitude: number, zoom: number, bearing = 0) {
  const { M, N } = radii(latitude);
  const radians = Math.PI / 180;
  const longitudePerPx = 2 * Math.PI / (512 * 2 ** zoom);
  return longitudePerPx * Math.cos(latitude * radians) * Math.hypot(N * Math.cos(bearing * radians), M * Math.sin(bearing * radians));
}

/** Pitch in degrees at which the scale has gone over from sea level to the ground at the centre. To be tuned by eye. */
export const TILT_BLEND_END = 30;
/**
 * The ground takes over as well when the camera comes close to high ground: from being as high above the ground as the
 * ground is above the sea (1) to a third of that (3).
 */
export const CLOSE_BLEND = [1, 3] as const;

const earthRadius = 6_371_008.8; // the sphere on which MapLibre GL JS converts heights
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** Metres from the camera to the centre of the view, `pixels` away from it on the screen's own scale. */
export function cameraDistance(latitude: number, zoom: number, pixels: number) {
  return pixels * 2 * Math.PI * earthRadius * Math.cos(latitude * Math.PI / 180) / (512 * 2 ** zoom);
}

/**
 * The scale of a view over terrain. `ground` is the one at the centre of the view, `elevation` metres above the sea
 * and `distance` metres from the camera.
 *
 * From straight above it is the scale at sea level, as on a paper map: dragging the map keeps the camera's height, so
 * this stays, while the ground at the centre comes nearer over a mountain. Tilted, it is the scale at the centre. In
 * between the two are blended in log space. Ground below sea level is taken as it is.
 */
export function terrainMetersPerPx(ground: number, { pitch, elevation, distance }: { pitch: number; elevation: number; distance: number }) {
  if (elevation <= 0) return ground;
  const ratio = elevation / (distance * Math.cos(Math.min(pitch, TILT_BLEND_END) * Math.PI / 180));
  const sea = (1 - smooth(pitch / TILT_BLEND_END)) * (1 - smooth((ratio - CLOSE_BLEND[0]) / (CLOSE_BLEND[1] - CLOSE_BLEND[0])));
  return ground * (1 + ratio) ** sea;
}

export function denominator(mpp: number, pixelMeters = STANDARD_PIXEL_METERS) {
  return Math.max(1, Math.round(mpp / pixelMeters));
}

const maxIterations = 12;

/** Measure with the requested camera already applied at each candidate zoom. */
export function zoomForDenominator(target: number, initialZoom: number, measure: (zoom: number) => number, pixelMeters = STANDARD_PIXEL_METERS) {
  if (!Number.isSafeInteger(target) || target < 1) throw new RangeError("Invalid denominator");
  let zoom = initialZoom;
  let current = measure(zoom) / pixelMeters;
  let halvings = 1; // of the denominator per zoom level; seen from above over high ground it is not exactly one
  let iterations = 0;
  while (Math.abs(current - target) > 0.001 && iterations < maxIterations) {
    if (!Number.isFinite(current) || current <= 0) throw new RangeError("Invalid ground distance");
    const step = Math.log2(current / target) / halvings;
    const next = measure(zoom + step) / pixelMeters;
    zoom += step;
    iterations++;
    if (next === current) break; // a zoom limit of the map
    halvings = Math.min(3, Math.max(0.4, Math.log2(current / next) / step));
    current = next;
  }
  return { zoom, denominator: current, iterations, converged: Math.abs(current - target) < 1 };
}
