import type { Decimal } from "../types";

export const decimal = (value: number): Decimal => ({
	toNumber: () => value,
	valueOf: () => String(value)
});
