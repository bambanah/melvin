import { oc } from "@orpc/contract";
import { z } from "zod";

export const pdfContract = {
	forInvoice: oc
		.input(
			z.object({
				invoiceId: z.string(),
				versionNumber: z.number().int().positive().nullish()
			})
		)
		.output(z.file())
};
