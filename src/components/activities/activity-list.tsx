import InfiniteList from "@/components/shared/infinite-list";
import ListFilterRow from "@/components/shared/list-filter-row";
import ListPage from "@/components/shared/list-page";
import { useRateContext } from "@/components/shared/use-rate-context";
import { Badge, InvoiceStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from "@/components/ui/select";
import { getTotalCostOfActivities } from "@/lib/activity-utils";
import {
	formatActivityDuration,
	isHoliday as isDateHoliday,
	utcDate
} from "@/lib/date-utils";
import { groupBy } from "@/lib/generic-utils";
import { trpc } from "@/lib/trpc";
import { ActivityListOutput } from "@/server/api/routers/activity-router";
import { format } from "date-fns";
import { Car, CircleDollarSign, Clock, FileText, User, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import {
	AssignedFilter,
	assignedFilterMap,
	assignedFilters
} from "./activity-list.constants";

interface Props {
	invoiceId?: string;
	displayCreateButton?: boolean;
	groupByAssignedStatus?: boolean;
}

const groupActivitiesByDate = (
	activities?: ActivityListOutput["activities"]
) =>
	activities
		? groupBy(activities, (activity) => new Date(activity.date).toUTCString())
		: {};

const filterQuery = (client: string, assigned?: AssignedFilter) => ({
	...(client && { client }),
	...(assigned && assigned !== "ALL" && { assigned: assigned.toLowerCase() })
});

// A new Activity starts on the filtered Client and returns to the same filters
const createHref = (client: string, assigned?: AssignedFilter) => {
	const listQuery = new URLSearchParams(
		filterQuery(client, assigned)
	).toString();
	const redirectUrl = listQuery
		? `/dashboard/activities?${listQuery}`
		: "/dashboard/activities";
	return `/dashboard/activities/create?${new URLSearchParams({
		...(client && { client }),
		redirectUrl
	})}`;
};

function ActivityList({
	invoiceId,
	displayCreateButton = true,
	groupByAssignedStatus = true
}: Props) {
	const rateContext = useRateContext();
	const router = useRouter();
	const clientId =
		typeof router.query.client === "string" ? router.query.client : "";
	const assigned = assignedFilters.find(
		(filter) => filter.toLowerCase() === router.query.assigned
	);
	const assignedFilter = assigned ? assignedFilterMap[assigned] : undefined;
	const updateUrl = (patch: { client?: string; assigned?: AssignedFilter }) =>
		router.replace(
			{
				pathname: router.pathname,
				query: filterQuery(patch.client ?? clientId, patch.assigned ?? assigned)
			},
			undefined,
			{ shallow: true }
		);
	const setClientId = (client: string) => updateUrl({ client });

	const { data: clientsData } = trpc.clients.list.useQuery({
		includeInactive: true
	});
	const queryResult = trpc.activity.list.useInfiniteQuery(
		{
			assigned: groupByAssignedStatus ? assignedFilter : undefined,
			invoiceId,
			clientId: clientId || undefined
		},
		{
			getNextPageParam: (lastPage) => lastPage.nextCursor
		}
	);

	return (
		<ListPage>
			<ListPage.Header
				title="Activities"
				createNewHref={
					displayCreateButton ? createHref(clientId, assigned) : undefined
				}
			/>

			<div className="flex items-center gap-2">
				<Select value={clientId} onValueChange={setClientId}>
					<SelectTrigger className="w-full sm:w-48" aria-label="Client filter">
						<SelectValue placeholder="All Clients" />
					</SelectTrigger>
					<SelectContent>
						{clientsData?.clients.map((client) => (
							<SelectItem key={client.id} value={client.id}>
								{client.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				{clientId && (
					<Button variant="ghost" size="sm" onClick={() => setClientId("")}>
						<X className="size-4" />
						Clear
					</Button>
				)}
			</div>

			{groupByAssignedStatus && (
				<ListFilterRow
					items={assignedFilters.map((filter) => ({
						onClick: () => updateUrl({ assigned: filter }),
						active: assignedFilter === assignedFilterMap[filter],
						children: filter
					}))}
				/>
			)}

			<InfiniteList queryResult={queryResult} dataKey="activities">
				{(activities) =>
					Object.entries(groupActivitiesByDate(activities)).map(
						([date, groupedActivities]) => (
							<div key={date} className="mb-4 overflow-hidden">
								<div className="flex w-full items-center gap-2 px-4 py-2 text-left">
									{format(new Date(date), "EEEE d MMM.")}
									{isDateHoliday(date) && (
										<Badge variant="success">Holiday</Badge>
									)}
								</div>

								<div className="flex flex-col divide-y">
									{groupedActivities.map((activity) => (
										<div
											key={activity.id}
											className="flex w-full flex-col justify-between border-dashed p-4 md:flex-row"
										>
											<div className="flex flex-col gap-2 overflow-hidden">
												<Link href={`/dashboard/activities/${activity.id}`}>
													<p className="truncate text-lg font-semibold">
														{activity.supportItem.description}
													</p>
												</Link>
												{activity.itemDistance ? (
													<div className="text-foreground/80 flex items-center gap-2 whitespace-nowrap">
														<Car className="h-4 w-4" />
														{activity.itemDistance}km
													</div>
												) : (
													<div className="text-foreground/80 flex items-center gap-2 whitespace-nowrap">
														<Clock className="h-4 w-4" />
														{format(
															utcDate(activity.startTime ?? new Date(0)),
															"HH:mm"
														)}{" "}
														-{" "}
														{format(
															utcDate(activity.endTime ?? new Date(0)),
															"HH:mm"
														)}
														<span className="hidden md:inline">
															(
															{activity.startTime &&
																activity.endTime &&
																formatActivityDuration(
																	activity.startTime,
																	activity.endTime
																)}
															)
														</span>
													</div>
												)}
											</div>
											<div className="flex flex-col items-start justify-between gap-2 md:items-end">
												{activity.client && (
													<Link
														href={`/dashboard/clients/${activity.client.id}`}
													>
														<div className="flex items-center gap-2 md:flex-row-reverse md:font-semibold">
															<User className="h-4 w-4" />
															<span>{activity.client.name}</span>
														</div>
													</Link>
												)}
												<div className="text-foreground/80 flex items-center gap-2 md:flex-row-reverse">
													<CircleDollarSign className="h-4 w-4" />
													<span>
														{getTotalCostOfActivities([activity], rateContext, {
															forDisplay: true
														}).toLocaleString(undefined, {
															style: "currency",
															currency: "AUD"
														})}
													</span>
												</div>
												{activity.invoice && (
													<Link
														href={`/dashboard/invoices/${activity.invoice.id}`}
													>
														<div className="text-foreground/80 flex items-center gap-2 md:flex-row-reverse">
															<FileText className="h-4 w-4" />
															<span>{activity.invoice.displayInvoiceNo}</span>
															<InvoiceStatusBadge
																invoiceStatus={activity.invoice.status}
															/>
														</div>
													</Link>
												)}
											</div>
										</div>
									))}
								</div>
							</div>
						)
					)
				}
			</InfiniteList>
		</ListPage>
	);
}

export default ActivityList;
