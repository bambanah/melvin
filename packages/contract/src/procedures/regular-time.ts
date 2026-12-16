import { oc } from "@orpc/contract";
import { z } from "zod";
import { regularTimeModel } from "../models";
import { regularTimeSchema } from "../regular-time-schema";

const clientIdInput = z.object({ clientId: z.string() });

export const regularTimeContract = {
	list: oc.output(
		z.array(
			regularTimeModel
				.pick({
					clientId: true,
					startTime: true,
					endTime: true,
					claimsTravel: true
				})
				.extend({ client: z.object({ name: z.string() }) })
		)
	),
	set: oc
		.input(z.object({ clientId: z.string(), regularTime: regularTimeSchema }))
		.output(regularTimeModel),
	clear: oc.input(clientIdInput).output(z.void()),
	applyToDates: oc
		.input(z.object({ clientId: z.string(), dates: z.array(z.date()).min(1) }))
		.output(z.object({ count: z.number() })),
	/** The `dates` already holding an Activity for the Client, as yyyy-MM-dd. */
	datesWithActivity: oc
		.input(z.object({ clientId: z.string(), dates: z.array(z.date()) }))
		.output(z.array(z.string()))
};
