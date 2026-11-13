import { DeleteEntityButton } from "@/components/shared/delete-entity-button";
import ListPage from "@/components/shared/list-page";
import { useRateContext } from "@/components/shared/use-rate-context";
import { Button } from "@/components/ui/button";
import DataTable, { SortingHeader } from "@/components/ui/data-table";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from "@/components/ui/select";
import Tooltip from "@/components/ui/tooltip";
import { InvoiceStatus } from "@/generated/browser";
import { getTotalCostOfActivities } from "@/lib/activity-utils";
import { trpc } from "@/lib/trpc";
import { InvoiceListOutput } from "@/server/api/routers/invoice-router";
import { utcDate } from "@/lib/date-utils";
import { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import {
	Copy,
	Download,
	Loader2,
	MoreHorizontal,
	Pencil,
	Search,
	Send,
	X
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { InvoiceStatusBadge } from "../ui/badge";
import {
	filterFromUrl,
	getStatusLabel,
	getStatusStatuses,
	selectableStatusFilters,
	StatusFilter,
	urlFromFilter
} from "./invoice-list.constants";
import { CreateAllInvoicesButton } from "./create-all-invoices";
import LogPaymentDialog from "./log-payment-dialog";
import { MissingPaymentDetails } from "./missing-payment-details";
import {
	toastInvoiceError,
	useSendAndDownloadInvoices
} from "./use-invoice-actions";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput
} from "../ui/input-group";

interface Props {
	clientId?: string;
}

function useInvoiceFilters() {
	const router = useRouter();
	const q = router.query;

	const status = filterFromUrl(
		typeof q.status === "string" ? q.status : undefined
	);
	const clientId = typeof q.client === "string" ? q.client : "";
	const search = typeof q.q === "string" ? q.q : "";

	const updateUrl = useCallback(
		(patch: {
			status?: StatusFilter;
			client?: string | null;
			search?: string;
		}) => {
			const query: Record<string, string> = {};

			const newStatus = patch.status ?? status;
			const newClient = patch.client ?? clientId;
			const newSearch = patch.search ?? search;

			const urlStatus = urlFromFilter(newStatus);
			if (urlStatus) query.status = urlStatus;
			if (newClient) query.client = newClient;
			if (newSearch) query.q = newSearch;

			router.replace({ pathname: router.pathname, query }, undefined, {
				shallow: true
			});
		},
		[router, status, clientId, search]
	);

	const reset = useCallback(() => {
		router.replace({ pathname: router.pathname, query: {} }, undefined, {
			shallow: true
		});
	}, [router]);

	return { status, clientId, search, updateUrl, reset };
}

function SendAndDownloadItem({ invoiceId }: { invoiceId: string }) {
	const sendAndDownload = useSendAndDownloadInvoices();

	return (
		<DropdownMenuItem
			className="cursor-pointer"
			onClick={() => sendAndDownload([invoiceId])}
		>
			<Send className="mr-2 h-4 w-4" />
			<span>Send & download</span>
		</DropdownMenuItem>
	);
}

/**
 * Sends every listed draft that has Activities and downloads each PDF, so a
 * week's invoices go out in one click.
 */
function SendDraftsButton({ invoiceIds }: { invoiceIds: string[] }) {
	const sendAndDownload = useSendAndDownloadInvoices();
	const [isSending, setIsSending] = useState(false);

	if (invoiceIds.length === 0) return null;

	const send = async () => {
		setIsSending(true);
		try {
			await sendAndDownload(invoiceIds);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Failed to send invoices"
			);
		} finally {
			setIsSending(false);
		}
	};

	return (
		<Button variant="outline" disabled={isSending} onClick={send}>
			{isSending ? (
				<Loader2 className="h-4 w-4 animate-spin" />
			) : (
				<Send className="h-4 w-4" />
			)}
			Send {invoiceIds.length} {invoiceIds.length === 1 ? "draft" : "drafts"}
		</Button>
	);
}

function useDebounce<T>(value: T, delay: number): T {
	const [debouncedValue, setDebouncedValue] = useState<T>(value);

	useEffect(() => {
		const handler = setTimeout(() => {
			setDebouncedValue(value);
		}, delay);

		return () => {
			clearTimeout(handler);
		};
	}, [value, delay]);

	return debouncedValue;
}

export default function InvoiceList({ clientId: propClientId }: Props) {
	const {
		status,
		clientId: urlClientId,
		search: urlSearch,
		updateUrl,
		reset
	} = useInvoiceFilters();

	const [searchInput, setSearchInput] = useState(urlSearch);
	const debouncedSearch = useDebounce(searchInput, 300);
	const rateContext = useRateContext();
	const isClearing = useRef(false);
	const isSyncingFromUrl = useRef(false);

	// Sync URL → input (external navigation / hydration)
	useEffect(() => {
		isSyncingFromUrl.current = true;
		const timeoutId = setTimeout(() => {
			setSearchInput(urlSearch);
			if (urlSearch === "") {
				isClearing.current = false;
			}
		}, 0);
		return () => clearTimeout(timeoutId);
	}, [urlSearch]);

	// Sync input → URL (user typing, after debounce)
	useEffect(() => {
		if (isClearing.current) return;
		// Skip if we're syncing from URL (hydration or external navigation)
		if (isSyncingFromUrl.current) {
			isSyncingFromUrl.current = false;
			return;
		}
		if (debouncedSearch !== urlSearch) {
			updateUrl({ search: debouncedSearch });
		}
	}, [debouncedSearch, urlSearch, updateUrl]);

	const effectiveClientId = propClientId ?? (urlClientId || undefined);

	// Use debounced value for API query (immediate feedback)
	const { data: invoices } = trpc.invoice.list.useQuery({
		clientId: effectiveClientId,
		status: getStatusStatuses(status),
		search: debouncedSearch || undefined
	});

	const { data: clientsData } = trpc.clients.list.useQuery({});
	const { data: pending } = trpc.activity.pending.useQuery(undefined, {
		enabled: !propClientId
	});
	const clients = clientsData?.clients ?? [];

	const trpcUtils = trpc.useUtils();
	const sendMutation = trpc.invoice.send.useMutation();
	const amendMutation = trpc.invoice.amend.useMutation();
	const markPaidMutation = trpc.invoice.markPaid.useMutation();
	const unmarkPaidMutation = trpc.invoice.unmarkPaid.useMutation();

	const invalidateInvoice = (invoiceId: string) => {
		trpcUtils.invoice.byId.invalidate({ id: invoiceId });
		trpcUtils.invoice.list.invalidate();
	};

	// Maps the status the user picked in the dropdown onto the intent-named
	// transition that gets the invoice there.
	const markInvoiceAs = (
		invoiceId: string,
		currentStatus: InvoiceStatus,
		targetStatus: InvoiceStatus
	) => {
		const mutation =
			targetStatus === InvoiceStatus.SENT &&
			currentStatus === InvoiceStatus.CREATED
				? sendMutation.mutateAsync({ ids: [invoiceId] })
				: targetStatus === InvoiceStatus.PAID
					? markPaidMutation.mutateAsync({ ids: [invoiceId] })
					: targetStatus === InvoiceStatus.SENT &&
						  currentStatus === InvoiceStatus.PAID
						? unmarkPaidMutation.mutateAsync({ ids: [invoiceId] })
						: amendMutation.mutateAsync({ id: invoiceId });

		mutation.then(
			() => invalidateInvoice(invoiceId),
			toastInvoiceError("Failed to update invoice")
		);
	};

	const hasActiveFilters =
		status !== "" || urlClientId !== "" || urlSearch !== "";

	const clearFilters = () => {
		isClearing.current = true;
		setSearchInput("");
		reset();
	};

	const columns: ColumnDef<InvoiceListOutput>[] = [
		{
			id: "date",
			header: ({ column }) => (
				<SortingHeader column={column}>Date</SortingHeader>
			),
			cell: ({ row }) => <>{format(utcDate(row.original.date), "dd/MM/yy")}</>
		},
		{
			accessorKey: "invoiceNo",
			header: ({ column }) => (
				<SortingHeader column={column}>Invoice #</SortingHeader>
			),
			cell: ({ row }) => (
				<Link href={`/dashboard/invoices/${row.original.id}`}>
					{row.getValue("invoiceNo")}
				</Link>
			)
		},
		{
			id: "client-name",
			accessorFn: (invoice) => invoice.client.name,
			header: ({ column }) => (
				<SortingHeader column={column}>Client</SortingHeader>
			),
			cell: ({ row }) => (
				<Link href={`/dashboard/clients/${row.original.client.id}`}>
					{row.original.client.name}
				</Link>
			)
		},
		{
			id: "total-cost",
			accessorFn: (invoice) => {
				// Locked invoices show the latest version's frozen total, not a
				// live recompute.
				const totalCost =
					invoice.status === InvoiceStatus.CREATED
						? getTotalCostOfActivities(invoice.activities, rateContext, {
								forDisplay: true
							})
						: (invoice.versions?.[0]?.total ?? 0);

				return totalCost > 0
					? totalCost.toLocaleString(undefined, {
							style: "currency",
							currency: "AUD"
						})
					: "N/A";
			},
			header: ({ column }) => (
				<SortingHeader column={column}>Total</SortingHeader>
			)
		},
		{
			accessorKey: "status",
			header: ({ column }) => (
				<SortingHeader column={column}>Status</SortingHeader>
			),
			cell: ({ row }) => (
				<DropdownMenu>
					<DropdownMenuTrigger>
						<InvoiceStatusBadge
							invoiceStatus={row.original.status}
							className="cursor-pointer"
						/>
					</DropdownMenuTrigger>
					<DropdownMenuContent>
						{[InvoiceStatus.CREATED, InvoiceStatus.SENT, InvoiceStatus.PAID]
							.filter((status) => status !== row.original.status)
							.map((status) => (
								<DropdownMenuItem
									key={status}
									onClick={() =>
										markInvoiceAs(row.original.id, row.original.status, status)
									}
									className="cursor-pointer"
								>
									<InvoiceStatusBadge invoiceStatus={status} />
								</DropdownMenuItem>
							))}
					</DropdownMenuContent>
				</DropdownMenu>
			)
		},
		{
			id: "actions",
			cell: ({ row }) => {
				const invoice = row.original;

				return (
					<div className="flex items-center">
						<Tooltip title="Download PDF">
							<a
								href={`/api/invoices/generate-pdf/${invoice.id}`}
								target="_blank"
								download
							>
								<Button variant="ghost" size="icon">
									<Download className="h-4 w-4" />
								</Button>
							</a>
						</Tooltip>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button variant="ghost" size="icon" data-testid="more-actions">
									<MoreHorizontal />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent>
								<Link href={`/dashboard/invoices/${invoice.id}/edit`}>
									<DropdownMenuItem className="cursor-pointer">
										<Pencil className="mr-2 h-4 w-4" />
										<span>Edit</span>
									</DropdownMenuItem>
								</Link>
								{invoice.status === InvoiceStatus.CREATED &&
									invoice.activities.length > 0 && (
										<SendAndDownloadItem invoiceId={invoice.id} />
									)}
								{invoice.client.invoiceEmail && (
									<DropdownMenuItem
										className="cursor-pointer"
										onClick={() => {
											if (invoice.client.invoiceEmail)
												navigator.clipboard.writeText(
													invoice.client.invoiceEmail
												);
										}}
									>
										<Copy className="mr-2 h-4 w-4" />
										<span>Copy Email</span>
									</DropdownMenuItem>
								)}

								<DeleteEntityButton
									entityId={invoice.id}
									entityType={"invoice"}
									confirmMessage={`Delete invoice ${invoice.invoiceNo}? This can't be undone.`}
								/>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				);
			}
		}
	];

	return (
		<ListPage>
			<ListPage.Header
				title="Invoices"
				createNewHref="/dashboard/invoices/create"
				extraButtons={
					<>
						{pending && <CreateAllInvoicesButton pending={pending} />}
						<SendDraftsButton
							invoiceIds={(invoices?.invoices ?? [])
								.filter(
									(invoice) =>
										invoice.status === InvoiceStatus.CREATED &&
										invoice.activities.length > 0
								)
								.map((invoice) => invoice.id)}
						/>
						<LogPaymentDialog />
					</>
				}
			/>

			<MissingPaymentDetails />

			<div className="flex flex-col gap-3 sm:flex-row">
				<InputGroup className="w-fit">
					<InputGroupAddon>
						<Search className="size-4" />
					</InputGroupAddon>
					<InputGroupInput
						placeholder="Search invoices..."
						value={searchInput}
						onChange={(e) => setSearchInput(e.target.value)}
						className="w-64"
					/>
				</InputGroup>

				<div className="flex w-full flex-wrap items-center gap-2">
					<Select
						value={status}
						onValueChange={(value) =>
							updateUrl({ status: value as StatusFilter })
						}
					>
						<SelectTrigger className="w-full sm:w-36">
							<SelectValue placeholder="Paid Status" />
						</SelectTrigger>
						<SelectContent>
							{selectableStatusFilters.map((filter) => (
								<SelectItem key={filter} value={filter}>
									{getStatusLabel(filter)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>

					{!propClientId && (
						<Select
							value={urlClientId}
							onValueChange={(value) => updateUrl({ client: value || null })}
						>
							<SelectTrigger className="w-full sm:w-36">
								<SelectValue placeholder="Client" />
							</SelectTrigger>
							<SelectContent>
								{clients.map((client) => (
									<SelectItem key={client.id} value={client.id}>
										{client.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					)}

					<Button
						variant="ghost"
						size="sm"
						disabled={!hasActiveFilters}
						onClick={clearFilters}
						className="ml-auto"
					>
						<X className="size-4" />
						Clear filters
					</Button>
				</div>
			</div>

			{invoices && <DataTable columns={columns} data={invoices.invoices} />}
		</ListPage>
	);
}
