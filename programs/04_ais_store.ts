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

// Port of meos/examples/04_ais_store.c: stores the AIS records of
// data/ais_instants.csv in a MobilityDB database, one row per record holding
// its location and its speed over ground (SOG) as temporal instants. The
// argument is the connection string of a database with the MobilityDB
// extension.

import { performance } from 'node:perf_hooks';

import { initMeos } from 'meos.js';

import { AisFile, print, printElapsed } from './common.ts';
import { connect } from './database.ts';

// One '*' marker is printed every MARKER_INSTANTS instants
const MARKER_INSTANTS = 10000;
// The number of records one INSERT stores
const BULK_INSERT = 20;

const start = performance.now();
const client = await connect();
await initMeos();
try {
	print('Creating the table in the database\n');
	await client.query('DROP TABLE IF EXISTS public.AISInstants');
	await client.query('CREATE TABLE public.AISInstants(MMSI integer, location public.tgeogpoint, SOG public.tfloat)');

	await client.query('BEGIN');
	// Stores the rows and empties them. The text MEOS writes for the values
	// holds no quote.
	const rows: string[] = [];
	const insert = async (): Promise<void> => {
		await client.query(`INSERT INTO public.AISInstants(MMSI, location, SOG) VALUES ${rows.join(', ')}`);
		rows.length = 0;
	};
	print(`Reading the instants (one '*' marker every ${MARKER_INSTANTS} instants)\n`);
	const ais = new AisFile();
	for (const record of ais) {
		if (ais.file.records % MARKER_INSTANTS === 0) print('*');
		using location = record.location();
		using sog = record.speed();
		rows.push(`(${record.mmsi}, '${location.asEWKT()}', '${sog.asText()}')`);
		if (rows.length === BULK_INSERT) await insert();
	}
	if (rows.length > 0) await insert();
	print(`\n${ais.file.records} records read.\n${ais.file.nulls} incomplete records ignored.\n`);

	const query = 'SELECT COUNT(*) FROM public.AISInstants';
	const result = await client.query(query);
	await client.query('END');
	print(`Query '${query}' returned ${result.rows[0].count}\n`);
	printElapsed(start);
} finally {
	await client.end();
}
