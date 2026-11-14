import ClientSelect from "@/components/forms/client-select";
import { GroupParticipantsEditor } from "@/components/forms/group-participants-editor";
import SupportItemSelect from "@/components/forms/support-item-select";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
	FormControl,
	FormField,
	FormItem,
	FormMessage
} from "@/components/ui/form";
import Heading from "@/components/ui/heading";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger
} from "@/components/ui/popover";
import { stripTimezone } from "@/lib/date-utils";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { InvoiceFormValues } from "@/schema/invoice-schema";
import { format } from "date-fns";
import {
	ArrowRight,
	CalendarIcon,
	Car,
	ChevronDown,
	ChevronUp,
	Clock,
	Plus,
	X
} from "lucide-react";
import { useCallback, useMemo } from "react";
import {
	Control,
	UseFormGetValues,
	UseFormSetValue,
	UseFormWatch,
	useFieldArray
} from "react-hook-form";

interface Props {
	control: Control<InvoiceFormValues>;
	getValues: UseFormGetValues<InvoiceFormValues>;
	setValue: UseFormSetValue<InvoiceFormValues>;
	watch: UseFormWatch<InvoiceFormValues>;
}

const InvoiceActivityCreationForm = ({
	control,
	getValues,
	setValue,
	watch
}: Props) => {
	const { data: { supportItems: groupSupportItems } = {} } =
		trpc.supportItem.list.useQuery({ isGroup: true });

	const groupSupportItemIds = useMemo(
		() => groupSupportItems?.map((item) => item.id),
		[groupSupportItems]
	);
	const { data: { supportItems } = {} } = trpc.supportItem.list.useQuery({});

	const isPerKmSupportItem = (supportItemId?: string) =>
		supportItems?.find((item) => item.id === supportItemId)?.rateType === "KM";

	type DraftActivity =
		InvoiceFormValues["activitiesToCreate"][number]["activities"][number];

	// Drops the times or distance left over from a different rate type, which
	// the row no longer shows but would otherwise still be saved.
	const fitToSupportItem = (
		activity: DraftActivity,
		supportItemId?: string
	): DraftActivity =>
		isPerKmSupportItem(supportItemId)
			? { ...activity, startTime: undefined, endTime: undefined }
			: { ...activity, itemDistance: undefined };

	const {
		fields,
		append: appendActivityGroup,
		remove,
		update
	} = useFieldArray({
		control,
		name: "activitiesToCreate"
	});

	const handleMove = (
		direction: "UP" | "DOWN",
		previousFieldIndex: number,
		activityFieldIndex: number
	) => {
		const newIndex =
			direction === "UP" ? previousFieldIndex - 1 : previousFieldIndex + 1;

		if (newIndex < 0 || newIndex > fields.length - 1) {
			return;
		}

		const previousActivities =
			getValues().activitiesToCreate[previousFieldIndex].activities;
		const activityToMove = fitToSupportItem(
			previousActivities[activityFieldIndex],
			getValues().activitiesToCreate[newIndex].supportItemId
		);

		setValue(`activitiesToCreate.${previousFieldIndex}.activities`, [
			...previousActivities.slice(0, activityFieldIndex),
			...previousActivities.slice(activityFieldIndex + 1)
		]);

		update(newIndex, {
			...getValues().activitiesToCreate[newIndex],
			activities: [
				...getValues().activitiesToCreate[newIndex].activities,
				activityToMove
			]
		});
	};

	const appendActivity = (idx: number) => {
		update(idx, {
			...getValues().activitiesToCreate[idx],
			activities: [
				...getValues().activitiesToCreate[idx].activities,
				{ date: stripTimezone(new Date()) }
			]
		});
	};

	const handleDelete = (fieldIndex: number, activityFieldIndex: number) => {
		const field = getValues().activitiesToCreate[fieldIndex];

		update(fieldIndex, {
			...field,
			activities: [
				...field.activities.slice(0, activityFieldIndex),
				...field.activities.slice(activityFieldIndex + 1)
			]
		});
	};

	const isGroupSupportItem = useCallback(
		(supportItemId?: string) =>
			supportItemId && groupSupportItemIds?.includes(supportItemId),
		[groupSupportItemIds]
	);

	const clearParticipantsUnlessGroup = (
		index: number,
		supportItemId: string
	) => {
		if (!isGroupSupportItem(supportItemId)) {
			setValue(`activitiesToCreate.${index}.groupClientIds`, []);
		}
	};

	const setGroupClientIds = (activityIndex: number, groupClientIds: string[]) =>
		setValue(
			`activitiesToCreate.${activityIndex}.groupClientIds`,
			groupClientIds
		);

	return (
		<div className="flex flex-col gap-4">
			<Heading size="xsmall">Create Activities</Heading>

			{fields.length > 0 && (
				<div className="mb-4 flex flex-col gap-6">
					{fields.map((field, index) => (
						<div key={field.id} className="flex flex-col">
							<div className="flex items-start gap-2">
								<FormField
									name={`activitiesToCreate.${index}.supportItemId`}
									control={control}
									render={({ field }) => (
										<FormItem className="shrink grow basis-1/2">
											<SupportItemSelect
												onValueChange={(value) => {
													field.onChange(value);
													clearParticipantsUnlessGroup(index, value);
													setValue(
														`activitiesToCreate.${index}.activities`,
														getValues().activitiesToCreate[
															index
														].activities.map((activity) =>
															fitToSupportItem(activity, value)
														)
													);
												}}
												value={field.value}
											/>
											<FormMessage />
										</FormItem>
									)}
								/>
								<Button
									variant="ghost"
									size="icon"
									onClick={() => remove(index)}
									aria-label="Remove Support Item"
									type="button"
								>
									<X className="h-6 w-6" />
								</Button>
							</div>

							{isGroupSupportItem(
								watch("activitiesToCreate")[index].supportItemId
							) && (
								<div className="mb-2">
									<GroupParticipantsEditor
										value={
											watch(`activitiesToCreate.${index}.groupClientIds`) ?? []
										}
										onChange={(ids) => setGroupClientIds(index, ids)}
										excludeClientId={watch("clientId")}
										error={
											(
												watch(`activitiesToCreate.${index}.groupClientIds`) ??
												[]
											).length === 0
												? "At least one other participant is required"
												: undefined
										}
										renderClientSelect={({
											value,
											onChange,
											excludeClientId,
											excludeClientIds
										}) => (
											<ClientSelect
												value={value}
												onValueChange={onChange}
												excludeClientId={excludeClientId}
												excludeClientIds={excludeClientIds}
											/>
										)}
									/>
								</div>
							)}

							<ul className="tree">
								{fields[index].activities.map((_, activityFieldIndex) => (
									<li
										className="flex w-full items-center justify-start gap-4"
										key={activityFieldIndex}
									>
										{fields.length > 1 && (
											<div className="flex flex-col justify-center gap-0">
												<Button
													className={index === 0 ? "hidden" : ""}
													variant="ghost"
													size="icon"
													onClick={() =>
														handleMove("UP", index, activityFieldIndex)
													}
													aria-label="Move to previous Support Item"
													type="button"
												>
													<ChevronUp className="h-6 w-6" />
												</Button>
												<Button
													className={
														index === fields.length - 1 ? "hidden" : ""
													}
													variant="ghost"
													size="icon"
													onClick={() =>
														handleMove("DOWN", index, activityFieldIndex)
													}
													aria-label="Move to next Support Item"
													type="button"
												>
													<ChevronDown className="h-6 w-6" />
												</Button>
											</div>
										)}
										<span className="flex items-center gap-2">
											<CalendarIcon className="h-4 w-4" />
											<FormField
												control={control}
												name={`activitiesToCreate.${index}.activities.${activityFieldIndex}.date`}
												render={({ field }) => (
													<FormItem className="flex shrink grow basis-1/2 flex-col gap-1 pt-1">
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
																	</Button>
																</FormControl>
															</PopoverTrigger>
															<PopoverContent
																className="w-auto p-0"
																align="start"
															>
																<Calendar
																	mode="single"
																	selected={field.value}
																	onSelect={(_, day) => {
																		field.onChange(stripTimezone(day));
																	}}
																	disabled={(date) =>
																		date > stripTimezone(new Date()) ||
																		date < stripTimezone(new Date("1900-01-01"))
																	}
																/>
															</PopoverContent>
														</Popover>
														<FormMessage />
													</FormItem>
												)}
											/>
										</span>
										{isPerKmSupportItem(
											watch("activitiesToCreate")[index].supportItemId
										) ? (
											<span className="flex items-center gap-2">
												<Car className="h-6 w-6" />
												<FormField
													name={`activitiesToCreate.${index}.activities.${activityFieldIndex}.itemDistance`}
													control={control}
													render={({ field }) => (
														<FormItem className="shrink grow basis-1/2">
															<FormControl>
																<Input
																	type="number"
																	step={1}
																	min={0}
																	aria-label="Distance (km)"
																	placeholder="km"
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
															<FormMessage />
														</FormItem>
													)}
												/>
											</span>
										) : (
											<span className="flex items-center gap-2">
												<Clock className="h-6 w-6" />
												<FormField
													name={`activitiesToCreate.${index}.activities.${activityFieldIndex}.startTime`}
													control={control}
													render={({ field }) => (
														<FormItem className="shrink grow basis-1/2">
															<FormControl>
																<Input type="time" {...field} />
															</FormControl>
															<FormMessage />
														</FormItem>
													)}
												/>

												<ArrowRight className="h-6 w-6" />
												<FormField
													name={`activitiesToCreate.${index}.activities.${activityFieldIndex}.endTime`}
													control={control}
													render={({ field }) => (
														<FormItem className="shrink grow basis-1/2">
															<FormControl>
																<Input type="time" {...field} />
															</FormControl>
															<FormMessage />
														</FormItem>
													)}
												/>
											</span>
										)}
										<Button
											className="ml-auto"
											variant="ghost"
											size="icon"
											onClick={() => handleDelete(index, activityFieldIndex)}
											aria-label="Remove Activity"
											type="button"
										>
											<X className="h-6 w-6" />
										</Button>
									</li>
								))}
								<li>
									<Button
										onClick={() => appendActivity(index)}
										aria-label="Add Activity"
										className="mt-2 px-6"
										variant="secondary"
										type="button"
									>
										<Plus className="h-4 w-4" />
									</Button>
								</li>
							</ul>
						</div>
					))}
				</div>
			)}

			<Button
				onClick={() =>
					appendActivityGroup({
						supportItemId: "",
						groupClientIds: [],
						activities: [{ date: stripTimezone(new Date()) }]
					})
				}
				className="mr-auto"
				variant="outline"
				type="button"
			>
				+ Add Support Item
			</Button>
		</div>
	);
};

export default InvoiceActivityCreationForm;
