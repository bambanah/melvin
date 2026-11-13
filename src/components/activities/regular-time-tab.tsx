import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatTimeSpan, stripTimezone } from "@/lib/date-utils";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { format, isToday, startOfDay, subDays } from "date-fns";
import { Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "react-toastify";

const PAGE_DAYS = 14;

const dateKey = (date: Date) => format(date, "yyyy-MM-dd");

/**
 * The days in the week up to `opened` whose weekday had an Activity the week
 * before, leaving out those that already have one or would clash with another
 * Client's. `existing` and `clashes` are keyed by yyyy-MM-dd.
 */
const repeatedDays = (
	opened: Date,
	existing: Set<string>,
	clashes: Record<string, string>
) =>
	Array.from({ length: 7 }, (_, i) => subDays(opened, i)).filter(
		(day) =>
			existing.has(dateKey(subDays(day, 7))) &&
			!existing.has(dateKey(day)) &&
			!clashes[dateKey(day)]
	);

/**
 * Applies a Client's Regular Time to chosen days, newest first and never in the
 * future. `date` is the day the dialog was opened for. It is ticked by default,
 * as is each day in the week up to it whose weekday the Client had an Activity
 * on the week before, unless the Client already has an Activity on it or the
 * Regular Time would overlap another Client's. Opens
 * on the first Client, stays open after creating and moves on to the next Client nothing has been created
 * for yet, so the Provider can work through each Client in turn. 'Repeat last
 * week' does that week's repeat for every Client in one go, skipping any Client
 * the server refuses.
 */
export function RegularTimeTab({ date }: { date: Date }) {
	const trpcUtils = trpc.useUtils();
	const { data: regularTimes } = trpc.regularTime.list.useQuery();
	const applyMutation = trpc.regularTime.applyToDates.useMutation();
	const [repeating, setRepeating] = useState(false);

	// Undefined until the Provider picks; null once every Client is done.
	const [pickedId, setPickedId] = useState<string | null>();
	const clientId =
		pickedId === undefined
			? regularTimes?.[0]?.clientId
			: (pickedId ?? undefined);
	const [dayCount, setDayCount] = useState(PAGE_DAYS);
	// Only the days the Provider has clicked; the rest keep their default.
	const [overrides, setOverrides] = useState<Map<string, boolean>>(new Map());
	const [createdCounts, setCreatedCounts] = useState<Map<string, number>>(
		new Map()
	);

	const today = startOfDay(new Date());
	const days = Array.from({ length: dayCount }, (_, i) => subDays(today, i));
	const opened = date > today ? today : startOfDay(date);
	const openedKey = dateKey(opened);

	const { data: datesWithActivity } =
		trpc.regularTime.datesWithActivity.useQuery(
			{ clientId: clientId ?? "", dates: days.map(stripTimezone) },
			{ enabled: !!clientId }
		);
	const { data: clashes } = trpc.regularTime.clashes.useQuery(
		{ clientId: clientId ?? "", dates: days.map(stripTimezone) },
		{ enabled: !!clientId }
	);
	const existing = new Set(datesWithActivity);
	const repeated = new Set(
		repeatedDays(opened, existing, clashes ?? {}).map(dateKey)
	);

	const isDefaultTicked = (day: Date) => {
		const key = dateKey(day);
		if (existing.has(key) || clashes?.[key]) return false;
		return key === openedKey || repeated.has(key);
	};
	const isTicked = (day: Date) =>
		overrides.get(dateKey(day)) ?? isDefaultTicked(day);
	const ticked = days.filter(isTicked);

	const regularTime = regularTimes?.find((rt) => rt.clientId === clientId);

	const pickClient = (id: string) => {
		setPickedId(id);
		setOverrides(new Map());
	};

	const activitiesText = (count: number) =>
		`${count} ${count === 1 ? "activity" : "activities"}`;

	const refresh = async () => {
		await trpcUtils.activity.invalidate();
		trpcUtils.regularTime.datesWithActivity.invalidate();
		trpcUtils.regularTime.clashes.invalidate();
	};

	const create = async () => {
		if (!clientId || !regularTimes) return;
		try {
			const { count } = await applyMutation.mutateAsync({
				clientId,
				dates: ticked.map(stripTimezone)
			});

			await refresh();

			toast.success(`${activitiesText(count)} created`);
			const counts = new Map(createdCounts).set(
				clientId,
				(createdCounts.get(clientId) ?? 0) + count
			);
			setCreatedCounts(counts);
			const index = regularTimes.findIndex((rt) => rt.clientId === clientId);
			const next = [
				...regularTimes.slice(index + 1),
				...regularTimes.slice(0, index)
			].find((rt) => !counts.has(rt.clientId));
			setPickedId(next?.clientId ?? null);
			setOverrides(new Map());
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Failed to create activities"
			);
		}
	};

	const repeatLastWeek = async () => {
		if (!regularTimes) return;
		setRepeating(true);
		const window = Array.from({ length: 14 }, (_, i) =>
			stripTimezone(subDays(opened, i))
		);
		const counts = new Map(createdCounts);
		let total = 0;
		const skipped: string[] = [];
		for (const rt of regularTimes) {
			try {
				const [existing, clashes] = await Promise.all([
					trpcUtils.regularTime.datesWithActivity.fetch({
						clientId: rt.clientId,
						dates: window
					}),
					trpcUtils.regularTime.clashes.fetch({
						clientId: rt.clientId,
						dates: window
					})
				]);
				const dates = repeatedDays(opened, new Set(existing), clashes);
				if (dates.length === 0) continue;

				const { count } = await applyMutation.mutateAsync({
					clientId: rt.clientId,
					dates: dates.map(stripTimezone)
				});
				counts.set(rt.clientId, (counts.get(rt.clientId) ?? 0) + count);
				total += count;
			} catch (error) {
				skipped.push(
					`${rt.client.name} (${
						error instanceof Error
							? error.message
							: "Failed to create activities"
					})`
				);
			}
		}
		if (skipped.length > 0)
			toast.error(
				`${activitiesText(total)} created. Skipped ${skipped.join(", ")}`
			);
		else if (total === 0) toast.info("Nothing from last week to repeat");
		else toast.success(`${activitiesText(total)} created`);
		await refresh();
		setCreatedCounts(counts);
		setPickedId(
			regularTimes.find((rt) => !counts.has(rt.clientId))?.clientId ?? null
		);
		setOverrides(new Map());
		setRepeating(false);
	};

	if (!regularTimes) return <Loader2 className="mx-auto my-8 animate-spin" />;

	if (regularTimes.length === 0) {
		return (
			<p className="text-muted-foreground py-8 text-center text-sm">
				No Client has a regular time yet. Set one on a Client page.
			</p>
		);
	}

	return (
		<div className="flex flex-col gap-4">
			{regularTimes.length > 1 && (
				<Button
					type="button"
					variant="outline"
					disabled={repeating || applyMutation.isPending}
					onClick={repeatLastWeek}
				>
					{repeating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
					Repeat last week for every Client
				</Button>
			)}
			<div className="flex flex-wrap gap-2">
				{regularTimes.map((rt) => {
					const created = createdCounts.get(rt.clientId);
					return (
						<button
							key={rt.clientId}
							type="button"
							aria-pressed={clientId === rt.clientId}
							onClick={() => pickClient(rt.clientId)}
							className={cn(
								"flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors",
								clientId === rt.clientId
									? "border-primary bg-primary/10"
									: "hover:bg-accent"
							)}
						>
							<span className="text-sm font-medium">{rt.client.name}</span>
							<span className="text-muted-foreground text-xs">
								{formatTimeSpan(rt.startTime, rt.endTime)}
								{rt.claimsTravel ? " + travel" : ""}
							</span>
							{created !== undefined && (
								<span className="text-success text-xs">
									<Check className="mr-1 inline h-3 w-3" />
									{created} created
								</span>
							)}
						</button>
					);
				})}
			</div>

			{regularTime && (
				<>
					<div className="flex flex-col divide-y rounded-lg border">
						{days.map((day) => {
							const key = dateKey(day);
							return (
								<label
									key={key}
									className="hover:bg-accent/50 flex cursor-pointer items-center gap-3 px-3 py-2"
								>
									<Checkbox
										checked={isTicked(day)}
										onCheckedChange={(checked) =>
											setOverrides(new Map(overrides).set(key, !!checked))
										}
									/>
									<span className="text-sm">
										{isToday(day) ? "Today" : format(day, "EEE d MMM")}
									</span>
									{existing.has(key) ? (
										<span className="text-destructive ml-auto text-xs">
											Already has an Activity
										</span>
									) : (
										clashes?.[key] && (
											<span className="text-destructive ml-auto text-xs">
												{clashes[key]}
											</span>
										)
									)}
								</label>
							);
						})}
					</div>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => setDayCount(dayCount + PAGE_DAYS)}
					>
						Show earlier days
					</Button>
				</>
			)}

			<Button
				type="button"
				disabled={
					!regularTime ||
					!datesWithActivity ||
					!clashes ||
					ticked.length === 0 ||
					applyMutation.isPending ||
					repeating
				}
				onClick={create}
			>
				{applyMutation.isPending && (
					<Loader2 className="mr-2 h-4 w-4 animate-spin" />
				)}
				{ticked.length === 0
					? "Pick dates"
					: `Create ${ticked.length} ${ticked.length === 1 ? "Activity" : "Activities"}`}
			</Button>
		</div>
	);
}
