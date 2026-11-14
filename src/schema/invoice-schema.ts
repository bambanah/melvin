import { z } from "zod";

/** The most *other* participants a group activity can add to its primary client (10 total). */
export const MAX_ADDITIONAL_GROUP_PARTICIPANTS = 9;

/** Total participants sharing a group session: the primary client plus the other participants. */
export const totalGroupSize = (otherParticipantIds: string[]): number =>
	otherParticipantIds.length + 1;

export const invoiceSchema = z.object({
	date: z.date().optional(),
	clientId: z.string().min(1, "Client is required"),
	billTo: z.string().optional(),
	invoiceNo: z.string().min(1, "Invoice number is required"),
	activityIds: z.array(z.string()).optional(),
	activitiesToCreate: z.array(
		z.object({
			supportItemId: z.string().min(1, "Support item is required"),
			groupClientIds: z
				.array(z.string())
				.max(MAX_ADDITIONAL_GROUP_PARTICIPANTS)
				.default([]),
			// No transit fields: the Provider Travel of an Activity created here is
			// derived from its Client's stored distance, never submitted - see
			// `standaloneTransitFields` in the invoice router.
			activities: z.array(
				z
					.object({
						date: z.date(),
						startTime: z.string(),
						endTime: z.string(),
						itemDistance: z.number().min(0, "Can't be negative")
					})
					.partial({ startTime: true, endTime: true, itemDistance: true })
					.refine((data) => !!data.startTime || !!data.itemDistance, {
						message: "Start time is required",
						path: ["startTime"]
					})
					.refine((data) => !!data.endTime || !!data.itemDistance, {
						message: "End time is required",
						path: ["endTime"]
					})
					// Shown only on a per-km row, which has a distance input in place of times.
					.refine(
						(data) => !!data.startTime || !!data.endTime || !!data.itemDistance,
						{ message: "Distance is required", path: ["itemDistance"] }
					)
					.refine(
						(data) =>
							!data.startTime || !data.endTime || data.startTime < data.endTime,
						{
							message:
								"End time must be after start time - activities can't cross midnight",
							path: ["endTime"]
						}
					)
			)
		})
	)
});
export type InvoiceSchema = z.infer<typeof invoiceSchema>;
/**
 * The form's field values: `groupClientIds` is filled in by its default, so the
 * input shape differs from the parsed output.
 */
export type InvoiceFormValues = z.input<typeof invoiceSchema>;
