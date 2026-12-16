import { NOT_A_NUMBER_MESSAGE, numberFromInput } from "@/schema/fields";
import { z } from "zod";

const blankOrDigits = (pattern: RegExp, message: string) =>
	z
		.union([z.string(), z.number()])
		.transform((v) => String(v).replaceAll(/[\s-]/g, ""))
		.refine((v) => v === "" || pattern.test(v), message);

const digitsAsNumber = (pattern: RegExp, message: string) =>
	blankOrDigits(pattern, message)
		.transform((v) => (v === "" ? null : Number(v)))
		.nullish();

const digitsKeepingLeadingZeros = (pattern: RegExp, message: string) =>
	blankOrDigits(pattern, message)
		.transform((v) => v || null)
		.nullish();

export const userSchema = z.object({
	name: z.string().optional(),
	defaultSupportItemId: z.string().nullish(),
	defaultGroupSupportItemId: z.string().nullish(),
	abn: digitsAsNumber(/^\d{11}$/, "Must be 11 digits"),
	bankName: z.string().optional(),
	bankNumber: digitsKeepingLeadingZeros(/^\d+$/, NOT_A_NUMBER_MESSAGE),
	bsb: digitsKeepingLeadingZeros(/^\d{6}$/, "Must be 6 digits"),
	transitRatePerKm: numberFromInput()
		.min(0, "Must be positive")
		.max(0.99, "Maximum $0.99/km")
		.optional()
});
export type UserSchema = z.infer<typeof userSchema>;
/** The account form's field values: numbers arrive as strings from their inputs. */
export type UserFormValues = z.input<typeof userSchema>;
