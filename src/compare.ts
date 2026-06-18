/**
 * MEOS.js × DeckGL — comparing two trips that happened at different times.
 *
 * Real trips rarely line up: they start at different moments and last different
 * amounts of time, so "where were they at the same point in their journey?" is
 * hard to see. MEOS `shiftScaleTime` fixes that by mapping one trip's timeline
 * onto another's in a single shift-and-scale operation.
 *
 * Here trip B is first pushed later in time (`shiftTime`) to simulate a trip
 * recorded at a different hour; ticking "Align" remaps it onto trip A's exact
 * time window (`shiftScaleTime`), so both animate in lockstep and their shapes
 * can be compared at equal progress. All of this runs in the browser on wasm.
 */

import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { Layer, type PickingInfo } from '@deck.gl/core';
import { ScatterplotLayer } from '@deck.gl/layers';

import { initMeos, TGeomPoint } from 'meos.js';
import { tgeompointsToTrips, type Trip, type TripCollection } from 'meos.js/deckgl';
import { tripsLayer } from 'meos.js/deckgl/layer';

import { loadTrajectoryWkts } from './trajectories';
import { getTheme, mapStyle, themeColors, setupThemeToggle } from './theme';

const statusEl = document.getElementById('status')!;
const introEl = document.getElementById('intro')!;
const controlsEl = document.getElementById('controls')!;
const clockEl = document.getElementById('clock')!;
const readoutEl = document.getElementById('readout')!;
const timeEl = document.getElementById('time') as HTMLInputElement;
const playPauseEl = document.getElementById('playPause') as HTMLButtonElement;
const speedEl = document.getElementById('speed') as HTMLSelectElement;
const tripAEl = document.getElementById('tripA') as HTMLSelectElement;
const tripBEl = document.getElementById('tripB') as HTMLSelectElement;
const offsetEl = document.getElementById('offset') as HTMLInputElement;
const offsetValEl = document.getElementById('offsetVal')!;
const alignEl = document.getElementById('align') as HTMLInputElement;

// All sample trips are rebased to this common start by the conversion script.
const ORIGIN = Date.UTC(2020, 5, 1, 8, 0, 0);
const EPOCH_2000_MS = Date.UTC(2000, 0, 1);
const toTstz = (epochMs: number): number => Math.round((epochMs - EPOCH_2000_MS) * 1000);

const COLOR_A: [number, number, number] = [0, 200, 255];
const COLOR_B: [number, number, number] = [255, 150, 40];

const fmt = (sec: number): string => {
	const m = Math.floor(sec / 60);
	const s = Math.round(sec % 60);
	return `${m}:${String(s).padStart(2, '0')}`;
};

function parsePoint(wkt: string): [number, number] | null {
	const m = wkt.match(/\(\s*([-\d.eE+]+)\s+([-\d.eE+]+)/);
	return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
}

const state = {
	idxA: 0,
	idxB: 1,
	offsetMin: 25,
	aligned: false,
};

interface ActiveView {
	tgeoms: [TGeomPoint, TGeomPoint]; // [A, shown B]
	owned: TGeomPoint[]; // transient objects to free on the next rebuild
	collection: TripCollection;
	durA: number;
	durB: number;
}

async function main(): Promise<void> {
	await initMeos();
	statusEl.innerHTML = '<span class="spinner"></span>Loading trajectories…';

	const wkts = await loadTrajectoryWkts();
	const base = wkts.map(wkt => TGeomPoint.fromString(wkt));

	// Duration (seconds) of a single trip, measured from its own start.
	const durationSec = (t: TGeomPoint): number => tgeompointsToTrips([t]).timeRange[1];

	let active: ActiveView | null = null;
	let current = 0; // seconds, relative to ORIGIN
	let trailLength = 1;

	const rebuild = (): void => {
		active?.owned.forEach(t => t.free());

		const a = base[state.idxA];
		const durA = durationSec(a);
		const durB = durationSec(base[state.idxB]);

		// Push B later in time to mimic a trip recorded at another hour.
		const bRaw = base[state.idxB].shiftTime(`${state.offsetMin} minutes`);
		const owned: TGeomPoint[] = [bRaw];

		let bShown = bRaw;
		if (state.aligned) {
			// shiftScaleTime: undo the offset AND rescale B's span to A's, i.e.
			// drop B exactly onto A's [start, start + durA] window in one call.
			const bAligned = bRaw.shiftScaleTime(
				`-${state.offsetMin} minutes`,
				`${Math.max(1, Math.round(durA))} seconds`
			);
			owned.push(bAligned);
			bShown = bAligned;
		}

		const collection = tgeompointsToTrips([a, bShown], { timeOrigin: ORIGIN });
		active = { tgeoms: [a, bShown], owned, collection, durA, durB };

		trailLength = (collection.timeRange[1] || 1) * 0.25;
		timeEl.max = String(collection.timeRange[1]);
		timeEl.step = String(Math.max(collection.timeRange[1] / 1000, 0.001));

		const scale = durB > 0 ? durA / durB : 1;
		readoutEl.innerHTML = state.aligned
			? `A&nbsp;#${state.idxA}: 0:00 → ${fmt(durA)}<br>` +
				`B&nbsp;#${state.idxB}: aligned onto A (shift −${state.offsetMin} min, scale ×${scale.toFixed(2)})`
			: `A&nbsp;#${state.idxA}: 0:00 → ${fmt(durA)} &nbsp;(dur ${fmt(durA)})<br>` +
				`B&nbsp;#${state.idxB}: +${state.offsetMin}:00 → ${fmt(state.offsetMin * 60 + durB)} &nbsp;(dur ${fmt(durB)})`;
	};

	const livePositions = (
		currentTime: number
	): Array<{ position: [number, number]; color: [number, number, number] }> => {
		const { tgeoms, collection } = active!;
		const tstz = toTstz(collection.timeOrigin + currentTime * 1000);
		const colors = [COLOR_A, COLOR_B];
		const out: Array<{ position: [number, number]; color: [number, number, number] }> =
			[];
		tgeoms.forEach((t, i) => {
			const wkt = t.valueAtTimestamp(tstz);
			const p = wkt ? parsePoint(wkt) : null;
			if (p) out.push({ position: p, color: colors[i] });
		});
		return out;
	};

	let theme = getTheme();

	const map = new maplibregl.Map({
		container: 'map',
		style: mapStyle(theme),
		center: [4.3675, 50.836],
		zoom: 11.5,
	});

	const getTooltip = (info: PickingInfo): { html: string } | null => {
		if (!info.object || info.layer?.id !== 'mobility-trips' || info.index < 0)
			return null;
		return {
			html: info.index === 0 ? `Trip A · #${state.idxA}` : `Trip B · #${state.idxB}`,
		};
	};

	const overlay = new MapboxOverlay({ interleaved: true, getTooltip, layers: [] });
	map.addControl(overlay);

	let posData: Array<{ position: [number, number]; color: [number, number, number] }> =
		[];
	let posTime = NaN;

	const render = (currentTime: number, force = false): void => {
		if (!active) return;
		const { collection } = active;

		const layers: Layer[] = [
			tripsLayer(collection, {
				currentTime,
				trailLength,
				widthMinPixels: 5,
				capRounded: true,
				jointRounded: true,
				fadeTrail: true,
				pickable: true,
				getColor: (_d: Trip, info: { index: number }) =>
					info.index === 0 ? COLOR_A : COLOR_B,
				updateTriggers: { getColor: false },
			}),
		];

		if (force || currentTime !== posTime) {
			posData = livePositions(currentTime);
			posTime = currentTime;
		}
		layers.push(
			new ScatterplotLayer<{
				position: [number, number];
				color: [number, number, number];
			}>({
				id: 'positions',
				data: posData,
				getPosition: d => d.position,
				getFillColor: d => d.color,
				getLineColor: themeColors(theme).dotStroke,
				lineWidthMinPixels: 1,
				stroked: true,
				radiusMinPixels: 7,
				updateTriggers: {
					getFillColor: [state.idxA, state.idxB],
					getLineColor: theme,
				},
			})
		);

		overlay.setProps({ layers });

		const absMs = collection.timeOrigin + currentTime * 1000;
		clockEl.textContent = new Date(absMs).toISOString().substring(11, 19);
		timeEl.value = String(currentTime);
	};

	// --- wiring -------------------------------------------------------------

	for (let i = 0; i < base.length; i++) {
		const oa = document.createElement('option');
		oa.value = String(i);
		oa.textContent = `Trip ${i}`;
		tripAEl.append(oa);
		const ob = oa.cloneNode(true) as HTMLOptionElement;
		tripBEl.append(ob);
	}
	tripAEl.value = String(state.idxA);
	tripBEl.value = String(state.idxB);
	alignEl.checked = state.aligned;
	offsetEl.value = String(state.offsetMin);

	rebuild();
	statusEl.hidden = true;
	introEl.hidden = false;
	controlsEl.hidden = false;

	let playing = true;
	let speedMul = 1;
	const setPlaying = (p: boolean): void => {
		playing = p;
		playPauseEl.textContent = p ? '⏸ Pause' : '▶ Play';
	};

	setupThemeToggle(t => {
		theme = t;
		map.setStyle(mapStyle(t)); // deck layers reattach on the next render frame
		render(current, true);
	});

	playPauseEl.addEventListener('click', () => setPlaying(!playing));
	speedEl.addEventListener('change', () => {
		speedMul = Number(speedEl.value);
	});
	tripAEl.addEventListener('change', () => {
		state.idxA = Number(tripAEl.value);
		rebuild();
		render(current, true);
	});
	tripBEl.addEventListener('change', () => {
		state.idxB = Number(tripBEl.value);
		rebuild();
		render(current, true);
	});
	offsetEl.addEventListener('input', () => {
		state.offsetMin = Number(offsetEl.value);
		offsetValEl.textContent = `+${state.offsetMin} min`;
		rebuild();
		render(current, true);
	});
	alignEl.addEventListener('change', () => {
		state.aligned = alignEl.checked;
		rebuild();
		render(current, true);
	});
	timeEl.addEventListener('input', () => {
		current = Number(timeEl.value);
		setPlaying(false);
		render(current, true);
	});

	let lastFrame = performance.now();
	const tick = (now: number): void => {
		const dt = (now - lastFrame) / 1000;
		lastFrame = now;
		const max = active?.collection.timeRange[1] ?? 0;
		if (playing && max > 0) {
			current += dt * (max / 12) * speedMul;
			if (current > max) current = 0;
		}
		render(current);
		requestAnimationFrame(tick);
	};
	requestAnimationFrame(tick);
}

main().catch(err => {
	console.error(err);
	const msg = err instanceof Error ? err.message : String(err);
	statusEl.hidden = false;
	statusEl.textContent = /MEMORY64/i.test(msg)
		? 'This browser lacks WebAssembly Memory64. Use Chrome/Edge 133+ or a recent Firefox.'
		: `Error: ${msg}`;
});
