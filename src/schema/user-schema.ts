import { NOT_A_NUMBER_MESSAGE, numberFromInput } from "@/schema/fields";
import { z } from "zod";

/**
 * A number typed or pasted as written ("51 824 753 556", "1234-5678"): spaces
 * and dashes are dropped, and a blank clears it.
 */
const digitsFromInput = (message: string, length?: number) =>
	z
		.union([z.string(), z.number()])
		.transform((v) => String(v).replaceAll(/[\s-]/g, ""))
		.refine(
			(v) => v === "" || (/^\d+$/.test(v) && (!length || v.length === length)),
			message
		)
		.transform((v) => (v === "" ? null : Number(v)))
		.nullish();

/** Like `digitsFromInput`, but kept as text so a leading zero (ANZ BSB 012-003) survives. */
const digitText = (pattern: RegExp, message: string) =>
	z
		.string()
		.transform((v) => v.replaceAll(/[\s-]/g, ""))
		.refine((v) => v === "" || pattern.test(v), message)
		.transform((v) => v || null)
		.nullish();

export const userSchema = z.object({
	name: z.string().optional(),
	defaultSupportItemId: z.string().optional(),
	defaultGroupSupportItemId: z.string().optional(),
	abn: digitsFromInput("Must be 11 digits", 11),
	bankName: z.string().optional(),
	bankNumber: digitText(/^\d+$/, NOT_A_NUMBER_MESSAGE),
	bsb: digitText(/^\d{6}$/, "Must be 6 digits"),
	transitRatePerKm: numberFromInput()
		.min(0, "Must be positive")
		.max(0.99, "Maximum $0.99/km")
		.optional()
});
export type UserSchema = z.infer<typeof userSchema>;
/** The account form's field values: numbers arrive as strings from their inputs. */
export type UserFormValues = z.input<typeof userSchema>;
