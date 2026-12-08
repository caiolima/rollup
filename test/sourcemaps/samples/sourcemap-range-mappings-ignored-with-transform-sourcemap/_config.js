const assert = require('node:assert/strict');
const path = require('node:path');
const { default: MagicString } = require('magic-string');
// @ts-expect-error not included in types
const rollup = require('../../../../dist/rollup');

const MAIN = path.join(__dirname, 'main.js');

const transformMain = {
	name: 'transform-main',
	transform(code, id) {
		if (id !== MAIN) return null;
		const magicString = new MagicString(code);
		magicString.prepend("const greeting = 'hi';\n");
		return {
			code: magicString.toString(),
			map: magicString.generateMap({ hires: true, includeContent: true, source: id })
		};
	}
};

module.exports = defineTest({
	description: 'emits the regular sourcemap when a transform hook returns a sourcemap',
	options: {
		plugins: [transformMain],
		output: { sourcemapRangeMappings: true }
	},
	async test(code, map, { fileName, format }) {
		const bundle = await rollup.rollup({ input: MAIN, plugins: [transformMain] });
		const {
			output: [withoutRangeMappings]
		} = await bundle.generate({
			file: path.join(__dirname, '_actual', fileName),
			format,
			sourcemap: true
		});
		assert.equal(map.rangeMappings, undefined);
		assert.equal(map.mappings, withoutRangeMappings.map.mappings);
	}
});
