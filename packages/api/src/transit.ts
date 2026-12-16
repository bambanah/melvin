// Writes trip-utils' allocated Provider Travel onto each Activity row.
// Shared by the trip and log routers: every path that assembles or reshapes
// a Trip funnels its transit allocation through here.
import { activity, toDecimal, type DbExecutor } from "@melvin/db";
import type { TransitUpdate } from "@melvin/domain/trip-utils";
import { eq } from "drizzle-orm";

export async function applyTransitUpdates(
	tx: DbExecutor,
	updates: TransitUpdate[]
) {
	for (const update of updates) {
		await tx
			.update(activity)
			.set({
				transitDistance: toDecimal(update.transitDistance),
				transitDuration: toDecimal(update.transitDuration)
			})
			.where(eq(activity.id, update.activityId));
	}
}
