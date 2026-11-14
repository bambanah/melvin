import { ClientQuickSelect } from "@/components/forms/client-quick-select";
import SupportItemSelect from "@/components/forms/support-item-select";
import { GroupParticipantsEditor } from "@/components/forms/group-participants-editor";
import { SummingDistanceInput } from "@/components/forms/summing-distance-input";
import { TimeRangeInput } from "@/components/forms/time-range-input";
import { TransportItemsEditor } from "@/components/forms/transport-items-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import DatePicker from "@/components/ui/date-picker";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle
} from "@/components/ui/dialog";
import { Form, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { stripTimezone, toHHmm } from "@/lib/date-utils";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { addDays, format, getDay, subDays } from "date-fns";
import {
	AlertTriangle,
	ChevronDown,
	ChevronUp,
	Copy,
	CopyCheck,
	Link2,
	Loader2,
	Plus,
	Trash2,
	Users
} from "lucide-react";
import { useState } from "react";
import { RegularTimeTab } from "./regular-time-tab";
import {
	Controller,
	useFieldArray,
	useForm,
	useWatch,
	type UseFormReturn
} from "react-hook-form";
import { toast } from "react-toastify";
import {
	buildBulkAddPayload,
	createEmptyRow,
	isEmptyRow,
	multiActivityFormSchema,
	rowsFromActivities,
	type MultiActivityFormModel
} from "./multi-activity-form-model";

type Tab = "activities" | "regular";

const TAB_KEY = "melvin:add-activities-tab";

function getStoredTab(): Tab {
	if (typeof window === "undefined") return "activities";
	return localStorage.getItem(TAB_KEY) === "regular" ? "regular" : "activities";
}

interface Props {
	date: Date | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSuccess?: () => void;
}

export function MultiActivityForm({
	date: initialDate,
	open,
	onOpenChange,
	onSuccess
}: Props) {
	const trpcUtils = trpc.useUtils();
	const { data: { defaultSupportItemId, defaultGroupSupportItemId } = {} } =
		trpc.user.fetch.useQuery();
	const bulkAddMutation = trpc.activity.bulkAdd.useMutation();
	// The dialog renders nothing until opened, so the stored tab can't cause a
	// hydration mismatch.
	const [tab, setTab] = useState<Tab>(getStoredTab);
	const selectTab = (key: Tab) => {
		setTab(key);
		localStorage.setItem(TAB_KEY, key);
	};

	const form = useForm<MultiActivityFormModel>({
		resolver: zodResolver(multiActivityFormSchema),
		mode: "onSubmit",
		reValidateMode: "onChange",
		defaultValues: {
			date: initialDate ?? new Date(),
			activities: [createEmptyRow()]
		}
	});

	const { fields, append, remove } = useFieldArray({
		control: form.control,
		name: "activities"
	});

	// Last week's Activities, less what's already entered, offered as a
	// starting point while no row is filled in: the same weekday as rows, or
	// the whole week up to the chosen day saved in one go.
	const [date, activityRows] = useWatch({
		control: form.control,
		name: ["date", "activities"]
	});
	const weekStart = subDays(date, 6);
	const { data: lastWeekActivities = [] } = trpc.activity.byDateRange.useQuery(
		{
			startDate: stripTimezone(subDays(weekStart, 7)),
			endDate: stripTimezone(weekStart)
		},
		{ enabled: open }
	);
	const { data: weekActivities = [] } = trpc.activity.byDateRange.useQuery(
		{
			startDate: stripTimezone(weekStart),
			endDate: stripTimezone(addDays(date, 1))
		},
		{ enabled: open }
	);
	const onDay = <T extends { date: Date }>(activities: T[], day: Date) =>
		activities.filter(
			(activity) => activity.date.getTime() === stripTimezone(day).getTime()
		);
	const weekDays = Array.from({ length: 7 }, (_, i) => {
		const day = addDays(weekStart, i);
		return {
			day,
			rows: rowsFromActivities(
				onDay(lastWeekActivities, subDays(day, 7)),
				onDay(weekActivities, day)
			)
		};
	});
	const lastWeek = subDays(date, 7);
	const lastWeekRows = weekDays[6].rows;
	const weekRowCount = weekDays.reduce((sum, { rows }) => sum + rows.length, 0);
	const noRowsFilled = activityRows.every(isEmptyRow);
	const canCopyLastWeek = lastWeekRows.length > 0 && noRowsFilled;
	const canSaveLastWeek = weekRowCount > lastWeekRows.length && noRowsFilled;
	const { data: { supportItems } = {} } = trpc.supportItem.list.useQuery({});
	const weekendWarnings = [
		...new Set(
			weekDays.flatMap(({ day, rows }) =>
				rows.flatMap((row) => {
					const supportItem = supportItems?.find(
						(i) => i.id === row.supportItemId
					);
					const weekendDay = missingWeekendCode(supportItem, day);
					return supportItem && weekendDay
						? `${supportItem.description} has no ${weekendDay} code, so ${format(day, "EEE d MMM")} bills a weekday rate.`
						: [];
				})
			)
		)
	];
	const [savingWeek, setSavingWeek] = useState(false);

	// One bulkAdd per day, so trips are only linked within a day
	const saveLastWeek = async () => {
		setSavingWeek(true);
		let saved = 0;
		let savingDay = date;
		try {
			for (const { day, rows } of weekDays) {
				if (rows.length === 0) continue;
				savingDay = day;
				const result = await bulkAddMutation.mutateAsync(
					buildBulkAddPayload(rows, day, {
						defaultSupportItemId: defaultSupportItemId ?? undefined,
						defaultGroupSupportItemId: defaultGroupSupportItemId ?? undefined
					})
				);
				saved += result.activities.length;
			}
			toast.success(
				`${saved} ${saved === 1 ? "activity" : "activities"} saved`
			);
			onSuccess?.();
			onOpenChange(false);
		} catch (error) {
			const reason =
				error instanceof Error
					? ` - ${format(savingDay, "EEE d MMM")}: ${error.message}`
					: "";
			toast.error(
				`Failed to save last week's activities (${saved} already saved)${reason}`
			);
		} finally {
			await trpcUtils.activity.invalidate();
			setSavingWeek(false);
		}
	};

	// A row added with 'Add activity' opens its Client picker, ready to type
	const [pickerRowIndex, setPickerRowIndex] = useState<number | null>(null);

	const addRow = () => {
		const rows = form.getValues("activities");
		const lastRow = rows[rows.length - 1];
		const newRow = createEmptyRow();

		// Pre-fill start time with previous end time for continuity
		if (lastRow?.timeRange.endTime) {
			newRow.timeRange.startTime = lastRow.timeRange.endTime;
		}

		setPickerRowIndex(rows.length);
		append(newRow);
	};

	// nextDay keeps the dialog open on the following day, ready for the next
	// Copy, instead of closing.
	const save = async (data: MultiActivityFormModel, nextDay: boolean) => {
		const payload = buildBulkAddPayload(data.activities, data.date, {
			defaultSupportItemId: defaultSupportItemId ?? undefined,
			defaultGroupSupportItemId: defaultGroupSupportItemId ?? undefined
		});

		if (payload.activities.length === 0) {
			toast.error("Add at least one activity");
			return;
		}

		try {
			const result = await bulkAddMutation.mutateAsync(payload);

			await trpcUtils.activity.invalidate();

			const tripMessage = result.tripId ? " · Linked as trip" : "";
			toast.success(
				`${result.activities.length} ${result.activities.length === 1 ? "activity" : "activities"} saved${tripMessage}`
			);

			if (!nextDay) {
				onSuccess?.();
				onOpenChange(false);
			}

			setPickerRowIndex(null);
			form.reset({
				date: nextDay ? addDays(data.date, 1) : data.date,
				activities: [createEmptyRow()]
			});
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Failed to save activities"
			);
		}
	};

	const onInvalid = () => {
		toast.error("Please fix the errors before saving");
	};

	if (!open) return null;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[100dvh] overflow-y-auto max-sm:h-full max-sm:max-w-full max-sm:rounded-none sm:max-h-[85vh] sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>Add Activities</DialogTitle>
				</DialogHeader>

				<div role="tablist" className="bg-muted flex rounded-md p-0.5">
					{(
						[
							["activities", "Activities"],
							["regular", "Regular time"]
						] as const
					).map(([key, label]) => (
						<button
							key={key}
							type="button"
							role="tab"
							aria-selected={tab === key}
							onClick={() => selectTab(key)}
							className={cn(
								"flex-1 rounded-sm px-3 py-1.5 text-sm font-medium transition-colors",
								tab === key
									? "bg-background text-foreground shadow-sm"
									: "text-muted-foreground hover:text-foreground"
							)}
						>
							{label}
						</button>
					))}
				</div>

				{tab === "regular" ? (
					<RegularTimeTab date={initialDate ?? new Date()} />
				) : (
					<Form {...form}>
						<form
							onSubmit={form.handleSubmit(
								(data) => save(data, false),
								onInvalid
							)}
						>
							<div className="flex flex-col gap-6">
								<div className="flex items-center gap-4">
									<Label className="w-12">Date</Label>
									<Controller
										control={form.control}
										name="date"
										render={({ field }) => (
											<DatePicker
												date={field.value}
												setDate={(d) => d && field.onChange(d)}
											/>
										)}
									/>
								</div>

								{canCopyLastWeek && (
									<Button
										type="button"
										variant="outline"
										onClick={() => {
											setPickerRowIndex(null);
											form.setValue("activities", lastWeekRows);
										}}
									>
										<Copy className="mr-2 h-4 w-4" />
										Copy {lastWeekRows.length} from{" "}
										{format(lastWeek, "EEE d MMM")}
									</Button>
								)}

								{canSaveLastWeek && (
									<Button
										type="button"
										variant="outline"
										disabled={savingWeek}
										onClick={saveLastWeek}
									>
										{savingWeek ? (
											<Loader2 className="mr-2 h-4 w-4 animate-spin" />
										) : (
											<CopyCheck className="mr-2 h-4 w-4" />
										)}
										Save {weekRowCount} from{" "}
										{format(subDays(weekStart, 7), "d MMM")} -{" "}
										{format(lastWeek, "d MMM")}
									</Button>
								)}
								{canSaveLastWeek &&
									weekendWarnings.map((warning) => (
										<p
											key={warning}
											className="flex items-center gap-2 text-sm text-amber-700"
										>
											<AlertTriangle className="size-4 shrink-0" />
											{warning}
										</p>
									))}

								<div className="flex flex-col gap-4">
									{fields.map((field, index) => (
										<ActivityRow
											key={field.id}
											form={form}
											index={index}
											defaultSupportItemId={defaultSupportItemId ?? undefined}
											defaultGroupSupportItemId={
												defaultGroupSupportItemId ?? undefined
											}
											onRemove={() => remove(index)}
											canRemove={fields.length > 1}
											openClientPicker={index === pickerRowIndex}
										/>
									))}
								</div>

								<Button
									type="button"
									variant="outline"
									onClick={addRow}
									className="w-full"
								>
									<Plus className="mr-2 h-4 w-4" />
									Add activity
								</Button>
							</div>

							<DialogFooter className="mt-6">
								<Button
									type="button"
									variant="outline"
									onClick={() => onOpenChange(false)}
								>
									Cancel
								</Button>
								<Button
									type="button"
									variant="outline"
									disabled={bulkAddMutation.isPending}
									onClick={form.handleSubmit(
										(data) => save(data, true),
										onInvalid
									)}
								>
									Save & next day
								</Button>
								<Button type="submit" disabled={bulkAddMutation.isPending}>
									{bulkAddMutation.isPending ? (
										<>
											<Loader2 className="mr-2 h-4 w-4 animate-spin" />
											Saving...
										</>
									) : (
										"Save all"
									)}
								</Button>
							</DialogFooter>
						</form>
					</Form>
				)}
			</DialogContent>
		</Dialog>
	);
}

// Without a weekend code, billing falls back to the weekday code.
function missingWeekendCode(
	supportItem:
		| { saturdayCode: string | null; sundayCode: string | null }
		| undefined,
	date: Date
) {
	const day = getDay(date);
	if (day === 6 && supportItem && !supportItem.saturdayCode) return "Saturday";
	if (day === 0 && supportItem && !supportItem.sundayCode) return "Sunday";
}

interface ActivityRowProps {
	form: UseFormReturn<MultiActivityFormModel>;
	index: number;
	defaultSupportItemId?: string;
	defaultGroupSupportItemId?: string;
	onRemove: () => void;
	canRemove: boolean;
	openClientPicker: boolean;
}

function ActivityRow({
	form,
	index,
	defaultSupportItemId,
	defaultGroupSupportItemId,
	onRemove,
	canRemove,
	openClientPicker
}: ActivityRowProps) {
	const [showAdvanced, setShowAdvanced] = useState(false);

	const { control, watch, getValues, setValue, clearErrors, formState } = form;
	const { data: regularTimes } = trpc.regularTime.list.useQuery();
	const { data: { supportItems } = {} } = trpc.supportItem.list.useQuery({});
	const rowErrors = formState.errors.activities?.[index];

	const isGroup = watch(`activities.${index}.isGroup`);
	const startTime = watch(`activities.${index}.timeRange.startTime`);
	const clientId = watch(`activities.${index}.clientId`);
	const supportItemId =
		watch(`activities.${index}.supportItemId`) ||
		(isGroup ? defaultGroupSupportItemId : defaultSupportItemId);

	const supportItem = supportItems?.find((i) => i.id === supportItemId);
	const weekendDay = missingWeekendCode(supportItem, watch("date"));

	// Check if this activity is contiguous with a potential previous one
	const isContiguous = startTime !== "";

	const handleGroupToggle = () => {
		setValue(`activities.${index}.isGroup`, !isGroup);
		// Enabling group starts the participant list fresh, and drops any solo
		// Support Item taken from a Regular Time
		if (!isGroup) {
			setValue(`activities.${index}.groupClientIds`, []);
			setValue(`activities.${index}.supportItemId`, "");
		}
		clearErrors(`activities.${index}.groupClientIds`);
	};

	// A solo row with no end time yet starts from the Client's Regular Time,
	// replacing the start time an added row takes from the row above
	const prefillRegularTime = (id: string) => {
		const regularTime = regularTimes?.find((rt) => rt.clientId === id);
		const { endTime } = getValues(`activities.${index}.timeRange`);
		if (!regularTime || isGroup || endTime) return;
		setValue(`activities.${index}.timeRange`, {
			startTime: toHHmm(regularTime.startTime),
			endTime: toHHmm(regularTime.endTime)
		});
		setValue(`activities.${index}.supportItemId`, regularTime.supportItemId);
		clearErrors(`activities.${index}.timeRange`);
	};

	return (
		<div className="bg-muted/30 relative rounded-lg border p-4">
			<div className="mb-3 flex items-center justify-between">
				<div className="flex items-center gap-2">
					<span className="text-muted-foreground text-sm font-medium">
						Activity {index + 1}
					</span>
					<button
						type="button"
						onClick={handleGroupToggle}
						className={cn(
							"flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors",
							isGroup
								? "bg-primary text-primary-foreground"
								: "bg-muted text-muted-foreground hover:bg-muted/80"
						)}
					>
						<Users className="h-3 w-3" />
						Group
					</button>
				</div>
				<div className="flex items-center gap-2">
					{isContiguous && index > 0 && !isGroup && (
						<Badge variant="outline" className="text-xs">
							<Link2 className="mr-1 h-3 w-3" />
							Back-to-back
						</Badge>
					)}
					{canRemove && (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={onRemove}
							className="text-destructive hover:text-destructive h-8 w-8 p-0"
						>
							<Trash2 className="h-4 w-4" />
						</Button>
					)}
				</div>
			</div>

			<div className="flex flex-col gap-4">
				<div>
					<Label className={cn(rowErrors?.clientId && "text-destructive")}>
						{isGroup ? "First participant" : "Client"}
					</Label>
					<Controller
						control={control}
						name={`activities.${index}.clientId`}
						render={({ field }) => (
							<ClientQuickSelect
								value={field.value}
								defaultOpen={openClientPicker}
								onChange={(id) => {
									field.onChange(id);
									prefillRegularTime(id);
								}}
							/>
						)}
					/>
					{rowErrors?.clientId && (
						<p className="text-destructive mt-1 text-sm">
							{rowErrors.clientId.message}
						</p>
					)}
				</div>

				{isGroup && (
					<div>
						<Label
							className={cn(rowErrors?.groupClientIds && "text-destructive")}
						>
							Other participants
						</Label>
						<Controller
							control={control}
							name={`activities.${index}.groupClientIds`}
							render={({ field }) => (
								<GroupParticipantsEditor
									value={field.value}
									onChange={field.onChange}
									excludeClientId={clientId}
									error={rowErrors?.groupClientIds?.message}
									renderClientSelect={({
										value,
										onChange,
										excludeClientId,
										excludeClientIds
									}) => (
										<ClientQuickSelect
											value={value}
											onChange={onChange}
											excludeClientId={excludeClientId}
											excludeClientIds={excludeClientIds}
										/>
									)}
								/>
							)}
						/>
					</div>
				)}

				<div className="grid grid-cols-2 gap-4">
					<div>
						<Label className={cn(rowErrors?.timeRange && "text-destructive")}>
							Time
						</Label>
						<Controller
							control={control}
							name={`activities.${index}.timeRange`}
							render={({ field }) => (
								<TimeRangeInput
									value={field.value}
									onChange={field.onChange}
									error={rowErrors?.timeRange?.message}
								/>
							)}
						/>
						{rowErrors?.timeRange && (
							<p className="text-destructive mt-1 text-sm">
								{rowErrors.timeRange.message}
							</p>
						)}
					</div>

					<div>
						<Label>Transport (km)</Label>
						<Controller
							control={control}
							name={`activities.${index}.transportKm`}
							render={({ field }) => (
								<SummingDistanceInput
									value={field.value}
									onChange={field.onChange}
								/>
							)}
						/>
					</div>
				</div>

				<Controller
					control={control}
					name={`activities.${index}.transportItems`}
					render={({ field }) => (
						<TransportItemsEditor
							value={field.value}
							onChange={field.onChange}
						/>
					)}
				/>

				{supportItem && weekendDay && (
					<p className="flex items-center gap-2 text-sm text-amber-700">
						<AlertTriangle className="size-4 shrink-0" />
						{`${supportItem.description} has no ${weekendDay} code, so this Activity bills a weekday rate.`}
					</p>
				)}

				{/* Advanced (Support Item override) */}
				<div>
					<button
						type="button"
						onClick={() => setShowAdvanced(!showAdvanced)}
						className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"
					>
						{showAdvanced ? (
							<ChevronUp className="h-4 w-4" />
						) : (
							<ChevronDown className="h-4 w-4" />
						)}
						Advanced
					</button>

					{showAdvanced && (
						<FormField
							control={control}
							name={`activities.${index}.supportItemId`}
							render={({ field }) => (
								<FormItem className="mt-2">
									<FormLabel>Support Item</FormLabel>
									<SupportItemSelect
										value={
											field.value ||
											(isGroup
												? defaultGroupSupportItemId
												: defaultSupportItemId)
										}
										onValueChange={field.onChange}
										hourlyOnly
									/>
								</FormItem>
							)}
						/>
					)}
				</div>
			</div>
		</div>
	);
}

export default MultiActivityForm;
