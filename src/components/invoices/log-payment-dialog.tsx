import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger
} from "@/components/ui/dialog";
import { toastInvoiceError } from "@/components/invoices/use-invoice-actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { debounce } from "@/lib/generic-utils";
import { todayKey } from "@/lib/log/log-time";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { utcDate } from "@/lib/date-utils";
import { format } from "date-fns";
import { Plus, Wallet } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { toast } from "react-toastify";

const unambiguousMatch = (matches: (string | string[])[][]): string[] => {
	const [match, ...others] = matches;
	const isUnambiguous =
		match && others.length === 0 && match.every((id) => !Array.isArray(id));
	return isUnambiguous ? (match as string[]) : [];
};

const LogPaymentDialog = () => {
	const [amountPaid, setAmountPaid] = useState(0);
	const [invoicesToUpdate, setInvoicesToUpdate] = useState<string[]>([]);
	const [paidOn, setPaidOn] = useState(todayKey);

	const handleOpenChange = (open: boolean) => {
		if (!open) {
			// Use timeout to prevent layout shifts when clearing before closing animation complete
			setTimeout(() => {
				setAmountPaid(0);
				setInvoicesToUpdate([]);
				setPaidOn(todayKey());
			}, 100);
		}
	};

	const {
		data: { invoiceIds, invoiceDetails } = {},
		refetch: fetchMatchingInvoiceIds,
		isPending
	} = trpc.invoice.matchByPayment.useQuery(
		{ paymentAmount: amountPaid ?? 0 },
		{ enabled: false }
	);
	const trpcUtils = trpc.useUtils();
	const markPaidMutation = trpc.invoice.markPaid.useMutation();

	const updateAmountPaid = debounce(
		(value: number) => setAmountPaid(value),
		750
	);

	const updateMatchingInvoices = () => {
		markPaidMutation
			.mutateAsync({
				ids: invoicesToUpdate,
				paidAt: new Date(paidOn)
			})
			.then(() => {
				trpcUtils.invoice.list.invalidate();
				trpcUtils.invoice.matchByPayment.invalidate();
				toast.success("Invoices updated");
			}, toastInvoiceError("Failed to update invoices"));
	};

	useEffect(() => {
		// Check for invoices matching the total
		if (amountPaid > 0)
			fetchMatchingInvoiceIds().then(({ data }) =>
				setInvoicesToUpdate(unambiguousMatch(data?.invoiceIds ?? []))
			);
	}, [amountPaid, fetchMatchingInvoiceIds]);

	function InvoiceCard({ invoiceId }: { invoiceId: string }) {
		const invoice = invoiceDetails?.find((i) => i.id === invoiceId);

		if (!invoice) {
			return null;
		}

		const checked = invoicesToUpdate.includes(invoiceId);

		return (
			<label
				className={cn([
					"hover:border-primary/50 flex cursor-pointer items-center gap-4 rounded-md border px-4 py-2",
					checked ? "border-primary/20 bg-primary/10" : "bg-background"
				])}
				htmlFor={invoiceId}
			>
				<Checkbox
					id={invoiceId}
					checked={checked}
					onCheckedChange={(checked) => {
						if (checked) {
							setInvoicesToUpdate([...invoicesToUpdate, invoiceId]);
						} else {
							setInvoicesToUpdate(
								invoicesToUpdate.filter((id) => id !== invoiceId)
							);
						}
					}}
				/>
				<div>
					<p className="font-semibold">{invoice.invoiceNo}</p>
					<p className="text-neutral-600">{invoice.client.name}</p>
				</div>
				<div className="ml-auto text-right">
					<p className="font-semibold">
						{invoice.total.toLocaleString(undefined, {
							style: "currency",
							currency: "AUD"
						})}
					</p>
					<p className="text-neutral-600">
						{format(utcDate(invoice.date), "dd/MM/yy")}
					</p>
				</div>
			</label>
		);
	}

	function CombinationDisplay({ ids }: { ids: (string | string[])[] }) {
		return (
			<div className="flex flex-col gap-4 rounded-md">
				{ids.map((candidate, idx) => (
					<Fragment key={idx}>
						{Array.isArray(candidate) ? (
							<div className="flex flex-col gap-2" key={idx}>
								{candidate.map((invoiceId) => (
									<InvoiceCard invoiceId={invoiceId} key={invoiceId} />
								))}
							</div>
						) : (
							<InvoiceCard invoiceId={candidate} />
						)}

						{idx < ids.length - 1 && (
							<Plus className="mx-auto h-8 w-8" key={`${idx}-icon`} />
						)}
					</Fragment>
				))}
			</div>
		);
	}

	return (
		<Dialog onOpenChange={handleOpenChange}>
			<DialogTrigger asChild>
				<Button variant="outline">
					<Wallet className="h-4 w-4" />
					<span className="hidden sm:inline">Log Payment</span>
				</Button>
			</DialogTrigger>
			<DialogContent className="sm:max-w-106.25">
				<DialogHeader>
					<DialogTitle>How much were you paid?</DialogTitle>
				</DialogHeader>

				<Input
					id="name"
					type="number"
					step={0.01}
					placeholder="Payment Amount"
					onChange={(e) =>
						updateAmountPaid(Number.parseFloat(e.target.value) || 0)
					}
				/>

				<div className="flex items-center gap-3">
					<Label htmlFor="paid-on" className="shrink-0">
						Paid on
					</Label>
					<Input
						id="paid-on"
						type="date"
						value={paidOn}
						onChange={(event) => setPaidOn(event.target.value)}
					/>
				</div>

				{amountPaid > 0 &&
					!isPending &&
					(invoiceIds?.length ? (
						<div className="flex flex-col gap-2 divide-y">
							{invoiceIds.length > 1 && <p>Found multiple candidates.</p>}
							{invoiceIds.map((candidates, idx) => (
								<CombinationDisplay ids={candidates} key={idx} />
							))}
						</div>
					) : (
						<p>No matching invoices found.</p>
					))}

				<DialogFooter>
					<DialogClose asChild>
						<Button
							type="submit"
							onClick={() => updateMatchingInvoices()}
							disabled={invoicesToUpdate.length === 0 || !paidOn}
						>
							Mark as Paid
						</Button>
					</DialogClose>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};

export default LogPaymentDialog;
