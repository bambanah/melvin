import { InvoiceStatus } from "@/generated/browser";
import { trpc } from "@/lib/trpc";
import { InvoiceListOutput } from "@/server/api/routers/invoice-router";
import { CreateAllInvoicesButton } from "./create-all-invoices";
import LogPaymentDialog from "./log-payment-dialog";
import { SendDraftsButton } from "./send-and-download";

type Props = {
	invoices: InvoiceListOutput[];
	offerCreateAll: boolean;
};

export function InvoiceListActions({ invoices, offerCreateAll }: Props) {
	const { data: pending } = trpc.activity.pending.useQuery(undefined, {
		enabled: offerCreateAll
	});

	const sendableDraftIds = invoices
		.filter(
			(invoice) =>
				invoice.status === InvoiceStatus.CREATED &&
				invoice.activities.length > 0
		)
		.map((invoice) => invoice.id);

	return (
		<>
			{offerCreateAll && pending && (
				<CreateAllInvoicesButton pending={pending} />
			)}
			<SendDraftsButton invoiceIds={sendableDraftIds} />
			<LogPaymentDialog />
		</>
	);
}
