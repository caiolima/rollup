const assert = require('node:assert/strict');
const path = require('node:path');
const { default: MagicString } = require('magic-string');
// @ts-expect-error not included in types
const rollup = require('../../../../dist/rollup');

const addBanner = {
	name: 'add-banner',
	renderChunk(code) {
		const magicString = new MagicString(code);
		magicString.prepend('/* banner */\n');
		return {
			code: magicString.toString(),
			map: magicString.generateMap({ hires: true, includeContent: true, source: 'chunk.js' })
		};
	}
};

module.exports = defineTest({
	description: 'emits the regular sourcemap when a renderChunk hook returns a sourcemap',
	options: {
		plugins: [addBanner],
		output: { sourcemapRangeMappings: true }
	},
	async test(code, map, { fileName, format }) {
		const bundle = await rollup.rollup({ input: path.join(__dirname, 'main.js') });
		const {
			output: [withoutRangeMappings]
		} = await bundle.generate({
			file: path.join(__dirname, '_actual', fileName),
			format,
			plugins: [addBanner],
			sourcemap: true
		});
		assert.equal(map.rangeMappings, undefined);
		assert.equal(map.mappings, withoutRangeMappings.map.mappings);
	}
});
