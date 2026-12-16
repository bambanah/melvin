export function groupBy<T>(arr: T[], keyGetter: (item: T) => string) {
	const groupedObj: { [key: string]: T[] } = {};

	for (const item of arr) {
		const key = keyGetter(item);
		const arr = (groupedObj[key] || []) as T[];

		arr.push(item);

		groupedObj[key] = arr;
	}

	return groupedObj;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export const debounce = <T extends Function>(fn: T, ms = 300) => {
	let timeoutId: ReturnType<typeof setTimeout>;

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	return function (this: any, ...args: unknown[]) {
		clearTimeout(timeoutId);
		timeoutId = setTimeout(() => fn.apply(this, args), ms);
	};
};
