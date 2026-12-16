import { useMutation, useQueryClient } from "@tanstack/react-query";
import CreateInvoiceForm from "@/components/invoices/invoice-form";
import Layout from "@/components/shared/layout";
import { InvoiceSchema } from "@melvin/contract/invoice-schema";
import { orpc } from "@/lib/orpc";
import Head from "next/head";
import { useRouter } from "next/router";
import { toast } from "react-toastify";

const CreateInvoice = () => {
	const router = useRouter();

	const queryClient = useQueryClient();
	const createInvoiceMutation = useMutation(
		orpc.invoice.create.mutationOptions()
	);

	function onSubmit(invoiceData: InvoiceSchema) {
		createInvoiceMutation.mutateAsync({ invoice: invoiceData }).then(() => {
			queryClient.invalidateQueries({ queryKey: orpc.invoice.list.key() });

			toast.success("Invoice created");
			router.back();
		});
	}

	return (
		<Layout>
			<Head>
				<title>Create Invoice | Melvin</title>
			</Head>
			<CreateInvoiceForm onSubmit={onSubmit} />
		</Layout>
	);
};

export default CreateInvoice;
