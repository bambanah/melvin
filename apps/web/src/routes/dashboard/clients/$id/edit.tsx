import ClientForm from "@/components/clients/client-form";
import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import Loading from "@/components/ui/loading";
import NotFound from "@/components/ui/not-found";
import { isNotFound, orpc } from "@/lib/orpc";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/clients/$id/edit")({
	component: EditClient
});

function EditClient() {
	const { id } = Route.useParams();

	const { data: client, error } = useQuery(
		orpc.client.byId.queryOptions({ input: { id } })
	);

	if (error) {
		return (
			<Layout>
				{isNotFound(error) ? (
					<NotFound />
				) : (
					<div>
						<span>An error occurred</span>
						<span>{error.message}</span>
					</div>
				)}
			</Layout>
		);
	}

	if (!client) {
		return (
			<Layout>
				<Loading />
			</Layout>
		);
	}

	return (
		<Layout>
			<DocumentTitle title={`Modifying ${client.name} - Melvin`} />
			<ClientForm existingClient={client} />
		</Layout>
	);
}
