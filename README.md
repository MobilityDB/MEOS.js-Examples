# MEOS.js examples

Runnable examples for [MEOS.js](https://github.com/MobilityDB/MEOS.js), the WebAssembly bindings for MEOS.

<p align="center">
  <img src="public/demo.gif" width=600>
</p>

## Examples

| Page | What it shows |
|---|---|
| `trips.html` | **Animated trips**: BerlinMOD trajectories animated with DeckGL interleaved over a MapLibre basemap, with in-browser MEOS controls (see below). |
| `compare.html` | **Compare trips**: push one trip later in time with `shiftTime`, then overlay it on another's window with `shiftScaleTime` to compare both at equal progress. |
| `/jupyter/` | **Notebooks (JupyterLite)**: MEOS.js as an analysis library in an in-browser notebook (`TGeomPoint` length/speed/`shiftScaleTime`/`atGeom`). See [`jupyterlite/README.md`](./jupyterlite/README.md). |
| [`notebooks/`](./notebooks) | **GitHub-viewable notebooks**: the same analysis pre-executed with outputs committed (Deno kernel), so they render directly on GitHub — no install needed. See [`notebooks/README.md`](./notebooks/README.md). |
| [`programs/`](./programs) | **Example programs**: the C programs of `meos/examples` of MobilityDB, in TypeScript on Node.js (see [Example programs](#example-programs)). |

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

- **Colour by speed**: `tpoint_speed` (`meos.js/deckgl` `tripsWithSpeed`): each
  trail segment coloured by its instantaneous speed along the path.
- **Filter to a commune** : `tpoint_at_geom` (`TGeomPoint.atGeom`): clip each
  trajectory to a real Brussels commune boundary.
- **Restrict time window**: `temporal_at_tstzspan` (`TGeomPoint.atTsTzSpan`):
  keep only a sub-period.
- **Live positions**: `temporal_at_timestamptz` (`valueAtTimestamp`): a dot at
  each mobile's interpolated position at the current time.
- **Live stats**: trip count / data points / time span, recomputed in-browser
  as you filter.

## "Compare trips" - aligning disjoint trips

Real trips start at different moments and last different amounts of time, so
comparing "where were they at the same point in their journey?" is awkward. This
example makes that concrete on two BerlinMOD trips:

- **Push B later**: `temporal_shift_time` (`TGeomPoint.shiftTime`): trip B is
  offset by a few minutes to mimic a trip recorded at a different hour.
- **Align B onto A**: `temporal_shift_scale_time` (`TGeomPoint.shiftScaleTime`):
  one shift-and-scale call drops B exactly onto A's `[start, start + duration]`
  window, so both animate in lockstep and their shapes line up at equal
  progress.

Both intervals are passed as PostgreSQL interval strings (e.g. `'25 minutes'`,
`'1800 seconds'`); the adapter keeps the two trips on a single shared clock.

## "Notebooks" - MEOS.js in JupyterLite

A fully in-browser [JupyterLite](https://jupyterlite.readthedocs.io/) site with a
JavaScript kernel, showing MEOS.js as an analysis library rather than a map
renderer: `TGeomPoint` operations (`length`, `speed`, `shiftScaleTime`, `atGeom`)
run cell by cell, with the wasm loaded from a CDN. It is a separate (Python-built)
sub-project served at `/jupyter/`.

See **[`jupyterlite/README.md`](./jupyterlite/README.md)** for how to build, run,
and integrate it (`npm run build:jupyter` / `npm run build:site`).

## "GitHub-viewable notebooks" - pre-executed, like PyMEOS-Examples

The same MEOS.js analysis, but as `.ipynb` files **executed ahead of time with
their outputs committed**, so GitHub renders them directly (click and read — no
install, no run). This is the [PyMEOS-Examples](https://github.com/MobilityDB/PyMEOS-Examples)
layout, for the JavaScript bindings.

They run on the **[Deno](https://deno.com/) Jupyter kernel**, which loads MEOS.js
from npm (`npm:meos.js@1.0.2`, wasm included, Memory64 supported) and runs it
headlessly. Since GitHub strips JavaScript from notebook outputs, results are
emitted as JSON and **static SVG** (speed-coloured paths, polygon clipping)
rather than interactive maps.

Re-run with `npm run build:notebooks` (needs Deno on PATH). See
**[`notebooks/README.md`](./notebooks/README.md)**.

## Example programs

[`programs/`](./programs) holds the ports, on MEOS.js, of the C programs in
[meos/examples](https://github.com/MobilityDB/MobilityDB/tree/master/meos/examples) of MobilityDB,
which the [tutorial programs of MEOS](https://www.libmeos.org/tutorialprograms/) explain. Each
program has the name of its C program, and prints and writes the same output:

| Program | What it does |
|---|---|
| [01_hello_world](./programs/01_hello_world.ts), [01_hello_world_geodetic](./programs/01_hello_world_geodetic.ts) | Prints temporal points as WKT and MF-JSON |
| [02_ais_read](./programs/02_ais_read.ts) | Reads AIS records from a CSV file |
| [03_ais_assemble](./programs/03_ais_assemble.ts), [03_berlinmod_assemble](./programs/03_berlinmod_assemble.ts) | Assembles instants into trips |
| [04_ais_store](./programs/04_ais_store.ts) | Stores AIS records in a MobilityDB database |
| [04_ais_stream_db](./programs/04_ais_stream_db.ts), [04_ais_stream_file](./programs/04_ais_stream_file.ts) | Streams AIS records to a database or a file through expandable sequences |
| [05_berlinmod_disassemble](./programs/05_berlinmod_disassemble.ts) | Disassembles trips into instants |
| [06_berlinmod_clip](./programs/06_berlinmod_clip.ts) | Clips trips to the communes of Brussels |
| [07_berlinmod_tile](./programs/07_berlinmod_tile.ts) | Splits trips and their speed by tiles |
| [08_berlinmod_simplify](./programs/08_berlinmod_simplify.ts) | Simplifies trips |
| [09_berlinmod_aggregate](./programs/09_berlinmod_aggregate.ts) | Computes the extent and the temporal count of trips |
| [ais_transform](./programs/ais_transform.ts), [floatspanset_agg](./programs/floatspanset_agg.ts), [geo_inout](./programs/geo_inout.ts) | Transforms coordinates, aggregates span sets, reads and writes geometries |

`common.ts` holds what several programs share: the readers of the CSV files and the expandable
sequences.

The programs use the main branch of MEOS.js, from a clone beside the one of this repository, and
Node.js 24 or later, which runs their TypeScript as it is. The WebAssembly module of MEOS.js is
built with Docker. The programs read the data of MobilityDB, so they run from its folder
`meos/examples`:

```bash
git clone https://github.com/MobilityDB/MobilityDB.git
git clone https://github.com/MobilityDB/MEOS.js.git
git clone https://github.com/MobilityDB/MEOS.js-examples.git
cd MEOS.js
npm ci
npm run build:wasm
npm run build
cd ../MEOS.js-examples/programs
npm ci
cd ../../MobilityDB/meos/examples
node ../../../MEOS.js-examples/programs/02_ais_read.ts
```

`04_ais_store` and `04_ais_stream_db` store their data in a database with the MobilityDB
extension, whose connection string is their argument, such as
`"host=localhost user=postgres dbname=test"`. They create the tables `AISInstants` and `AISTrips`
again.

`tools/compare_examples.py` runs each C program and its JavaScript port and fails when their output
differs. The CI runs it on every pull request and every day. It takes the C library of MEOS, which
`pkg-config` finds under the name `meos`:

```bash
python3 tools/compare_examples.py --conninfo "<connection string>" ../MobilityDB
```

## License

The examples are provided under the [PostgreSQL License](./LICENSE).
