import ClientSelect from "@/components/forms/client-select";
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
import Heading from "@/components/ui/heading";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger
} from "@/components/ui/popover";
import { isAfterToday, stripTimezone, utcDate } from "@/lib/date-utils";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
	InvoiceFormValues,
	InvoiceSchema,
	invoiceSchema
} from "@/schema/invoice-schema";
import { InvoiceByIdOutput } from "@/server/api/routers/invoice-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { useRouter } from "next/router";
import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import InvoiceActivityCreationForm from "./invoice-activity-creation-form";
import UnassignedActivities from "./unnassigned-activities";

interface Props {
	onSubmit: (invoiceData: InvoiceSchema) => Promise<unknown>;
	onSubmitAndNext?: (invoiceData: InvoiceSchema) => Promise<unknown>;
	existingInvoice?: InvoiceByIdOutput;
	defaultClientId?: string;
}

const InvoiceForm = ({
	existingInvoice,
	onSubmit,
	onSubmitAndNext,
	defaultClientId
}: Props) => {
	const router = useRouter();

	const form = useForm<InvoiceFormValues, unknown, InvoiceSchema>({
		resolver: zodResolver(invoiceSchema),
		defaultValues: {
			...existingInvoice,
			clientId: existingInvoice?.clientId ?? defaultClientId ?? "",
			date: existingInvoice?.date
				? utcDate(existingInvoice.date)
				: stripTimezone(new Date()),
			invoiceNo: existingInvoice?.invoiceNo ?? "",
			billTo: existingInvoice?.billTo ?? "",
			activityIds: existingInvoice?.activities.map((a) => a.id) ?? []
		}
	});

	const clientId = form.watch("clientId");

	const { data: billTo, refetch: refetchBillTo } =
		trpc.clients.getBillTo.useQuery(
			{
				id: clientId
			},
			{ enabled: false }
		);
	const {
		data: { nextInvoiceNo, latestInvoiceNo } = {},
		refetch: refetchNextInvoiceNo
	} = trpc.clients.getNextInvoiceNo.useQuery(
		{
			id: clientId
		},
		{ enabled: false }
	);

	useEffect(() => {
		if (clientId) {
			refetchBillTo();
			refetchNextInvoiceNo();
		}
	}, [clientId, refetchBillTo, refetchNextInvoiceNo]);

	useEffect(() => {
		if (nextInvoiceNo && !existingInvoice)
			form.setValue("invoiceNo", nextInvoiceNo, { shouldValidate: true });
	}, [existingInvoice, form, nextInvoiceNo]);

	// An existing invoice keeps its own Bill To unless its Client is changed.
	const billToFromClient = clientId !== existingInvoice?.clientId;
	useEffect(() => {
		if (billToFromClient)
			form.setValue("billTo", billTo ?? "", { shouldValidate: true });
	}, [billTo, billToFromClient, form]);

	const showLatestInvoiceNo = !existingInvoice && !!latestInvoiceNo;

	const { data: { activities } = {} } = trpc.activity.list.useQuery({
		clientId,
		assigned: false
	});
	const { data: { activities: invoiceActivities = [] } = {} } =
		trpc.activity.list.useQuery(
			{ invoiceId: existingInvoice?.id },
			{ enabled: !!existingInvoice }
		);

	// A new invoice, or one moved to another Client, picks up that Client's
	// delivered Pending Activities. Moving back restores the invoice's own.
	const preselectedClientId = useRef(existingInvoice?.clientId);
	useEffect(() => {
		if (!clientId || !activities) return;
		if (preselectedClientId.current === clientId) return;
		preselectedClientId.current = clientId;
		form.setValue(
			"activityIds",
			clientId === existingInvoice?.clientId
				? existingInvoice.activities.map((a) => a.id)
				: activities.filter((a) => !isAfterToday(a.date)).map((a) => a.id),
			{ shouldValidate: true }
		);
	}, [activities, clientId, existingInvoice, form]);
	const listedActivities = [
		...(clientId === existingInvoice?.clientId ? invoiceActivities : []),
		...(activities ?? [])
	];

	return (
		<div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-3">
			<Heading className="pb-4">
				{existingInvoice
					? `Updating ${existingInvoice.invoiceNo}`
					: "Create Invoice"}
			</Heading>
			<Form {...form}>
				<form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
					<div className="flex flex-col gap-4 md:flex-row">
						<FormField
							name="clientId"
							control={form.control}
							render={({ field }) => (
								<FormItem className="shrink grow basis-1/2">
									<FormLabel required>Client</FormLabel>
									<ClientSelect
										onValueChange={field.onChange}
										value={field.value}
									/>
									<FormDescription>
										Who will this invoice be for?
									</FormDescription>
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
													date > stripTimezone(new Date()) ||
													date < stripTimezone(new Date("1900-01-01"))
												}
											/>
										</PopoverContent>
									</Popover>
									<FormDescription>Date to display on invoice</FormDescription>
									<FormMessage />
								</FormItem>
							)}
						/>
					</div>
					<div className="flex flex-col gap-6 md:flex-row">
						<FormField
							name="billTo"
							control={form.control}
							render={({ field }) => (
								<FormItem className="grow basis-1/2">
									<FormLabel>Bill To</FormLabel>
									<FormControl>
										<Input {...field} />
									</FormControl>
									<FormDescription
										className={cn([
											"overflow-y-hidden transition-[max-height] duration-500 ease-in-out",
											billToFromClient && billTo ? "max-h-5" : "max-h-0"
										])}
									>
										{billToFromClient && billTo ? (
											"Loaded from client information"
										) : (
											<br />
										)}
									</FormDescription>
									<FormMessage />
								</FormItem>
							)}
						/>
						<FormField
							name="invoiceNo"
							control={form.control}
							render={({ field }) => (
								<FormItem className="grow basis-1/2">
									<FormLabel required>Invoice Number</FormLabel>
									<FormControl>
										<Input placeholder={"Smith-XX"} {...field} />
									</FormControl>
									<FormDescription
										className={cn([
											"overflow-y-hidden transition-[max-height] duration-500 ease-in-out",
											showLatestInvoiceNo ? "max-h-5" : "max-h-0"
										])}
									>
										{showLatestInvoiceNo ? (
											`Previous invoice was ${latestInvoiceNo}`
										) : (
											<br />
										)}
									</FormDescription>
									<FormMessage />
								</FormItem>
							)}
						/>
					</div>

					{clientId && !!listedActivities.length && (
						<UnassignedActivities
							activities={listedActivities}
							setValue={form.setValue}
							getValues={form.getValues}
						/>
					)}

					<InvoiceActivityCreationForm
						control={form.control}
						getValues={form.getValues}
						setValue={form.setValue}
						watch={form.watch}
					/>

					<div className="mt-4 flex justify-center gap-4">
						<Button
							type="submit"
							variant={form.formState.isValid ? "default" : "secondary"}
							disabled={form.formState.isSubmitting}
						>
							{existingInvoice ? "Update" : "Create"}
						</Button>
						{onSubmitAndNext && (
							<Button
								type="button"
								variant="outline"
								disabled={form.formState.isSubmitting}
								onClick={form.handleSubmit(onSubmitAndNext)}
							>
								Create & next Client
							</Button>
						)}
						<Button
							type="button"
							onClick={() => router.back()}
							variant="outline"
						>
							Cancel
						</Button>
					</div>
				</form>
			</Form>
		</div>
	);
};

export default InvoiceForm;
