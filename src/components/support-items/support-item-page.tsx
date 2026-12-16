import {
	DetailHeader,
	DetailPage,
	DetailSection
} from "@/components/shared/detail-page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import Loading from "@/components/ui/loading";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow
} from "@/components/ui/table";
import PriceLimitHint from "@/components/support-items/price-limit-hint";
import PriceLimitStatus from "@/components/support-items/price-limit-status";
import { codeKey, rateKey, type DayPeriod } from "@/lib/day-period";
import { dayRatesStatus, priceLimitFor } from "@/lib/price-limit";
import { trpc } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils";
import type { SupportItemByIdOutput } from "@/server/api/routers/support-item-router";
import { EllipsisVertical, Pencil, Trash, TrendingUp } from "lucide-react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { toast } from "react-toastify";

/** The four Day Rates, in the order `getRateForActivity` resolves them. */
const dayRates = [
	{ period: "weekday", label: "Weekday", when: "Ends by 8pm" },
	{ period: "weeknight", label: "Weeknight", when: "Ends after 8pm" },
	{ period: "saturday", label: "Saturday", when: "All day" },
	{ period: "sunday", label: "Sunday", when: "All day" }
] as const satisfies readonly {
	period: DayPeriod;
	label: string;
	when: string;
}[];

const ratesOffPriceLimit = (supportItem: SupportItemByIdOutput) =>
	dayRates.flatMap(({ period, label }) => {
		const priceLimit = priceLimitFor(supportItem[codeKey(period)]);

		return priceLimit === undefined ||
			Number(supportItem[rateKey(period)]) === priceLimit
			? []
			: [{ period, label, priceLimit }];
	});

const Muted = ({ children }: { children: React.ReactNode }) => (
	<span className="text-foreground/50">{children}</span>
);

const RateCell = ({
	rate,
	code,
	perUnit
}: {
	rate: number;
	code: string;
	perUnit: string;
}) => (
	<>
		{formatCurrency(rate)}
		<Muted>/{perUnit}</Muted>
		<PriceLimitHint code={code} rate={rate} className="justify-end" />
	</>
);

const DayRates = ({
	supportItem,
	perUnit
}: {
	supportItem: SupportItemByIdOutput;
	perUnit: string;
}) => (
	<Table>
		<TableHeader>
			<TableRow>
				<TableHead>Day</TableHead>
				<TableHead>Code</TableHead>
				<TableHead className="text-right">Rate</TableHead>
			</TableRow>
		</TableHeader>
		<TableBody>
			{dayRates.map(({ period, label, when }) => {
				const code = supportItem[codeKey(period)];
				const rate = supportItem[rateKey(period)];

				return (
					<TableRow key={period}>
						<TableCell>
							{label}
							<p className="text-foreground/50 text-xs">{when}</p>
						</TableCell>
						<TableCell className="font-mono text-xs">
							{code || <Muted>-</Muted>}
						</TableCell>
						<TableCell className="text-right align-top tabular-nums">
							{code && rate ? (
								<RateCell rate={Number(rate)} code={code} perUnit={perUnit} />
							) : code ? (
								<Muted>
									Client custom rates only
									<span className="block text-xs">
										Other Clients bill a weekday rate
									</span>
								</Muted>
							) : (
								<Muted>Same as weekday</Muted>
							)}
						</TableCell>
					</TableRow>
				);
			})}
		</TableBody>
	</Table>
);

const ClientOverrides = ({
	supportItem
}: {
	supportItem: SupportItemByIdOutput;
}) => {
	const { data: customRates } = trpc.supportItem.getCustomRatesForItem.useQuery(
		{ id: supportItem.id }
	);

	if (!customRates) return null;

	return (
		<DetailSection
			title="Client overrides"
			caption="Custom rates that beat this item's own"
		>
			{customRates.length === 0 ? (
				<p className="text-foreground/50 px-5 py-4 text-sm">
					No client overrides - every client bills the rates above.
				</p>
			) : (
				<ul className="divide-y">
					{customRates.map((customRate) => (
						<li
							key={customRate.id}
							className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm"
						>
							<Link
								href={`/dashboard/clients/${customRate.client?.id}`}
								className="decoration-foreground/30 hover:decoration-foreground font-medium underline underline-offset-4 transition-colors"
							>
								{customRate.client?.name}
							</Link>
							<div className="flex flex-wrap gap-x-3 tabular-nums">
								{dayRates.map(({ period, label }) =>
									customRate[rateKey(period)] ? (
										<span key={period}>
											<Muted>{label} </Muted>
											{formatCurrency(Number(customRate[rateKey(period)]))}
										</span>
									) : null
								)}
								<PriceLimitStatus
									status={dayRatesStatus(supportItem, customRate)}
								/>
							</div>
						</li>
					))}
				</ul>
			)}
		</DetailSection>
	);
};

const SupportItemPage = ({ supportItemId }: { supportItemId: string }) => {
	const router = useRouter();

	const trpcUtils = trpc.useUtils();
	const { data: supportItem, error } = trpc.supportItem.byId.useQuery({
		id: supportItemId ?? ""
	});
	const { data: user } = trpc.user.fetch.useQuery();
	const { data: customRates } = trpc.supportItem.getCustomRatesForItem.useQuery(
		{ id: supportItemId }
	);
	const deletesupportItemMutation = trpc.supportItem.delete.useMutation();
	const updateSupportItemMutation = trpc.supportItem.update.useMutation();

	const applyPriceLimits = (changes: ReturnType<typeof ratesOffPriceLimit>) => {
		if (
			!supportItem ||
			!confirm(
				`Set ${changes
					.map(
						({ label, priceLimit }) =>
							`${label} to ${formatCurrency(priceLimit)}`
					)
					.join(", ")}?`
			)
		)
			return;

		const rateOf = (period: DayPeriod) =>
			changes.find((change) => change.period === period)?.priceLimit ??
			(supportItem[rateKey(period)] === null
				? null
				: Number(supportItem[rateKey(period)]));

		updateSupportItemMutation
			.mutateAsync({
				supportItem: {
					id: supportItem.id,
					description: supportItem.description,
					rateType: supportItem.rateType,
					isGroup: supportItem.isGroup ?? false,
					weekdayCode: supportItem.weekdayCode,
					weekdayRate: rateOf("weekday") ?? 0,
					weeknightCode: supportItem.weeknightCode ?? "",
					weeknightRate: rateOf("weeknight"),
					saturdayCode: supportItem.saturdayCode ?? "",
					saturdayRate: rateOf("saturday"),
					sundayCode: supportItem.sundayCode ?? "",
					sundayRate: rateOf("sunday")
				}
			})
			.then(() => {
				trpcUtils.supportItem.list.invalidate();
				trpcUtils.supportItem.byId.invalidate({ id: supportItem.id });
				toast.success("Rates set to price limits");
			})
			.catch((error) => {
				toast.error(
					error instanceof Error
						? error.message
						: "An error occurred. Please refresh and try again."
				);
			});
	};

	const deletesupportItem = () => {
		if (
			supportItem &&
			confirm(
				`Delete ${supportItem.description}?${
					customRates?.length
						? ` This also deletes the Custom Rates for ${customRates
								.map((customRate) => customRate.client?.name)
								.join(", ")}.`
						: ""
				} This can't be undone.`
			)
		)
			deletesupportItemMutation
				.mutateAsync({ id: supportItemId })
				.then(() => {
					trpcUtils.supportItem.list.invalidate();
					toast.success("Support Item deleted");
					router.push("/dashboard/support-items");
				})
				.catch((error) => {
					toast.error(
						error instanceof Error
							? error.message
							: "An error occurred. Please refresh and try again."
					);
				});
	};

	if (error) {
		console.error(error);
		return <div>Error loading</div>;
	}
	if (!supportItem) return <Loading />;

	const offPriceLimit = ratesOffPriceLimit(supportItem);
	const perUnit = supportItem.rateType === "KM" ? "km" : "hr";
	const isDefault =
		user?.defaultSupportItemId === supportItem.id ||
		user?.defaultGroupSupportItemId === supportItem.id;

	return (
		<DetailPage>
			<Head>
				<title>{`${supportItem.description} | Melvin`}</title>
			</Head>

			<DetailHeader
				eyebrow={
					supportItem.rateType === "KM" ? "Billed per km" : "Billed per hour"
				}
				title={supportItem.description}
				badge={
					<>
						{supportItem.isGroup && <Badge variant="secondary">Group</Badge>}
						{isDefault && (
							<Badge variant="secondary" className="whitespace-nowrap">
								Default
							</Badge>
						)}
					</>
				}
				subline={supportItem.weekdayCode}
				actions={
					<>
						{offPriceLimit.length > 0 && (
							<Button
								variant="outline"
								size="sm"
								disabled={updateSupportItemMutation.isPending}
								onClick={() => applyPriceLimits(offPriceLimit)}
							>
								<TrendingUp />
								Use price limits
							</Button>
						)}
						<Button
							asChild
							variant="outline"
							size="sm"
							className="hidden sm:inline-flex"
						>
							<Link href={`/dashboard/support-items/${supportItem.id}/edit`}>
								<Pencil />
								Edit
							</Link>
						</Button>

						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									variant="ghost"
									size="icon"
									aria-label="Support item actions"
								>
									<EllipsisVertical />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								<Link href={`/dashboard/support-items/${supportItem.id}/edit`}>
									<DropdownMenuItem className="cursor-pointer sm:hidden">
										<Pencil className="mr-2 h-4 w-4" />
										<span>Edit</span>
									</DropdownMenuItem>
								</Link>

								<DropdownMenuItem
									onClick={() => deletesupportItem()}
									className="text-destructive focus:text-destructive cursor-pointer"
								>
									<Trash className="mr-2 h-4 w-4" />
									<span>Delete</span>
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</>
				}
			/>

			<DetailSection
				title="Day rates"
				caption={
					supportItem.isGroup
						? "The full session amount - each participant bills a share"
						: "The code and rate an activity bills under"
				}
			>
				<DayRates supportItem={supportItem} perUnit={perUnit} />
			</DetailSection>

			<ClientOverrides supportItem={supportItem} />
		</DetailPage>
	);
};

export default SupportItemPage;
