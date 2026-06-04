/**
 * MEOS.js × DeckGL — animated MobilityDB trajectories over a MapLibre basemap.
 *
 * Everything temporal happens in the browser. Controls showcase MEOS operations
 * run client-side on the wasm module:
 *   - Colour by speed         -> MEOS `tpoint_speed` (per-segment colour along the trail)
 *   - Filter to a commune     -> MEOS `tpoint_at_geom` (TGeomPoint.atGeom) on real boundaries
 *   - Restrict a time window  -> MEOS `temporal_at_tstzspan` (TGeomPoint.atTsTzSpan)
 *   - Live positions          -> MEOS `temporal_at_timestamptz` (valueAtTimestamp)
 *   - Live stats              -> trip count / data points / span, recomputed on filter
 */

import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { Layer, type PickingInfo } from '@deck.gl/core';
import { ScatterplotLayer, PolygonLayer } from '@deck.gl/layers';

import { initMeos, TGeomPoint, TsTzSpan } from 'meos.js';
import {
	tgeompointsToTrips,
	tripsWithSpeed,
	type Trip,
	type TripCollection,
} from 'meos.js/deckgl';
import { tripsLayer } from 'meos.js/deckgl/layer';

import { loadTrajectoryWkts, loadCommunes } from './trajectories';

const statusEl = document.getElementById('status')!;
const controlsEl = document.getElementById('controls')!;
const clockEl = document.getElementById('clock')!;
const legendEl = document.getElementById('legend')!;
const statsEl = document.getElementById('stats')!;
const timeEl = document.getElementById('time') as HTMLInputElement;
const playPauseEl = document.getElementById('playPause') as HTMLButtonElement;
const speedEl = document.getElementById('speed') as HTMLSelectElement;
const communeEl = document.getElementById('commune') as HTMLSelectElement;

const TIME_WINDOW = '[2020-06-01 08:10:00+00, 2020-06-01 08:40:00+00]';

const EPOCH_2000_MS = Date.UTC(2000, 0, 1);
const toTstz = (epochMs: number): number => Math.round((epochMs - EPOCH_2000_MS) * 1000);

function parsePoint(wkt: string): [number, number] | null {
	const m = wkt.match(/\(\s*([-\d.eE+]+)\s+([-\d.eE+]+)/);
	return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
}

// Outer ring of a WKT POLYGON, for drawing the commune boundary.
function polygonRing(wkt: string): [number, number][] {
	const m = wkt.match(/\(\(([^)]*)\)/);
	if (!m) return [];
	return m[1].split(',').map(pair => {
		const [lng, lat] = pair.trim().split(/\s+/).map(Number);
		return [lng, lat] as [number, number];
	});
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

const fmtSpan = (sec: number): string => {
	const m = Math.round(sec / 60);
	return m >= 60
		? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
		: `${m} min`;
};

const state = {
	colorBySpeed: false,
	restrictTime: false,
	showPositions: true,
	commune: '', // '' = no spatial filter
};

// A 2-point trail segment coloured by its instantaneous speed.
type Segment = Trip & { color: [number, number, number] };

interface ActiveView {
	tgeoms: TGeomPoint[];
	owned: boolean;
	collection: TripCollection;
	segments: Segment[] | null; // built only when "colour by speed" is on
}

async function main(): Promise<void> {
	await initMeos();
	statusEl.innerHTML = '<span class="spinner"></span>Loading trajectories…';

	const [wkts, communeList] = await Promise.all([loadTrajectoryWkts(), loadCommunes()]);
	const communes = new Map(communeList.map(c => [c.name, c]));

	// Base temporal points, kept alive for the whole session.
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
		const commune = state.commune ? communes.get(state.commune) : undefined;
		if (commune) {
			const next = list
				.map(t => t.atGeom(commune.wkt))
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

	// Expand each trajectory into 2-point segments coloured by MEOS speed.
	const buildSegments = (tgeoms: TGeomPoint[]): Segment[] => {
		const raw: Array<{ path: [number, number][]; timestamps: number[]; speed: number }> =
			[];
		for (const t of tgeoms) {
			let withSpeed;
			try {
				withSpeed = tripsWithSpeed(t, { timeOrigin: BASE_ORIGIN });
			} catch {
				continue; // degenerate trip (e.g. a single instant after clipping)
			}
			for (const trip of withSpeed) {
				for (let i = 0; i < trip.path.length - 1; i++) {
					raw.push({
						path: [trip.path[i], trip.path[i + 1]],
						timestamps: [trip.timestamps[i], trip.timestamps[i + 1]],
						speed: trip.speeds[i],
					});
				}
			}
		}
		if (raw.length === 0) return [];
		const speeds = raw.map(r => r.speed);
		const min = Math.min(...speeds);
		const span = Math.max(...speeds) - min || 1;
		return raw.map(r => ({
			path: r.path,
			timestamps: r.timestamps,
			color: rampColor((r.speed - min) / span),
		}));
	};

	const updateStats = (collection: TripCollection): void => {
		const points = collection.trips.reduce((s, t) => s + t.path.length, 0);
		statsEl.textContent = `${collection.trips.length} trips · ${points} points · span ${fmtSpan(collection.timeRange[1])}`;
	};

	const rebuild = (): void => {
		if (active?.owned) active.tgeoms.forEach(t => t.free());
		const { tgeoms, owned } = computeActive();
		const collection = tgeompointsToTrips(tgeoms, { timeOrigin: BASE_ORIGIN });
		active = {
			tgeoms,
			owned,
			collection,
			segments: state.colorBySpeed ? buildSegments(tgeoms) : null,
		};
		updateStats(collection);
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
		// Pickable only in per-trip mode (in speed mode the data are segments).
		if (
			state.colorBySpeed ||
			!info.object ||
			info.layer?.id !== 'mobility-trips' ||
			info.index < 0
		) {
			return null;
		}
		return { html: `Trip #${info.index}` };
	};

	const overlay = new MapboxOverlay({ interleaved: true, getTooltip, layers: [] });
	map.addControl(overlay);

	// Live positions are recomputed via MEOS every frame the time changes.
	let posData: Array<{ position: [number, number] }> = [];
	let posTime = NaN;

	const render = (currentTime: number, force = false): void => {
		if (!active) return;
		const { collection, segments } = active;

		const layers: Layer[] = [];

		const commune = state.commune ? communes.get(state.commune) : undefined;
		if (commune) {
			layers.push(
				new PolygonLayer<[number, number][]>({
					id: 'commune',
					data: [polygonRing(commune.wkt)],
					getPolygon: d => d,
					getFillColor: [255, 255, 255, 18],
					getLineColor: [255, 255, 255, 130],
					lineWidthMinPixels: 1,
					stroked: true,
					filled: true,
				})
			);
		}

		if (state.colorBySpeed && segments) {
			// Per-segment speed colouring along the trail.
			layers.push(
				tripsLayer(segments as Trip[], {
					currentTime,
					trailLength,
					widthMinPixels: 4,
					capRounded: true,
					jointRounded: true,
					fadeTrail: true,
					getColor: (d: Trip) => (d as Segment).color,
					updateTriggers: { getColor: true },
				})
			);
		} else {
			layers.push(
				tripsLayer(collection, {
					currentTime,
					trailLength,
					widthMinPixels: 4,
					capRounded: true,
					jointRounded: true,
					fadeTrail: true,
					pickable: true,
					getColor: (_d: Trip, info: { index: number }) => tripColor(info.index),
					updateTriggers: { getColor: false },
				})
			);
		}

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

	for (const c of communeList) {
		const opt = document.createElement('option');
		opt.value = c.name;
		opt.textContent = c.name;
		communeEl.append(opt);
	}

	rebuild();
	timeEl.min = '0';
	timeEl.max = String(BASE_MAX);
	timeEl.step = String(Math.max(BASE_MAX / 1000, 0.001));
	statusEl.textContent = `MEOS running in-browser`;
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
	communeEl.addEventListener('change', () => {
		state.commune = communeEl.value;
		rebuild();
		render(current, true);
	});

	timeEl.addEventListener('input', () => {
		current = Number(timeEl.value);
		setPlaying(false); // scrubbing pauses the animation
		render(current, true);
	});

	const bindToggle = (
		id: 'colorBySpeed' | 'restrictTime' | 'showPositions',
		needsRebuild: boolean
	): void => {
		const el = document.getElementById(id) as HTMLInputElement;
		el.checked = state[id];
		el.addEventListener('change', () => {
			state[id] = el.checked;
			if (needsRebuild) rebuild();
			legendEl.hidden = !state.colorBySpeed;
			render(current, true);
		});
	};
	bindToggle('colorBySpeed', true); // rebuilds to (re)build the speed segments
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
