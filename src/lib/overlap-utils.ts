import { Prisma } from "@/generated/client";
import { utcDate } from "@/lib/date-utils";
import { format } from "date-fns";

export interface OverlapCheckInput {
	date: Date;
	startTime?: Date | null;
	endTime?: Date | null;
	ownerId: string;
	excludeActivityId?: string;
}

export interface ConflictingActivity {
	id: string;
	startTime: Date | null;
	endTime: Date | null;
	client: {
		name: string;
	} | null;
}

export async function checkActivityOverlap(
	prisma: Prisma.TransactionClient,
	input: OverlapCheckInput
): Promise<ConflictingActivity | null> {
	const { date, startTime, endTime, ownerId, excludeActivityId } = input;

	if (!startTime || !endTime) {
		return null;
	}

	const conflicting = await prisma.activity.findFirst({
		where: {
			ownerId,
			date,
			id: excludeActivityId ? { not: excludeActivityId } : undefined,
			AND: [
				{ startTime: { lt: endTime } },
				{ endTime: { gt: startTime } },
				{
					supportItem: { OR: [{ isGroup: false }, { isGroup: null }] }
				}
			]
		},
		select: {
			id: true,
			startTime: true,
			endTime: true,
			client: {
				select: {
					name: true
				}
			}
		}
	});

	return conflicting;
}

interface BatchActivity {
	date: Date;
	startTime?: Date | null;
	endTime?: Date | null;
	isGroup: boolean;
}

/** Message for the first pair of non-group Activities in a batch that overlap each other, if any. */
export function findBatchOverlap(activities: BatchActivity[]): string | null {
	const timed = activities.filter(
		(activity) => !activity.isGroup && activity.startTime && activity.endTime
	);

	for (const [index, a] of timed.entries()) {
		for (const b of timed.slice(index + 1)) {
			if (
				a.date.getTime() === b.date.getTime() &&
				a.startTime! < b.endTime! &&
				b.startTime! < a.endTime!
			) {
				return `Two of these activities overlap on ${format(utcDate(a.date), "EEE d MMM")} (${formatTime(a.startTime!)} - ${formatTime(a.endTime!)} and ${formatTime(b.startTime!)} - ${formatTime(b.endTime!)})`;
			}
		}
	}

	return null;
}

export function formatOverlapError(conflicting: ConflictingActivity): string {
	const clientName = conflicting.client?.name ?? "Unknown Client";
	const start = conflicting.startTime ? formatTime(conflicting.startTime) : "?";
	const end = conflicting.endTime ? formatTime(conflicting.endTime) : "?";

	return `This time overlaps with an activity for ${clientName} (${start} - ${end})`;
}

function formatTime(date: Date): string {
	const hours = date.getUTCHours().toString().padStart(2, "0");
	const minutes = date.getUTCMinutes().toString().padStart(2, "0");
	return `${hours}:${minutes}`;
}
