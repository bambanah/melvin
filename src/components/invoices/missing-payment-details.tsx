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
		<div className="flex flex-col items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800 dark:bg-amber-950">
			<div className="flex items-center gap-2">
				<AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
				<p className="text-sm font-medium text-amber-900 dark:text-amber-100">
					Your invoices are missing your{" "}
					{new Intl.ListFormat("en-AU").format(missing)}
				</p>
			</div>
			<Link
				href="/dashboard/account"
				className="text-sm font-medium text-amber-900 underline dark:text-amber-100"
			>
				Add them in Account
			</Link>
		</div>
	);
};
