import { downloadOrSharePdf } from "@/lib/download-pdf";
import { currentDisplayInvoiceNo } from "@/lib/invoice-utils";
import { trpc } from "@/lib/trpc";

/**
 * Invalidates the queries an invoice mutation goes stale against: the
 * invoice's own detail query and the list. Resolves once active refetches
 * have landed.
 */
export function useInvalidateInvoice(invoiceId: string) {
	const trpcUtils = trpc.useUtils();

	return async () => {
		await Promise.all([
			trpcUtils.invoice.byId.invalidate({ id: invoiceId }),
			trpcUtils.invoice.list.invalidate()
		]);
	};
}

/**
 * Downloads (or shares) the invoice's PDF as `<fileName>.pdf` - the frozen
 * version when a `versionNumber` is given, otherwise whatever the server
 * resolves for the invoice.
 */
export function useDownloadInvoicePdf(invoiceId: string) {
	const trpcUtils = trpc.useUtils();

	return async (fileName: string, versionNumber?: number) => {
		const dataUrl = await trpcUtils.pdf.forInvoice.fetch({
			invoiceId,
			returnBase64: true,
			versionNumber
		});

		await downloadOrSharePdf(dataUrl, `${fileName}.pdf`);
	};
}

/**
 * Sends draft invoices, then downloads each one's newly frozen version's PDF.
 */
export function useSendAndDownloadInvoices() {
	const sendMutation = trpc.invoice.send.useMutation();
	const trpcUtils = trpc.useUtils();

	return async (ids: string[]) => {
		const { invoices } = await sendMutation.mutateAsync({ ids });

		// Let the refetch land before the (slow) PDF fetch starts - issued in
		// the same tick they'd share an HTTP batch, and the page would sit on
		// stale draft actions until the PDF render finished.
		await Promise.all([
			...ids.map((id) => trpcUtils.invoice.byId.invalidate({ id })),
			trpcUtils.invoice.list.invalidate()
		]);

		for (const invoice of invoices) {
			const dataUrl = await trpcUtils.pdf.forInvoice.fetch({
				invoiceId: invoice.id,
				returnBase64: true
			});
			await downloadOrSharePdf(
				dataUrl,
				`${currentDisplayInvoiceNo(invoice)}.pdf`
			);
		}
	};
}
