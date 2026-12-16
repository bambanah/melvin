import ActivityPage from "@/components/activities/activity-page";
import Layout from "@/components/shared/layout";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/activities/$id/")({
	component: Activity
});

function Activity() {
	const { id } = Route.useParams();

	return (
		<Layout>
			<ActivityPage activityId={id} />
		</Layout>
	);
}
