import ClientSelect from "@/components/forms/client-select";
import SupportItemSelect from "@/components/forms/support-item-select";
import TransportItemsEditor from "@/components/forms/transport-items-editor";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
	Form,
	FormControl,
	FormDescription,
	FormField,
	FormItem,
	FormLabel,
	FormMessage
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger
} from "@/components/ui/popover";
import {
	LockedInvoiceBanner,
	isLockedInvoice
} from "@/components/shared/locked-invoice";
import { isAfterToday, stripTimezone, toHHmm, utcDate } from "@/lib/date-utils";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ActivitySchema, activitySchema } from "@/schema/activity-schema";
import {
	ABT_DISTANCE_FIELD,
	type ExistingActivityValues,
	activityFormDefaults,
	mergeTransportItems,
	otherTransportItems,
	standaloneTravelDefaults,
	toActivityPayload
} from "@/components/activities/activity-form-model";
import { WeekendRateWarning, weekendRateWarning } from "./weekend-rate-warning";
import { ActivityByIdOutput } from "@/server/api/routers/activity-router";
import { SupportItemListOutput } from "@/server/api/routers/support-item-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import {
	AlertTriangle,
	CalendarIcon,
	ChevronDown,
	Link2,
	Unlink
} from "lucide-react";
import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "react-toastify";

import { useSearchParams } from "next/navigation";

interface Props {
	existingActivity?: Partial<ActivityByIdOutput> & {
		tripId?: string | null;
		trip?: { id: string } | null;
	};
	template?: ExistingActivityValues;
}

const ActivityForm = ({ existingActivity, template }: Props) => {
	const router = useRouter();

	const [advancedOptionsOpen, setAdvancedOptionsOpen] = useState(false);

	const [supportItems, setSupportItems] = useState<SupportItemListOutput[]>();
	const searchParams = useSearchParams();

	const trpcUtils = trpc.useUtils();
	const createActivityMutation = trpc.activity.add.useMutation();
	const modifyActivityMutation = trpc.activity.modify.useMutation();
	const removeFromTripMutation = trpc.trip.removeActivity.useMutation();
	const { data: { defaultSupportItemId } = {} } = trpc.user.fetch.useQuery();
	const { data: regularTimes } = trpc.regularTime.list.useQuery();

	const handleRemoveFromTrip = async () => {
		if (!existingActivity?.tripId || !existingActivity?.id) return;

		try {
			const result = await removeFromTripMutation.mutateAsync({
				tripId: existingActivity.tripId,
				activityId: existingActivity.id
			});

			trpcUtils.activity.byId.invalidate({ id: existingActivity.id });
			trpcUtils.activity.list.invalidate();
			trpcUtils.activity.byDateRange.invalidate();

			if (result.dissolved) {
				toast.success("Activity removed and trip dissolved");
			} else {
				toast.success("Activity removed from back-to-back trip");
			}

			router.reload();
		} catch {
			toast.error("Failed to remove from trip");
		}
	};

	const form = useForm<ActivitySchema>({
		resolver: zodResolver(activitySchema),
		mode: "onBlur",
		defaultValues: activityFormDefaults(existingActivity ?? template)
	});

	const clientId = form.watch("clientId");
	const supportItemId = form.watch("supportItemId");

	// A per-km Support Item is billed by distance and an hourly one by its time
	// span, so the rate type decides which fields the form shows and saves.
	const selectedSupportItem = supportItems?.find((i) => i.id === supportItemId);
	const selectedRateType = selectedSupportItem?.rateType;

	const date = form.watch("date");
	const weekendWarning =
		date &&
		weekendRateWarning(selectedSupportItem, utcDate(date), "this Activity");

	const { data: client, isFetching: isFetchingClient } =
		trpc.clients.byId.useQuery({ id: clientId }, { enabled: !!clientId });

	// The Provider's default Support Item is a starting point for a new Activity
	// only — never an override of the one an Activity is already billed under.
	useEffect(() => {
		if (defaultSupportItemId && !form.getValues("supportItemId")) {
			form.setValue("supportItemId", defaultSupportItemId);
		}
	}, [defaultSupportItemId, form]);

	// Provider Travel auto-fills from the Client's stored distance as the return
	// trip, once per Client change. Refilling on every render or refetch would
	// overwrite both an existing Activity's saved travel and any manual override
	// typed here.
	const autoFilledClientId = useRef(existingActivity?.client?.id ?? null);
	const regularTimeWithoutTravelClientId = useRef<string | null>(null);

	useEffect(() => {
		if (!clientId) {
			if (autoFilledClientId.current !== null) {
				autoFilledClientId.current = null;
				form.setValue("transitDistance", "");
				form.setValue("transitDuration", "");
			}
			return;
		}

		if (isFetchingClient || client?.id !== clientId) return;
		if (autoFilledClientId.current === clientId) return;

		autoFilledClientId.current = clientId;
		const travel = standaloneTravelDefaults(
			regularTimeWithoutTravelClientId.current === clientId ? null : client
		);
		form.setValue("transitDistance", travel.transitDistance);
		form.setValue("transitDuration", travel.transitDuration);
	}, [client, clientId, form, isFetchingClient]);

	const prefillRegularTime = useCallback(
		(id: string) => {
			const regularTime = regularTimes?.find((rt) => rt.clientId === id);
			regularTimeWithoutTravelClientId.current = null;
			if (
				!regularTime ||
				form.getValues("startTime") ||
				form.getValues("endTime")
			)
				return;
			form.setValue("startTime", toHHmm(regularTime.startTime));
			form.setValue("endTime", toHHmm(regularTime.endTime));
			form.setValue("supportItemId", regularTime.supportItemId);
			if (!regularTime.claimsTravel)
				regularTimeWithoutTravelClientId.current = id;
		},
		[form, regularTimes]
	);

	const clientParam = existingActivity ? null : searchParams?.get("client");
	const appliedClientParam = useRef(false);
	useEffect(() => {
		if (!clientParam || !regularTimes || appliedClientParam.current) return;
		appliedClientParam.current = true;
		if (form.getValues("clientId")) return;
		form.setValue("clientId", clientParam);
		prefillRegularTime(clientParam);
	}, [clientParam, form, prefillRegularTime, regularTimes]);

	const onSubmit = async (data: ActivitySchema) => {
		const activityData = toActivityPayload(
			data,
			supportItems?.find((i) => i.id === data.supportItemId)?.rateType
		);

		try {
			if (existingActivity?.id) {
				await modifyActivityMutation.mutateAsync({
					id: existingActivity.id,
					activity: activityData
				});
				trpcUtils.activity.list.invalidate();
				trpcUtils.activity.byId.invalidate({ id: existingActivity.id });

				toast.success("Activity updated");
				router.back();
			} else {
				await createActivityMutation.mutateAsync({ activity: activityData });
				trpcUtils.activity.list.invalidate();
				trpcUtils.activity.pending.invalidate();

				toast.success("Activity created");

				const redirectUrl = searchParams?.get("redirectUrl");
				if (redirectUrl) router.push(redirectUrl);
			}
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "An error occurred. Please refresh and try again."
			);
		}
	};

	const isInTrip = existingActivity?.tripId != null;
	const isInvoiced = existingActivity && "invoice" in existingActivity;

	if (isLockedInvoice(existingActivity?.invoice)) {
		return (
			<LockedInvoiceBanner
				invoice={existingActivity.invoice}
				subject="Activity"
			/>
		);
	}

	return (
		<Form {...form}>
			{isInTrip && (
				<div className="mb-4 flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950">
					<Link2 className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
					<div className="flex-1">
						<p className="text-sm font-medium text-blue-900 dark:text-blue-100">
							Part of a back-to-back trip
						</p>
						<p className="text-xs text-blue-700 dark:text-blue-300">
							Transit values are calculated based on trip position.
						</p>
					</div>
					{isInvoiced && (
						<AlertTriangle className="h-5 w-5 shrink-0 text-amber-500" />
					)}
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={handleRemoveFromTrip}
						disabled={removeFromTripMutation.isPending}
						className="shrink-0"
					>
						<Unlink className="mr-1 h-3 w-3" />
						{removeFromTripMutation.isPending ? "Removing..." : "Remove"}
					</Button>
				</div>
			)}
			<form
				onSubmit={form.handleSubmit(onSubmit)}
				className="flex w-full flex-col items-center gap-5"
			>
				<div className="flex w-full gap-4">
					<FormField
						name="clientId"
						control={form.control}
						render={({ field }) => (
							<FormItem className="shrink grow basis-1/2">
								<FormLabel required>Client</FormLabel>
								<ClientSelect
									onValueChange={(id) => {
										field.onChange(id);
										prefillRegularTime(id);
									}}
									value={field.value}
								/>
								<FormMessage />
							</FormItem>
						)}
					/>
					<FormField
						control={form.control}
						name="date"
						render={({ field }) => (
							<FormItem className="flex shrink grow basis-1/2 flex-col gap-1 pt-1">
								<FormLabel required>Date</FormLabel>
								<Popover>
									<PopoverTrigger asChild>
										<FormControl>
											<Button
												variant={"outline"}
												className={cn(
													"pl-3 text-left font-normal",
													!field.value && "text-muted-foreground"
												)}
											>
												{field.value ? (
													format(field.value, "PP")
												) : (
													<span>Pick a date</span>
												)}
												<CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
											</Button>
										</FormControl>
									</PopoverTrigger>
									<PopoverContent className="w-auto p-0" align="start">
										<Calendar
											mode="single"
											selected={field.value}
											onSelect={(_, day) => {
												field.onChange(stripTimezone(day));
											}}
											disabled={(date) =>
												isAfterToday(date) ||
												date < stripTimezone(new Date("1900-01-01"))
											}
										/>
									</PopoverContent>
								</Popover>
								<FormMessage />
							</FormItem>
						)}
					/>
				</div>

				{weekendWarning && (
					<WeekendRateWarning warning={weekendWarning} className="w-full" />
				)}

				{selectedRateType === "KM" ? (
					<div className="flex w-full gap-4">
						<FormField
							name="itemDistance"
							control={form.control}
							render={({ field }) => (
								<FormItem className="">
									<FormLabel required>Distance</FormLabel>
									<FormControl>
										<Input
											type="number"
											step={1}
											min={0}
											{...field}
											value={field.value ?? ""}
											onChange={(e) =>
												field.onChange(
													e.target.value === ""
														? undefined
														: parseInt(e.target.value, 10)
												)
											}
										/>
									</FormControl>
									<FormDescription>
										Distance travelled with client (in km)
									</FormDescription>
									<FormMessage />
								</FormItem>
							)}
						/>
					</div>
				) : (
					<div className="flex w-full gap-4">
						<FormField
							name="startTime"
							control={form.control}
							render={({ field }) => (
								<FormItem className="shrink grow basis-1/2">
									<FormLabel required>Start Time</FormLabel>
									<FormControl>
										<Input type="time" {...field} />
									</FormControl>
									<FormMessage />
								</FormItem>
							)}
						/>
						<FormField
							name="endTime"
							control={form.control}
							render={({ field }) => (
								<FormItem className="shrink grow basis-1/2">
									<FormLabel required>End Time</FormLabel>
									<FormControl>
										<Input type="time" {...field} />
									</FormControl>
									<FormMessage />
								</FormItem>
							)}
						/>
					</div>
				)}

				<button
					className="text-muted-foreground flex items-center gap-2 text-sm"
					onClick={() => setAdvancedOptionsOpen(!advancedOptionsOpen)}
					type="button"
				>
					<ChevronDown
						className={cn(
							"size-4 transition-transform",
							advancedOptionsOpen && "rotate-180"
						)}
					/>
					<span>Advanced Options</span>
				</button>

				<div
					className={cn(
						"flex w-full min-w-0 flex-col items-center gap-4",
						!advancedOptionsOpen && "hidden"
					)}
				>
					<FormField
						name="supportItemId"
						control={form.control}
						render={({ field }) => (
							<FormItem className="w-full">
								<FormLabel required>Support Item</FormLabel>
								<SupportItemSelect
									setSupportItems={setSupportItems}
									value={field.value}
									onValueChange={field.onChange}
								/>
								<FormMessage />
							</FormItem>
						)}
					/>
					<div className="flex w-full gap-4">
						<FormField
							name="transitDistance"
							control={form.control}
							render={({ field }) => (
								<FormItem className="grow">
									<FormLabel>Transit Distance</FormLabel>
									<FormControl>
										<Input
											rules={{
												valueAsNumber: true
											}}
											type="number"
											step={0.1}
											{...field}
										/>
									</FormControl>
									<FormDescription>
										Return trip to client (in km)
									</FormDescription>
									<FormMessage />
								</FormItem>
							)}
						/>
						<FormField
							name="transitDuration"
							control={form.control}
							render={({ field }) => (
								<FormItem className="grow">
									<FormLabel>Transit Duration</FormLabel>
									<FormControl>
										<Input
											rules={{
												valueAsNumber: true
											}}
											type="number"
											step={0.1}
											{...field}
										/>
									</FormControl>
									<FormDescription>
										Return drive time (in minutes)
									</FormDescription>
									<FormMessage />
								</FormItem>
							)}
						/>
					</div>

					<FormField
						name={ABT_DISTANCE_FIELD}
						control={form.control}
						render={({ field }) => (
							<FormItem className="w-full grow">
								<FormLabel>Activity Based Transport</FormLabel>
								<FormControl>
									<Input
										type="number"
										step={0.1}
										min={0}
										{...field}
										value={field.value ? field.value : ""}
										placeholder="0"
										onChange={(e) =>
											field.onChange(parseFloat(e.target.value) || 0)
										}
									/>
								</FormControl>
								<FormDescription>
									Distance driven during activity (in km)
								</FormDescription>
								<FormMessage />
							</FormItem>
						)}
					/>

					<div className="flex w-full flex-col gap-2">
						<Label>Parking, Tolls &amp; Other</Label>
						<Controller
							control={form.control}
							name="transportItems"
							render={({ field }) => (
								<TransportItemsEditor
									value={otherTransportItems(field.value)}
									onChange={(items) =>
										field.onChange(mergeTransportItems(field.value, items))
									}
								/>
							)}
						/>
					</div>
				</div>

				<div className="mt-4 flex justify-center gap-4">
					<Button type="submit" disabled={form.formState.isSubmitting}>
						{existingActivity ? "Update" : "Create"}
					</Button>
					<Button
						type="button"
						onClick={() => router.back()}
						variant="secondary"
					>
						Cancel
					</Button>
				</div>
			</form>
		</Form>
	);
};

export default ActivityForm;
