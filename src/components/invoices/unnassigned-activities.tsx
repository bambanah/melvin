import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import Heading from "@/components/ui/heading";
import { useRateContext } from "@/components/shared/use-rate-context";
import { getTotalCostOfActivities } from "@/lib/activity-utils";
import { cn, formatCurrency } from "@/lib/utils";
import { InvoiceFormValues } from "@/schema/invoice-schema";
import { ActivityListOutput } from "@/server/api/routers/activity-router";
import { isAfterToday, utcDate } from "@/lib/date-utils";
import { format } from "date-fns";
import { Calendar, Car, Clock } from "lucide-react";
import { UseFormGetValues, UseFormSetValue } from "react-hook-form";

interface Props {
	activities: ActivityListOutput["activities"];
	getValues: UseFormGetValues<InvoiceFormValues>;
	setValue: UseFormSetValue<InvoiceFormValues>;
}

const UnassignedActivities = ({ activities, getValues, setValue }: Props) => {
	const rateContext = useRateContext();
	const selected = activities.filter((a) =>
		getValues("activityIds")?.includes(a.id)
	);
	const selectedCount = selected.length;
	const allSelected = selectedCount === activities.length;
	const selectedTotal = getTotalCostOfActivities(selected, rateContext, {
		forDisplay: true
	});

	return (
		<div className="flex flex-col gap-2">
			<Heading size="xsmall">Activities</Heading>
			<p className="text-foreground/80">
				Tick the activities this invoice should bill.
			</p>
			<div className="flex items-center justify-between gap-2 text-sm">
				<p>
					<span>
						{selectedCount} of {activities.length} selected
					</span>
					{" · "}
					<span className="font-semibold">{formatCurrency(selectedTotal)}</span>
				</p>
				<Button
					type="button"
					variant="outline"
					size="sm"
					onClick={() => {
						const listedIds = activities.map((a) => a.id);
						const otherIds = (getValues("activityIds") ?? []).filter(
							(id) => !listedIds.includes(id)
						);
						setValue(
							"activityIds",
							allSelected ? otherIds : [...otherIds, ...listedIds],
							{ shouldTouch: true, shouldValidate: true }
						);
					}}
				>
					{allSelected ? "Clear" : "Select all"}
				</Button>
			</div>

			<div className="mt-4 flex flex-col gap-2">
				{activities.length > 0 ? (
					activities.map((activity) => (
						<label
							key={activity.id}
							className={cn([
								"flex cursor-pointer items-center gap-2 rounded-md border px-2 py-3 shadow-md transition-shadow hover:border-orange-500 md:p-4",
								getValues("activityIds")?.some((c) => c === activity.id)
									? "border-primary/20 bg-primary/10"
									: "bg-background"
							])}
							htmlFor={activity.id}
						>
							<Checkbox
								id={activity.id}
								checked={getValues("activityIds")?.some(
									(c) => c === activity.id
								)}
								onCheckedChange={(checked) => {
									if (checked) {
										const activityIds = getValues("activityIds") ?? [];
										setValue("activityIds", [...activityIds, activity.id], {
											shouldTouch: true,
											shouldValidate: true
										});
									} else {
										setValue(
											"activityIds",
											getValues("activityIds")?.filter(
												(v) => v !== activity.id
											) ?? [],
											{ shouldTouch: true, shouldValidate: true }
										);
									}
								}}
							/>
							<div className="flex w-full flex-col gap-2 pl-1 md:pl-4">
								<div className="flex items-center gap-2">
									<p className="font-semibold">
										{activity.supportItem.description}
									</p>
									{isAfterToday(activity.date) && (
										<Badge variant="secondary">Upcoming</Badge>
									)}
								</div>
								<div className="flex justify-start gap-6 text-sm md:text-sm">
									<div className="flex items-center gap-2">
										<Calendar className="h-4 w-4" />
										{format(utcDate(activity.date), "EEEE dd/MM")}
									</div>
									{activity.startTime && activity.endTime ? (
										<div className="flex items-center gap-2">
											<Clock className="h-4 w-4" />
											{format(utcDate(activity.startTime), "h:mmaaa")}-
											{format(utcDate(activity.endTime), "h:mmaaa")}
										</div>
									) : (
										<div className="flex items-center gap-2">
											<Car className="h-4 w-4" /> {activity.itemDistance} km
										</div>
									)}
								</div>
							</div>
						</label>
					))
				) : (
					<p>Nothing</p>
				)}
			</div>
		</div>
	);
};

export default UnassignedActivities;
