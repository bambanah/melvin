import { FormSelect, FormSelectProps } from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { useMemo } from "react";

interface ClientSelectProps extends Omit<
	FormSelectProps,
	"placeholder" | "options"
> {
	excludeClientId?: string;
	excludeClientIds?: string[];
}

function ClientSelect({
	excludeClientId,
	excludeClientIds,
	value,
	...props
}: ClientSelectProps) {
	const { data: { clients } = {} } = trpc.clients.list.useQuery({
		includeInactive: true
	});

	const options = useMemo(() => {
		const excluded = new Set([excludeClientId, ...(excludeClientIds ?? [])]);
		const isActiveOrAlreadyChosen = (client: { active: boolean; id: string }) =>
			client.active || client.id === value;

		return (
			clients
				?.filter(
					(client) =>
						isActiveOrAlreadyChosen(client) && !excluded.has(client.id)
				)
				.map((client) => ({
					label: client.name,
					value: client.id
				})) ?? []
		);
	}, [clients, excludeClientId, excludeClientIds, value]);

	return (
		<FormSelect
			options={options}
			placeholder="Select a client..."
			value={value}
			{...props}
		/>
	);
}

export default ClientSelect;
