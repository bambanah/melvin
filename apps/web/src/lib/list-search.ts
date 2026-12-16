import { z } from "zod";

export const searchText = () => z.coerce.string().optional().catch(undefined);

export const internalPath = () =>
	z
		.string()
		.regex(/^\/(?!\/)/)
		.optional()
		.catch(undefined);

export const invoiceListSearch = z.object({
	status: z.enum(["unpaid", "paid"]).optional().catch(undefined),
	client: searchText(),
	q: searchText()
});
export type InvoiceListSearch = z.infer<typeof invoiceListSearch>;

export const activityListSearch = z.object({
	assigned: z.enum(["assigned", "unassigned"]).optional().catch(undefined)
});
export type ActivityListSearch = z.infer<typeof activityListSearch>;

export const clientListSearch = z.object({
	inactive: z.boolean().optional().catch(undefined)
});

export const reportsSearch = z.object({
	fy: z.number().int().optional().catch(undefined)
});
