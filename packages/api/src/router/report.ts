import { buildBillingReport, type ReportInvoice } from "../billing-report";
import { invoiceVersionContentSchema } from "@melvin/contract/invoice-version-schema";
import { authed } from "../orpc";
import { invoice, invoiceVersion } from "@melvin/db";
import { desc, inArray } from "drizzle-orm";

export const reportRouter = {
	/**
	 * Total Billed and its breakdowns for one Financial Year. Reads each Sent or
	 * Paid Invoice's *latest* frozen version only - versions are never summed
	 * across an Amendment - and leaves every figure to the pure aggregator.
	 */
	billing: authed.report.billing.handler(async ({ context: ctx, input }) => {
		const invoices = await ctx.owned.invoice.findMany({
			where: inArray(invoice.status, ["SENT", "PAID"]),
			columns: { date: true },
			with: {
				client: { columns: { id: true, name: true } },
				versions: {
					columns: { content: true },
					orderBy: desc(invoiceVersion.versionNumber),
					limit: 1
				}
			}
		});

		const reportInvoices = invoices.flatMap<ReportInvoice>((invoice) => {
			const latest = invoice.versions[0];
			if (!latest) return [];

			return [
				{
					date: invoice.date,
					clientId: invoice.client.id,
					clientName: invoice.client.name,
					content: invoiceVersionContentSchema.parse(latest.content)
				}
			];
		});

		return buildBillingReport(reportInvoices, {
			today: new Date(),
			financialYear: input.financialYear
		});
	})
};
