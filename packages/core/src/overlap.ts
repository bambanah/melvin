import { activity, type DbExecutor } from "@melvin/db";
import { findOverlap, type ConflictingActivity } from "@melvin/domain/overlap";
import { and, eq, gt, lt, ne } from "drizzle-orm";

export interface OverlapCheckInput {
	date: Date;
	startTime?: Date | null;
	endTime?: Date | null;
	ownerId: string;
	excludeActivityId?: string;
}

export async function checkActivityOverlap(
	db: DbExecutor,
	input: OverlapCheckInput
): Promise<ConflictingActivity | null> {
	const { date, startTime, endTime, ownerId, excludeActivityId } = input;

	if (!startTime || !endTime) {
		return null;
	}

	const sameDay = await db.query.activity.findMany({
		where: and(
			eq(activity.ownerId, ownerId),
			eq(activity.date, date),
			excludeActivityId ? ne(activity.id, excludeActivityId) : undefined,
			lt(activity.startTime, endTime),
			gt(activity.endTime, startTime)
		),
		columns: { id: true, startTime: true, endTime: true },
		with: {
			client: { columns: { name: true } },
			supportItem: { columns: { isGroup: true } }
		}
	});

	return findOverlap(
		{ startTime, endTime },
		sameDay.map(({ supportItem, ...activity }) => ({
			...activity,
			isGroup: supportItem.isGroup
		}))
	);
}
