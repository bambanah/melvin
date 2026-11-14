import { Button } from "@/components/ui/button";
import PriceLimitHint from "@/components/support-items/price-limit-hint";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";
import { getPriceLimit } from "@/lib/support-item-utils";
import { trpc } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils";
import { SupportItem, SupportItemRates } from "@/generated/browser";
import { Check, Pencil, Trash, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "react-toastify";
import { optionalRate } from "@/schema/fields";

function toastError(error: unknown) {
	toast.error(
		error instanceof Error
			? error.message
			: "An error occurred. Please refresh and try again."
	);
}

interface CustomRatesCellProps {
	code?: string | null;
	value?: string;
	setValue: (value: string) => void;
}

function CustomRatesCell({ code, value, setValue }: CustomRatesCellProps) {
	return (
		<TableCell className="p-2">
			<span className="flex items-center gap-1">
				$
				<Input
					value={value}
					onChange={(e) => setValue(e.target.value)}
					className="h-min w-14 p-1"
				/>
			</span>
			<PriceLimitHint
				code={code}
				rate={value}
				onUseCap={(priceLimit) => setValue(priceLimit.toFixed(2))}
			/>
		</TableCell>
	);
}

interface RateCellProps {
	code?: string | null;
	rate: SupportItemRates["weekdayRate"];
}

function RateCell({ code, rate }: RateCellProps) {
	const priceLimit = code && rate ? getPriceLimit(code) : undefined;
	const isOver = priceLimit !== undefined && Number(rate) > priceLimit;
	const isBelow = priceLimit !== undefined && Number(rate) < priceLimit;

	return (
		<TableCell className={`p-2 ${isOver ? "text-destructive" : ""}`}>
			{rate && formatCurrency(Number(rate))}
			{isOver && <p className="text-xs">Over NDIS cap</p>}
			{isBelow && <p className="text-foreground/50 text-xs">Below NDIS cap</p>}
		</TableCell>
	);
}

interface CustomRatesRowProps {
	clientId: string;
	rate: SupportItemRates & {
		supportItem: Pick<
			SupportItem,
			| "description"
			| "weekdayCode"
			| "weeknightCode"
			| "saturdayCode"
			| "sundayCode"
		>;
	};
}

export function CustomRatesRow({ clientId, rate }: CustomRatesRowProps) {
	const [isEditing, setIsEditing] = useState(false);

	const trpcUtils = trpc.useUtils();

	const { mutateAsync: deleteCustomRate } =
		trpc.supportItem.deleteCustomRate.useMutation();
	const { mutateAsync: updateCustomRate } =
		trpc.supportItem.updateCustomRate.useMutation();

	const [weekdayRate, setWeekdayRate] = useState<string>();
	const [weeknightRate, setWeeknightRate] = useState("");
	const [saturdayRate, setSaturdayRate] = useState("");
	const [sundayRate, setSundayRate] = useState("");

	const isDirty = useMemo(() => {
		return (
			(rate.weekdayRate && weekdayRate !== rate.weekdayRate?.toString()) ||
			(rate.weeknightRate &&
				weeknightRate !== rate.weeknightRate?.toString()) ||
			(rate.saturdayRate && saturdayRate !== rate.saturdayRate?.toString()) ||
			(rate.sundayRate && sundayRate !== rate.sundayRate?.toString()) ||
			(!rate.weekdayRate && weekdayRate) ||
			(!rate.weeknightRate && weeknightRate) ||
			(!rate.saturdayRate && saturdayRate) ||
			(!rate.sundayRate && sundayRate)
		);
	}, [
		weekdayRate,
		weeknightRate,
		saturdayRate,
		sundayRate,
		rate.weekdayRate,
		rate.weeknightRate,
		rate.saturdayRate,
		rate.sundayRate
	]);

	const handleEditChange = (editing: boolean) => {
		setIsEditing(editing);

		if (editing) {
			setWeekdayRate(rate.weekdayRate?.toString() ?? "");
			setWeeknightRate(rate.weeknightRate?.toString() ?? "");
			setSaturdayRate(rate.saturdayRate?.toString() ?? "");
			setSundayRate(rate.sundayRate?.toString() ?? "");
		}
	};

	async function onUpdate() {
		const rates = { weekdayRate, weeknightRate, saturdayRate, sundayRate };
		for (const value of Object.values(rates)) {
			const parsed = optionalRate.safeParse(value || undefined);
			if (!parsed.success) {
				toast.error(`${value}: ${parsed.error.issues[0].message}`);
				return;
			}
		}

		updateCustomRate({
			id: rate.id,
			supportItemRates: {
				weekdayRate: weekdayRate ? Number(weekdayRate) : null,
				weeknightRate: weeknightRate ? Number(weeknightRate) : null,
				saturdayRate: saturdayRate ? Number(saturdayRate) : null,
				sundayRate: sundayRate ? Number(sundayRate) : null
			}
		}).then(() => {
			handleEditChange(false);
			trpcUtils.supportItem.getCustomRatesForClient.invalidate({
				id: clientId
			});
		}, toastError);
	}

	function onDelete() {
		if (
			!confirm(
				`Delete ${rate.supportItem.description} custom rates? This Client will be charged the Support Item's standard rates.`
			)
		)
			return;

		deleteCustomRate({ id: rate.id }).then(
			() =>
				trpcUtils.supportItem.getCustomRatesForClient.invalidate({
					id: clientId
				}),
			toastError
		);
	}

	if (isEditing) {
		return (
			<TableRow key={rate.id}>
				<TableCell className="p-2">{rate.supportItem.description}</TableCell>
				<CustomRatesCell
					code={rate.supportItem.weekdayCode}
					value={weekdayRate}
					setValue={setWeekdayRate}
				/>
				<CustomRatesCell
					code={rate.supportItem.weeknightCode}
					value={weeknightRate}
					setValue={setWeeknightRate}
				/>
				<CustomRatesCell
					code={rate.supportItem.saturdayCode}
					value={saturdayRate}
					setValue={setSaturdayRate}
				/>
				<CustomRatesCell
					code={rate.supportItem.sundayCode}
					value={sundayRate}
					setValue={setSundayRate}
				/>

				<TableCell className="gap-2">
					<Button
						variant="ghost"
						size="icon"
						aria-label="Save"
						onClick={onUpdate}
						disabled={!isDirty}
					>
						<Check className="h-4 w-4" />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Cancel"
						onClick={() => handleEditChange(false)}
					>
						<X className="h-4 w-4" />
					</Button>
				</TableCell>
			</TableRow>
		);
	}

	return (
		<TableRow key={rate.id}>
			<TableCell className="p-2">{rate.supportItem.description}</TableCell>
			<RateCell code={rate.supportItem.weekdayCode} rate={rate.weekdayRate} />
			<RateCell
				code={rate.supportItem.weeknightCode}
				rate={rate.weeknightRate}
			/>
			<RateCell code={rate.supportItem.saturdayCode} rate={rate.saturdayRate} />
			<RateCell code={rate.supportItem.sundayCode} rate={rate.sundayRate} />
			<TableCell className="gap-2">
				<Button
					variant="ghost"
					size="icon"
					aria-label="Edit"
					onClick={() => handleEditChange(true)}
				>
					<Pencil className="h-4 w-4" />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Delete"
					onClick={() => onDelete()}
					className="text-red-500"
				>
					<Trash className="h-4 w-4" />
				</Button>
			</TableCell>
		</TableRow>
	);
}
