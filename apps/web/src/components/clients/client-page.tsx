import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import CustomRatesTable from "@/components/clients/custom-rates-table";
import { RegularTimeSection } from "@/components/clients/regular-time-section";
import SupportItemOverrideDialog from "@/components/clients/support-item-override-dialog";
import InvoiceList from "@/components/invoices/invoice-list";
import {
	DetailHeader,
	DetailPage,
	DetailSection
} from "@/components/shared/detail-page";
import { Fact, FactGrid, FactList } from "@/components/shared/fact";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import Loading from "@/components/ui/loading";
import { orpc } from "@/lib/orpc";
import {
	Archive,
	ArchiveRestore,
	Car,
	EllipsisVertical,
	ExternalLink,
	Fingerprint,
	Pencil,
	Route,
	Trash
} from "lucide-react";
import { DocumentTitle } from "@/components/shared/document-title";
import type { InvoiceListSearch } from "@/lib/list-search";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "react-toastify";

const NotSet = ({ children = "Not set" }: { children?: string }) => (
	<span className="text-foreground/50">{children}</span>
);

interface Props {
	clientId: string;
	invoiceSearch: InvoiceListSearch;
	onInvoiceSearchChange: (search: InvoiceListSearch) => void;
}

const ClientPage = ({
	clientId,
	invoiceSearch,
	onInvoiceSearchChange
}: Props) => {
	const navigate = useNavigate();

	const queryClient = useQueryClient();
	const { data: client, error } = useQuery(
		orpc.client.byId.queryOptions({
			input: {
				id: clientId ?? ""
			}
		})
	);

	const deleteClientMutation = useMutation(
		orpc.client.delete.mutationOptions()
	);
	const updateClientMutation = useMutation(
		orpc.client.update.mutationOptions()
	);

	const deleteClient = () => {
		if (confirm("Are you sure?"))
			deleteClientMutation
				.mutateAsync({ id: clientId })
				.then(() => {
					queryClient.invalidateQueries({ queryKey: orpc.client.list.key() });
					toast.success("Client deleted");
					navigate({ to: "/dashboard/clients" });
				})
				.catch((error) => {
					toast.error(
						error instanceof Error
							? error.message
							: "An error occurred. Please refresh and try again."
					);
				});
	};

	const toggleActive = () => {
		if (!client) return;

		updateClientMutation
			.mutateAsync({
				id: client.id,
				client: {
					name: client.name,
					number: client.number ?? undefined,
					billTo: client.billTo ?? undefined,
					invoiceNumberPrefix: client.invoiceNumberPrefix ?? undefined,
					distanceToClient: client.distanceToClient?.toString(),
					travelTimeToClient: client.travelTimeToClient?.toString(),
					transitRatePerKm: client.transitRatePerKm?.toString(),
					invoiceEmail: client.invoiceEmail ?? undefined,
					active: !client.active
				}
			})
			.then(() => {
				queryClient.invalidateQueries({
					queryKey: orpc.client.byId.key({ input: { id: clientId } })
				});
				queryClient.invalidateQueries({ queryKey: orpc.client.list.key() });
				toast.success(
					client.active ? "Client deactivated" : "Client reactivated"
				);
			});
	};

	if (error) {
		console.error(error);
		return <div>Error</div>;
	}
	if (!client) return <Loading />;

	return (
		<DetailPage>
			<DocumentTitle title={`${client.name} | Melvin`} />

			<DetailHeader
				title={client.name}
				badge={!client.active && <Badge variant="secondary">Inactive</Badge>}
				subline={`Bill to ${client.billTo ?? client.name}`}
				actions={
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button variant="ghost" size="icon" aria-label="Client actions">
								<EllipsisVertical />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<Link to="/dashboard/clients/$id/edit" params={{ id: client.id }}>
								<DropdownMenuItem className="cursor-pointer">
									<Pencil className="mr-2 h-4 w-4" />
									<span>Edit</span>
								</DropdownMenuItem>
							</Link>

							<DropdownMenuItem
								onClick={() => toggleActive()}
								className="cursor-pointer"
							>
								{client.active ? (
									<>
										<Archive className="mr-2 h-4 w-4" />
										<span>Deactivate</span>
									</>
								) : (
									<>
										<ArchiveRestore className="mr-2 h-4 w-4" />
										<span>Reactivate</span>
									</>
								)}
							</DropdownMenuItem>

							<DropdownMenuItem
								onClick={() => deleteClient()}
								className="text-destructive focus:text-destructive cursor-pointer"
							>
								<Trash className="mr-2 h-4 w-4" />
								<span>Delete</span>
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				}
			>
				<FactGrid>
					<Fact icon={Fingerprint} label="Participant number">
						{client.number ?? <NotSet />}
					</Fact>

					<Fact icon={Car} label="Distance">
						{client.distanceToClient ? (
							`${client.distanceToClient.toString()} km one-way`
						) : (
							<NotSet />
						)}
					</Fact>

					<Fact icon={Route} label="Transit rate">
						{client.transitRatePerKm ? (
							`$${client.transitRatePerKm.toString()}/km`
						) : (
							<NotSet>Using default</NotSet>
						)}
					</Fact>
				</FactGrid>
			</DetailHeader>

			<DetailSection title="Details">
				<FactList>
					<Fact label="Invoice prefix">
						{client.invoiceNumberPrefix ? (
							<>
								{client.invoiceNumberPrefix}
								<span className="text-foreground/50">##</span>
							</>
						) : (
							<NotSet />
						)}
					</Fact>

					<Fact label="Travel time">
						{client.travelTimeToClient ? (
							`${client.travelTimeToClient.toString()} min one-way`
						) : (
							<NotSet />
						)}
					</Fact>

					<Fact label="Invoice email">
						{client.invoiceEmail ? (
							<a
								className="decoration-foreground/30 hover:decoration-foreground flex items-center gap-2 underline underline-offset-4 transition-colors"
								href={`mailto:${client.invoiceEmail}`}
							>
								{client.invoiceEmail}
								<ExternalLink className="h-4 w-4 shrink-0" />
							</a>
						) : (
							<NotSet />
						)}
					</Fact>
				</FactList>
			</DetailSection>

			<RegularTimeSection client={client} />

			<DetailSection
				title="Custom rates"
				caption="Rates that override the support item's own"
			>
				<div className="flex flex-col items-start gap-2 px-5 py-4">
					<CustomRatesTable clientId={client.id} />
					<SupportItemOverrideDialog clientId={client.id} />
				</div>
			</DetailSection>

			<InvoiceList
				clientId={client.id}
				search={invoiceSearch}
				onSearchChange={onInvoiceSearchChange}
			/>
		</DetailPage>
	);
};

export default ClientPage;
