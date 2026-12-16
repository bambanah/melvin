import { useQuery } from "@tanstack/react-query";
import { FormSelect, FormSelectProps } from "@/components/ui/select";
import { orpc } from "@/lib/orpc";
import { SupportItemListOutput } from "@melvin/contract/outputs";
import { Users } from "lucide-react";
import { Dispatch, SetStateAction, useEffect, useMemo } from "react";

interface SupportItemSelectProps extends Omit<
	FormSelectProps,
	"placeholder" | "options"
> {
	setSupportItems?: Dispatch<
		SetStateAction<SupportItemListOutput[] | undefined>
	>;
}

const SupportItemSelect = ({
	setSupportItems,
	...props
}: SupportItemSelectProps) => {
	const { data: { supportItems } = {} } = useQuery(
		orpc.supportItem.list.queryOptions({ input: {} })
	);

	const options = useMemo(
		() =>
			supportItems?.map((supportItem) => ({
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
		[supportItems]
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
