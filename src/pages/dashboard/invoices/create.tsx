import { CreateAllInvoices } from "@/components/invoices/create-all-invoices";
import CreateInvoiceForm from "@/components/invoices/invoice-form";
import Layout from "@/components/shared/layout";
import { InvoiceSchema } from "@/schema/invoice-schema";
import { ActivityPendingOutput } from "@/server/api/routers/activity-router";
import { isAfterToday } from "@/lib/date-utils";
import { trpc } from "@/lib/trpc";
import Head from "next/head";
import { useRouter } from "next/router";
import { useState } from "react";
import { toast } from "react-toastify";

/** Clients with Pending Activities up to today, alphabetical by name. */
const pendingClientIds = (pending: ActivityPendingOutput) =>
	Object.entries(pending)
		.filter(([, activities]) => activities.some((a) => !isAfterToday(a.date)))
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([, [activity]]) => activity.client?.id);

const CreateInvoice = () => {
	const router = useRouter();
	const [nextClientId, setNextClientId] = useState<string>();
	const queryClientId =
		typeof router.query.client === "string" ? router.query.client : undefined;

	const trpcUtils = trpc.useUtils();
	const createInvoiceMutation = trpc.invoice.create.useMutation();
	const { data: pending } = trpc.activity.pending.useQuery();

	/** Resolves false when the server refuses the invoice. */
	async function createInvoice(invoiceData: InvoiceSchema) {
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
		if (await createInvoice(invoiceData)) router.back();
	}

	async function onSubmitAndNext(invoiceData: InvoiceSchema) {
		if (!(await createInvoice(invoiceData))) return;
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
			{pending && (
				<CreateAllInvoices
					pending={pending}
					onDone={() => router.push("/dashboard/invoices")}
				/>
			)}
			{/* Mounts once Pending and ?client= are known, so it opens on the right Client. */}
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
