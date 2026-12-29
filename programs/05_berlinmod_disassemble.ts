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

// Port of meos/examples/05_berlinmod_disassemble.c: writes the instants of the
// BerlinMOD trips of data/berlinmod_trips.csv to data/berlinmod_instants.csv in
// the order of their timestamps, an instant of an earlier trip of the file
// first on a tie.

import * as fs from 'node:fs';
import { performance } from 'node:perf_hooks';

import { initMeos, TGeomPoint } from 'meos.js';

import { CsvFile, print, printElapsed } from './common.ts';

const start = performance.now();
await initMeos();
const file = new CsvFile('data/berlinmod_trips.csv', 5);
const instants: { t: bigint; line: string }[] = [];
for (const [tripId, vehId, day, seq, hexwkb] of file) {
	using trip = TGeomPoint.fromHexWKB(hexwkb);
	for (const instant of trip.instants() as TGeomPoint[]) {
		// The text of an instant is its point, an @ and its timestamp
		const [point, t] = instant.asEWKT(6).split('@');
		instants.push({ t: instant.startTimestamptz(), line: `${tripId},${vehId},${day},${seq},${point},${t}\n` });
		instant.free();
	}
}
// The sort is stable, so the instants of one timestamp stay in the order of their trips
instants.sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : 0);
fs.writeFileSync('data/berlinmod_instants.csv',
	'tripid,vehid,day,seqno,geom,t\n' + instants.map(instant => instant.line).join(''));

print(`${file.records} trip records read from file 'berlinmod_trips.csv'.\n`);
print(`${instants.length} observation records written in file 'berlinmod_instants.csv'.\n`);
printElapsed(start);
