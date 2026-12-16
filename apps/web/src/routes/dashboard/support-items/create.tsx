import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import SupportItemForm from "@/components/support-items/support-item-form";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/support-items/create")({
	component: CreateSupportItem
});

function CreateSupportItem() {
	return (
		<Layout>
			<DocumentTitle title="Create Support Item | Melvin" />
			<SupportItemForm />
		</Layout>
	);
}
