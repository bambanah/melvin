import { oc } from "@orpc/contract";
import { z } from "zod";
import { bigintString, decimal } from "../models";
import { userSchema } from "../user-schema";

const userDetails = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	abn: bigintString.nullable(),
	bankName: z.string().nullable(),
	bankNumber: bigintString.nullable(),
	bsb: z.number().nullable(),
	defaultSupportItemId: z.string().nullable(),
	defaultGroupSupportItemId: z.string().nullable(),
	transitRatePerKm: decimal
});

export const userContract = {
	fetch: oc.output(userDetails),
	getBankDetails: oc.output(
		userDetails.pick({
			name: true,
			abn: true,
			bankNumber: true,
			bankName: true,
			bsb: true
		})
	),
	update: oc
		.input(z.object({ user: userSchema }))
		.output(z.object({ user: userDetails })),
	reset: oc.output(z.void())
};
