export const DAY_PERIODS = [
	"weekday",
	"weeknight",
	"saturday",
	"sunday"
] as const;

export type DayPeriod = (typeof DAY_PERIODS)[number];
export type DayCodeKey = `${DayPeriod}Code`;
export type DayRateKey = `${DayPeriod}Rate`;

export const codeKey = <P extends DayPeriod>(period: P) =>
	`${period}Code` as const;
export const rateKey = <P extends DayPeriod>(period: P) =>
	`${period}Rate` as const;

export const byDayRate = <T>(valueFor: (period: DayPeriod) => T) =>
	Object.fromEntries(
		DAY_PERIODS.map((period) => [rateKey(period), valueFor(period)])
	) as Record<DayRateKey, T>;
