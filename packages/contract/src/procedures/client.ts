import { oc } from "@orpc/contract";
import { z } from "zod";
import { clientSchema } from "../client-schema";
import { baseListQueryInput } from "../list-input";
import { clientModel, decimal, listPage } from "../models";

const clientSummary = clientModel.pick({
	id: true,
	name: true,
	number: true,
	billTo: true,
	invoiceNumberPrefix: true,
	active: true
});

const byIdInput = z.object({ id: z.string() });

export const clientContract = {
	list: oc
		.input(
			baseListQueryInput.extend({ includeInactive: z.boolean().optional() })
		)
		.output(
			listPage({
				clients: z.array(
					clientSummary.extend({
						invoices: z.array(
							z.object({
								id: z.string(),
								invoiceNo: z.string(),
								billTo: z.string().nullable(),
								date: z.date()
							})
						)
					})
				)
			})
		),
	byId: oc.input(byIdInput).output(
		clientSummary.extend({
			invoices: z.array(
				z.object({ invoiceNo: z.string(), billTo: z.string().nullable() })
			),
			distanceToClient: decimal.nullable(),
			travelTimeToClient: decimal.nullable(),
			transitRatePerKm: decimal.nullable(),
			invoiceEmail: z.string().nullable(),
			regularTime: z
				.object({
					startTime: z.date(),
					endTime: z.date(),
					claimsTravel: z.boolean(),
					supportItem: z.object({ id: z.string(), description: z.string() })
				})
				.nullable()
		})
	),
	getBillTo: oc.input(byIdInput).output(z.string().nullable()),
	getNextInvoiceNo: oc.input(byIdInput).output(
		z.object({
			nextInvoiceNo: z.string(),
			latestInvoiceNo: z.string().optional()
		})
	),
	latestInvoice: oc
		.input(z.object({ clientId: z.string() }))
		.output(z.object({ id: z.string().optional() })),
	create: oc.input(z.object({ client: clientSchema })).output(clientModel),
	update: oc
		.input(z.object({ id: z.string(), client: clientSchema }))
		.output(z.object({ client: clientModel })),
	delete: oc.input(byIdInput).output(z.object({}))
};
