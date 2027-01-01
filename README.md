# maplibre-gl-scale-hash

Share a scale denominator in a [MapLibre GL JS](https://maplibre.org/) URL, for example `#S25000/43.0621/141.3544`.

[Demo](https://hfu.github.io/maplibre-gl-scale-hash/) · [Scale and projections](documents/scale-and-projections.md)

This package measures the scale and keeps the camera in the URL. It draws nothing on the map. For an on-screen scale
denominator, see [maplibre-gl-scale-denominator-control](https://github.com/hfu/maplibre-gl-scale-denominator-control),
a MapLibre control built on this package.

The same hash opens the map at the same reference scale at different latitudes. The zoom mode uses ordinary MapLibre camera notation. Switching modes rewrites the URL at the current camera position.

## Use

Install from GitHub. This is the supported installation command. The install builds the package locally.

```sh
npm install github:hfu/maplibre-gl-scale-hash
```

Use `github:hfu/maplibre-gl-scale-hash#<commit>` to pin the extension to a commit.


```ts
import { Map } from "maplibre-gl";
import { attachScaleHash } from "maplibre-gl-scale-hash";

const map = new Map({ ...options, hash: false });
const scaleHash = attachScaleHash(map, { mode: "scale" });

scaleHash.setMode("zoom");
const { denominator, metersPerCssPixel } = scaleHash.getScale();
scaleHash.setScale(25000); // zoom to 1:25,000 about the same centre, and rewrite the URL
scaleHash.detach();
```

Keep MapLibre's built-in hash disabled on this map. Use one controller per window. The package works with MapLibre GL JS 5 and 6 (peer dependency).

## API

`attachScaleHash(map, options?)` reads the current hash, moves the camera to it, and from then on rewrites the URL with `history.replaceState` after every `moveend`. A hash edited by hand or followed from a link is applied too. It throws an `Error` if a controller is already attached in the window, and a `RangeError` for an invalid `dpi`. It returns:

| Member | Effect |
| --- | --- |
| `mode` | The current output mode, `"scale"` or `"zoom"` (read-only). |
| `setMode(mode)` | Rewrites the URL in the other notation. The camera does not move. |
| `getScale()` | `{ denominator, metersPerCssPixel }` at the centre of the view. Over terrain seen from above, at sea level. |
| `setScale(denominator)` | Zooms to that scale, keeping centre, bearing and pitch, and rewrites the URL. A positive integer, else `RangeError`. Where the map's zoom limits stop it, the URL shows the scale reached. |
| `detach()` | Stops listening and leaves the hash in place. Removing the map does the same. |

Also exported: `STANDARD_PIXEL_METERS` (0.00028) and the types `ScaleHashMode` and `ScaleHashOptions`.

## URL format

| Mode | Hash |
| --- | --- |
| scale | `#S{denominator}/{latitude}/{longitude}[/{bearing}/{pitch}]` |
| zoom | `#{zoom}/{latitude}/{longitude}[/{bearing}[/{pitch}]]` |

Both modes are read in either output mode; `s` is accepted for `S`. Scale mode writes uppercase `S`. Numbers are rounded as MapLibre GL JS rounds its own hash (see [scale and projections](documents/scale-and-projections.md)). A hash that does not parse is left alone.

## Options

| Option | Default | Effect |
| --- | --- | --- |
| `mode` | `"scale"` | Writes a scale denominator. Set `"zoom"` for ordinary MapLibre camera notation. |
| `dpi` | 0.28 mm reference pixel | Sets the reference pixel to `0.0254 / dpi` meters. Use the same reference DPI on both ends when sharing a URL between deployments. |

Scale is measured horizontally at the center of the viewport on GRS80. It is a reference scale based on the pixel size above. Over terrain, a view from straight above has the scale at sea level, like a paper map, and a view tilted 30° or more has the scale of the ground at the center. See [scale and projections](documents/scale-and-projections.md) for tilted maps, globe projection, and terrain.

## Develop

```sh
npm ci
npm run dev
```

The demo uses OpenStreetMap raster tiles and includes presets for Sapporo and Syowa Station. Add `?dpi=96` to try a different reference DPI.

```sh
npx playwright install chromium
npm run typecheck
npm test
npm run build
npm run build:example
npm run test:pages
```

Set `CHROMIUM_PATH` to use an existing Chromium executable. The library build in `build/` contains the ESM and UMD bundles and TypeScript declarations. The static demo is generated in `docs/`. The Pages workflow publishes that artifact using the GitHub Actions publishing source. See [GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

The package is marked private to keep it off the npm registry. GitHub installs remain available.

## License

The original ScaleHash code and documentation are dedicated to the public domain under [CC0 1.0 Universal](LICENSE). The static demo also includes the separate license notices for bundled dependencies, including MapLibre GL JS.
