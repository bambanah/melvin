export function round(value: number, exp: number) {
	if (exp === undefined || +exp === 0) return Math.round(value);

	if (Number.isNaN(value) || !(typeof exp === "number" && exp % 1 === 0))
		return Number.NaN;

	// Shift
	let valueArray = value.toString().split("e");
	value = Math.round(
		+`${valueArray[0]}e${valueArray[1] ? +valueArray[1] + exp : exp}`
	);

	// Shift back
	valueArray = value.toString().split("e");
	return +`${valueArray[0]}e${valueArray[1] ? +valueArray[1] - exp : -exp}`;
}

/**
 * Floors a dollar value to the nearest cent, neutralising float noise first
 * (e.g. 70.2 / 2 === 35.099999999999994 in IEEE 754) so a genuine exact
 * division isn't floored down a cent by representation error.
 */
export function floorToCent(value: number): number {
	return Math.floor(round(value * 100, 6)) / 100;
}
