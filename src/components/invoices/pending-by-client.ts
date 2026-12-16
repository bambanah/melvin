import { isAfterToday } from "@/lib/date-utils";
import { ActivityPendingOutput } from "@/server/api/routers/activity-router";

type PendingActivity = ActivityPendingOutput[string][number];
type Client = NonNullable<PendingActivity["client"]>;

export type DeliveredPending = {
	client: Client;
	activities: PendingActivity[];
};

export const deliveredPendingByClient = (
	pending: ActivityPendingOutput
): DeliveredPending[] => {
	const byClientId = new Map<string, DeliveredPending>();
	for (const activity of Object.values(pending).flat()) {
		if (!activity.client || isAfterToday(activity.date)) continue;
		const group = byClientId.get(activity.client.id);
		if (group) group.activities.push(activity);
		else
			byClientId.set(activity.client.id, {
				client: activity.client,
				activities: [activity]
			});
	}
	return [...byClientId.values()].sort((a, b) =>
		a.client.name.localeCompare(b.client.name)
	);
};
