// The one path that creates a batch of Activities and assembles them into a
// Trip. Both the manual multi-activity form (`activity.bulkAdd`) and Log
// Promotion (`log.promoteDay`) write through here, so the Activities, the
// Trip, its inter-client legs, and the Provider Travel allocated onto each
// Activity are always produced by the same code - no path can leave a Trip in
// the database whose transit was never allocated.
//
// Callers keep the policy that is genuinely theirs: which Activities exist,
// which of them carry the day's travel, and where the inter-client legs come
// from - a manually entered day derives them from each Client's stored
// distance, Promotion bills the distances captured in the field. Everything
// downstream of those choices is shared.
import {
	activity,
	activityTransportItem,
	interClientLeg,
	toDecimal,
	trip,
	type DbExecutor,
	type DecimalInput
} from "@melvin/db";
import {
	standaloneTransitUpdates,
	tripTransitUpdates,
	type InterClientLeg
} from "@melvin/domain/trip-utils";
import type { TransportType } from "@melvin/domain/types";
import { eq, inArray } from "drizzle-orm";
import { applyTransitUpdates } from "./transit";

export interface ActivityDraft {
	clientId: string;
	supportItemId: string;
	date: Date;
	startTime?: Date;
	endTime?: Date;
	/** Set on a group Activity - the rate divides by the participant count. */
	groupSize?: number;
	transitDistance?: DecimalInput;
	transitDuration?: DecimalInput;
	transportItems?: {
		type: TransportType;
		amount: DecimalInput;
		note?: string | null;
	}[];
}

// Everything trip-utils' allocation reads, plus the transport items callers
// echo back to their own callers.
const createdActivityWith = {
	transportItems: true,
	client: {
		columns: {
			distanceToClient: true,
			travelTimeToClient: true,
			transitRatePerKm: true
		}
	}
} as const;

async function loadCreatedActivity(tx: DbExecutor, id: string) {
	const created = await tx.query.activity.findFirst({
		where: eq(activity.id, id),
		with: createdActivityWith
	});
	if (!created) throw new Error(`Activity ${id} vanished mid-transaction`);
	return created;
}

export type CreatedActivity = Awaited<ReturnType<typeof loadCreatedActivity>>;

/**
 * How a batch's Provider Travel is handled once its Activities exist.
 * `activities` are the ones that carry it - a group Session's mirrored
 * Activities are left out, because travel bills once - and `legs` are the
 * inter-client drives between them. Two or more travel-carrying Activities
 * assemble a Trip; a lone one bills its home legs standalone.
 */
export interface TravelPlan {
	activities: CreatedActivity[];
	legs: InterClientLeg[];
}

/**
 * Create `drafts` as Activities, then hand them to `planTravel` to decide the
 * Trip and the transit allocation. Returning `null` from `planTravel` leaves
 * every Activity's transit exactly as it was created - for a caller whose
 * transit was entered by hand rather than derived.
 *
 * Runs entirely inside the caller's transaction: a batch either lands whole,
 * with its Trip and allocated travel, or not at all.
 */
export async function createActivityBatch(
	tx: DbExecutor,
	ownerId: string,
	drafts: ActivityDraft[],
	planTravel: (created: CreatedActivity[]) => TravelPlan | null
): Promise<{ activities: CreatedActivity[]; tripId: string | null }> {
	const activities: CreatedActivity[] = [];
	for (const draft of drafts) {
		// Written field by field rather than spread: a draft is built from user
		// input, and the columns a batch create may set are this list only.
		const [row] = await tx
			.insert(activity)
			.values({
				ownerId,
				clientId: draft.clientId,
				supportItemId: draft.supportItemId,
				date: draft.date,
				startTime: draft.startTime,
				endTime: draft.endTime,
				groupSize: draft.groupSize,
				transitDistance: toDecimal(draft.transitDistance),
				transitDuration: toDecimal(draft.transitDuration)
			})
			.returning({ id: activity.id });
		if (draft.transportItems && draft.transportItems.length > 0) {
			await tx.insert(activityTransportItem).values(
				draft.transportItems.map((item) => ({
					activityId: row.id,
					type: item.type,
					amount: toDecimal(item.amount),
					note: item.note
				}))
			);
		}
		activities.push(await loadCreatedActivity(tx, row.id));
	}

	const plan = planTravel(activities);
	if (!plan) return { activities, tripId: null };

	// A day with two or more travel-carrying Activities is a Trip - even with no
	// inter-client legs, since the home legs at either end still bill as one
	// day's Provider Travel.
	const isTrip = plan.activities.length >= 2;

	let tripId: string | null = null;
	if (isTrip) {
		const [created] = await tx
			.insert(trip)
			.values({ date: plan.activities[0].date, ownerId })
			.returning({ id: trip.id });
		await tx
			.update(activity)
			.set({ tripId: created.id })
			.where(
				inArray(
					activity.id,
					plan.activities.map((activity) => activity.id)
				)
			);
		if (plan.legs.length > 0) {
			await tx.insert(interClientLeg).values(
				plan.legs.map((leg) => ({
					...leg,
					tripId: created.id,
					distance: toDecimal(Number(leg.distance)),
					duration: toDecimal(Number(leg.duration))
				}))
			);
		}
		tripId = created.id;
	}

	const updates = isTrip
		? tripTransitUpdates(plan.activities, plan.legs)
		: standaloneTransitUpdates(plan.activities);
	await applyTransitUpdates(tx, updates);

	// Keep the returned rows honest: they were read before the allocation wrote
	// their transit, so fold the applied values back in.
	const applied = new Map(updates.map((update) => [update.activityId, update]));
	return {
		activities: activities.map((activity) => {
			const update = applied.get(activity.id);
			if (!update) return activity;
			return {
				...activity,
				transitDistance: String(update.transitDistance),
				transitDuration: String(update.transitDuration)
			};
		}),
		tripId
	};
}
