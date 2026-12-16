import ActivityForm from "@/components/activities/activity-form";
import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import Heading from "@/components/ui/heading";
import Loading from "@/components/ui/loading";
import NotFound from "@/components/ui/not-found";
import { isNotFound, orpc } from "@/lib/orpc";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/activities/$id/edit")({
	component: EditActivity
});

function EditActivityContent() {
	const { id } = Route.useParams();

	const { data: activity, error } = useQuery(
		orpc.activity.byId.queryOptions({ input: { id } })
	);

	if (error) {
		return isNotFound(error) ? (
			<NotFound />
		) : (
			<div>
				<span>An error occurred</span>
				<span>{error.message}</span>
			</div>
		);
	}

	return activity ? (
		<>
			<DocumentTitle title="Modifying Activity - Melvin" />

			<div className="mx-auto flex w-full max-w-md flex-col items-center gap-12">
				<Heading>Update Activity</Heading>
				<ActivityForm existingActivity={activity} />
			</div>
		</>
	) : (
		<Loading />
	);
}

function EditActivity() {
	return (
		<Layout>
			<EditActivityContent />
		</Layout>
	);
}
