/*****************************************************************************
 *
 * This MobilityDB code is provided under The PostgreSQL License.
 * Copyright (c) 2020-2026, Université libre de Bruxelles and MobilityDB
 * contributors
 *
 * Permission to use, copy, modify, and distribute this software and its
 * documentation for any purpose, without fee, and without a written
 * agreement is hereby granted, provided that the above copyright notice and
 * this paragraph and the following two paragraphs appear in all copies.
 *
 * IN NO EVENT SHALL UNIVERSITE LIBRE DE BRUXELLES BE LIABLE TO ANY PARTY FOR
 * DIRECT, INDIRECT, SPECIAL, INCIDENTAL, OR CONSEQUENTIAL DAMAGES, INCLUDING
 * LOST PROFITS, ARISING OUT OF THE USE OF THIS SOFTWARE AND ITS DOCUMENTATION,
 * EVEN IF UNIVERSITE LIBRE DE BRUXELLES HAS BEEN ADVISED OF THE POSSIBILITY
 * OF SUCH DAMAGE.
 *
 * UNIVERSITE LIBRE DE BRUXELLES SPECIFICALLY DISCLAIMS ANY WARRANTIES,
 * INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY
 * AND FITNESS FOR A PARTICULAR PURPOSE. THE SOFTWARE PROVIDED HEREUNDER IS ON
 * AN "AS IS" BASIS, AND UNIVERSITE LIBRE DE BRUXELLES HAS NO OBLIGATIONS TO
 * PROVIDE MAINTENANCE, SUPPORT, UPDATES, ENHANCEMENTS, OR MODIFICATIONS.
 *
 *****************************************************************************/

// Port of meos/examples/08_berlinmod_simplify.c: prints how many instants each
// BerlinMOD trip of data/berlinmod_trips.csv keeps when simplified by
// Douglas-Peucker and by its synchronized distance variant.

import { performance } from 'node:perf_hooks';

import { initMeos, TGeomPoint } from 'meos.js';

import { CsvFile, print, printElapsed } from './common.ts';

// The distance below which an instant is dropped
const DELTA_DISTANCE = 2;

const start = performance.now();
await initMeos();
const file = new CsvFile('data/berlinmod_trips.csv', 5);
const trips = Array.from(file, ([, vehId, day, seq, hexwkb]) =>
	({ of: `Vehicle: ${vehId}, Date: ${day}, Seq: ${seq}`, trip: TGeomPoint.fromHexWKB(hexwkb) }));
print(`\n${file.records} records read.\n${file.nulls} incomplete records ignored.\n`);

for (const { of, trip } of trips) {
	using dp = trip.douglasPeuckerSimplify(DELTA_DISTANCE, false);
	using sed = trip.douglasPeuckerSimplify(DELTA_DISTANCE, true);
	print(`${of}, No. of instants: ${trip.numInstants()}, No. of instants DP: ${dp.numInstants()}, ` +
		`No. of instants SED: ${sed.numInstants()}\n`);
}
printElapsed(start);
