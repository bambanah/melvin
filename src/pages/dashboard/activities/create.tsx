import ActivityForm from "@/components/activities/activity-form";
import Layout from "@/components/shared/layout";
import Heading from "@/components/ui/heading";
import Loading from "@/components/ui/loading";
import { trpc } from "@/lib/trpc";
import Head from "next/head";
import { useRouter } from "next/router";

const CreateActivity = () => {
	const router = useRouter();
	const fromId =
		typeof router.query.from === "string" ? router.query.from : undefined;

	// A duplicate copies everything but the date, which starts on today
	const { data: source, isLoading } = trpc.activity.byId.useQuery(
		{ id: fromId ?? "" },
		{ enabled: !!fromId }
	);

	return (
		<Layout>
			<Head>
				<title>Log Activity | Melvin</title>
			</Head>
			<div className="mx-auto flex w-full max-w-md flex-col items-center gap-12">
				<Heading>Log Activity</Heading>

				{!router.isReady || (fromId && isLoading) ? (
					<Loading />
				) : (
					<ActivityForm template={source && { ...source, date: undefined }} />
				)}
			</div>
		</Layout>
	);
};

export default CreateActivity;
