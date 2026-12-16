import { oc } from "@orpc/contract";
import { z } from "zod";
import { decimal, interClientLegModel, tripModel } from "../models";

const interClientLegInput = z.object({
	fromActivityId: z.string(),
	toActivityId: z.string(),
	distance: z.number().min(0),
	duration: z.number().min(0)
});

export const tripActivity = z.object({
	id: z.string(),
	startTime: z.date().nullable(),
	endTime: z.date().nullable(),
	transitDistance: decimal.nullable(),
	transitDuration: decimal.nullable(),
	date: z.date(),
	tripId: z.string().nullable(),
	client: z
		.object({
			id: z.string(),
			name: z.string(),
			distanceToClient: decimal.nullable(),
			travelTimeToClient: decimal.nullable(),
			transitRatePerKm: decimal.nullable()
		})
		.nullable(),
	supportItem: z.object({ isGroup: z.boolean().nullable() })
});

export const tripDetail = tripModel.extend({
	activities: z.array(tripActivity),
	interClientLegs: z.array(interClientLegModel)
});

export const tripContract = {
	create: oc
		.input(
			z.object({
				date: z.date(),
				activityIds: z.array(z.string()).min(2),
				interClientLegs: z.array(interClientLegInput)
			})
		)
		.output(tripDetail),
	addActivity: oc
		.input(
			z.object({
				tripId: z.string(),
				activityId: z.string(),
				interClientLegs: z.array(interClientLegInput)
			})
		)
		.output(tripDetail.nullable()),
	removeActivity: oc
		.input(z.object({ tripId: z.string(), activityId: z.string() }))
		.output(
			z.object({
				dissolved: z.boolean(),
				trip: tripDetail.nullable().optional()
			})
		),
	update: oc
		.input(
			z.object({
				tripId: z.string(),
				interClientLegs: z.array(
					interClientLegInput.extend({ id: z.string().optional() })
				)
			})
		)
		.output(tripDetail.nullable()),
	delete: oc
		.input(z.object({ tripId: z.string() }))
		.output(z.object({ success: z.boolean() })),
	getByDate: oc
		.input(z.object({ date: z.date() }))
		.output(tripDetail.nullable()),
	suggestForDate: oc
		.input(z.object({ date: z.date() }))
		.output(z.array(tripActivity))
};
