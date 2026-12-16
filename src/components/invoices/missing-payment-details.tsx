import { trpc } from "@/lib/trpc";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";

export const MissingPaymentDetails = () => {
	const { data: user } = trpc.user.getBankDetails.useQuery();
	if (!user) return null;

	const missing = [
		!user.name && "name",
		!user.abn && "ABN",
		!user.bankName && "bank name",
		!user.bsb && "BSB",
		!user.bankNumber && "account number"
	].filter((field): field is string => !!field);
	if (missing.length === 0) return null;

	return (
		<div className="bg-muted flex flex-col items-start gap-2 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
			<div className="flex items-center gap-2">
				<AlertTriangle className="text-destructive h-4 w-4 shrink-0" />
				<p className="text-foreground text-sm font-medium">
					Your invoices are missing your{" "}
					{new Intl.ListFormat("en-AU").format(missing)}
				</p>
			</div>
			<Link
				href="/dashboard/account"
				className="text-foreground text-sm font-medium underline"
			>
				Add them in Account
			</Link>
		</div>
	);
};
