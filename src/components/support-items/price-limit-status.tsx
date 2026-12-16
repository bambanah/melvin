import type { PriceLimitStatus as Status } from "@/lib/price-limit";

const PriceLimitStatus = ({ status }: { status: Status | undefined }) =>
	status === "over" ? (
		<span className="text-destructive block text-xs">Over price limit</span>
	) : status === "below" ? (
		<span className="text-foreground/50 block text-xs">Below price limit</span>
	) : null;

export default PriceLimitStatus;
