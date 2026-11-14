import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Form,
	FormControl,
	FormDescription,
	FormField,
	FormItem,
	FormLabel,
	FormMessage
} from "@/components/ui/form";
import Heading from "@/components/ui/heading";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import PriceLimitHint from "@/components/support-items/price-limit-hint";
import {
	getCatalogueSupport,
	getCatalogueWeekdaySupports
} from "@/lib/support-item-utils";
import { NDIS_PRICING_URL } from "@/lib/utils";
import { trpc } from "@/lib/trpc";
import type {
	SupportItemFormValues,
	SupportItemSchema
} from "@/schema/support-item-schema";
import { supportItemSchema } from "@/schema/support-item-schema";
import { SupportItemByIdOutput } from "@/server/api/routers/support-item-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { RateType } from "@/generated/browser";
import { useRouter } from "next/router";
import { useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { toast } from "react-toastify";

type Day = "weekday" | "weeknight" | "saturday" | "sunday";

const dayLabel = (day: Day) => day.charAt(0).toUpperCase() + day.slice(1);

const DayPriceLimitHint = ({
	form,
	day
}: {
	form: UseFormReturn<SupportItemFormValues, unknown, SupportItemSchema>;
	day: Day;
}) => {
	const [code, rate] = useWatch({
		control: form.control,
		name: [`${day}Code`, `${day}Rate`]
	});

	return (
		<>
			<PriceLimitHint
				code={code}
				rate={rate}
				onUseCap={(priceLimit) =>
					form.setValue(`${day}Rate`, priceLimit, {
						shouldDirty: true,
						shouldValidate: true
					})
				}
			/>
			{day !== "weekday" && code && (rate ?? "") === "" && (
				<p className="text-xs text-amber-600">
					With no rate, only Clients with a {dayLabel(day)} Custom Rate bill
					this code. Other Clients bill a weekday rate.
				</p>
			)}
		</>
	);
};

const DAYS = ["weekday", "weeknight", "saturday", "sunday"] as const;

type FormFill = [keyof SupportItemFormValues, string | number | boolean];

/** The empty description, codes and rates, and an unticked group box, the weekday code's catalogue support can fill. */
const getCatalogueFills = (
	values: Partial<SupportItemFormValues>,
	weekdayCode: string,
	groupLocked = false
) => {
	const support = getCatalogueSupport(weekdayCode);
	if (!support) return [];

	const fills: FormFill[] = [];
	if (!values.description) fills.push(["description", support.description]);
	if (support.isGroup && !values.isGroup && !groupLocked)
		fills.push(["isGroup", true]);
	for (const day of DAYS) {
		const catalogueDay = support.days[day];
		if (!catalogueDay) continue;
		if (!values[`${day}Code`]) fills.push([`${day}Code`, catalogueDay.code]);
		if (!values[`${day}Rate`] && catalogueDay.priceLimit !== null) {
			fills.push([`${day}Rate`, catalogueDay.priceLimit]);
		}
	}
	return fills;
};

const applyFills = (
	form: UseFormReturn<SupportItemFormValues, unknown, SupportItemSchema>,
	fills: FormFill[]
) =>
	fills.forEach(([name, value]) =>
		form.setValue(name, value, { shouldDirty: true, shouldValidate: true })
	);

const catalogueOptions = getCatalogueWeekdaySupports().map(
	({ code, description }) => ({
		label: `${description} (${code})`,
		value: code
	})
);

/** Picks a catalogue support by name while the weekday code is empty. */
const CataloguePicker = ({
	form
}: {
	form: UseFormReturn<SupportItemFormValues, unknown, SupportItemSchema>;
}) => {
	const values = useWatch({ control: form.control });
	if (values.weekdayCode) return null;

	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor="catalogue-picker">Start from the NDIS catalogue</Label>
			<Select
				value=""
				onValueChange={(code) =>
					applyFills(form, getCatalogueFills(values, code))
				}
			>
				<SelectTrigger id="catalogue-picker" className="w-full">
					<SelectValue placeholder="Pick a support..." />
				</SelectTrigger>
				<SelectContent>
					{catalogueOptions.map(({ value, label }) => (
						<SelectItem key={value} value={value}>
							{label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<p className="text-muted-foreground text-sm">
				Fills the description, the codes for each day, and rates at the NDIS cap
			</p>
		</div>
	);
};

/** Fills the empty description, codes and rates from the weekday code's catalogue support. */
const CatalogueFill = ({
	form,
	groupLocked
}: {
	form: UseFormReturn<SupportItemFormValues, unknown, SupportItemSchema>;
	groupLocked: boolean;
}) => {
	const values = useWatch({ control: form.control });
	const fills = getCatalogueFills(
		values,
		values.weekdayCode ?? "",
		groupLocked
	);
	if (!fills.length) return null;

	return (
		<Button
			type="button"
			variant="link"
			size="sm"
			className="h-auto p-0 text-xs"
			onClick={() => applyFills(form, fills)}
		>
			Fill blanks from NDIS catalogue
		</Button>
	);
};

interface Props {
	existingSupportItem?: SupportItemByIdOutput;
}

const SupportItemForm = ({ existingSupportItem }: Props) => {
	const formPurpose = existingSupportItem ? "update" : "create";
	// The server refuses a rate type or group change while the item is in use.
	const kindLock = existingSupportItem?.usedBy
		? `Used by ${existingSupportItem.usedBy}, so this can't change - create a new Support Item instead`
		: undefined;

	const router = useRouter();

	const trpcUtils = trpc.useUtils();
	const createSupportItemMutation = trpc.supportItem.create.useMutation();
	const updateSupportItemMutation = trpc.supportItem.update.useMutation();

	const form = useForm<SupportItemFormValues, unknown, SupportItemSchema>({
		resolver: zodResolver(supportItemSchema),
		defaultValues: {
			description: existingSupportItem?.description ?? "",
			rateType: existingSupportItem?.rateType ?? RateType.HOUR,
			isGroup: existingSupportItem?.isGroup ?? false,
			weekdayCode: existingSupportItem?.weekdayCode ?? "",
			weekdayRate: Number(existingSupportItem?.weekdayRate) || undefined,
			weeknightCode: existingSupportItem?.weeknightCode ?? "",
			weeknightRate: Number(existingSupportItem?.weeknightRate) || undefined,
			saturdayCode: existingSupportItem?.saturdayCode ?? "",
			saturdayRate: Number(existingSupportItem?.saturdayRate) || undefined,
			sundayCode: existingSupportItem?.sundayCode ?? "",
			sundayRate: Number(existingSupportItem?.sundayRate) || undefined
		},
		mode: "onBlur"
	});

	const toastSaveError = (error: unknown) =>
		toast.error(
			error instanceof Error
				? error.message
				: "An error occurred. Please refresh and try again."
		);

	const onSubmit = (data: SupportItemSchema) =>
		existingSupportItem?.id
			? updateSupportItemMutation
					.mutateAsync({ supportItem: { ...data, id: existingSupportItem.id } })
					.then(() => {
						toast.success("Support Item updated");

						trpcUtils.supportItem.list.invalidate();
						trpcUtils.supportItem.byId.invalidate({
							id: existingSupportItem.id
						});
						router.replace(
							`/dashboard/support-items/${existingSupportItem.id}`
						);
					}, toastSaveError)
			: createSupportItemMutation
					.mutateAsync({
						supportItem: data
					})
					.then((supportItem) => {
						toast.success("Support Item created");

						trpcUtils.supportItem.list.invalidate();
						router.replace(`/dashboard/support-items/${supportItem.id}`);
					}, toastSaveError);

	return (
		<div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-8 px-4 py-6">
			<Heading>
				{existingSupportItem
					? `Updating ${existingSupportItem.description}`
					: "Create New Support Item"}
			</Heading>
			<Form {...form}>
				<form onSubmit={form.handleSubmit(onSubmit)}>
					<div className="flex shrink flex-col gap-4">
						<CataloguePicker form={form} />
						<Heading size="small">General</Heading>
						<div className="flex w-full gap-4">
							<FormField
								name="description"
								control={form.control}
								render={({ field }) => (
									<FormItem className="grow basis-1/2">
										<FormLabel required>Description</FormLabel>
										<FormControl>
											<Input placeholder="Description" {...field} />
										</FormControl>
										<FormDescription>
											The official description from the{" "}
											<a
												href={NDIS_PRICING_URL}
												target="_blank"
												rel="noreferrer"
											>
												Price Guide
											</a>
										</FormDescription>
										<FormMessage />
									</FormItem>
								)}
							/>

							<FormField
								control={form.control}
								name="rateType"
								render={({ field }) => (
									<FormItem className="grow basis-1/2">
										<FormLabel required>Rate Type</FormLabel>
										<Select
											onValueChange={field.onChange}
											defaultValue={field.value}
											disabled={!!kindLock}
										>
											<FormControl>
												<SelectTrigger>
													<SelectValue placeholder="Select a rate type" />
												</SelectTrigger>
											</FormControl>
											<SelectContent>
												<SelectItem value={RateType.HOUR}>per hour</SelectItem>
												<SelectItem value={RateType.KM}>per km</SelectItem>
											</SelectContent>
										</Select>
										<FormDescription>
											{kindLock ?? "This will almost always be per hour"}
										</FormDescription>
										<FormMessage />
									</FormItem>
								)}
							/>
						</div>
						<FormField
							control={form.control}
							name="isGroup"
							render={({ field }) => (
								<FormItem className="flex flex-row items-start space-y-0 space-x-3 rounded-md border px-4 py-3">
									<FormControl>
										<Checkbox
											checked={field.value}
											onCheckedChange={field.onChange}
											disabled={!!kindLock}
										/>
									</FormControl>
									<div className="flex w-full flex-col gap-1">
										<FormLabel className="cursor-pointer">
											Is this a group activity?
										</FormLabel>
										{kindLock && <FormDescription>{kindLock}</FormDescription>}
									</div>
								</FormItem>
							)}
						/>
					</div>

					<div className="mt-4 flex flex-col gap-4">
						<Heading size="small">Rates</Heading>
						<FormDescription>
							Only the weekday code and rate are required. A day left blank
							bills a weekday rate.
						</FormDescription>

						{DAYS.map((day) => (
							<div className="flex w-full items-start gap-4" key={day}>
								<p className="mt-3 flex w-16 shrink-0 gap-1 text-sm font-semibold md:w-24 md:text-base">
									{dayLabel(day)}{" "}
									<span className="text-red-500">
										{day === "weekday" && "*"}
									</span>
								</p>
								<div className="flex w-full gap-2">
									<FormField
										name={`${day}Code`}
										control={form.control}
										render={({ field }) => (
											<FormItem className="grow basis-1/2">
												<FormControl>
													<Input placeholder="XX_XXX_XXXX_X_X" {...field} />
												</FormControl>
												{day === "weekday" && (
													<CatalogueFill form={form} groupLocked={!!kindLock} />
												)}
												<FormMessage />
											</FormItem>
										)}
									/>
									<FormField
										name={`${day}Rate`}
										control={form.control}
										render={({ field }) => (
											<FormItem className="grow basis-1/2">
												<FormControl>
													<Input
														type="number"
														step={0.01}
														register={form.register}
														rules={{
															setValueAs: (v) =>
																v === "" ? undefined : Number(v)
														}}
														placeholder="rate"
														{...field}
														value={field.value ?? ""}
													/>
												</FormControl>
												<DayPriceLimitHint form={form} day={day} />
												<FormMessage />
											</FormItem>
										)}
									/>
								</div>
							</div>
						))}
					</div>

					<div className="mt-4 flex justify-center gap-4">
						<Button type="submit" disabled={form.formState.isSubmitting}>
							{formPurpose.charAt(0).toUpperCase() + formPurpose.slice(1)}
						</Button>
						<Button
							type="button"
							variant="secondary"
							onClick={() => router.back()}
						>
							Cancel
						</Button>
					</div>
				</form>
			</Form>
		</div>
	);
};

export default SupportItemForm;
