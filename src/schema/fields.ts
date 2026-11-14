import { z } from "zod";

export const NOT_A_NUMBER_MESSAGE = "Must be a number";
export const TOO_MANY_DECIMALS_MESSAGE =
	"Can't be more than 2 decimal places (x.xx)";

/**
 * A number field fed by a DOM number input, which hands back a string - so it
 * coerces.
 *
 * The `<string | number>` type argument is load-bearing: a bare
 * `z.coerce.number()` infers `unknown` as its *input* type, and `zodResolver`
 * types a form's field values from the input type - so without it every numeric
 * form field would be typed `unknown`.
 */
export const numberFromInput = (error = NOT_A_NUMBER_MESSAGE) =>
	z.coerce.number<string | number>({ error });

/**
 * An optional rate in dollars - a Support Item's own Day Rate, or a Client's
 * Custom Rate override of one.
 *
 * Only an *absent* field is left unset: a blank input arrives as `""`, which
 * coerces to `0`.
 */
export const optionalRate = numberFromInput()
	.min(0, "Can't be negative")
	.multipleOf(0.01, TOO_MANY_DECIMALS_MESSAGE)
	.optional();

/** An {@link optionalRate} where a blank input clears the rate rather than coercing to $0. */
export const clearableRate = z
	.union([z.string(), z.number()])
	.nullish()
	.transform((v) => (v === "" ? null : v))
	.pipe(optionalRate.nullable());

/** An optional non-negative amount typed into a text field; blank is allowed. */
export const optionalAmount = (max?: { value: number; message: string }) =>
	z
		.string()
		.refine((v) => v === "" || Number(v) >= 0, "Must be positive")
		.refine((v) => v === "" || !max || Number(v) <= max.value, max?.message)
		.optional();

/**
 * A required date, chosen from a date picker. Only a missing date gets the
 * custom message; a wrong type falls through to Zod's own wording.
 */
export const requiredDate = (message: string) =>
	z.date({
		error: (issue) => (issue.input === undefined ? message : undefined)
	});
