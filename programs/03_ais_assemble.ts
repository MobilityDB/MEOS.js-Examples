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

// Port of meos/examples/03_ais_assemble.c: assembles the AIS records of
// data/ais_instants.csv into the trip and the speed over ground of each ship,
// and writes them to data/ais_trips_new.csv.

import * as fs from 'node:fs';
import { performance } from 'node:perf_hooks';

import { initMeos, TSequence, type TFloat, type TGeogPoint } from 'meos.js';

import { AisFile, MAX_SHIPS, output, print, printElapsed } from './common.ts';

// One '*' marker is printed every MARKER_INSTANTS instants
const MARKER_INSTANTS = 10000;

const start = performance.now();
await initMeos();
print(`Reading the instants (one '*' marker every ${MARKER_INSTANTS} instants)\n`);

// The instants of each ship, in the order the ships first appear
const ships = new Map<number, { locations: TGeogPoint[]; speeds: TFloat[] }>();
const ais = new AisFile();
for (const record of ais) {
	if (ais.file.records % MARKER_INSTANTS === 0) print('*');
	let ship = ships.get(record.mmsi);
	if (ship === undefined) {
		if (ships.size === MAX_SHIPS)
			throw new RangeError(`The maximum number of ships in the input file is bigger than ${MAX_SHIPS}`);
		ship = { locations: [], speeds: [] };
		ships.set(record.mmsi, ship);
	}
	ship.locations.push(record.location());
	ship.speeds.push(record.speed());
}
print(`\n${ais.file.records} records read.\n${ais.file.nulls} incomplete records ignored.\n`);
print(`${ships.size} trips read.\n`);

const lines = ['mmsi,trip,sog'];
for (const [mmsi, { locations, speeds }] of ships) {
	const trip = TSequence.make(locations, true, true, 'Linear', true) as TGeogPoint;
	const sog = TSequence.make(speeds, true, true, 'Linear', true) as TFloat;
	print(`MMSI: ${mmsi}, Number of input instants: ${locations.length}\n`);
	print(`  Trip -> Number of instants: ${trip.numInstants()}, ` +
		`Distance travelled ${trip.length(true)!.toFixed(6)}\n`);
	print(`  SOG -> Number of instants: ${sog.numInstants()}, ` +
		`Time-weighted average ${sog.twAvg().toFixed(6)}\n`);
	lines.push(`${mmsi},${output(trip, 6)},${output(sog, 6)}`);
}
fs.writeFileSync('data/ais_trips_new.csv', lines.join('\n') + '\n');
printElapsed(start);
