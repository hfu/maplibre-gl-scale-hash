import type { Coordinate } from "./ellipsoid.js";

type View = Coordinate & { bearing?: number; pitch?: number };
export type ScaleView = View & { denominator: number };
export type HashView = ScaleView | (View & { zoom: number });

const maxLatitude = 85.0511287798066;
const decimal = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

export function parseHash(hash: string): HashView | null {
  const fields = hash.replace(/^#/, "").split("/");
  if (fields.length < 3 || fields.length > 5) return null;
  const [level, latitude, longitude, direction, tilt] = fields;
  const scale = /^[Ss]/.test(level);
  if (scale && fields.length === 4) return null;
  const number = scale ? level.slice(1) : level;
  if (!(scale ? /^\d+$/.test(number) : decimal.test(number)) ||
      !fields.slice(1).every(value => decimal.test(value) && Number.isFinite(Number(value)))) return null;
  const value = Number(number);
  const lat = Number(latitude);
  const lng = Number(longitude);
  const bearing = Number(direction ?? 0);
  const pitch = Number(tilt ?? 0);
  if (!Number.isFinite(value) || (scale && (!Number.isSafeInteger(value) || value < 1)) ||
      Math.abs(lat) > maxLatitude || Math.abs(lng) > 180 ||
      pitch < 0 || pitch > 85) return null;

  const view = fields.length > 3 ? { lat, lng, bearing, pitch } : { lat, lng };
  return scale ? { ...view, denominator: value } : { ...view, zoom: value };
}

export function writeHash(view: HashView) {
  const { lat, lng, bearing = 0, pitch = 0 } = view;
  const scale = "denominator" in view;
  const format = (value: number) => value.toFixed(12).replace(/\.?0+$/, "");
  const latitude = Math.abs(Number(format(lat))) > maxLatitude
    ? String(Math.sign(lat) * maxLatitude) : format(lat);
  const longitude = lng - 360 * Math.round(lng / 360);
  const level = scale ? `S${view.denominator}` : format(view.zoom);
  const center = `#${level}/${latitude}/${format(longitude)}`;
  if (pitch || (scale && bearing)) return `${center}/${format(bearing)}/${format(pitch)}`;
  return bearing ? `${center}/${format(bearing)}` : center;
}
