# This MobilityDB code is provided under The PostgreSQL License.
# Copyright (c) 2020-2026, Université libre de Bruxelles and MobilityDB
# contributors
#
# Permission to use, copy, modify, and distribute this software and its
# documentation for any purpose, without fee, and without a written
# agreement is hereby granted, provided that the above copyright notice and
# this paragraph and the following two paragraphs appear in all copies.
#
# IN NO EVENT SHALL UNIVERSITE LIBRE DE BRUXELLES BE LIABLE TO ANY PARTY FOR
# DIRECT, INDIRECT, SPECIAL, INCIDENTAL, OR CONSEQUENTIAL DAMAGES, INCLUDING
# LOST PROFITS, ARISING OUT OF THE USE OF THIS SOFTWARE AND ITS DOCUMENTATION,
# EVEN IF UNIVERSITE LIBRE DE BRUXELLES HAS BEEN ADVISED OF THE POSSIBILITY
# OF SUCH DAMAGE.
#
# UNIVERSITE LIBRE DE BRUXELLES SPECIFICALLY DISCLAIMS ANY WARRANTIES,
# INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY
# AND FITNESS FOR A PARTICULAR PURPOSE. THE SOFTWARE PROVIDED HEREUNDER IS ON
# AN "AS IS" BASIS, AND UNIVERSITE LIBRE DE BRUXELLES HAS NO OBLIGATIONS TO
# PROVIDE MAINTENANCE, SUPPORT, UPDATES, ENHANCEMENTS, OR MODIFICATIONS.

"""
Hold each JavaScript program to the C program it ports.

The program programs/<name>.ts ports MobilityDB's meos/examples/<name>.c. This builds the C program
against the installed libmeos (found through pkg-config), runs it and its port in UTC, each
program in its own copy of meos/examples, the directory whose data/ both read and write, and
fails when the two print anything different, the C program's elapsed-time line aside,
since no two runs share it, or leave a different file in data/.

One difference is not the port's: MEOS.js computes in WebAssembly with the libm of Emscripten,
whose sin, cos and atan2 differ in their last bit from those of glibc on some arguments, so a
length summed over thousands of geodesic segments differs at about 1e-11 of itself from the
native one, and a number printed to six decimals can end one unit apart. A line differing in
that alone, each number written with the same decimals and at most one unit of its last one
apart, is reported and accepted; any other difference fails.

A program that stores its data in a database (its C source includes libpq-fe.h) takes a
connection string as argument. It runs when --conninfo gives one, to a database with the
MobilityDB extension, whose tables AISInstants and AISTrips it creates again.

Usage: python tools/compare_examples.py [--conninfo CONNINFO] <MobilityDB checkout> [<name>...]
The names, such as 02_ais_read, are the ports to run, all of them when none is given.
"""

import argparse
import difflib
import filecmp
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# The modules of programs/ that are no program
SHARED = {"common", "database"}
ELAPSED = re.compile(r"^The program took .* seconds to execute$")
NUMBER = re.compile(r"-?\d+(?:\.(\d+))?")


def pkg_config(*packages: str) -> list[str]:
    """The compiler and linker flags of the packages."""
    run = subprocess.run(["pkg-config", "--cflags", "--libs", *packages], capture_output=True, text=True, check=True)
    return run.stdout.split()


def printed(cmd: list[str], cwd: Path) -> list[str] | None:
    """The lines a program prints in UTC from cwd, its elapsed-time line aside, or None when
    it fails, its error output then printed."""
    run = subprocess.run(cmd, cwd=cwd, env=dict(os.environ, TZ="UTC"), capture_output=True, text=True)
    if run.returncode != 0:
        print(f"::error::{' '.join(Path(arg).name for arg in cmd[:2])} exited with {run.returncode}:")
        print(run.stderr)
        return None
    return [line for line in run.stdout.splitlines() if not ELAPSED.match(line)]


def different_files(c_data: Path, js_data: Path) -> list[str]:
    """The files of the two data directories that are not the same, by name."""
    names = sorted({f.name for d in (c_data, js_data) for f in d.iterdir()})
    _same, different, missing = filecmp.cmpfiles(c_data, js_data, names, shallow=False)
    return sorted(different + missing)


def last_digit_apart(c_line: str, js_line: str) -> bool:
    """Whether two lines differ only in the last digit of numbers, each written with the same
    decimals and at most one unit of its last one apart; an integer, a count or an
    identifier, is never apart, as #lastDigitApart of MEOS.js states it."""
    if NUMBER.sub("#", c_line) != NUMBER.sub("#", js_line):
        return False
    for c, js in zip(NUMBER.finditer(c_line), NUMBER.finditer(js_line)):
        decimals = len(c[1] or "")
        if len(js[1] or "") != decimals:
            return False
        if abs(int(c[0].replace(".", "")) - int(js[0].replace(".", ""))) > (decimals > 0):
            return False
    return True


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mobilitydb", type=Path, help="the MobilityDB checkout whose meos/examples the ports port")
    ap.add_argument("names", nargs="*", metavar="name", help="the ports to run, all of them when none is given")
    ap.add_argument("--conninfo", help="the database of the programs that store their data in one")
    args = ap.parse_args()
    examples = args.mobilitydb.resolve() / "meos" / "examples"

    names = args.names or sorted(port.stem for port in ROOT.glob("programs/*.ts") if port.stem not in SHARED)
    if not names:
        print("::error::no program under programs")
        return 1
    failed = False
    for name in names:
        source = examples / f"{name}.c"
        database = "libpq-fe.h" in source.read_text()
        if database and args.conninfo is None:
            print(f"not run: {name} stores its data in a database, which --conninfo gives")
            continue
        conninfo = [args.conninfo] if database else []
        flags = pkg_config("meos", *(["libpq"] if database else []))
        with tempfile.TemporaryDirectory() as tmp:
            c_dir, js_dir = Path(tmp) / "c", Path(tmp) / "js"
            program = Path(tmp) / name
            shutil.copytree(examples, c_dir)
            shutil.copytree(examples, js_dir)
            subprocess.run(["cc", "-o", str(program), str(source), *flags, "-lm"], check=True)
            c_lines = printed([str(program), *conninfo], c_dir)
            js_lines = printed(["node", str(ROOT / "programs" / f"{name}.ts"), *conninfo], js_dir)
            if c_lines is None or js_lines is None:
                failed = True
                continue
            files = different_files(c_dir / "data", js_dir / "data")
            for file in files:
                failed = True
                print(f"::error::{name} leaves a data/{file} that meos/examples/{name}.c does not")
        apart = [(c, js) for c, js in zip(c_lines, js_lines) if c != js]
        if len(c_lines) != len(js_lines) or not all(last_digit_apart(c, js) for c, js in apart):
            failed = True
            print(f"::error::{name} prints what meos/examples/{name}.c does not:")
            diff = difflib.unified_diff(c_lines, js_lines, f"{name}.c", f"{name}.ts", lineterm="")
            print("\n".join(list(diff)[:40]))
        elif not files:
            print(f"same output: {name} and meos/examples/{name}.c ({len(c_lines)} lines)")
            for c, js in apart:
                print(f"  apart in the last digit of a number: {c} | {js}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
