import { cn } from "@/lib/utils";
import { getDay } from "date-fns";
import { AlertTriangle } from "lucide-react";

const SATURDAY = 6;
const SUNDAY = 0;

interface WeekendCodedSupportItem {
	description: string;
	saturdayCode: string | null;
	sundayCode: string | null;
}

function weekendDayWithoutCode(
	supportItem: WeekendCodedSupportItem,
	date: Date
) {
	const day = getDay(date);
	if (day === SATURDAY && !supportItem.saturdayCode) return "Saturday";
	if (day === SUNDAY && !supportItem.sundayCode) return "Sunday";
}

export function weekendRateWarning(
	supportItem: WeekendCodedSupportItem | undefined,
	date: Date,
	billedThing: string
) {
	if (!supportItem) return;
	const day = weekendDayWithoutCode(supportItem, date);
	if (!day) return;
	return `${supportItem.description} has no ${day} code, so ${billedThing} bills a weekday rate.`;
}

export function WeekendRateWarning({
	warning,
	className
}: {
	warning: string;
	className?: string;
}) {
	return (
		<p
			className={cn(
				"text-destructive flex items-center gap-2 text-sm",
				className
			)}
		>
			<AlertTriangle className="size-4 shrink-0" />
			{warning}
		</p>
	);
}
