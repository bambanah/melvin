import Layout from "@/components/shared/layout";
import SupportItemPage from "@/components/support-items/support-item-page";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/support-items/$id/")({
	component: SupportItem
});

function SupportItem() {
	const { id } = Route.useParams();

	return (
		<Layout>
			<SupportItemPage supportItemId={id} />
		</Layout>
	);
}
