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

// Port of meos/examples/04_ais_stream_db.c: appends the AIS records of
// data/ais_instants.csv to one expandable sequence per ship, sent to a
// MobilityDB database each time it holds 1000 instants and restarted with its
// last two. The argument is the connection string of a database with the
// MobilityDB extension.

import { performance } from 'node:perf_hooks';

import { initMeos } from 'meos.js';

import { AisStream, BATCH_INSTANTS, print, printElapsed } from './common.ts';
import { connect } from './database.ts';

const start = performance.now();
const client = await connect();
await initMeos();
try {
	print('Creating the table AISTrips in the database\n');
	await client.query('DROP TABLE IF EXISTS public.AISTrips');
	await client.query('CREATE TABLE public.AISTrips(MMSI integer PRIMARY KEY, trip public.tgeogpoint)');

	print(`Accumulating ${BATCH_INSTANTS} instants before sending them to the database\n` +
		"(one '*' marker every database update)\n");
	const stream = new AisStream();
	for (const { mmsi, trip } of stream) {
		await client.query('INSERT INTO public.AISTrips(MMSI, trip) VALUES ($1, $2) ' +
			'ON CONFLICT (MMSI) DO UPDATE SET trip = public.update(AISTrips.trip, EXCLUDED.trip, true)',
			[mmsi, trip]);
	}
	print(`\n${stream.ais.file.records} records read\n${stream.ais.file.nulls} incomplete records ignored\n` +
		`${stream.writes} writes to the database\n`);

	const query = 'SELECT MMSI, public.numInstants(trip) FROM public.AISTrips;';
	print(`Result of the query '${query}'\n\n`);
	print('   mmsi    | numinstants\n');
	print('-----------+-------------\n');
	for (const row of (await client.query(query)).rows) print(` ${row.mmsi} |     ${row.numinstants}\n`);
	printElapsed(start);
} finally {
	await client.end();
}
