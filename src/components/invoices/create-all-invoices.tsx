import { Button } from "@/components/ui/button";
import { stripTimezone } from "@/lib/date-utils";
import { trpc } from "@/lib/trpc";
import { ActivityPendingOutput } from "@/server/api/routers/activity-router";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "react-toastify";
import { deliveredPendingByClient } from "./pending-by-client";

type Props = {
	pending: ActivityPendingOutput;
	onDone?: () => void;
};

export function CreateAllInvoicesButton({ pending, onDone }: Props) {
	const trpcUtils = trpc.useUtils();
	const createMutation = trpc.invoice.create.useMutation();
	const [isCreating, setIsCreating] = useState(false);

	const byClient = deliveredPendingByClient(pending);
	const clientCount = byClient.length;

	const createAll = async () => {
		setIsCreating(true);
		let created = 0;
		try {
			const drafts = await Promise.all(
				byClient.map(async ({ client, activities }) => {
					const [{ nextInvoiceNo }, billTo] = await Promise.all([
						trpcUtils.clients.getNextInvoiceNo.fetch({ id: client.id }),
						trpcUtils.clients.getBillTo.fetch({ id: client.id })
					]);
					return { client, activities, invoiceNo: nextInvoiceNo, billTo };
				})
			);

			const unnumbered = drafts.filter((d) => !d.invoiceNo);
			if (unnumbered.length > 0) {
				toast.error(
					`Skipped ${unnumbered.map((d) => d.client.name).join(", ")}: no invoice number. Create their first invoice on its own.`
				);
			}

			for (const draft of drafts.filter((d) => d.invoiceNo)) {
				await createMutation.mutateAsync({
					invoice: {
						clientId: draft.client.id,
						invoiceNo: draft.invoiceNo,
						billTo: draft.billTo ?? "",
						date: stripTimezone(new Date()),
						activityIds: draft.activities.map((a) => a.id),
						activitiesToCreate: []
					}
				});
				created++;
			}
			if (created === 0) return;
			toast.success(
				`${created} ${created === 1 ? "invoice" : "invoices"} created`
			);
			onDone?.();
		} catch (error) {
			toast.error(
				`${created} invoices created, then failed: ${error instanceof Error ? error.message : error}`
			);
		} finally {
			trpcUtils.invoice.list.invalidate();
			await trpcUtils.activity.invalidate();
			setIsCreating(false);
		}
	};

	if (clientCount < 2) return null;

	return (
		<Button variant="outline" disabled={isCreating} onClick={createAll}>
			{isCreating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
			Create all {clientCount} invoices
		</Button>
	);
}
