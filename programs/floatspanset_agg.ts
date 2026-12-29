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

// Port of meos/examples/floatspanset_agg.c: reads the float span sets of
// data/floatspanset.csv and prints the union of those of each of ten groups.

import { performance } from 'node:perf_hooks';

import { FloatSpanSet, initMeos } from 'meos.js';

import { CsvFile, print, printElapsed } from './common.ts';

const NUM_GROUPS = 10;

const start = performance.now();
await initMeos();
const groups: FloatSpanSet[][] = Array.from({ length: NUM_GROUPS }, () => []);
const file = new CsvFile('data/floatspanset.csv', 2);
for (const [k, text] of file) {
	// The text of the span set is between quotes, since it holds commas
	const spanset = FloatSpanSet.fromText(text.slice(1, -1));
	groups[Number(k) % NUM_GROUPS].push(spanset);
	print(`k: ${k}, spanset: ${spanset.asText(3)}\n`);
}
print(`\n${file.records} records read.\n${file.nulls} incomplete records ignored.\n`);

groups.forEach((group, i) => {
	print(`----------\nGroup: ${i + 1}\n----------\nspanset: ${FloatSpanSet.spansetUnionAgg(group)?.asText(3)}\n`);
});
printElapsed(start);
