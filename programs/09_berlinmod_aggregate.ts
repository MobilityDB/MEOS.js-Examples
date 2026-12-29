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

// Port of meos/examples/09_berlinmod_aggregate.c: prints the extent of the
// BerlinMOD trips of data/berlinmod_trips.csv and their temporal count by hour.

import { performance } from 'node:perf_hooks';

import { initMeos, TGeomPoint, TsTzSpanSet } from 'meos.js';

import { CsvFile, print, printElapsed, timestamptz } from './common.ts';

const HOUR = { time: 3600000000n, day: 0, month: 0 };
const ORIGIN = timestamptz(new Date('2020-06-01'));

const start = performance.now();
await initMeos();
const file = new CsvFile('data/berlinmod_trips.csv', 5);
const trips = Array.from(file, ([, , , , hexwkb]) => TGeomPoint.fromHexWKB(hexwkb));
print(`\n${file.records} trip records read\n\n`);

print(`Extent\n------\n\n${TGeomPoint.extent(trips)!.asEWKT(6)}\n\n`);

// The time of each trip at an hour granularity
const hours = trips.map(trip => (trip.time() as TsTzSpanSet).tprecision(HOUR, ORIGIN));
print('Temporal count\n--------------\n\n');
for (const sequence of TsTzSpanSet.tCount(hours)!.sequences()) print(`${sequence.asText(0)}\n`);
printElapsed(start);
