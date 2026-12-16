import CreateInvoiceForm from "@/components/invoices/invoice-form";
import { deliveredPendingByClient } from "@/components/invoices/pending-by-client";
import Layout from "@/components/shared/layout";
import { InvoiceSchema } from "@/schema/invoice-schema";
import { ActivityPendingOutput } from "@/server/api/routers/activity-router";
import { trpc } from "@/lib/trpc";
import Head from "next/head";
import { useRouter } from "next/router";
import { useState } from "react";
import { toast } from "react-toastify";

const pendingClientIds = (pending: ActivityPendingOutput) =>
	deliveredPendingByClient(pending).map(({ client }) => client.id);

const CreateInvoice = () => {
	const router = useRouter();
	const [nextClientId, setNextClientId] = useState<string>();
	const queryClientId =
		typeof router.query.client === "string" ? router.query.client : undefined;

	const trpcUtils = trpc.useUtils();
	const createInvoiceMutation = trpc.invoice.create.useMutation();
	const { data: pending } = trpc.activity.pending.useQuery();

	async function createInvoiceUnlessRefused(invoiceData: InvoiceSchema) {
		try {
			await createInvoiceMutation.mutateAsync({ invoice: invoiceData });
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Failed to create invoice"
			);
			return false;
		}
		trpcUtils.invoice.list.invalidate();
		await trpcUtils.activity.invalidate();
		toast.success("Invoice created");
		return true;
	}

	async function onSubmit(invoiceData: InvoiceSchema) {
		if (await createInvoiceUnlessRefused(invoiceData)) router.back();
	}

	async function onSubmitAndNext(invoiceData: InvoiceSchema) {
		if (!(await createInvoiceUnlessRefused(invoiceData))) return;
		const [next] = pendingClientIds(
			await trpcUtils.activity.pending.fetch()
		).filter((id) => id !== invoiceData.clientId);

		if (next) setNextClientId(next);
		else router.back();
	}

	return (
		<Layout>
			<Head>
				<title>Create Invoice | Melvin</title>
			</Head>
			{pending && router.isReady && (
				<CreateInvoiceForm
					key={nextClientId}
					defaultClientId={
						nextClientId ?? queryClientId ?? pendingClientIds(pending)[0]
					}
					onSubmit={onSubmit}
					onSubmitAndNext={
						pendingClientIds(pending).length > 1 ? onSubmitAndNext : undefined
					}
				/>
			)}
		</Layout>
	);
};

export default CreateInvoice;
