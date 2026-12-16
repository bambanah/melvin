import { useQueryClient } from "@tanstack/react-query";
import { downloadOrSharePdf } from "@/lib/download-pdf";
import { client, orpc } from "@/lib/orpc";

/**
 * Invalidates the queries an invoice mutation goes stale against: the
 * invoice's own detail query and the list. Resolves once active refetches
 * have landed.
 */
export function useInvalidateInvoice(invoiceId: string) {
	const queryClient = useQueryClient();

	return async () => {
		await Promise.all([
			queryClient.invalidateQueries({
				queryKey: orpc.invoice.byId.key({ input: { id: invoiceId } })
			}),
			queryClient.invalidateQueries({ queryKey: orpc.invoice.list.key() })
		]);
	};
}

/**
 * Downloads (or shares) the invoice's PDF as `<fileName>.pdf` - the frozen
 * version when a `versionNumber` is given, otherwise whatever the server
 * resolves for the invoice.
 */
export function useDownloadInvoicePdf(invoiceId: string) {
	return async (fileName: string, versionNumber?: number) => {
		const pdf = await client.pdf.forInvoice({ invoiceId, versionNumber });

		await downloadOrSharePdf(pdf, `${fileName}.pdf`);
	};
}
