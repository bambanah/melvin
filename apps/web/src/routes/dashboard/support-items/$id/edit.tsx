import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import SupportItemForm from "@/components/support-items/support-item-form";
import Loading from "@/components/ui/loading";
import { orpc } from "@/lib/orpc";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/support-items/$id/edit")({
	component: EditSupportItem
});

function EditSupportItem() {
	const { id } = Route.useParams();

	const { data: supportItem, error } = useQuery(
		orpc.supportItem.byId.queryOptions({ input: { id } })
	);

	if (error) {
		return <div>Error</div>;
	}

	if (!supportItem) {
		return (
			<Layout>
				<Loading />
			</Layout>
		);
	}

	return (
		<Layout>
			<DocumentTitle title={`${supportItem.description} - Melvin`} />
			<SupportItemForm existingSupportItem={supportItem} />
		</Layout>
	);
}
