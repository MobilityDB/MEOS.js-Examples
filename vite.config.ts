import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
	build: {
		rollupOptions: {
			input: {
				main: page('index.html'),
				trips: page('trips.html'),
				compare: page('compare.html'),
			},
		},
	},
	optimizeDeps: {
		exclude: ['meos.js', 'meos.js/deckgl', 'meos.js/deckgl/layer'],
		include: ['@deck.gl/geo-layers'],
	},
	resolve: {
		dedupe: [
			'@deck.gl/core',
			'@deck.gl/layers',
			'@deck.gl/geo-layers',
			'@deck.gl/mapbox',
			'@deck.gl/extensions',
			'@luma.gl/core',
			'@luma.gl/engine',
			'@luma.gl/shadertools',
			'@luma.gl/constants',
			'@luma.gl/webgl',
			'@math.gl/core',
			'@math.gl/web-mercator',
		],
	},
});
