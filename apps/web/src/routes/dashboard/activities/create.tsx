import ActivityForm from "@/components/activities/activity-form";
import { DocumentTitle } from "@/components/shared/document-title";
import Layout from "@/components/shared/layout";
import Heading from "@/components/ui/heading";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/dashboard/activities/create")({
	validateSearch: z.object({
		redirectUrl: z
			.string()
			.regex(/^\/(?!\/)/)
			.optional()
			.catch(undefined)
	}),
	component: CreateActivity
});

function CreateActivity() {
	return (
		<Layout>
			<DocumentTitle title="Log Activity | Melvin" />
			<div className="mx-auto flex w-full max-w-md flex-col items-center gap-12">
				<Heading>Log Activity</Heading>

				<ActivityForm />
			</div>
		</Layout>
	);
}
