/**
 * Light / dark theme switching for the DeckGL examples.
 *
 * The choice is persisted in localStorage and applied as `data-theme` on the
 * document element (CSS variables handle the panel), while the basemap swaps
 * between Carto's dark-matter and positron styles. Deck layers that assume a
 * dark background (white dots, white commune fill) read their colours from
 * `themeColors` so they flip with the basemap.
 */

export type Theme = 'dark' | 'light';

const KEY = 'meos-theme';

const STYLE: Record<Theme, string> = {
	dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
	light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
};

type RGB = [number, number, number];
type RGBA = [number, number, number, number];

export interface ThemeColors {
	dot: RGB; // live-position fill
	dotStroke: RGB; // live-position outline
	communeFill: RGBA;
	communeLine: RGBA;
}

const COLORS: Record<Theme, ThemeColors> = {
	dark: {
		dot: [255, 255, 255],
		dotStroke: [10, 10, 14],
		communeFill: [255, 255, 255, 18],
		communeLine: [255, 255, 255, 130],
	},
	light: {
		dot: [20, 20, 28],
		dotStroke: [255, 255, 255],
		communeFill: [0, 0, 0, 24],
		communeLine: [0, 0, 0, 120],
	},
};

export const getTheme = (): Theme =>
	localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';

export const mapStyle = (t: Theme): string => STYLE[t];

export const themeColors = (t: Theme): ThemeColors => COLORS[t];

/**
 * Wire the in-panel toggle button. Sets the initial `data-theme`/label and,
 * on click, persists the new theme and notifies the caller (which swaps the
 * basemap and re-renders). Does NOT fire `onChange` for the initial value —
 * the map is already created with the correct style.
 */
export function setupThemeToggle(onChange: (t: Theme) => void): Theme {
	let theme = getTheme();
	const btn = document.getElementById('themeToggle') as HTMLButtonElement | null;

	const reflect = (): void => {
		document.documentElement.dataset.theme = theme;
		if (btn) btn.textContent = theme === 'light' ? '🌙 Dark' : '☀ Light';
	};

	if (btn) {
		btn.addEventListener('click', () => {
			theme = theme === 'light' ? 'dark' : 'light';
			localStorage.setItem(KEY, theme);
			reflect();
			onChange(theme);
		});
	}

	reflect();
	return theme;
}
