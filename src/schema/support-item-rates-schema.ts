import { byDayRate, DAY_PERIODS, rateKey } from "@/lib/day-period";
import { clearableRate } from "@/schema/fields";
import { z } from "zod";

/** A Client's Custom Rate overrides of a Support Item's Day Rates. */
export const supportItemRatesFields = z.object({
	supportItemId: z.string().min(1, "Required"),
	...byDayRate(() => clearableRate)
});

type Rates = z.output<typeof supportItemRatesFields>;

export const hasABillableCustomRate = (rates: Rates) =>
	DAY_PERIODS.some((period) => !!rates[rateKey(period)]);

export const NO_CUSTOM_RATE = {
	message: "Enter at least one rate",
	path: ["weekdayRate"]
};

export const supportItemRatesSchema = supportItemRatesFields.refine(
	hasABillableCustomRate,
	NO_CUSTOM_RATE
);

export type SupportItemRatesSchema = z.infer<typeof supportItemRatesSchema>;
/** The dialog's field values: rates arrive as strings from their inputs. */
export type SupportItemRatesFormValues = z.input<typeof supportItemRatesSchema>;
