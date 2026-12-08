const assert = require('node:assert/strict');
const path = require('node:path');
const { decode, decodeRangeMappings } = require('@jridgewell/sourcemap-codec');

/**
 * Asserts that every position of `code` resolves through `composedMap` like it
 * does through `outerMap` (the last step alone, pointing into the intermediate
 * code) followed by the earlier step's map of the intermediate file it lands
 * in. `innerSteps` holds the code and map of those files by basename; files
 * without one were not changed by the earlier step.
 */
exports.assertComposedPositions = function assertComposedPositions(
	code,
	composedMap,
	outerMap,
	innerSteps
) {
	const resolveComposed = createPositionResolver(composedMap, code);
	const resolveOuter = createPositionResolver(outerMap, code);
	const resolveInner = new Map(
		Object.entries(innerSteps).map(([fileName, step]) => [
			fileName,
			createPositionResolver(step.map, step.code)
		])
	);

	for (const [line, text] of code.split('\n').entries()) {
		for (let column = 0; column <= text.length; column++) {
			const intermediate = resolveOuter(line, column);
			const resolveIntermediate =
				intermediate && resolveInner.get(path.basename(intermediate.source));
			const expected = resolveIntermediate
				? resolveIntermediate(intermediate.line, intermediate.column)
				: intermediate;
			assert.deepEqual(
				toComparablePosition(resolveComposed(line, column)),
				toComparablePosition(expected),
				`at ${line}:${column} ${JSON.stringify(text)}`
			);
		}
	}
};

/**
 * Returns a lookup of 0-based generated positions in a sourcemap of `code`,
 * which uses no range logic: every range mapping is first replaced by one point
 * mapping per character it covers, up to the next segment, and a position then
 * resolves to the last segment at or before it on its line.
 */
function createPositionResolver(map, code) {
	const lineLengths = code.split('\n').map(text => text.length);
	const pointMappings = explodeRangeMappings(
		typeof map.mappings === 'string' ? decode(map.mappings) : map.mappings,
		typeof map.rangeMappings === 'string'
			? decodeRangeMappings(map.rangeMappings)
			: map.rangeMappings || [],
		lineLengths
	);

	return (line, column) => {
		const segments = pointMappings[line] || [];
		let index = segments.findLastIndex(segment => segment[0] <= column);
		while (index > 0 && segments[index - 1][0] === segments[index][0]) index--;
		const segment = segments[index];
		if (!segment || segment.length === 1) return null;
		return {
			column: segment[3],
			line: segment[2],
			name: segment.length === 5 ? map.names[segment[4]] : null,
			source: map.sources[segment[1]]
		};
	};
}

exports.createPositionResolver = createPositionResolver;

function explodeRangeMappings(mappings, rangeMappings, lineLengths) {
	const segments = mappings.flatMap((lineSegments, line) =>
		lineSegments.map((segment, index) => ({
			isRange: rangeMappings[line]?.includes(index),
			line,
			segment
		}))
	);
	const pointMappings = lineLengths.map(() => []);

	for (const [index, { isRange, line, segment }] of segments.entries()) {
		if (!isRange) {
			pointMappings[line]?.push(segment);
			continue;
		}
		const next = segments[index + 1];
		const lastLine = next ? Math.min(next.line, lineLengths.length - 1) : lineLengths.length - 1;
		for (let coveredLine = line; coveredLine <= lastLine; coveredLine++) {
			const lineDelta = coveredLine - line;
			const to = next && coveredLine === next.line ? next.segment[0] : lineLengths[coveredLine] + 1;
			// The segment itself is kept even if the next one shares its column.
			if (lineDelta === 0) pointMappings[line].push(segment);
			for (let column = lineDelta === 0 ? segment[0] + 1 : 0; column < to; column++) {
				pointMappings[coveredLine].push([
					column,
					segment[1],
					segment[2] + lineDelta,
					lineDelta === 0 ? segment[3] + column - segment[0] : column
				]);
			}
		}
	}
	return pointMappings;
}

exports.countRangeMappings = function countRangeMappings(map) {
	return decodeRangeMappings(map.rangeMappings).flat().length;
};

/**
 * Names are left out: rollup keeps the outer name where the inner map has
 * none, which going through the maps one after the other cannot express.
 */
function toComparablePosition(position) {
	return (
		position && {
			column: position.column,
			line: position.line,
			source: path.basename(position.source)
		}
	);
}
