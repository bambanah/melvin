import { oc } from "@orpc/contract";
import { z } from "zod";
import { activitySchema } from "../activity-schema";
import { baseListQueryInput } from "../list-input";
import {
	activityModel,
	clientModel,
	decimal,
	interClientLegModel,
	invoiceStatusSchema,
	listPage,
	supportItemModel,
	transportItemModel
} from "../models";

export const activitySummary = activityModel
	.pick({
		id: true,
		startTime: true,
		endTime: true,
		transitDistance: true,
		transitDuration: true,
		itemDistance: true,
		date: true,
		tripId: true
	})
	.extend({
		supportItem: supportItemModel,
		client: clientModel.nullable(),
		invoice: z.object({ invoiceNo: z.string(), id: z.string() }).nullable(),
		trip: z.object({ id: z.string(), date: z.date() }).nullable(),
		transportItems: z.array(transportItemModel)
	});

const invoiceWithStatus = z
	.object({
		invoiceNo: z.string(),
		id: z.string(),
		status: invoiceStatusSchema
	})
	.nullable();

const unbilledActivity = activitySummary.extend({
	groupSize: z.number().nullable(),
	invoiceId: z.string().nullable(),
	invoice: invoiceWithStatus
});

const activityDetail = activitySummary.extend({
	groupSize: z.number().nullable(),
	invoice: invoiceWithStatus,
	trip: z
		.object({
			id: z.string(),
			date: z.date(),
			activities: z.array(
				z.object({
					id: z.string(),
					startTime: z.date().nullable(),
					endTime: z.date().nullable(),
					itemDistance: z.number().nullable(),
					transitDistance: decimal.nullable(),
					transitDuration: decimal.nullable(),
					client: z
						.object({
							id: z.string(),
							name: z.string(),
							distanceToClient: decimal.nullable(),
							travelTimeToClient: decimal.nullable(),
							transitRatePerKm: decimal.nullable()
						})
						.nullable(),
					supportItem: z.object({ description: z.string() })
				})
			),
			interClientLegs: z.array(
				interClientLegModel.pick({
					fromActivityId: true,
					toActivityId: true,
					distance: true,
					duration: true
				})
			)
		})
		.nullable()
});

const activityTransportItem = transportItemModel.extend({
	activityId: z.string()
});

const savedActivity = activityModel.extend({
	transportItems: z.array(activityTransportItem)
});

const createdActivity = savedActivity.extend({
	client: clientModel
		.pick({
			distanceToClient: true,
			travelTimeToClient: true,
			transitRatePerKm: true
		})
		.nullable()
});

const byIdInput = z.object({ id: z.string() });

export const activityContract = {
	list: oc
		.input(
			baseListQueryInput.extend({
				assigned: z.boolean().optional(),
				invoiceId: z.string().optional(),
				clientId: z.string().optional()
			})
		)
		.output(listPage({ activities: z.array(activitySummary) })),
	unbilledList: oc
		.input(baseListQueryInput)
		.output(listPage({ activities: z.array(unbilledActivity) })),
	unbilledSummary: oc.output(
		z.object({ count: z.number(), total: z.number() })
	),
	pending: oc.output(z.record(z.string(), z.array(activitySummary))),
	byDateRange: oc
		.input(z.object({ startDate: z.date(), endDate: z.date() }))
		.output(
			z.array(activitySummary.extend({ invoiceId: z.string().nullable() }))
		),
	byId: oc.input(byIdInput).output(activityDetail),
	forInvoice: oc
		.input(z.object({ invoiceId: z.string() }))
		.output(z.object({ activities: z.array(activitySummary) })),
	add: oc.input(z.object({ activity: activitySchema })).output(savedActivity),
	modify: oc
		.input(z.object({ id: z.string(), activity: activitySchema }))
		.output(z.object({ activity: savedActivity })),
	delete: oc.input(byIdInput).output(z.boolean()),
	bulkAdd: oc
		.input(
			z.object({
				activities: z.array(activitySchema),
				autoCreateTrip: z.boolean().default(true)
			})
		)
		.output(
			z.object({
				activities: z.array(createdActivity),
				tripId: z.string().nullable()
			})
		)
};
