# MEOS.js examples

Runnable examples for [MEOS.js](https://github.com/MobilityDB/MEOS.js), the WebAssembly bindings for MEOS.

A landing page (`index.html`) lists the examples; each example is its own page,
all sharing one Vite project (multi-page app). All temporal logic runs **in the
browser** via MEOS.js.

## Examples

| Page | What it shows |
|---|---|
| `trips.html` | **Animated trips** — BerlinMOD trajectories animated with DeckGL interleaved over a MapLibre basemap, with in-browser MEOS controls (see below). |
| _(soon)_ | **Compare trips** — align disjoint trips with `shiftScaleTime`. |

## Run

```bash
npm install
npm run dev
```

Open the printed URL in a **browser with WebAssembly Memory64** support (recent Chrome/Chromium 133+ or recent Firefox).

## "Animated trips" - MEOS operations in the browser

The pipeline:

```
WKT  →  TGeomPoint            (MEOS.js, WebAssembly Memory64)
     →  tgeompointsToTrips    (meos.js/deckgl adapter, shared animation clock)
     →  tripsLayer            (meos.js/deckgl/layer factory)
     →  DeckGL TripsLayer     (interleaved over MapLibre)
```

Each control runs a MobilityDB operation client-side on the wasm module:

- **Colour by speed**: `tpoint_speed` (`meos.js/deckgl` `speedSeries`): trips
  coloured by their average instantaneous speed.
- **Filter to a commune** : `tpoint_at_geom` (`TGeomPoint.atGeom`): clip each
  trajectory to a real Brussels commune boundary.
- **Restrict time window**: `temporal_at_tstzspan` (`TGeomPoint.atTsTzSpan`):
  keep only a sub-period.
- **Live positions**: `temporal_at_timestamptz` (`valueAtTimestamp`): a dot at
  each mobile's interpolated position at the current time.
- **Live stats**: trip count / data points / time span, recomputed in-browser
  as you filter.
