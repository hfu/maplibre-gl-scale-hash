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

/** Rounds as MapLibre GL JS does in its own hash: enough decimals to hold the centre within half a pixel. */
function decimalsFor(zoom: number) {
  return Math.ceil((round(zoom, 2) * Math.LN2 + Math.log(512 / 360 / 0.5)) / Math.LN10);
}

function round(value: number, decimals: number) {
  const m = 10 ** decimals;
  return Math.round(value * m) / m;
}

/** `zoom`, when the view has one, sets how many decimals the position gets (also for a scale view). */
export function writeHash(view: HashView & { zoom?: number }) {
  const { lat, lng, zoom } = view;
  const bearing = round(view.bearing ?? 0, 1);
  const pitch = Math.round(view.pitch ?? 0);
  const scale = "denominator" in view;
  const format = (value: number) => value.toFixed(12).replace(/\.?0+$/, "");
  const position = (value: number) => format(zoom === undefined ? value : round(value, decimalsFor(zoom)));
  const latitude = Math.abs(Number(position(lat))) > maxLatitude
    ? String(Math.sign(lat) * maxLatitude) : position(lat);
  const longitude = lng - 360 * Math.round(lng / 360);
  const level = scale ? `S${view.denominator}` : format(round((view as { zoom: number }).zoom, 2));
  const center = `#${level}/${latitude}/${position(longitude)}`;
  if (pitch || (scale && bearing)) return `${center}/${format(bearing)}/${format(pitch)}`;
  return bearing ? `${center}/${format(bearing)}` : center;
}
