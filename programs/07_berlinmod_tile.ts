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

// Port of meos/examples/07_berlinmod_tile.c: splits the BerlinMOD trips of
// data/berlinmod_trips.csv by spatial tiles of 5 km and their speed by tiles of
// 10 m/s and one day, and prints the count, the duration and the distance of
// each tile.

import { performance } from 'node:perf_hooks';

import { Geo, initMeos, STBox, TBox, TGeomPoint, type Interval, type Temporal, type TFloat } from 'meos.js';

import { CsvFile, intervalText, print, printElapsed, timestamptz } from './common.ts';

/** The count, the duration and, for the trips, the distance in km in a tile */
class Total {
	count = 0;
	duration: Interval = { time: 0n, day: 0, month: 0 };
	distance = 0;

	/** Counts a part of a trip or of a speed and adds its duration, field by field as PostgreSQL does */
	add(part: Temporal): void {
		const { time, day, month } = part.duration(false);
		this.count++;
		this.duration = {
			time: this.duration.time + time, day: this.duration.day + day, month: this.duration.month + month,
		};
	}
}

const start = performance.now();
await initMeos();
// The spatial tiles of the trips
const tripTiles = STBox.fromText('SRID=3857;STBOX X((473212.810151,6578740.528027),(499152.544688,6607165.513683))')
	.spaceTiles(5e3, 5e3, 0, Geo.fromText('Point(0 0)', 3857), true)
	.map(({ tile }) => ({ tile, total: new Total() }));
// The value and time tiles of the speed of the trips
const speedTiles = TBox.fromText('TBox XT([0, 35),[2020-06-01, 2020-06-05))')
	.valueTimeTilesFloat(10, { time: 0n, day: 1, month: 0 }, 0, timestamptz(new Date('2020-06-01')), true)
	.map(({ tile }) => ({ tile, total: new Total() }));

print('Processing records (one marker per trip)\n');
const file = new CsvFile('data/berlinmod_trips.csv', 5);
for (const [, , , , hexwkb] of file) {
	print('*');
	using trip = TGeomPoint.fromHexWKB(hexwkb);
	for (const { tile, total } of tripTiles) {
		using part = trip.atStbox(tile, false);
		if (part === null) continue;
		total.add(part);
		total.distance += part.length(true)! / 1e3;
	}
	using speed = trip.speed(true) as TFloat;
	for (const { tile, total } of speedTiles) {
		using part = speed.atTbox(tile);
		if (part !== null) total.add(part);
	}
}
print(`\n${file.records} records read.\n${file.nulls} incomplete records ignored.\n`);

print('-------------\n Trip tiles\n-------------\n');
tripTiles.forEach(({ tile, total }, i) => {
	const { time, day, month } = total.duration;
	if (time === 0n && day === 0 && month === 0) return;
	print(`Tile: ${i}, Box: ${tile.asEWKT(0)}, Count: ${total.count}, ` +
		`Duration: ${intervalText(total.duration)}, Distance: ${total.distance.toFixed(6)}\n`);
});
print('\n-------------\n Speed tiles\n-------------\n');
speedTiles.forEach(({ tile, total }, i) => {
	print(`Tile: ${i}, Span: ${tile.toFloatspan().asText(0)}, Period: ${tile.toTstzspan().asText(0)}, ` +
		`Count: ${total.count}, Duration: ${intervalText(total.duration)}\n`);
});
printElapsed(start);
