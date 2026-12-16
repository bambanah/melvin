import type { SupportItemRates } from "@/generated/browser";
import { codeKey, DAY_PERIODS, rateKey } from "@/lib/day-period";
import type { DayCodeKey, DayRateKey } from "@/lib/day-period";
import { getPriceLimit } from "@/lib/support-item-utils";

export type Rate =
	| SupportItemRates["weekdayRate"]
	| string
	| number
	| undefined;
export type PriceLimitStatus = "over" | "below";

export const priceLimitFor = (code: string | null | undefined) =>
	code ? getPriceLimit(code) : undefined;

const compareToPriceLimit = (
	rate: number,
	priceLimit: number
): PriceLimitStatus | undefined =>
	rate > priceLimit ? "over" : rate < priceLimit ? "below" : undefined;

export const rateStatus = (code: string | null | undefined, rate: Rate) => {
	const priceLimit = rate ? priceLimitFor(code) : undefined;
	return priceLimit === undefined
		? undefined
		: compareToPriceLimit(Number(rate), priceLimit);
};

export const dayRatesStatus = (
	codes: Partial<Record<DayCodeKey, string | null>>,
	rates: Partial<Record<DayRateKey, Rate>>
): PriceLimitStatus | undefined => {
	const statuses = DAY_PERIODS.map((period) =>
		rateStatus(codes[codeKey(period)], rates[rateKey(period)])
	);
	if (statuses.includes("over")) return "over";
	if (statuses.includes("below")) return "below";
	return undefined;
};
