import { Button } from "@/components/ui/button";
import { priceLimitFor, type Rate } from "@/lib/price-limit";
import { formatCurrency } from "@/lib/utils";

interface Props {
	code: string | null | undefined;
	rate: Rate;
	onUsePriceLimit?: (priceLimit: number) => void;
	className?: string;
}

const PriceLimitHint = ({
	code,
	rate,
	onUsePriceLimit,
	className = ""
}: Props) => {
	const priceLimit = priceLimitFor(code);
	if (priceLimit === undefined) return null;

	const amount = Number(rate ?? 0);
	const isOver = amount > priceLimit;

	return (
		<p
			className={`flex items-center gap-1 text-xs font-normal ${
				isOver ? "text-destructive" : "text-foreground/50"
			} ${className}`}
		>
			{isOver ? "Over price limit" : "Price limit"} {formatCurrency(priceLimit)}
			{onUsePriceLimit && amount !== priceLimit && (
				<Button
					type="button"
					variant="link"
					size="sm"
					className="h-auto p-0 text-xs"
					onClick={() => onUsePriceLimit(priceLimit)}
				>
					Use price limit
				</Button>
			)}
		</p>
	);
};

export default PriceLimitHint;
