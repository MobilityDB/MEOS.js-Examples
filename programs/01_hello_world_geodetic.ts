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

// Port of meos/examples/01_hello_world_geodetic.c: reads temporal
// geography points in WKT and prints them in MF-JSON with their spatial
// reference system.

import { initMeos, TGeogPoint } from 'meos.js';

import { print } from './common.ts';

/** Prints a title, the text of a temporal geography point and its MF-JSON with its bounding box */
function show(title: string, wkt: string): void {
	using point = TGeogPoint.fromText(wkt);
	print(`\n${title}WKT:\n----\n${wkt}\n\nMF-JSON:\n--------\n${point.asMFJSON(1, 3, 6, 'EPSG:4326')}\n`);
}

await initMeos();
show('--------------------\n' +
	'| Temporal Instant |\n' +
	'--------------------\n\n',
	'POINT(1 1)@2000-01-01');
show('-------------------------------------------------\n' +
	'| Temporal Sequence with Discrete Interpolation |\n' +
	'-------------------------------------------------\n',
	'{POINT(1 1)@2000-01-01, POINT(2 2)@2000-01-02}');
show('-----------------------------------------------\n' +
	'| Temporal Sequence with Linear Interpolation |\n' +
	'-----------------------------------------------\n',
	'[POINT(1 1)@2000-01-01, POINT(2 2)@2000-01-02]');
show('--------------------------------------------\n' +
	'| Temporal Sequence with Step Interpolation |\n' +
	'--------------------------------------------\n',
	'Interp=Step;[POINT(1 1)@2000-01-01, POINT(2 2)@2000-01-02]');
show('---------------------------------------------------\n' +
	'| Temporal Sequence Set with Linear Interpolation |\n' +
	'---------------------------------------------------\n',
	'{[POINT(1 1)@2000-01-01, POINT(2 2)@2000-01-02],' +
	'[POINT(3 3)@2000-01-03, POINT(3 3)@2000-01-04]}');
show('------------------------------------------------\n' +
	'| Temporal Sequence Set with Step Interpolation |\n' +
	'------------------------------------------------\n',
	'Interp=Step;{[POINT(1 1)@2000-01-01, POINT(2 2)@2000-01-02],' +
	'[POINT(3 3)@2000-01-03, POINT(3 3)@2000-01-04]}');
