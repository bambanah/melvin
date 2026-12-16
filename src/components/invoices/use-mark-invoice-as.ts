import { InvoiceStatus } from "@/generated/browser";
import { todayDate } from "@/lib/date-utils";
import { trpc } from "@/lib/trpc";
import { toastInvoiceError } from "./use-invoice-actions";

export function useMarkInvoiceAs() {
	const trpcUtils = trpc.useUtils();
	const sendMutation = trpc.invoice.send.useMutation();
	const amendMutation = trpc.invoice.amend.useMutation();
	const markPaidMutation = trpc.invoice.markPaid.useMutation();
	const unmarkPaidMutation = trpc.invoice.unmarkPaid.useMutation();

	const invalidateInvoice = (invoiceId: string) => {
		trpcUtils.invoice.byId.invalidate({ id: invoiceId });
		trpcUtils.invoice.list.invalidate();
	};

	// Maps the status the user picked in the dropdown onto the intent-named
	// transition that gets the invoice there.
	return (
		invoiceId: string,
		currentStatus: InvoiceStatus,
		targetStatus: InvoiceStatus
	) => {
		const mutation =
			targetStatus === InvoiceStatus.SENT &&
			currentStatus === InvoiceStatus.CREATED
				? sendMutation.mutateAsync({ ids: [invoiceId] })
				: targetStatus === InvoiceStatus.PAID
					? markPaidMutation.mutateAsync({
							ids: [invoiceId],
							paidAt: todayDate()
						})
					: targetStatus === InvoiceStatus.SENT &&
						  currentStatus === InvoiceStatus.PAID
						? unmarkPaidMutation.mutateAsync({ ids: [invoiceId] })
						: amendMutation.mutateAsync({ id: invoiceId });

		mutation.then(
			() => invalidateInvoice(invoiceId),
			toastInvoiceError("Failed to update invoice")
		);
	};
}
