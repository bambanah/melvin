import { Button } from "@/components/ui/button";
import { isAfterToday, stripTimezone } from "@/lib/date-utils";
import { trpc } from "@/lib/trpc";
import { ActivityPendingOutput } from "@/server/api/routers/activity-router";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "react-toastify";

type Props = {
	pending: ActivityPendingOutput;
	onDone?: () => void;
};

// `pending` is keyed by Client name, which two Clients can share. Work dated
// after today isn't delivered yet, so it isn't billed.
const pendingByClient = (pending: ActivityPendingOutput) => {
	const byClient = Map.groupBy(
		Object.values(pending)
			.flat()
			.filter((activity) => !isAfterToday(activity.date)),
		(activity) => activity.client?.id
	);
	byClient.delete(undefined);
	return byClient;
};

/**
 * Creates one draft Invoice per Client with Pending Activities up to today, each
 * with its Client's next invoice number, Bill To and those Activities, skipping
 * Clients with no next number. Shows only when there are 2 or more such
 * Clients.
 */
export function CreateAllInvoicesButton({ pending, onDone }: Props) {
	const trpcUtils = trpc.useUtils();
	const createMutation = trpc.invoice.create.useMutation();
	const [isCreating, setIsCreating] = useState(false);

	const byClient = pendingByClient(pending);
	const clientCount = byClient.size;

	const createAll = async () => {
		setIsCreating(true);
		let created = 0;
		try {
			const drafts = await Promise.all(
				[...byClient.values()].map(async (activities) => {
					const client = activities[0].client!;
					const [{ nextInvoiceNo }, billTo] = await Promise.all([
						trpcUtils.clients.getNextInvoiceNo.fetch({ id: client.id }),
						trpcUtils.clients.getBillTo.fetch({ id: client.id })
					]);
					return { client, activities, invoiceNo: nextInvoiceNo, billTo };
				})
			);

			// A Client with no earlier invoice and no prefix has no next number.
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

export function CreateAllInvoices(props: Props) {
	const clientCount = pendingByClient(props.pending).size;
	if (clientCount < 2) return null;

	return (
		<div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-4 px-3 pt-3">
			<p className="text-muted-foreground text-sm">
				{clientCount} Clients have Pending Activities.
			</p>
			<CreateAllInvoicesButton {...props} />
		</div>
	);
}
