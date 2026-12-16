import CreateInvoiceForm from "@/components/invoices/invoice-form";
import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import { orpc } from "@/lib/orpc";
import { InvoiceSchema } from "@melvin/contract/invoice-schema";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { toast } from "react-toastify";

export const Route = createFileRoute("/dashboard/invoices/create")({
	component: CreateInvoice
});

function CreateInvoice() {
	const router = useRouter();

	const queryClient = useQueryClient();
	const createInvoiceMutation = useMutation(
		orpc.invoice.create.mutationOptions()
	);

	function onSubmit(invoiceData: InvoiceSchema) {
		createInvoiceMutation.mutateAsync({ invoice: invoiceData }).then(() => {
			queryClient.invalidateQueries({ queryKey: orpc.invoice.list.key() });

			toast.success("Invoice created");
			router.history.back();
		});
	}

	return (
		<Layout>
			<DocumentTitle title="Create Invoice | Melvin" />
			<CreateInvoiceForm onSubmit={onSubmit} />
		</Layout>
	);
}
