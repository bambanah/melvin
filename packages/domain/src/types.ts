export type DecimalLike = number | string | Decimal;

export interface Decimal {
	toNumber(): number;
	valueOf(): string;
}

export type RateType = "KM" | "HOUR";

export type TransportType = "DISTANCE" | "PARKING" | "TOLL" | "OTHER";

export type HandoverType = "TRAVEL" | "IN_PLACE";

export const UNIT_PRICE_SUFFIXES = ["hr", "km"] as const;

export type UnitPriceSuffix = (typeof UNIT_PRICE_SUFFIXES)[number];

export interface SupportItemRates {
	weekdayCode: string;
	weeknightCode: string | null;
	saturdayCode: string | null;
	sundayCode: string | null;
	weekdayRate: DecimalLike;
	weeknightRate: DecimalLike | null;
	saturdayRate: DecimalLike | null;
	sundayRate: DecimalLike | null;
	isGroup: boolean | null;
}

export interface CustomRates {
	weekdayRate: DecimalLike | null;
	weeknightRate: DecimalLike | null;
	saturdayRate: DecimalLike | null;
	sundayRate: DecimalLike | null;
}
