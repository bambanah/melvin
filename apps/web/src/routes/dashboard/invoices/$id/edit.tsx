import InvoiceForm from "@/components/invoices/invoice-form";
import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import Loading from "@/components/ui/loading";
import { orpc } from "@/lib/orpc";
import { InvoiceSchema } from "@melvin/contract/invoice-schema";
import { InvoiceStatus } from "@melvin/contract/models";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	useNavigate,
	useRouter
} from "@tanstack/react-router";
import { useEffect } from "react";
import { toast } from "react-toastify";

export const Route = createFileRoute("/dashboard/invoices/$id/edit")({
	component: EditInvoice
});

function EditInvoice() {
	const { id } = Route.useParams();
	const router = useRouter();
	const navigate = useNavigate();

	const queryClient = useQueryClient();
	const modifyInvoiceMutation = useMutation(
		orpc.invoice.modify.mutationOptions()
	);

	const { data: invoice, error } = useQuery(
		orpc.invoice.byId.queryOptions({ input: { id } })
	);

	// A sent/paid invoice is locked — amend it
	// first rather than editing it directly.
	useEffect(() => {
		if (invoice && invoice.status !== InvoiceStatus.CREATED) {
			navigate({
				to: "/dashboard/invoices/$id",
				params: { id: invoice.id },
				replace: true
			});
		}
	}, [invoice, navigate]);

	if (error) {
		return (
			<Layout>
				<div>Error</div>
			</Layout>
		);
	}

	if (!invoice || invoice.status !== InvoiceStatus.CREATED) {
		return (
			<Layout>
				<Loading />
			</Layout>
		);
	}

	const onSubmit = (invoiceData: InvoiceSchema) => {
		modifyInvoiceMutation
			.mutateAsync({ id: invoice.id, invoice: invoiceData })
			.then(() => {
				queryClient.invalidateQueries({ queryKey: orpc.invoice.list.key() });
				queryClient.invalidateQueries({
					queryKey: orpc.invoice.byId.key({ input: { id: invoice.id } })
				});

				toast.success("Invoice updated");
				router.history.back();
			});
	};

	return (
		<Layout>
			<DocumentTitle
				title={invoice.invoiceNo ? `${invoice.invoiceNo} - Melvin` : "Melvin"}
			/>
			<InvoiceForm existingInvoice={invoice} onSubmit={onSubmit} />
		</Layout>
	);
}
