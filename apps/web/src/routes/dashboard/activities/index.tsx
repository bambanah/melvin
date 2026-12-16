import ActivityList from "@/components/activities/activity-list";
import Layout from "@/components/shared/layout";
import { activityListSearch } from "@/lib/list-search";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/activities/")({
	validateSearch: activityListSearch,
	component: Activities
});

function Activities() {
	const search = Route.useSearch();
	const navigate = Route.useNavigate();

	return (
		<Layout>
			<ActivityList
				assigned={search.assigned}
				onAssignedChange={(assigned) =>
					navigate({ search: { assigned }, replace: true })
				}
			/>
		</Layout>
	);
}
