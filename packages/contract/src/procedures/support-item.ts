import { oc } from "@orpc/contract";
import { z } from "zod";
import { baseListQueryInput } from "../list-input";
import {
	decimal,
	listPage,
	supportItemModel,
	supportItemRatesModel
} from "../models";
import { supportItemRatesSchema } from "../support-item-rates-schema";
import { supportItemSchema } from "../support-item-schema";

export const supportItemSummary = supportItemModel.pick({
	id: true,
	description: true,
	rateType: true,
	isGroup: true,
	weekdayCode: true,
	weekdayRate: true,
	weeknightCode: true,
	weeknightRate: true,
	saturdayCode: true,
	saturdayRate: true,
	sundayCode: true,
	sundayRate: true
});

const byIdInput = z.object({ id: z.string() });

export const supportItemContract = {
	list: oc
		.input(
			baseListQueryInput.extend({
				description: z.string().optional(),
				isGroup: z.boolean().optional()
			})
		)
		.output(listPage({ supportItems: z.array(supportItemSummary) })),
	byId: oc.input(byIdInput).output(supportItemSummary),
	create: oc
		.input(z.object({ supportItem: supportItemSchema }))
		.output(supportItemModel),
	addCustomRates: oc
		.input(
			z.object({
				supportItemRates: supportItemRatesSchema.extend({
					clientId: z.string().optional()
				})
			})
		)
		.output(supportItemRatesModel),
	getCustomRatesForClient: oc.input(byIdInput).output(
		z.array(
			supportItemRatesModel.extend({
				supportItem: z.object({ description: z.string() })
			})
		)
	),
	getCustomRatesForItem: oc.input(byIdInput).output(
		z.array(
			z.object({
				id: z.string(),
				weekdayRate: decimal.nullable(),
				weeknightRate: decimal.nullable(),
				saturdayRate: decimal.nullable(),
				sundayRate: decimal.nullable(),
				client: z.object({ id: z.string(), name: z.string() }).nullable()
			})
		)
	),
	updateCustomRate: oc
		.input(
			z.object({
				id: z.string(),
				supportItemRates: supportItemRatesSchema.partial()
			})
		)
		.output(supportItemRatesModel),
	deleteCustomRate: oc.input(byIdInput).output(supportItemRatesModel),
	update: oc
		.input(
			z.object({ supportItem: supportItemSchema.extend({ id: z.string() }) })
		)
		.output(supportItemModel),
	delete: oc.input(byIdInput).output(z.string())
};
