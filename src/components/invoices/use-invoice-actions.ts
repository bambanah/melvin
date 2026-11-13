import { downloadOrSharePdf } from "@/lib/download-pdf";
import { currentDisplayInvoiceNo } from "@/lib/invoice-utils";
import { trpc } from "@/lib/trpc";
import { toast } from "react-toastify";

/** A rejection handler that toasts the server's reason for refusing. */
export function toastInvoiceError(fallback: string) {
	return (error: unknown) => {
		toast.error(error instanceof Error ? error.message : fallback);
	};
}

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
 * resolves for the invoice. Toasts on failure rather than rejecting.
 */
export function useDownloadInvoicePdf(invoiceId: string) {
	const trpcUtils = trpc.useUtils();

	return async (fileName: string, versionNumber?: number) => {
		try {
			const dataUrl = await trpcUtils.pdf.forInvoice.fetch({
				invoiceId,
				returnBase64: true,
				versionNumber
			});

			await downloadOrSharePdf(dataUrl, `${fileName}.pdf`);
		} catch (error) {
			toastInvoiceError("Failed to download invoice")(error);
		}
	};
}

/**
 * Sends draft invoices, then downloads each one's newly frozen version's PDF.
 * Toasts on failure rather than rejecting.
 */
export function useSendAndDownloadInvoices() {
	const sendMutation = trpc.invoice.send.useMutation();
	const trpcUtils = trpc.useUtils();

	return async (ids: string[]) => {
		let invoices;
		try {
			({ invoices } = await sendMutation.mutateAsync({ ids }));
		} catch (error) {
			toastInvoiceError("Failed to send invoices")(error);
			return;
		}

		// Let the refetch land before the (slow) PDF fetch starts - issued in
		// the same tick they'd share an HTTP batch, and the page would sit on
		// stale draft actions until the PDF render finished.
		await Promise.all([
			...ids.map((id) => trpcUtils.invoice.byId.invalidate({ id })),
			trpcUtils.invoice.list.invalidate()
		]);

		for (const invoice of invoices) {
			const fileName = currentDisplayInvoiceNo(invoice);
			try {
				const dataUrl = await trpcUtils.pdf.forInvoice.fetch({
					invoiceId: invoice.id,
					returnBase64: true
				});
				await downloadOrSharePdf(dataUrl, `${fileName}.pdf`);
			} catch {
				toast.error(
					`${fileName} was sent, but its PDF failed to download - download it from the invoice page`
				);
			}
		}
	};
}
