import Layout from "@/components/shared/layout";
import SupportItemList from "@/components/support-items/support-item-list";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/support-items/")({
	component: SupportItems
});

function SupportItems() {
	return (
		<Layout>
			<SupportItemList />
		</Layout>
	);
}
