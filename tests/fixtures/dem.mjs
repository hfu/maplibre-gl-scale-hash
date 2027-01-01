import { crc32, deflateSync } from "node:zlib";

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** One 256 px terrain tile as a PNG in Mapbox RGB encoding, from a height in metres at a longitude and latitude. */
export function demTile(z, x, y, heightAt) {
  const rows = Buffer.alloc(256 * (1 + 256 * 3));
  for (let row = 0, at = 0; row < 256; row++) {
    at++; // filter type 0
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (row + 0.5) / 256) / 2 ** z))) * 180 / Math.PI;
    for (let col = 0; col < 256; col++) {
      const lng = 360 * (x + (col + 0.5) / 256) / 2 ** z - 180;
      at = rows.writeUIntBE(Math.round((heightAt(lng, lat) + 10000) * 10), at, 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(256, 0);
  header.writeUInt32BE(256, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
