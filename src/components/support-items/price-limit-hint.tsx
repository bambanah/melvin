import { Button } from "@/components/ui/button";
import { getPriceLimit } from "@/lib/support-item-utils";
import { formatCurrency } from "@/lib/utils";

interface Props {
	code?: string | null;
	rate: unknown;
	onUseCap: (priceLimit: number) => void;
}

const PriceLimitHint = ({ code, rate, onUseCap }: Props) => {
	const priceLimit = code ? getPriceLimit(code) : undefined;
	if (priceLimit === undefined) return null;

	const isOver = Number(rate) > priceLimit;

	return (
		<p
			className={`flex items-center gap-1 text-xs ${
				isOver ? "text-destructive" : "text-foreground/50"
			}`}
		>
			{isOver ? "Over " : ""}NDIS cap {formatCurrency(priceLimit)}
			{Number(rate) !== priceLimit && (
				<Button
					type="button"
					variant="link"
					size="sm"
					className="h-auto p-0 text-xs"
					onClick={() => onUseCap(priceLimit)}
				>
					Use cap
				</Button>
			)}
		</p>
	);
};

export default PriceLimitHint;
