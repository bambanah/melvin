import { oc } from "@orpc/contract";
import { z } from "zod";

const financialYearTotal = z.object({
	financialYear: z.number(),
	label: z.string(),
	total: z.number(),
	partial: z.boolean()
});

const monthTotal = z.object({ label: z.string(), total: z.number() });

const billingReport = z.object({
	selectedFinancialYear: z.number(),
	years: z.array(financialYearTotal),
	totalBilled: z.number(),
	invoiceCount: z.number(),
	clientCount: z.number(),
	previousYear: z
		.object({
			financialYear: z.number(),
			label: z.string(),
			total: z.number(),
			change: z.number(),
			changeFraction: z.number().optional()
		})
		.optional(),
	months: z.array(monthTotal),
	clients: z.array(
		z.object({
			clientId: z.string(),
			clientName: z.string(),
			total: z.number(),
			share: z.number()
		})
	),
	supportItems: z.array(
		z.object({
			supportItemCode: z.string(),
			description: z.string(),
			total: z.number(),
			share: z.number()
		})
	),
	travel: z.object({
		rows: z.array(
			z.object({
				kind: z.enum(["TRAVEL_TIME", "TRAVEL_KM", "ABT", "EXPENSE"]),
				label: z.string(),
				total: z.number()
			})
		),
		subtotal: z.number(),
		shareOfTotal: z.number()
	}),
	backfilledCount: z.number()
});

export type BillingReport = z.infer<typeof billingReport>;
export type FinancialYearTotal = z.infer<typeof financialYearTotal>;
export type MonthTotal = z.infer<typeof monthTotal>;

export const reportContract = {
	billing: oc
		.input(z.object({ financialYear: z.number().int().optional() }))
		.output(billingReport)
};
