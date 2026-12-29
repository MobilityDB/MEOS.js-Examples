# MEOS.js notebooks

These notebooks use [MEOS.js](https://github.com/MobilityDB/MEOS.js), the JavaScript binding of MEOS,
as an analysis library. They hold their outputs, so GitHub shows their results with nothing to
install or run. The [JupyterLite](../jupyterlite/) site runs a notebook in the browser.

| Notebook | What it does |
|---|---|
| [01-getting-started](./01-getting-started.ipynb) | Reads a moving point, computes its length and its speed, draws it coloured by its speed, moves it in time and clips it to a polygon |
| [02-ais](./02-ais.ipynb) | Reads the AIS records of ships, assembles them into trips, draws them and stores them in a MobilityDB database |
| [03-berlinmod](./03-berlinmod.ipynb) | Takes the trips of cars in Brussels apart, clips them to the communes, simplifies them, aggregates them and splits them into tiles |

The notebooks of the other bindings, such as those of
[PyMEOS-Examples](https://github.com/MobilityDB/PyMEOS-Examples), take the same steps on the same
trips.

## Running them

The notebooks run on the Jupyter kernel of [Deno](https://deno.com/), with the main branch of MEOS.js,
built in a clone beside the one of this repository as the [README](../README.md#example-programs)
states. The version of Deno is 2.7.14: in the kernels of 2.8 and 2.9, a cell can end before the last
lines it prints reach the notebook.

```bash
curl -fsSL https://deno.land/install.sh | sh -s v2.7.14
npm run build:notebooks
```

`02-ais` and `03-berlinmod` read the data of the examples of MobilityDB, from a clone beside the one of
this repository or from the folder the environment variable `MEOS_EXAMPLES` names. `02-ais` stores its
trips in the database `DATABASE_URL` names, by default `postgresql://postgres@localhost:5432/test`,
where the extension MobilityDB is installed, and creates the table `AISTrips` again.

`build:notebooks` runs [`scripts/run-notebooks.sh`](../scripts/run-notebooks.sh), which installs the
kernel, runs each notebook and writes its outputs in it. The CI runs the notebooks on every pull
request and every day, and fails when what they print differs from what they hold.

GitHub runs no JavaScript of a notebook, so the drawings are SVG images. The interactive maps are the
pages `trips.html` and `compare.html`.
