import { oc } from "@orpc/contract";
import { z } from "zod";
import {
	captureHandoverSchema,
	participantChangeSchema,
	workSessionEditSchema,
	workSessionEndSchema,
	workSessionStartSchema
} from "../log-schema";
import { decimal, handoverTypeSchema, transportTypeSchema } from "../models";

const transportItem = z.object({
	id: z.string(),
	type: transportTypeSchema,
	amount: decimal,
	note: z.string().nullable()
});

export const workSession = z.object({
	id: z.string(),
	startAt: z.date(),
	endAt: z.date().nullable(),
	timeZone: z.string(),
	precededByWorkSessionId: z.string().nullable(),
	handoverType: handoverTypeSchema.nullable(),
	interClientDistance: decimal.nullable(),
	interClientDuration: decimal.nullable(),
	updatedAt: z.date(),
	participants: z.array(
		z.object({ clientId: z.string(), client: z.object({ name: z.string() }) })
	),
	transportItems: z.array(transportItem)
});

// Every Log mutation is idempotent on its client-generated ids, so the offline
// queue can replay one any number of times. Inputs here only ever gain
// optional fields: a queued op must still parse after a deploy.
export const logContract = {
	start: oc.input(workSessionStartSchema).output(workSession),
	end: oc.input(workSessionEndSchema).output(workSession),
	edit: oc.input(workSessionEditSchema).output(workSession),
	delete: oc.input(z.object({ id: z.string() })).output(z.boolean()),
	addParticipant: oc.input(participantChangeSchema).output(workSession),
	removeParticipant: oc.input(participantChangeSchema).output(workSession),
	captureHandover: oc.input(captureHandoverSchema).output(
		z.object({
			workSession,
			gapMinutes: z.number(),
			defaultDuration: z.number(),
			exceedsGap: z.boolean()
		})
	),
	recordTrip: oc
		.input(
			z.object({
				id: z.string().optional(),
				workSessionId: z.string(),
				distance: z.number().positive(),
				note: z.string().optional()
			})
		)
		.output(transportItem),
	recordCost: oc
		.input(
			z.object({
				id: z.string().optional(),
				workSessionId: z.string(),
				type: z.enum(["PARKING", "TOLL", "OTHER"]),
				amount: z.number().min(0),
				note: z.string().optional()
			})
		)
		.output(transportItem),
	promoteDay: oc
		.input(
			z.object({
				date: z.date(),
				supportItemOverrides: z.record(z.string(), z.string()).optional()
			})
		)
		.output(
			z.object({
				activityIds: z.array(z.string()),
				tripId: z.string().nullable()
			})
		),
	listByClient: oc.output(
		z.array(
			z.object({
				client: z.object({ id: z.string(), name: z.string() }),
				sessions: z.array(workSession)
			})
		)
	),
	listByDay: oc.input(z.object({ date: z.date() })).output(z.array(workSession))
};
