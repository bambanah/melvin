import { ORPCError } from "@orpc/server";
import { authed } from "../orpc";
import { invoicePdfFile } from "../pdf/pdf-file";

export const pdfRouter = {
	forInvoice: authed.pdf.forInvoice.handler(async ({ context, input }) => {
		const file = await invoicePdfFile(
			input.invoiceId,
			context.session.user.id,
			{
				versionNumber: input.versionNumber ?? undefined
			}
		);

		if (!file) {
			throw new ORPCError("NOT_FOUND");
		}

		return file;
	})
};
