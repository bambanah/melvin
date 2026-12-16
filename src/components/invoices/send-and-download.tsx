import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Loader2, Send } from "lucide-react";
import { useState } from "react";
import { useSendAndDownloadInvoices } from "./use-invoice-actions";

export function SendAndDownloadItem({ invoiceId }: { invoiceId: string }) {
	const sendAndDownload = useSendAndDownloadInvoices();

	return (
		<DropdownMenuItem
			className="cursor-pointer"
			onClick={() => sendAndDownload([invoiceId])}
		>
			<Send className="mr-2 h-4 w-4" />
			<span>Send & download</span>
		</DropdownMenuItem>
	);
}

export function SendDraftsButton({ invoiceIds }: { invoiceIds: string[] }) {
	const sendAndDownload = useSendAndDownloadInvoices();
	const [isSending, setIsSending] = useState(false);

	if (invoiceIds.length === 0) return null;

	const send = async () => {
		setIsSending(true);
		await sendAndDownload(invoiceIds);
		setIsSending(false);
	};

	return (
		<Button variant="outline" disabled={isSending} onClick={send}>
			{isSending ? (
				<Loader2 className="h-4 w-4 animate-spin" />
			) : (
				<Send className="h-4 w-4" />
			)}
			Send {invoiceIds.length} {invoiceIds.length === 1 ? "draft" : "drafts"}
		</Button>
	);
}
