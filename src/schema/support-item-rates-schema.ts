import { clearableRate } from "@/schema/fields";
import { z } from "zod";

/** A Client's Custom Rate overrides of a Support Item's Day Rates. */
export const supportItemRatesFields = z.object({
	supportItemId: z.string().min(1, "Required"),
	weekdayRate: clearableRate,
	weeknightRate: clearableRate,
	saturdayRate: clearableRate,
	sundayRate: clearableRate
});

type Rates = z.output<typeof supportItemRatesFields>;

/** Billing ignores an unset or $0 rate, so Custom Rates need at least one other. */
export const hasACustomRate = (rates: Rates) =>
	!!(
		rates.weekdayRate ||
		rates.weeknightRate ||
		rates.saturdayRate ||
		rates.sundayRate
	);
export const NO_CUSTOM_RATE = {
	message: "Enter at least one rate",
	path: ["weekdayRate"]
};

export const supportItemRatesSchema = supportItemRatesFields.refine(
	hasACustomRate,
	NO_CUSTOM_RATE
);

export type SupportItemRatesSchema = z.infer<typeof supportItemRatesSchema>;
/** The dialog's field values: rates arrive as strings from their inputs. */
export type SupportItemRatesFormValues = z.input<typeof supportItemRatesSchema>;
