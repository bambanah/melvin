import { Button } from "@/components/ui/button";
import { InvoiceStatus } from "@/generated/browser";
import { FileText, Lock } from "lucide-react";
import Link from "next/link";

export const isLockedInvoice = <I extends { status: InvoiceStatus }>(
	invoice: I | null | undefined
): invoice is I => !!invoice && invoice.status !== InvoiceStatus.CREATED;

interface Props {
	invoice: { id: string; status: InvoiceStatus; displayInvoiceNo: string };
	subject: "Activity" | "trip";
}

export function LockedInvoiceBanner({ invoice, subject }: Props) {
	const placement =
		subject === "trip" ? "This trip has an Activity on" : "This Activity is on";

	return (
		<div className="bg-muted flex w-full flex-col items-start gap-3 rounded-lg border p-4">
			<div className="flex items-center gap-2">
				<Lock className="text-muted-foreground h-4 w-4 shrink-0" />
				<p className="text-sm font-medium">
					{placement} {invoice.displayInvoiceNo}, which is{" "}
					{invoice.status.toLowerCase()}
				</p>
			</div>
			<p className="text-muted-foreground text-sm">
				Amend the invoice to make changes to this {subject}.
			</p>
			<Button asChild variant="outline" size="sm">
				<Link href={`/dashboard/invoices/${invoice.id}`}>
					<FileText />
					Open {invoice.displayInvoiceNo}
				</Link>
			</Button>
		</div>
	);
}
