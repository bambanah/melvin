import InfiniteList from "@/components/shared/infinite-list";
import ListPage from "@/components/shared/list-page";
import type { SupportItemListOutput } from "@melvin/contract/outputs";
import { orpc } from "@/lib/orpc";
import { useInfiniteQuery } from "@tanstack/react-query";
import { formatCurrency } from "@/lib/utils";
import { Users } from "lucide-react";

/** Day rates beyond the mandatory weekday pair - the detail page has them all. */
const extraRateCount = (supportItem: SupportItemListOutput) =>
	[
		supportItem.weeknightCode,
		supportItem.saturdayCode,
		supportItem.sundayCode
	].filter(Boolean).length;

function SupportItemList() {
	const queryResult = useInfiniteQuery(
		orpc.supportItem.list.infiniteOptions({
			input: (cursor: string | undefined) => ({ cursor }),
			initialPageParam: undefined,
			getNextPageParam: (lastPage) => lastPage.nextCursor
		})
	);

	return (
		<ListPage>
			<ListPage.Header
				title="Support Items"
				createNew={{ to: "/dashboard/support-items/create" }}
			/>

			<InfiniteList queryResult={queryResult} dataKey="supportItems">
				{(supportItems) =>
					supportItems.map((supportItem) => {
						const extraRates = extraRateCount(supportItem);

						return (
							<ListPage.Item
								key={supportItem.id}
								to="/dashboard/support-items/$id"
								params={{ id: supportItem.id }}
							>
								<div className="flex min-w-0 flex-col gap-1">
									<span className="flex items-center gap-2">
										{supportItem.description}
										{supportItem.isGroup && <Users className="h-4 w-4" />}
									</span>
									<span className="text-foreground/50 font-mono text-xs">
										{supportItem.weekdayCode}
									</span>
								</div>

								<div className="flex shrink-0 flex-col items-end gap-1 tabular-nums">
									<span>
										{formatCurrency(Number(supportItem.weekdayRate))}
										<span className="text-foreground/50">
											/{supportItem.rateType === "KM" ? "km" : "hr"}
										</span>
									</span>
									{extraRates > 0 && (
										<span className="text-foreground/50 text-xs">
											+{extraRates} day {extraRates === 1 ? "rate" : "rates"}
										</span>
									)}
								</div>
							</ListPage.Item>
						);
					})
				}
			</InfiniteList>
		</ListPage>
	);
}

export default SupportItemList;
