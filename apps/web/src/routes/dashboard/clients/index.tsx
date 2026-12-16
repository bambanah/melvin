import ClientList from "@/components/clients/client-list";
import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import { clientListSearch } from "@/lib/list-search";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/clients/")({
	validateSearch: clientListSearch,
	component: Clients
});

function Clients() {
	const { inactive } = Route.useSearch();
	const navigate = Route.useNavigate();

	return (
		<Layout>
			<DocumentTitle title="Clients - Melvin" />
			<ClientList
				includeInactive={inactive ?? false}
				onIncludeInactiveChange={(include) =>
					navigate({
						search: { inactive: include || undefined },
						replace: true
					})
				}
			/>
		</Layout>
	);
}
