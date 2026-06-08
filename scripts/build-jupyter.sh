#!/usr/bin/env bash
# Build the JupyterLite site into public/jupyter so `vite build` bundles it at
# /jupyter. Creates the Python venv and installs deps on first run.
#
# Build into _output then copy (a JupyterLite path bug breaks the
# jupyter-lite.json patch step when --output-dir points straight at public/jupyter).
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
lite="$here/jupyterlite"
venv="$lite/.venv"

if [ ! -x "$venv/bin/jupyter" ]; then
  echo "→ Creating Python venv and installing JupyterLite…"
  python3 -m venv "$venv"
  "$venv/bin/pip" install -q -r "$lite/requirements.txt"
fi

echo "→ Building JupyterLite…"
rm -rf "$lite/_output" "$lite/.jupyterlite.doit.db"
( cd "$lite" && "$venv/bin/jupyter" lite build --contents content --output-dir _output )

echo "→ Copying to public/jupyter…"
rm -rf "$here/public/jupyter"
mkdir -p "$here/public/jupyter"
cp -r "$lite/_output/." "$here/public/jupyter/"

echo "✓ JupyterLite ready at public/jupyter. Run 'npm run build' to bundle it into dist/."
