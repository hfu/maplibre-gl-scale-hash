# maplibre-gl-scale-hash

Share a scale denominator in a [MapLibre GL JS](https://maplibre.org/) URL, for example `#S25000/43.0621/141.3544`.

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

Keep MapLibre's built-in hash disabled on this map. Both modes read ordinary unnamed zoom hashes and scale hashes with `S` or `s`. Scale mode writes uppercase `S`. The extension updates the URL using `history.replaceState` after `moveend`, a mode change or `setScale`. Use one controller per window. Detaching leaves the current hash in place. Removing the map also detaches the controller.

## Options

| Option | Default | Effect |
| --- | --- | --- |
| `mode` | `"scale"` | Writes a scale denominator. Set `"zoom"` for ordinary MapLibre camera notation. |
| `dpi` | 0.28 mm reference pixel | Sets the reference pixel to `0.0254 / dpi` meters. Use the same reference DPI on both ends when sharing a URL between deployments. |

Scale is measured horizontally at the center of the viewport on GRS80. It is a reference scale based on the pixel size above. See [scale and projections](documents/scale-and-projections.md) for tilted maps, globe projection, and terrain.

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
