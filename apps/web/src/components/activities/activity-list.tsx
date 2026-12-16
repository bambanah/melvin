import InfiniteList from "@/components/shared/infinite-list";
import ListFilterRow from "@/components/shared/list-filter-row";
import ListPage from "@/components/shared/list-page";
import { useRateContext } from "@/components/shared/use-rate-context";
import { Badge } from "@/components/ui/badge";
import { getTotalCostOfActivities } from "@melvin/domain/activity-utils";
import {
	formatActivityDuration,
	isHoliday as isDateHoliday,
	utcDate
} from "@melvin/domain/date-utils";
import { groupBy } from "@/lib/generic-utils";
import { orpc } from "@/lib/orpc";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ActivityListOutput } from "@melvin/contract/outputs";
import { format } from "date-fns";
import { Car, CircleDollarSign, Clock, User } from "lucide-react";
import type { ActivityListSearch } from "@/lib/list-search";
import { Link, linkOptions } from "@tanstack/react-router";
import {
	assignedFilterSearch,
	assignedFilters
} from "./activity-list.constants";

interface Props {
	assigned?: ActivityListSearch["assigned"];
	onAssignedChange: (assigned: ActivityListSearch["assigned"]) => void;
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

function ActivityList({
	assigned,
	onAssignedChange,
	invoiceId,
	displayCreateButton = true,
	groupByAssignedStatus = true
}: Props) {
	const rateContext = useRateContext();

	const queryResult = useInfiniteQuery(
		orpc.activity.list.infiniteOptions({
			input: (cursor: string | undefined) => ({
				assigned:
					groupByAssignedStatus && assigned
						? assigned === "assigned"
						: undefined,
				invoiceId,
				cursor
			}),
			initialPageParam: undefined,
			getNextPageParam: (lastPage) => lastPage.nextCursor
		})
	);

	return (
		<ListPage>
			<ListPage.Header
				title="Activities"
				createNew={
					displayCreateButton
						? linkOptions({
								to: "/dashboard/activities/create",
								search: { redirectUrl: "/dashboard/activities" }
							})
						: undefined
				}
			/>

			{groupByAssignedStatus && (
				<ListFilterRow
					items={assignedFilters.map((filter) => ({
						onClick: () => onAssignedChange(assignedFilterSearch[filter]),
						active: assigned === assignedFilterSearch[filter],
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
												<Link
													to="/dashboard/activities/$id"
													params={{ id: activity.id }}
												>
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
														to="/dashboard/clients/$id"
														params={{ id: activity.client.id }}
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
