// The one path that creates a batch of Activities and assembles them into a
// Trip. The manual multi-activity form (`activity.bulkAdd`), Log Promotion
// (`log.promoteDay`) and Regular Time (`regularTime.applyToDates`) all write
// through here, so the overlap check, the Activities, the Trip, its
// inter-client legs, and the Provider Travel allocated onto each Activity are
// always produced by the same code - no path can leave a Trip in
// the database whose transit was never allocated.
//
// Callers keep the policy that is genuinely theirs: which Activities exist,
// which of them carry the day's travel, and where the inter-client legs come
// from - a manually entered day derives them from each Client's stored
// distance, Promotion bills the distances captured in the field. Everything
// downstream of those choices is shared.
import {
	Prisma,
	RateType,
	type ActivityTransportType
} from "@/generated/client";
import {
	checkActivityOverlap,
	findBatchOverlap,
	formatOverlapError
} from "@/lib/overlap-utils";
import {
	standaloneTransitUpdates,
	tripTransitUpdates,
	type InterClientLeg
} from "@/lib/trip-utils";
import type { ownedDb } from "@/server/api/owned";
import { applyTransitUpdates } from "@/server/api/transit";
import { TRPCError } from "@trpc/server";

/** Anything Prisma accepts for a Decimal column. */
type DecimalInput = number | string | Prisma.Decimal;

export interface ActivityDraft {
	clientId: string;
	supportItemId: string;
	date: Date;
	startTime?: Date;
	endTime?: Date;
	/** Set on a group Activity - the rate divides by the participant count. */
	groupSize?: number;
	itemDistance?: number;
	transitDistance?: DecimalInput;
	transitDuration?: DecimalInput;
	transportItems?: {
		type: ActivityTransportType;
		amount: DecimalInput;
		note?: string | null;
	}[];
}

// Everything trip-utils' allocation reads, plus the transport items callers
// echo back to their own callers.
const createdActivityArgs = {
	include: {
		transportItems: true,
		client: {
			select: {
				distanceToClient: true,
				travelTimeToClient: true,
				transitRatePerKm: true
			}
		}
	}
} satisfies { include: Prisma.ActivityInclude };

export type CreatedActivity = Prisma.ActivityGetPayload<
	typeof createdActivityArgs
>;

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
 * with its Trip and allocated travel, or not at all. A batch that overlaps an
 * existing Activity, or itself, is refused with CONFLICT.
 */
export async function createActivityBatch(
	tx: Prisma.TransactionClient,
	ownerId: string,
	drafts: ActivityDraft[],
	planTravel: (created: CreatedActivity[]) => TravelPlan | null
): Promise<{ activities: CreatedActivity[]; tripId: string | null }> {
	await assertNoOverlap(tx, ownerId, drafts);

	const activities: CreatedActivity[] = [];
	for (const draft of drafts) {
		// Written field by field rather than spread: a draft is built from user
		// input, and the columns a batch create may set are this list only.
		activities.push(
			await tx.activity.create({
				data: {
					ownerId,
					clientId: draft.clientId,
					supportItemId: draft.supportItemId,
					date: draft.date,
					startTime: draft.startTime,
					endTime: draft.endTime,
					groupSize: draft.groupSize,
					itemDistance: draft.itemDistance,
					transitDistance: draft.transitDistance,
					transitDuration: draft.transitDuration,
					transportItems:
						draft.transportItems && draft.transportItems.length > 0
							? {
									create: draft.transportItems.map((item) => ({
										type: item.type,
										amount: item.amount,
										note: item.note
									}))
								}
							: undefined
				},
				...createdActivityArgs
			})
		);
	}

	const plan = planTravel(activities);
	if (!plan) return { activities, tripId: null };

	// A day with two or more travel-carrying Activities is a Trip - even with no
	// inter-client legs, since the home legs at either end still bill as one
	// day's Provider Travel.
	const isTrip = plan.activities.length >= 2;

	let tripId: string | null = null;
	if (isTrip) {
		const trip = await tx.trip.create({
			data: {
				date: plan.activities[0].date,
				ownerId,
				activities: {
					connect: plan.activities.map((activity) => ({ id: activity.id }))
				},
				interClientLegs: { create: plan.legs }
			}
		});
		tripId = trip.id;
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
				transitDistance: new Prisma.Decimal(update.transitDistance),
				transitDuration: new Prisma.Decimal(update.transitDuration)
			};
		}),
		tripId
	};
}

/** Refuses `drafts` with CONFLICT if any overlaps an existing Activity or another draft. */
export async function assertNoOverlap(
	tx: Prisma.TransactionClient,
	ownerId: string,
	drafts: ActivityDraft[]
) {
	for (const draft of drafts) {
		const conflicting = await checkActivityOverlap(tx, { ...draft, ownerId });
		if (conflicting) {
			throw new TRPCError({
				code: "CONFLICT",
				message: formatOverlapError(conflicting)
			});
		}
	}

	const groupSupportItemIds = new Set(
		(
			await tx.supportItem.findMany({
				where: {
					id: { in: drafts.map((draft) => draft.supportItemId) },
					isGroup: true
				},
				select: { id: true }
			})
		).map((supportItem) => supportItem.id)
	);
	const batchOverlap = findBatchOverlap(
		drafts.map((draft) => ({
			...draft,
			isGroup: groupSupportItemIds.has(draft.supportItemId)
		}))
	);
	if (batchOverlap) {
		throw new TRPCError({ code: "CONFLICT", message: batchOverlap });
	}
}

/**
 * Refuses an Activity missing what its Support Item bills on - a distance for
 * a per-km item, a time span for an hourly one - since it would bill $0.
 */
export async function assertBillableAmounts(
	owned: ReturnType<typeof ownedDb>,
	activities: {
		supportItemId: string;
		startTime?: string;
		endTime?: string;
		itemDistance?: number;
	}[]
) {
	const perKmSupportItemIds = new Set(
		(
			await owned.supportItem.findMany({
				where: {
					id: { in: activities.map((activity) => activity.supportItemId) },
					rateType: RateType.KM
				},
				select: { id: true }
			})
		).map((item) => item.id)
	);

	for (const activity of activities) {
		const isPerKm = perKmSupportItemIds.has(activity.supportItemId);
		if (isPerKm && !activity.itemDistance) {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "A per-km Activity needs a distance"
			});
		}
		if (!isPerKm && !(activity.startTime && activity.endTime)) {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "An hourly Activity needs a start and end time"
			});
		}
	}
}
