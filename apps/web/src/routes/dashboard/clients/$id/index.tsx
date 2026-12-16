import ClientPage from "@/components/clients/client-page";
import Layout from "@/components/shared/layout";
import { invoiceListSearch } from "@/lib/list-search";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/clients/$id/")({
	validateSearch: invoiceListSearch,
	component: ClientView
});

function ClientView() {
	const { id } = Route.useParams();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();

	return (
		<Layout>
			<ClientPage
				clientId={id}
				invoiceSearch={search}
				onInvoiceSearchChange={(next) =>
					navigate({ search: next, replace: true })
				}
			/>
		</Layout>
	);
}
