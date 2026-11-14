import { z } from "zod";

const optionalAmount = (max?: { value: number; message: string }) =>
	z
		.string()
		.refine((v) => v === "" || Number(v) >= 0, "Must be positive")
		.refine((v) => v === "" || !max || Number(v) <= max.value, max?.message)
		.optional();

export const clientSchema = z.object({
	id: z.string().optional(),
	name: z.string().min(1, "Required"),
	number: z
		.string()
		.transform((v) => v.replaceAll(/\s/g, ""))
		.refine((v) => v === "" || /^\d{9}$/.test(v), "Must be 9 digits")
		.optional(),
	billTo: z.string().optional(),
	invoiceNumberPrefix: z.string().optional(),
	distanceToClient: optionalAmount(),
	travelTimeToClient: optionalAmount(),
	transitRatePerKm: optionalAmount({
		value: 0.99,
		message: "Maximum $0.99/km"
	}),
	invoiceEmail: z
		.union([z.literal(""), z.email("Must be an email address")])
		.optional(),
	active: z.boolean().optional()
});
export type ClientSchema = z.infer<typeof clientSchema>;
