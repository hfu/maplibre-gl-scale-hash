# Scale and projections

ScaleHash unprojects two points half a CSS pixel to the left and right of the viewport center. It measures their local horizontal distance on GRS80 using the meridional and prime-vertical radii of curvature. The reference scale denominator is that distance divided by the reference pixel size, rounded to a positive integer. A screen's physical pixel size can differ from the reference pixel size.

Use `#S{denominator}/{latitude}/{longitude}[/{bearing}/{pitch}]`. Changing the output mode keeps the current camera. Opening a scale hash solves for the camera zoom. If the requested scale exceeds the camera's zoom limits, the URL reflects the scale the camera reaches.

## Tilt, globe, and terrain

The extension uses the geographic coordinates returned by MapLibre for the two sampled pixels. The sample describes the horizontal scale at the center. The vertical scale can differ, especially on a tilted map. With a terrain source, the sample measures the horizontal ellipsoidal distance between the two ground hits. Follow the surface of the terrain for applications that require slope distance.

Attach after the initial map size and projection are set. To match loaded terrain on the first view, attach after the initial elevation data is ready. When the scale solver reaches the iteration limit, it reports the rounded denominator of the view it achieved.

The browser suite exercises Web Mercator, a 45-degree camera tilt, a globe overview, and a synthetic 100 m DEM with MapLibre GL JS 6.22.0. At a globe overview targeting 1:50,000,000, the rounded measured denominator was 50,000,001.
