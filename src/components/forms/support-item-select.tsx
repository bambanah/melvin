import { FormSelect, FormSelectProps } from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { SupportItemListOutput } from "@/server/api/routers/support-item-router";
import { Users } from "lucide-react";
import { Dispatch, SetStateAction, useEffect, useMemo } from "react";

interface SupportItemSelectProps extends Omit<
	FormSelectProps,
	"placeholder" | "options"
> {
	setSupportItems?: Dispatch<
		SetStateAction<SupportItemListOutput[] | undefined>
	>;
	hourlyOnly?: boolean;
	group?: boolean;
}

const SupportItemSelect = ({
	setSupportItems,
	hourlyOnly,
	group,
	...props
}: SupportItemSelectProps) => {
	const { data: { supportItems } = {} } = trpc.supportItem.list.useQuery({});

	const options = useMemo(
		() =>
			supportItems
				?.filter(
					(supportItem) =>
						(!hourlyOnly || supportItem.rateType === "HOUR") &&
						(group === undefined || !!supportItem.isGroup === group)
				)
				.map((supportItem) => ({
					label: (
						<span className="flex items-center gap-2">
							{supportItem.isGroup && (
								<Users className="text-foreground/80 h-4 w-4" />
							)}
							{supportItem.description}
						</span>
					),
					value: supportItem.id
				})) ?? [],
		[group, hourlyOnly, supportItems]
	);

	useEffect(() => {
		if (supportItems && setSupportItems) setSupportItems(supportItems);
	}, [setSupportItems, supportItems]);

	return (
		<FormSelect
			options={options}
			placeholder="Select a support item..."
			{...props}
		/>
	);
};

export default SupportItemSelect;
