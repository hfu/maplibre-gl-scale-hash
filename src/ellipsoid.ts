export type Coordinate = { lng: number; lat: number };
export const a = 6_378_137;
export const f = 1 / 298.257222101;
const e2 = f * (2 - f);
const rad = Math.PI / 180;

export function radii(latitude: number) {
  const sin = Math.sin(latitude * rad);
  const q = 1 - e2 * sin * sin;
  const N = a / Math.sqrt(q);
  return { M: N * (1 - e2) / q, N };
}

export function localDisplacement(first: Coordinate, second: Coordinate, latitude = (first.lat + second.lat) / 2) {
  const { M, N } = radii(latitude);
  const longitudeDelta = second.lng - first.lng;
  const longitude = longitudeDelta - 360 * Math.round(longitudeDelta / 360);
  return { east: N * Math.cos(latitude * rad) * longitude * rad, north: M * (second.lat - first.lat) * rad };
}

export function localDistance(first: Coordinate, second: Coordinate): number {
  const { east, north } = localDisplacement(first, second);
  return Math.hypot(east, north);
}
