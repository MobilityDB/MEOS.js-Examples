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

// Port of meos/examples/06_berlinmod_clip.c, whose #matrix_print it mirrors:
// prints the distance each vehicle of the BerlinMOD trips of
// data/berlinmod_trips.csv travels in each commune of Brussels, and inside and
// outside the region.

import { performance } from 'node:perf_hooks';

import { Geometry, initMeos, TGeomPoint } from 'meos.js';

import { CsvFile, print, printElapsed } from './common.ts';

const NUM_VEHICLES = 5;
const NUM_COMMUNES = 19;

// The distance of each vehicle, then of all, in total, in each commune,
// inside and outside the region
const distance: number[][] = Array.from({ length: NUM_VEHICLES + 1 }, () =>
	new Array<number>(NUM_COMMUNES + 3).fill(0));

/** printf's %<width>d */
function d(value: number, width: number): string {
	return String(value).padStart(width);
}

/** printf's %<width>.3f */
function f3(value: number, width: number): string {
	return value.toFixed(3).padStart(width);
}

function matrixPrint(allCommunes: boolean): void {
	let buf = '';
	const shown = (j: number): boolean => allCommunes || distance[NUM_VEHICLES][j] !== 0;
	const rule = (from: number, to: number): void => {
		for (let j = from; j < to; j++) {
			if (shown(j)) buf += '---------';
		}
	};

	buf += '\n                --';
	rule(1, NUM_COMMUNES + 2);
	buf += '\n                | Communes';
	buf += '\n    --------------';
	rule(1, NUM_COMMUNES + 2);
	buf += '\nVeh | Distance | ';
	for (let j = 1; j < NUM_COMMUNES + 1; j++) {
		if (shown(j)) buf += `   ${d(j, 2)}   `;
	}
	buf += '|  Inside | Outside\n';
	rule(0, NUM_COMMUNES + 3);
	buf += '\n';
	for (let i = 0; i < NUM_VEHICLES; i++) {
		buf += ` ${d(i + 1, 2)} | ${f3(distance[i][0], 8)} |`;
		for (let j = 1; j <= NUM_COMMUNES; j++) {
			if (shown(j)) buf += ` ${f3(distance[i][j], 7)}`;
		}
		for (let j = NUM_COMMUNES + 1; j < NUM_COMMUNES + 3; j++) {
			buf += ` | ${f3(distance[i][j], 7)}`;
		}
		buf += '\n';
	}
	rule(0, NUM_COMMUNES + 3);
	buf += `\n    | ${f3(distance[NUM_VEHICLES][0], 8)} |`;
	for (let j = 1; j <= NUM_COMMUNES; j++) {
		if (shown(j)) buf += ` ${f3(distance[NUM_VEHICLES][j], 7)}`;
	}
	for (let j = NUM_COMMUNES + 1; j < NUM_COMMUNES + 3; j++) {
		if (shown(j)) buf += ` | ${f3(distance[NUM_VEHICLES][j], 7)}`;
	}
	buf += '\n';
	rule(0, NUM_COMMUNES + 3);
	buf += '\n\n';
	print(buf);
}

const start = performance.now();
await initMeos();
const communes: Geometry[] = [];
for (const [, , , hexwkb] of new CsvFile('data/brussels_communes.csv', 4)) communes.push(Geometry.fromHexEWKB(hexwkb));
print(`${communes.length} commune records read\n`);
const [[, region]] = new CsvFile('data/brussels_region.csv', 2);
const brussels = Geometry.fromHexEWKB(region);
print('Brussels region record read\n');

print("Processing trip records (one '*' marker per trip)\n");
const file = new CsvFile('data/berlinmod_trips.csv', 5);
for (const [, vehId, , , hexwkb] of file) {
	print('*');
	using trip = TGeomPoint.fromHexWKB(hexwkb);
	// Adds the distance of a part of the trip, in km, to the columns of the vehicle and of all
	const add = (part: TGeomPoint | null, ...columns: number[]): void => {
		if (part === null) return;
		const km = part.length(true)! / 1000;
		for (const j of columns) {
			distance[Number(vehId) - 1][j] += km;
			distance[NUM_VEHICLES][j] += km;
		}
	};
	add(trip, 0);
	communes.forEach((commune, i) => add(trip.atGeometry(commune), i + 1, NUM_COMMUNES + 1));
	add(trip.minusGeometry(brussels), NUM_COMMUNES + 2);
}
print(`\n${file.records} trip records read.\n\n`);
// The argument states whether all communes, including those that have a zero
// value, are printed
matrixPrint(false);
printElapsed(start);
