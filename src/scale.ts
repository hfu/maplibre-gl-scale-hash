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

export function denominator(mpp: number, pixelMeters = STANDARD_PIXEL_METERS) {
  return Math.max(1, Math.round(mpp / pixelMeters));
}

/** Measure with the requested camera already applied at each candidate zoom. */
export function zoomForDenominator(target: number, initialZoom: number, measure: (zoom: number) => number, pixelMeters = STANDARD_PIXEL_METERS) {
  if (!Number.isSafeInteger(target) || target < 1) throw new RangeError("Invalid denominator");
  let zoom = initialZoom;
  let current = measure(zoom) / pixelMeters;
  let iterations = 0;
  while (Math.abs(current - target) > 0.001 && iterations < 4) {
    if (!Number.isFinite(current) || current <= 0) throw new RangeError("Invalid ground distance");
    zoom += Math.log2(current / target);
    current = measure(zoom) / pixelMeters;
    iterations++;
  }
  return { zoom, denominator: current, iterations, converged: Math.abs(current - target) < 1 };
}
