import { Button } from "@/components/ui/button";
import type { Log } from "@/hooks/use-log";
import { dropDay } from "@/lib/log/log-store";
import { trpc } from "@/lib/trpc";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "react-toastify";

export function PromoteAllButton({
	log,
	dateKeys
}: {
	log: Log;
	dateKeys: string[];
}) {
	const utils = trpc.useUtils();
	const promote = trpc.log.promoteDay.useMutation();
	const [promoting, setPromoting] = useState(false);

	const promoteEachDayInTurn = async () => {
		setPromoting(true);
		let days = 0;
		let activities = 0;
		try {
			for (const dateKey of dateKeys) {
				const result = await promote.mutateAsync({ date: new Date(dateKey) });
				dropDay(dateKey);
				days += 1;
				activities += result.activityIds.length;
			}
			toast.success(
				`Promoted ${days} days into ${activities} ${activities === 1 ? "Activity" : "Activities"}`
			);
		} catch (error) {
			toast.error(
				`${error instanceof Error ? error.message : "Promotion failed"} (${days} of ${dateKeys.length} days promoted)`
			);
		} finally {
			await utils.invalidate();
			setPromoting(false);
		}
	};

	return (
		<Button
			className="mb-3 w-full"
			disabled={promoting || !log.online || log.queue.length > 0}
			onClick={promoteEachDayInTurn}
		>
			{promoting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
			Promote all {dateKeys.length} days
		</Button>
	);
}
