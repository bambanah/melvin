import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Loading from "@/components/ui/loading";
import InvoiceForm from "@/components/invoices/invoice-form";
import Layout from "@/components/shared/layout";
import { InvoiceSchema } from "@melvin/contract/invoice-schema";
import { InvoiceStatus } from "@melvin/contract/models";
import { orpc } from "@/lib/orpc";
import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect } from "react";
import { toast } from "react-toastify";

const EditInvoice = () => {
	const router = useRouter();
	const invoiceId = Array.isArray(router.query.id)
		? router.query.id[0]
		: router.query.id;

	const queryClient = useQueryClient();
	const modifyInvoiceMutation = useMutation(
		orpc.invoice.modify.mutationOptions()
	);

	const { data: invoice, error } = useQuery(
		orpc.invoice.byId.queryOptions({
			input: {
				id: invoiceId ?? ""
			}
		})
	);

	// A sent/paid invoice is locked — amend it
	// first rather than editing it directly.
	useEffect(() => {
		if (invoice && invoice.status !== InvoiceStatus.CREATED) {
			router.replace(`/dashboard/invoices/${invoice.id}`);
		}
	}, [invoice, router]);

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
				router.back();
			});
	};

	return (
		<Layout>
			<Head>
				<title>
					{invoice.invoiceNo ? `${invoice.invoiceNo} - Melvin` : "Melvin"}
				</title>
			</Head>
			<InvoiceForm existingInvoice={invoice} onSubmit={onSubmit} />
		</Layout>
	);
};

export default EditInvoice;
