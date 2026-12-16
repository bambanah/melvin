import { oc } from "@orpc/contract";
import { z } from "zod";
import { activitySchema } from "../activity-schema";
import { invoiceSchema } from "../invoice-schema";
import { baseListQueryInput } from "../list-input";
import {
	decimal,
	invoiceModel,
	invoiceStatusSchema,
	listPage,
	supportItemModel
} from "../models";

export const invoiceVersionSummary = z.object({
	versionNumber: z.number(),
	displayInvoiceNo: z.string(),
	sentAt: z.date(),
	paidAt: z.date().nullable(),
	total: z.number(),
	backfilled: z.boolean()
});

/** An Invoice's own date travels as its calendar day, yyyy-MM-dd. */
const invoiceRow = invoiceModel.extend({ date: z.string() });

const invoiceWithVersions = invoiceRow.extend({
	versions: z.array(invoiceVersionSummary)
});

const invoiceActivity = z.object({
	startTime: z.date().nullable(),
	endTime: z.date().nullable(),
	transitDistance: decimal.nullable(),
	transitDuration: decimal.nullable(),
	itemDistance: z.number().nullable(),
	date: z.date(),
	supportItem: supportItemModel
});

const invoiceSummary = invoiceModel
	.pick({ id: true, billTo: true, invoiceNo: true, status: true })
	.extend({
		date: z.string(),
		client: z.object({
			name: z.string(),
			number: z.string().nullable(),
			id: z.string(),
			invoiceEmail: z.string().nullable()
		}),
		activities: z.array(invoiceActivity),
		versions: z.array(invoiceVersionSummary)
	});

const idsInput = z.object({ ids: z.array(z.string()) });
const idInput = z.object({ id: z.string() });
const transitionOutput = z.object({ invoices: z.array(invoiceWithVersions) });

export const invoiceContract = {
	list: oc
		.input(
			baseListQueryInput.extend({
				status: invoiceStatusSchema.array().optional(),
				clientId: z.string().optional(),
				search: z.string().optional()
			})
		)
		.output(
			listPage({
				invoices: z.array(
					invoiceSummary.extend({
						_count: z.object({ activities: z.number() })
					})
				)
			})
		),
	getTotalOwing: oc.output(z.number()),
	byId: oc.input(idInput).output(
		invoiceSummary.extend({
			createdAt: z.date(),
			clientId: z.string(),
			ownerId: z.string(),
			sentAt: z.date().nullable(),
			paidAt: z.date().nullable(),
			activities: z.array(
				invoiceActivity.extend({ id: z.string(), supportItemId: z.string() })
			)
		})
	),
	create: oc.input(z.object({ invoice: invoiceSchema })).output(invoiceRow),
	modify: oc
		.input(
			z.object({
				id: z.string(),
				invoice: invoiceSchema,
				activities: z.array(activitySchema).optional()
			})
		)
		.output(
			z.object({
				invoice: z.object({ date: z.string(), invoiceNo: z.string() })
			})
		),
	send: oc.input(idsInput).output(transitionOutput),
	amend: oc.input(idInput).output(invoiceWithVersions),
	deleteVersion: oc
		.input(z.object({ id: z.string(), versionNumber: z.number().int() }))
		.output(invoiceWithVersions),
	markPaid: oc.input(idsInput).output(transitionOutput),
	unmarkPaid: oc.input(idsInput).output(transitionOutput),
	matchByPayment: oc.input(z.object({ paymentAmount: z.number() })).output(
		z.object({
			invoiceIds: z.array(z.array(z.union([z.string(), z.array(z.string())]))),
			invoiceDetails: z.array(
				z.object({
					id: z.string(),
					invoiceNo: z.string(),
					date: z.date(),
					client: z.object({ name: z.string() }),
					total: z.number()
				})
			)
		})
	),
	delete: oc.input(idInput).output(z.object({}))
};
