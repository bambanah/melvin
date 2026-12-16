import ActivityForm from "@/components/activities/activity-form";
import Layout from "@/components/shared/layout";
import Heading from "@/components/ui/heading";
import Loading from "@/components/ui/loading";
import { trpc } from "@/lib/trpc";
import Head from "next/head";
import { useRouter } from "next/router";

const CreateActivity = () => {
	const router = useRouter();
	const duplicateOfId =
		typeof router.query.from === "string" ? router.query.from : undefined;

	const { data: duplicateOf, isLoading } = trpc.activity.byId.useQuery(
		{ id: duplicateOfId ?? "" },
		{ enabled: !!duplicateOfId }
	);
	const templateDatedToday = duplicateOf && { ...duplicateOf, date: undefined };

	return (
		<Layout>
			<Head>
				<title>Log Activity | Melvin</title>
			</Head>
			<div className="mx-auto flex w-full max-w-md flex-col items-center gap-12">
				<Heading>Log Activity</Heading>

				{!router.isReady || (duplicateOfId && isLoading) ? (
					<Loading />
				) : (
					<ActivityForm template={templateDatedToday} />
				)}
			</div>
		</Layout>
	);
};

export default CreateActivity;
