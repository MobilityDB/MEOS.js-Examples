/**
 * Sample trajectories for the demo: a subset of BerlinMOD trips (generated on
 * the Brussels road network), pre-converted to EPSG:4326 WKT TGeomPoints and
 * rebased to a common start time so they animate together.
 *
 * The conversion is done once by `scripts/convert_berlinmod.ts` in the MEOS.js
 * repo (HexWKB/3857 → WKT/4326); here we just fetch the result.
 */

// WKT for each sample TGeomPoint sequence (SRID 4326)
export async function loadTrajectoryWkts(): Promise<string[]> {
	const res = await fetch('berlinmod.json');
	if (!res.ok) throw new Error(`Failed to load berlinmod.json: ${res.status}`);
	return res.json() as Promise<string[]>;
}

/** A Brussels commune: name + its boundary as a WKT POLYGON (SRID 4326). */
export interface Commune {
	name: string;
	wkt: string;
}

// Real Brussels commune boundaries (converted by scripts/convert_brussels_communes.ts).
export async function loadCommunes(): Promise<Commune[]> {
	const res = await fetch('communes.json');
	if (!res.ok) throw new Error(`Failed to load communes.json: ${res.status}`);
	return res.json() as Promise<Commune[]>;
}
