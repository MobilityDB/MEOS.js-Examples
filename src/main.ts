/**
 * MEOS.js × DeckGL — animated MobilityDB trajectories over a MapLibre basemap.
 *
 * Everything temporal happens in the browser. Beyond the base animation, four
 * toggles showcase MEOS operations run client-side on the wasm module:
 *   - Colour by speed         -> MEOS `tpoint_speed` (via meos.js/deckgl speedSeries)
 *   - Filter to a zone        -> MEOS `tpoint_at_geom` (TGeomPoint.atGeom)
 *   - Restrict a time window  -> MEOS `temporal_at_tstzspan` (TGeomPoint.atTsTzSpan)
 *   - Live positions          -> MEOS `temporal_at_timestamptz` (valueAtTimestamp)
 */

import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { Layer, type PickingInfo } from '@deck.gl/core';
import { ScatterplotLayer, PolygonLayer } from '@deck.gl/layers';

import { initMeos, TGeomPoint, TsTzSpan } from 'meos.js';
import {
	tgeompointsToTrips,
	speedSeries,
	type Trip,
	type TripCollection,
} from 'meos.js/deckgl';
import { tripsLayer } from 'meos.js/deckgl/layer';

import { loadTrajectoryWkts } from './trajectories';

const statusEl = document.getElementById('status')!;
const controlsEl = document.getElementById('controls')!;
const clockEl = document.getElementById('clock')!;
const legendEl = document.getElementById('legend')!;
const timeEl = document.getElementById('time') as HTMLInputElement;
const playPauseEl = document.getElementById('playPause') as HTMLButtonElement;
const speedEl = document.getElementById('speed') as HTMLSelectElement;

// A central-Brussels zone, used both as a visible polygon and as the geometry
// passed to MEOS `atGeom`. Ring and WKT are kept consistent.
const ZONE_RING: [number, number][] = [
	[4.31, 50.8],
	[4.42, 50.8],
	[4.42, 50.88],
	[4.31, 50.88],
	[4.31, 50.8],
];
const ZONE_WKT = `POLYGON((${ZONE_RING.map(([x, y]) => `${x} ${y}`).join(', ')}))`;
const TIME_WINDOW = '[2020-06-01 08:10:00+00, 2020-06-01 08:40:00+00]';

const EPOCH_2000_MS = Date.UTC(2000, 0, 1);
const toTstz = (epochMs: number): number => Math.round((epochMs - EPOCH_2000_MS) * 1000);
const mean = (xs: number[]): number =>
	xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;

function parsePoint(wkt: string): [number, number] | null {
	const m = wkt.match(/\(\s*([-\d.eE+]+)\s+([-\d.eE+]+)/);
	return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
}

// Distinct per-trip colour from a golden-angle hue wheel (well-spread for many trips).
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = l - c / 2;
	const [r, g, b] =
		h < 60
			? [c, x, 0]
			: h < 120
				? [x, c, 0]
				: h < 180
					? [0, c, x]
					: h < 240
						? [0, x, c]
						: h < 300
							? [x, 0, c]
							: [c, 0, x];
	return [
		Math.round((r + m) * 255),
		Math.round((g + m) * 255),
		Math.round((b + m) * 255),
	];
}
const tripColor = (i: number): [number, number, number] =>
	hslToRgb((i * 137.508) % 360, 0.6, 0.6);

// Diverging blue → yellow → red ramp (matches the legend gradient in the HTML).
const RAMP: Array<[number, [number, number, number]]> = [
	[0, [44, 123, 182]],
	[0.5, [255, 255, 140]],
	[1, [215, 25, 28]],
];
function rampColor(v: number): [number, number, number] {
	const x = Math.max(0, Math.min(1, v));
	for (let i = 1; i < RAMP.length; i++) {
		if (x <= RAMP[i][0]) {
			const [x0, c0] = RAMP[i - 1];
			const [x1, c1] = RAMP[i];
			const f = (x - x0) / (x1 - x0 || 1);
			return [0, 1, 2].map(k => Math.round(c0[k] + (c1[k] - c0[k]) * f)) as [
				number,
				number,
				number,
			];
		}
	}
	return RAMP[RAMP.length - 1][1];
}

const state = {
	colorBySpeed: false,
	filterZone: false,
	restrictTime: false,
	showPositions: true,
};

interface ActiveView {
	tgeoms: TGeomPoint[];
	owned: boolean;
	collection: TripCollection;
	speedColors: [number, number, number][];
	speedNorm: number[]; // 0..1 average speed, aligned with trips (for the tooltip)
}

async function main(): Promise<void> {
	await initMeos();
	statusEl.innerHTML = '<span class="spinner"></span>Loading trajectories…';

	// Base temporal points, kept alive for the whole session.
	const wkts = await loadTrajectoryWkts();
	const baseTgeoms = wkts.map(wkt => TGeomPoint.fromString(wkt));

	// Pin a stable clock from the unfiltered data: restrictions then change only
	// *which* trips show, never the animation origin or range.
	const baseCollection = tgeompointsToTrips(baseTgeoms);
	const BASE_ORIGIN = baseCollection.timeOrigin;
	const BASE_MAX = baseCollection.timeRange[1];
	const trailLength = (BASE_MAX || 1) * 0.2;

	let active: ActiveView | null = null;
	let current = 0; // seconds, relative to BASE_ORIGIN

	const computeActive = (): { tgeoms: TGeomPoint[]; owned: boolean } => {
		let list: TGeomPoint[] = baseTgeoms;
		let owned = false;
		if (state.filterZone) {
			const next = list
				.map(t => t.atGeom(ZONE_WKT))
				.filter((t): t is TGeomPoint => t !== null);
			if (owned) list.forEach(t => t.free());
			list = next;
			owned = true;
		}
		if (state.restrictTime) {
			const span = TsTzSpan.fromString(TIME_WINDOW);
			const next = list
				.map(t => {
					const r = t.atTsTzSpan(span.inner);
					return r.inner === 0 ? null : r;
				})
				.filter((t): t is TGeomPoint => t !== null);
			span.free();
			if (owned) list.forEach(t => t.free());
			list = next;
			owned = true;
		}
		return { tgeoms: list, owned };
	};

	const rebuild = (): void => {
		if (active?.owned) active.tgeoms.forEach(t => t.free());
		const { tgeoms, owned } = computeActive();
		const collection = tgeompointsToTrips(tgeoms, { timeOrigin: BASE_ORIGIN });
		// Average speed per trip, aligned with collection.trips by flatten order.
		const avgSpeeds = tgeoms.flatMap(t => speedSeries(t).map(seg => mean(seg.values)));
		let speedColors: [number, number, number][] = [];
		let speedNorm: number[] = [];
		if (avgSpeeds.length === collection.trips.length && collection.trips.length > 0) {
			const min = Math.min(...avgSpeeds);
			const span = Math.max(...avgSpeeds) - min || 1;
			speedNorm = avgSpeeds.map(v => (v - min) / span);
			speedColors = speedNorm.map(rampColor);
		}
		active = { tgeoms, owned, collection, speedColors, speedNorm };
	};

	const livePositions = (currentTime: number): Array<{ position: [number, number] }> => {
		const { tgeoms, collection } = active!;
		const tstz = toTstz(collection.timeOrigin + currentTime * 1000);
		const out: Array<{ position: [number, number] }> = [];
		for (const t of tgeoms) {
			const wkt = t.valueAtTimestamp(tstz);
			const p = wkt ? parsePoint(wkt) : null;
			if (p) out.push({ position: p });
		}
		return out;
	};

	const map = new maplibregl.Map({
		container: 'map',
		// Dark vector basemap (free, no API key): streets show, bright trips pop.
		style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
		center: [4.3675, 50.836],
		zoom: 11.5,
	});

	const getTooltip = (info: PickingInfo): { html: string } | null => {
		if (!info.object || info.layer?.id !== 'mobility-trips' || info.index < 0)
			return null;
		const parts = [`Trip #${info.index}`];
		if (active && state.colorBySpeed && active.speedNorm.length) {
			parts.push(`speed ${Math.round(active.speedNorm[info.index] * 100)}% of fleet max`);
		}
		return { html: parts.join('<br>') };
	};

	const overlay = new MapboxOverlay({ interleaved: true, getTooltip, layers: [] });
	map.addControl(overlay);

	// Live positions are recomputed via MEOS every frame the time changes
	// (skipped while paused on an unchanged time).
	let posData: Array<{ position: [number, number] }> = [];
	let posTime = NaN;

	const render = (currentTime: number, force = false): void => {
		if (!active) return;
		const { collection, speedColors } = active;
		const useSpeed = state.colorBySpeed && speedColors.length === collection.trips.length;

		const layers: Layer[] = [];

		if (state.filterZone) {
			layers.push(
				new PolygonLayer<[number, number][]>({
					id: 'zone',
					data: [ZONE_RING],
					getPolygon: d => d,
					getFillColor: [255, 255, 255, 18],
					getLineColor: [255, 255, 255, 130],
					lineWidthMinPixels: 1,
					stroked: true,
					filled: true,
				})
			);
		}

		layers.push(
			tripsLayer(collection, {
				currentTime,
				trailLength,
				widthMinPixels: 4,
				capRounded: true,
				jointRounded: true,
				fadeTrail: true,
				pickable: true,
				getColor: (_d: Trip, info: { index: number }) =>
					useSpeed ? speedColors[info.index] : tripColor(info.index),
				updateTriggers: { getColor: useSpeed },
			})
		);

		if (state.showPositions) {
			if (force || currentTime !== posTime) {
				posData = livePositions(currentTime);
				posTime = currentTime;
			}
			layers.push(
				new ScatterplotLayer<{ position: [number, number] }>({
					id: 'positions',
					data: posData,
					getPosition: d => d.position,
					getFillColor: [255, 255, 255],
					getLineColor: [10, 10, 14],
					lineWidthMinPixels: 1,
					stroked: true,
					radiusMinPixels: 6,
				})
			);
		}

		overlay.setProps({ layers });

		const absMs = collection.timeOrigin + currentTime * 1000;
		clockEl.textContent = new Date(absMs).toISOString().substring(11, 19);
		timeEl.value = String(currentTime);
	};

	// --- wiring -------------------------------------------------------------

	rebuild();
	timeEl.min = '0';
	timeEl.max = String(BASE_MAX);
	timeEl.step = String(Math.max(BASE_MAX / 1000, 0.001));
	statusEl.textContent = `${active!.collection.trips.length} trips · MEOS running in-browser`;
	controlsEl.hidden = false;

	let playing = true;
	let speedMul = 1;
	const setPlaying = (p: boolean): void => {
		playing = p;
		playPauseEl.textContent = p ? '⏸ Pause' : '▶ Play';
	};

	playPauseEl.addEventListener('click', () => setPlaying(!playing));
	speedEl.addEventListener('change', () => {
		speedMul = Number(speedEl.value);
	});

	timeEl.addEventListener('input', () => {
		current = Number(timeEl.value);
		setPlaying(false); // scrubbing pauses the animation
		render(current, true);
	});

	const bindToggle = (id: keyof typeof state, needsRebuild: boolean): void => {
		const el = document.getElementById(id) as HTMLInputElement;
		el.checked = state[id];
		el.addEventListener('change', () => {
			state[id] = el.checked;
			if (needsRebuild) rebuild();
			legendEl.hidden = !state.colorBySpeed;
			render(current, true);
		});
	};
	bindToggle('colorBySpeed', false);
	bindToggle('filterZone', true);
	bindToggle('restrictTime', true);
	bindToggle('showPositions', false);

	let lastFrame = performance.now();
	const tick = (now: number): void => {
		const dt = (now - lastFrame) / 1000;
		lastFrame = now;
		if (playing && BASE_MAX > 0) {
			current += dt * (BASE_MAX / 12) * speedMul; // full loop in ~12s at 1×
			if (current > BASE_MAX) current = 0;
		}
		render(current);
		requestAnimationFrame(tick);
	};
	requestAnimationFrame(tick);
}

main().catch(err => {
	console.error(err);
	const msg = err instanceof Error ? err.message : String(err);
	statusEl.textContent = /MEMORY64/i.test(msg)
		? 'This browser lacks WebAssembly Memory64. Use Chrome/Edge 133+ or a recent Firefox.'
		: `Error: ${msg}`;
});
