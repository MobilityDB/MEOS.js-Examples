#!/usr/bin/env bash
# Execute every notebook in notebooks/ with the Deno Jupyter kernel and write the
# outputs back into the .ipynb files, so they render on GitHub without anyone
# having to run them. Re-run this whenever a notebook's code changes.
#
# Needs Deno 2.7.14 (https://deno.com/) on PATH and MEOS.js built in a clone beside
# this repository. Reuses the JupyterLite venv for `jupyter nbconvert` (it already
# ships it); creates that venv if missing.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
venv="$here/jupyterlite/.venv"

if ! command -v deno >/dev/null 2>&1; then
  echo "✗ Deno not found. Install it: https://deno.com/  (curl -fsSL https://deno.land/install.sh | sh -s v2.7.14)" >&2
  exit 1
fi

echo "→ Registering the Deno Jupyter kernel…"
deno jupyter --install >/dev/null 2>&1 || deno jupyter --unstable --install >/dev/null 2>&1 || true

if [ ! -x "$venv/bin/jupyter" ]; then
  echo "→ Creating Python venv for nbconvert…"
  python3 -m venv "$venv"
  "$venv/bin/pip" install -q -r "$here/jupyterlite/requirements.txt"
fi

shopt -s nullglob
for nb in "$here"/notebooks/*.ipynb; do
  echo "→ Executing $(basename "$nb")…"
  "$venv/bin/jupyter" nbconvert --to notebook --execute --inplace \
    --ExecutePreprocessor.kernel_name=deno \
    --ExecutePreprocessor.timeout=300 \
    "$nb"
done

echo "✓ Notebooks executed with outputs baked in."
