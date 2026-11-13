import { Button } from "@/components/ui/button";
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
import { trpc } from "@/lib/trpc";
import type { ClientSchema } from "@/schema/client-schema";
import { clientSchema } from "@/schema/client-schema";
import { ClientByIdOutput } from "@/server/api/routers/client-router";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/router";
import { useForm } from "react-hook-form";
import { toast } from "react-toastify";

interface Props {
	existingClient?: ClientByIdOutput;
}

const ClientForm = ({ existingClient }: Props) => {
	const formPurpose = existingClient ? "update" : "create";

	const router = useRouter();

	const trpcUtils = trpc.useUtils();
	const updateClientMutation = trpc.clients.update.useMutation();
	const createClientMutation = trpc.clients.create.useMutation();

	const form = useForm<ClientSchema>({
		resolver: zodResolver(clientSchema),
		defaultValues: {
			name: existingClient?.name ?? "",
			number: existingClient?.number ?? "",
			billTo: existingClient?.billTo ?? "",
			invoiceNumberPrefix: existingClient?.invoiceNumberPrefix ?? "",
			distanceToClient: existingClient?.distanceToClient?.toString() ?? "",
			travelTimeToClient: existingClient?.travelTimeToClient?.toString() ?? "",
			transitRatePerKm: existingClient?.transitRatePerKm?.toString() ?? "",
			invoiceEmail: existingClient?.invoiceEmail ?? ""
		}
	});

	const submitCallback = (successMessage: string) => {
		trpcUtils.clients.list.invalidate();
		toast.success(successMessage);
	};

	const toastSaveError = (error: unknown) =>
		toast.error(
			error instanceof Error
				? error.message
				: "An error occurred. Please refresh and try again."
		);

	const onSubmit = (data: ClientSchema) =>
		existingClient?.id
			? updateClientMutation
					.mutateAsync({
						id: existingClient.id,
						client: data
					})
					.then(() => {
						submitCallback("Client updated");
						router.back();
					}, toastSaveError)
			: createClientMutation
					.mutateAsync({
						client: data
					})
					.then((client) => {
						submitCallback("Client created");
						router.replace(`/dashboard/clients/${client.id}`);
					}, toastSaveError);

	return (
		<div className="mb-8 flex max-w-xl flex-col items-center gap-8 self-center p-6">
			<Heading>
				{existingClient ? `Updating ${existingClient.name}` : "Add New Client"}
			</Heading>
			<p className="text-center">
				All fields except <b>Participant Name</b> can be modified directly on an
				Invoice.
			</p>
			<Form {...form}>
				<form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
					<FormField
						name="name"
						control={form.control}
						render={({ field }) => (
							<FormItem>
								<FormLabel required>Participant Name</FormLabel>
								<FormControl>
									<Input placeholder="John Smith" {...field} />
								</FormControl>
								<FormMessage />
							</FormItem>
						)}
					/>
					<FormField
						name="number"
						control={form.control}
						render={({ field }) => (
							<FormItem>
								<FormLabel>Participant Number</FormLabel>
								<FormControl>
									<Input placeholder="123456789" {...field} />
								</FormControl>
								<FormMessage />
							</FormItem>
						)}
					/>
					<FormField
						name="invoiceNumberPrefix"
						control={form.control}
						render={({ field }) => (
							<FormItem>
								<FormLabel>Invoice Number Prefix</FormLabel>
								<FormControl>
									<Input placeholder="Smith-" {...field} />
								</FormControl>
								<FormDescription>
									Default prefix to use for invoice numbers
								</FormDescription>
								<FormMessage />
							</FormItem>
						)}
					/>
					<FormField
						name="billTo"
						control={form.control}
						render={({ field }) => (
							<FormItem>
								<FormLabel>Bill To</FormLabel>
								<FormControl>
									<Input placeholder="HELP Enterprises" {...field} />
								</FormControl>
								<FormMessage />
							</FormItem>
						)}
					/>
					<FormField
						name="distanceToClient"
						control={form.control}
						render={({ field }) => (
							<FormItem>
								<FormLabel>Distance to Client (km, one-way)</FormLabel>
								<FormControl>
									<Input placeholder="15" type="number" step="0.1" {...field} />
								</FormControl>
								<FormMessage />
							</FormItem>
						)}
					/>
					<FormField
						name="travelTimeToClient"
						control={form.control}
						render={({ field }) => (
							<FormItem>
								<FormLabel>Travel Time to Client (min, one-way)</FormLabel>
								<FormControl>
									<Input placeholder="20" type="number" {...field} />
								</FormControl>
								<FormMessage />
							</FormItem>
						)}
					/>
					<FormField
						name="transitRatePerKm"
						control={form.control}
						render={({ field }) => (
							<FormItem>
								<FormLabel>Transit Rate ($/km)</FormLabel>
								<FormControl>
									<Input
										placeholder="0.99"
										type="number"
										step="0.01"
										max="0.99"
										{...field}
									/>
								</FormControl>
								<FormDescription>
									Override default rate (max $0.99). Leave blank to use your
									default.
								</FormDescription>
								<FormMessage />
							</FormItem>
						)}
					/>
					<FormField
						name="invoiceEmail"
						control={form.control}
						render={({ field }) => (
							<FormItem>
								<FormLabel>Invoice Email</FormLabel>
								<FormControl>
									<Input placeholder="invoices@client.com" {...field} />
								</FormControl>
								<FormMessage />
							</FormItem>
						)}
					/>

					<div className="mt-4 flex justify-center gap-4">
						<Button type="submit" disabled={form.formState.isSubmitting}>
							{formPurpose.charAt(0).toUpperCase() + formPurpose.slice(1)}
						</Button>
						<Button asChild type="button" variant="secondary">
							<Link href="/dashboard/clients">Cancel</Link>
						</Button>
					</div>
				</form>
			</Form>
		</div>
	);
};

export default ClientForm;
