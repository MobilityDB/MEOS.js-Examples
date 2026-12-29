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

// What several programs share: the reader of a CSV file of meos/examples/data,
// the AIS records and their expandable sequences, and the output as the C
// programs write it.

import * as fs from 'node:fs';
import { performance } from 'node:perf_hooks';

import { Temporal, TFloat, TGeogPoint, TSequence, type Interval } from 'meos.js';

/** Writes the text as printf does, adding no newline */
export function print(text: string): void {
	process.stdout.write(text);
}

/** The C program's line stating how long it ran, from a start of performance.now() */
export function printElapsed(start: number): void {
	print(`The program took ${((performance.now() - start) / 1000).toFixed(6)} seconds to execute\n`);
}

/**
 * The records of a CSV file after its header, each split in its fields, the
 * last of which keeps its commas. A record with a missing value is counted in
 * `nulls`, and the others in `records`.
 */
export class CsvFile implements Iterable<string[]> {
	records = 0;
	nulls = 0;
	readonly path: string;
	readonly fields: number;

	constructor(path: string, fields: number) {
		this.path = path;
		this.fields = fields;
	}

	*[Symbol.iterator](): Generator<string[]> {
		const lines = fs.readFileSync(this.path, 'utf-8').split('\n');
		if (lines[lines.length - 1] === '') lines.pop();
		for (const line of lines.slice(1)) {
			const parts = line.split(',');
			const record = parts.slice(0, this.fields - 1);
			if (parts.length >= this.fields) record.push(parts.slice(this.fields - 1).join(','));
			if (record.length !== this.fields || record.includes('')) {
				print('Record with missing values ignored\n');
				this.nulls++;
				continue;
			}
			this.records++;
			yield record;
		}
	}
}

/**
 * The text MEOS outputs for a temporal value, temporal_out, where the asText of
 * a temporal point writes its positions in WKT.
 */
export function output(temp: Temporal, decimals: number): string {
	return Temporal.prototype.asText.call(temp, decimals);
}

/** The PostgreSQL timestamptz of a date: the microseconds since 2000-01-01 */
export function timestamptz(date: Date): bigint {
	return BigInt(date.getTime() - Date.UTC(2000, 0, 1)) * 1000n;
}

/** The text of an interval of days and time, as PostgreSQL writes it */
export function intervalText(interval: Interval): string {
	const seconds = interval.time / 1000000n;
	const two = (n: bigint): string => String(n).padStart(2, '0');
	const micros = String(interval.time % 1000000n).padStart(6, '0').replace(/0+$/, '');
	const days = interval.day === 0 ? '' : `${interval.day} day${interval.day === 1 ? '' : 's'}`;
	if (interval.time === 0n && days !== '') return days;
	const time = `${two(seconds / 3600n)}:${two(seconds / 60n % 60n)}:${two(seconds % 60n)}`;
	return `${days}${days && ' '}${time}${micros && '.'}${micros}`;
}

/**
 * One AIS record. Its coordinates are WGS84 longitude and latitude; they, the
 * speed over ground (SOG) and the timestamp, in UTC, are the text of the file,
 * which MEOS reads.
 */
export interface AisRecord {
	mmsi: number;
	/** The location of the ship */
	location(): TGeogPoint;
	/** The speed over ground of the ship */
	speed(): TFloat;
}

/** The records of data/ais_instants.csv */
export class AisFile implements Iterable<AisRecord> {
	readonly file = new CsvFile('data/ais_instants.csv', 5);

	*[Symbol.iterator](): Generator<AisRecord> {
		for (const [t, mmsi, latitude, longitude, sog] of this.file) {
			yield {
				mmsi: Number(mmsi),
				location: () => TGeogPoint.fromText(`SRID=4326;Point(${longitude} ${latitude})@${t}`),
				speed: () => TFloat.fromText(`${sog}@${t}`),
			};
		}
	}
}

/** The number of instants a streamed trip holds when it is sent */
export const BATCH_INSTANTS = 1000;
/** The number of instants a streamed trip keeps when it is restarted */
const KEEP_INSTANTS = 2;
/** The maximum number of ships in the input file */
export const MAX_SHIPS = 5;

/**
 * Appends each AIS record to the expandable sequence of its ship, and yields
 * the ship and the text of its sequence each time it holds BATCH_INSTANTS
 * instants. Once the loop over it has sent the text, a `*` is printed and the
 * sequence restarts with its last instants.
 */
export class AisStream implements Iterable<{ mmsi: number; trip: string }> {
	readonly ais = new AisFile();
	writes = 0;

	*[Symbol.iterator](): Generator<{ mmsi: number; trip: string }> {
		const trips = new Map<number, Temporal>();
		for (const record of this.ais) {
			const { mmsi } = record;
			let trip = trips.get(mmsi);
			if (trip === undefined && trips.size === MAX_SHIPS)
				throw new RangeError(`The maximum number of ships in the input file is bigger than ${MAX_SHIPS}`);
			if (trip?.numInstants() === BATCH_INSTANTS) {
				yield { mmsi, trip: output(trip, 15) };
				this.writes++;
				print('*');
				const last: Temporal[] = [];
				for (let n = BATCH_INSTANTS - KEEP_INSTANTS + 1; n <= BATCH_INSTANTS; n++) last.push(trip.instantN(n)!);
				trip.free();
				trip = TSequence.make(last, true, true, 'Linear', false);
			}
			using instant = record.location();
			// The sequence is appended to in place while it has room for an
			// instant, and replaced by a larger one otherwise
			trips.set(mmsi, trip === undefined
				? TSequence.make([instant], true, true, 'Linear', false)
				: trip.appendTinstant(instant, 'Linear', 0, null, true));
		}
	}
}
