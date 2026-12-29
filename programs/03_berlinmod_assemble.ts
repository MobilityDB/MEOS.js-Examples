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

// Port of meos/examples/03_berlinmod_assemble.c: assembles the BerlinMOD
// instants of data/berlinmod_instants.csv, which 05_berlinmod_disassemble
// writes, into trips, and writes them to data/berlinmod_trips_new.csv.

import * as fs from 'node:fs';
import { performance } from 'node:perf_hooks';

import { initMeos, TGeomPoint, TSequence, WKB_EXTENDED } from 'meos.js';

import { CsvFile, print, printElapsed } from './common.ts';

// One '*' marker is printed every MARKER_INSTANTS instants
const MARKER_INSTANTS = 1000;

const start = performance.now();
await initMeos();
print(`Reading the instants (one '*' marker every ${MARKER_INSTANTS} instants)\n`);

// The trips in the order they first appear, each with its vehicle, its day and
// its number in the day, as the file states them
const trips = new Map<string, { of: string; instants: TGeomPoint[] }>();
const file = new CsvFile('data/berlinmod_instants.csv', 6);
for (const [tripId, vehId, day, seq, point, t] of file) {
	if (file.records % MARKER_INSTANTS === 0) print('*');
	let trip = trips.get(tripId);
	if (trip === undefined) {
		trip = { of: `${vehId},${day},${seq}`, instants: [] };
		trips.set(tripId, trip);
	}
	trip.instants.push(TGeomPoint.fromText(`${point}@${t}`));
}
print(`\n${file.records} records read from file 'berlinmod_instants.csv'.\n` +
	`${file.nulls} incomplete records ignored.\n${trips.size} trips read.\n`);

print("Assembled trips written to file 'berlinmod_trips_new.csv'\n");
const lines = ['tripid,vehid,day,seqno,trip'];
for (const [tripId, { of, instants }] of trips) {
	const trip = TSequence.make(instants, true, true, 'Linear', true) as TGeomPoint;
	print(`TripId: ${tripId}, Number of input instants: ${instants.length}, ` +
		`Distance travelled ${trip.length(true)!.toFixed(6)}\n`);
	lines.push(`${tripId},${of},${trip.asHexWKB(WKB_EXTENDED)}`);
}
fs.writeFileSync('data/berlinmod_trips_new.csv', lines.join('\n') + '\n');
printElapsed(start);
