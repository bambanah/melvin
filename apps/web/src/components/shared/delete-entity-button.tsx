import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { client, orpc } from "@/lib/orpc";
import { Trash } from "lucide-react";
import { toast } from "react-toastify";

export const DeleteEntityButton = ({
	entityId,
	entityType = "clients"
}: {
	entityId: string;
	entityType: "clients" | "invoice";
}) => {
	const queryClient = useQueryClient();
	const deleteMutation = useMutation({
		mutationFn: (input: { id: string }) =>
			entityType === "clients"
				? client.clients.delete(input)
				: client.invoice.delete(input)
	});

	const deleteClient = () => {
		if (confirm("Are you sure?")) {
			deleteMutation
				.mutateAsync({ id: entityId })
				.then(() => {
					queryClient.invalidateQueries({
						queryKey: orpc[entityType].list.key()
					});
				})
				.catch((error) => {
					toast.error(
						error instanceof Error
							? error.message
							: "An error occurred. Please refresh and try again."
					);
				});
		}
	};

	return (
		<DropdownMenuItem onClick={() => deleteClient()} className="cursor-pointer">
			<Trash className="mr-2 h-4 w-4" />
			<span>Delete</span>
		</DropdownMenuItem>
	);
};
