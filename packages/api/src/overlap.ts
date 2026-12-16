import type { PrismaClient } from "../generated/prisma/client";
import { findOverlap, type ConflictingActivity } from "@melvin/domain/overlap";

export interface OverlapCheckInput {
	date: Date;
	startTime?: Date | null;
	endTime?: Date | null;
	ownerId: string;
	excludeActivityId?: string;
}

export async function checkActivityOverlap(
	prisma: PrismaClient,
	input: OverlapCheckInput
): Promise<ConflictingActivity | null> {
	const { date, startTime, endTime, ownerId, excludeActivityId } = input;

	if (!startTime || !endTime) {
		return null;
	}

	const sameDay = await prisma.activity.findMany({
		where: {
			ownerId,
			date,
			id: excludeActivityId ? { not: excludeActivityId } : undefined,
			startTime: { lt: endTime },
			endTime: { gt: startTime }
		},
		select: {
			id: true,
			startTime: true,
			endTime: true,
			client: { select: { name: true } },
			supportItem: { select: { isGroup: true } }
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
