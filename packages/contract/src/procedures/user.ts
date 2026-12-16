import { oc } from "@orpc/contract";
import { z } from "zod";
import { decimal } from "../models";
import { userSchema } from "../user-schema";

const userDetails = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	abn: z.bigint().nullable(),
	bankName: z.string().nullable(),
	bankNumber: z.bigint().nullable(),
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
