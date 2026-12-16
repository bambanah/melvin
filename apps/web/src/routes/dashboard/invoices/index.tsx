import InvoiceList from "@/components/invoices/invoice-list";
import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import { invoiceListSearch } from "@/lib/list-search";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/invoices/")({
	validateSearch: invoiceListSearch,
	component: Invoices
});

function Invoices() {
	const search = Route.useSearch();
	const navigate = Route.useNavigate();

	return (
		<Layout>
			<DocumentTitle title="Invoices - Melvin" />

			<InvoiceList
				search={search}
				onSearchChange={(next) => navigate({ search: next, replace: true })}
			/>
		</Layout>
	);
}
