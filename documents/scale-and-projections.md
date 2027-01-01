# Scale and projections

ScaleHash unprojects two points half a CSS pixel to the left and right of the viewport center. It measures their local horizontal distance on GRS80 using the meridional and prime-vertical radii of curvature. The reference scale denominator is that distance divided by the reference pixel size, rounded to a positive integer. A screen's physical pixel size can differ from the reference pixel size.

Use `#S{denominator}/{latitude}/{longitude}[/{bearing}/{pitch}]`. Positions are written with as many decimals as keep the centre within half a pixel at the current zoom, the zoom with two, the bearing with one and the pitch as a whole number, as MapLibre GL JS does in its own hash. Changing the output mode keeps the current camera. Opening a scale hash solves for the camera zoom. If the requested scale exceeds the camera's zoom limits, the URL reflects the scale the camera reaches.

## Why the demo calls this setting Projection

The selector configures the rendering projection in the MapLibre style. The name **Projection** follows MapLibre's `projection.type` property and the `setProjection()` API. The demo keeps the choice in `?projection=mercator` or `?projection=globe`, alongside the separate camera hash. A shared link can therefore specify both how the map is drawn and what scale to open at. [Style specification](https://maplibre.org/maplibre-style-spec/projection/) · [MapLibre example](https://maplibre.org/maplibre-gl-js/docs/examples/add-a-simple-custom-layer-on-a-globe/)

**Web Mercator** selects the planar projection at all zoom levels. **Globe (adaptive)** selects MapLibre's `globe` preset. The preset uses Vertical Perspective when zoomed out and transitions to Web Mercator between zoom levels 10 and 12. At street scale the Globe preset can look flat. The label describes the selected projection configuration across zoom levels. [Projection definitions and presets](https://maplibre.org/maplibre-style-spec/types/#projectiondefinition)

## Tilt, globe, and terrain

The extension uses the geographic coordinates returned by MapLibre for the two sampled pixels. The sample describes the horizontal scale at the center. The vertical scale can differ, especially on a tilted map. Follow the surface of the terrain for applications that require slope distance.

With terrain in Web Mercator, the scale is not sampled: it is computed from the camera. Sampling misleads there: on a slope that crosses the view, the two hits lie at different depths, and that difference is counted as distance (up to 35% at 60° of pitch over mountains in Hokkaido); before the elevation tiles have arrived the hits are on the ellipsoid instead. Globe projection keeps sampling.

### Which scale is meant over terrain

- **From straight above: the scale at sea level**, as on a paper map. MapLibre keeps the camera's height while the map is dragged. When the drag ends, it puts the centre on the ground again, and the zoom changes with the distance to it. The map looks the same, so the number stays too. The ground of a mountain is nearer to the camera and larger than the number says: at 1:25,000 on an 800 px high map, 1:24,200 at 300 m, 1:22,100 at 1,000 m, and 1:13,800 on top of Mt. Fuji.
- **Tilted 30° or more: the scale at the centre of the view**, on the ground. This is the length on the parallel through the centre at this zoom, turned by the bearing.
- **In between**, the two are blended in log space (`TILT_BLEND_END` in `src/scale.ts`), so there is no step.
- **Close to high ground** the scale at the centre takes over as well (`CLOSE_BLEND`): it starts when the camera is as high above the ground as the ground is above the sea. At sea level, no scale larger than about 1:5,600 exists over the top of Mt. Yotei (1,898 m), because the camera would be inside the mountain.

`getScale()`, `setScale()` and the hash all use this one definition.

What follows from it:

- Below 30° of pitch over high ground, the same hash opens closer to the ground than it did before this definition (0.37 zoom levels for `#S25000` straight above Mt. Yotei). Hashes without terrain, tilted 30° or more, or in zoom mode open as before.
- There, the zoom for a scale also depends on the height of the map on the screen, because the camera stands higher over a larger map. The scale at sea level is the same on both.
- The elevation is often not known yet when a hash is opened. The zoom is then solved again when it arrives, unless the camera has moved in the meantime.
- Moves that keep the zoom, such as the arrow keys and `panTo`, lift the camera over a mountain. The map then looks smaller around the centre, and the number grows.

Attach after the initial map size and projection are set. When the scale solver reaches the iteration limit, it reports the rounded denominator of the view it achieved.

The browser suite exercises Web Mercator, a 45-degree camera tilt, a globe overview, and a synthetic 100 m DEM with MapLibre GL JS 6.22.0. At a globe overview targeting 1:50,000,000, the rounded measured denominator was 50,000,001.
