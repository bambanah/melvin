import ClientForm from "@/components/clients/client-form";
import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/clients/create")({
	component: CreateClient
});

function CreateClient() {
	return (
		<Layout>
			<DocumentTitle title="Create Client | Melvin" />
			<ClientForm />
		</Layout>
	);
}
