import InfiniteList from "@/components/shared/infinite-list";
import ListPage from "@/components/shared/list-page";
import type { SupportItemListOutput } from "@/server/api/routers/support-item-router";
import { getPriceLimit } from "@/lib/support-item-utils";
import { trpc } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils";
import { Users } from "lucide-react";

/** Day rates beyond the mandatory weekday pair - the detail page has them all. */
const extraRateCount = (supportItem: SupportItemListOutput) =>
	[
		supportItem.weeknightCode,
		supportItem.saturdayCode,
		supportItem.sundayCode
	].filter(Boolean).length;

/** Each capped Day Rate's difference from its NDIS cap. */
const capDifferences = (supportItem: SupportItemListOutput) =>
	(["weekday", "weeknight", "saturday", "sunday"] as const).flatMap(
		(period) => {
			const code = supportItem[`${period}Code`];
			const rate = supportItem[`${period}Rate`];
			const priceLimit = code && rate ? getPriceLimit(code) : undefined;
			return priceLimit === undefined ? [] : [Number(rate) - priceLimit];
		}
	);

function SupportItemList() {
	const queryResult = trpc.supportItem.list.useInfiniteQuery(
		{},
		{
			getNextPageParam: (lastPage) => lastPage.nextCursor
		}
	);

	return (
		<ListPage>
			<ListPage.Header
				title="Support Items"
				createNewHref="/dashboard/support-items/create"
			/>

			<InfiniteList queryResult={queryResult} dataKey="supportItems">
				{(supportItems) =>
					supportItems.map((supportItem) => {
						const extraRates = extraRateCount(supportItem);
						const differences = capDifferences(supportItem);

						return (
							<ListPage.Item
								key={supportItem.id}
								href={`/dashboard/support-items/${supportItem.id}`}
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
									{differences.some((d) => d > 0) ? (
										<span className="text-destructive text-xs">
											Over NDIS cap
										</span>
									) : (
										differences.some((d) => d < 0) && (
											<span className="text-foreground/50 text-xs">
												Below NDIS cap
											</span>
										)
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
