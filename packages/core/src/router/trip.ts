import {
	activity as activityTable,
	interClientLeg,
	toDecimal,
	trip as tripTable,
	type DbExecutor
} from "@melvin/db";
import {
	standaloneTransitUpdates,
	tripTransitUpdates
} from "@melvin/domain/trip-utils";
import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { applyTransitUpdates } from "../transit";
import { ORPCError } from "@orpc/server";
import { authed } from "../orpc";

const tripActivityColumns = {
	id: true,
	startTime: true,
	endTime: true,
	transitDistance: true,
	transitDuration: true,
	date: true,
	tripId: true
} as const;

const tripActivityWith = {
	client: {
		columns: {
			id: true,
			name: true,
			distanceToClient: true,
			travelTimeToClient: true,
			transitRatePerKm: true
		}
	},
	supportItem: {
		columns: {
			isGroup: true
		}
	}
} as const;

const tripActivity = {
	columns: tripActivityColumns,
	with: tripActivityWith
} as const;

const tripDetailWith = {
	activities: tripActivity,
	interClientLegs: true
} as const;

function findTrip(db: DbExecutor, tripId: string, ownerId?: string) {
	return db.query.trip.findFirst({
		where: and(
			eq(tripTable.id, tripId),
			ownerId === undefined ? undefined : eq(tripTable.ownerId, ownerId)
		),
		with: tripDetailWith
	});
}

function legValues(
	tripId: string,
	legs: {
		fromActivityId: string;
		toActivityId: string;
		distance: number;
		duration: number;
	}[]
) {
	return legs.map((leg) => ({
		tripId,
		fromActivityId: leg.fromActivityId,
		toActivityId: leg.toActivityId,
		distance: toDecimal(leg.distance),
		duration: toDecimal(leg.duration)
	}));
}

export const tripRouter = {
	create: authed.trip.create.handler(async ({ context: ctx, input }) => {
		const activities = await ctx.owned.activity.findMany({
			where: inArray(activityTable.id, input.activityIds),
			...tripActivity
		});

		if (activities.length !== input.activityIds.length) {
			throw new ORPCError("NOT_FOUND", {
				message: "One or more activities not found"
			});
		}

		if (activities.some((a) => a.tripId)) {
			throw new ORPCError("CONFLICT", {
				message: "One or more activities are already in a trip"
			});
		}

		await ctx.owned.activity.assertNoneOnLockedInvoice(input.activityIds);

		const updates = tripTransitUpdates(activities, input.interClientLegs);

		return ctx.db.transaction(async (tx) => {
			const [created] = await tx
				.insert(tripTable)
				.values({ date: input.date, ownerId: ctx.session.user.id })
				.returning({ id: tripTable.id });

			await tx
				.update(activityTable)
				.set({ tripId: created.id })
				.where(inArray(activityTable.id, input.activityIds));

			if (input.interClientLegs.length > 0) {
				await tx
					.insert(interClientLeg)
					.values(legValues(created.id, input.interClientLegs));
			}

			const trip = await findTrip(tx, created.id);
			if (!trip) throw new ORPCError("NOT_FOUND");

			await applyTransitUpdates(tx, updates);

			return trip;
		});
	}),

	addActivity: authed.trip.addActivity.handler(
		async ({ context: ctx, input }) => {
			const trip = await findTrip(ctx.db, input.tripId, ctx.session.user.id);

			if (!trip) {
				throw new ORPCError("NOT_FOUND");
			}

			const activity = await ctx.owned.activity.findFirst({
				where: and(
					eq(activityTable.id, input.activityId),
					isNull(activityTable.tripId)
				),
				...tripActivity
			});

			if (!activity) {
				throw new ORPCError("NOT_FOUND", {
					message: "Activity not found or already in a trip"
				});
			}

			await ctx.owned.activity.assertNoneOnLockedInvoice([
				...trip.activities.map((a) => a.id),
				activity.id
			]);

			const allActivities = [...trip.activities, activity];
			const allLegs = [...trip.interClientLegs, ...input.interClientLegs];
			const updates = tripTransitUpdates(allActivities, allLegs);

			await ctx.db.transaction(async (tx) => {
				await tx
					.update(activityTable)
					.set({ tripId: input.tripId })
					.where(eq(activityTable.id, input.activityId));

				for (const leg of legValues(input.tripId, input.interClientLegs)) {
					await tx.insert(interClientLeg).values(leg);
				}

				await applyTransitUpdates(tx, updates);
			});

			return (await findTrip(ctx.db, input.tripId)) ?? null;
		}
	),

	removeActivity: authed.trip.removeActivity.handler(
		async ({ context: ctx, input }) => {
			const trip = await findTrip(ctx.db, input.tripId, ctx.session.user.id);

			if (!trip) {
				throw new ORPCError("NOT_FOUND");
			}

			const activityToRemove = trip.activities.find(
				(a) => a.id === input.activityId
			);
			if (!activityToRemove) {
				throw new ORPCError("NOT_FOUND", {
					message: "Activity not in trip"
				});
			}

			await ctx.owned.activity.assertNoneOnLockedInvoice(
				trip.activities.map((a) => a.id)
			);

			const remainingActivities = trip.activities.filter(
				(a) => a.id !== input.activityId
			);

			if (remainingActivities.length < 2) {
				const updates = standaloneTransitUpdates(trip.activities);

				await ctx.db.transaction(async (tx) => {
					await tx
						.delete(interClientLeg)
						.where(eq(interClientLeg.tripId, input.tripId));

					for (const act of trip.activities) {
						await tx
							.update(activityTable)
							.set({ tripId: null })
							.where(eq(activityTable.id, act.id));
					}

					await applyTransitUpdates(tx, updates);

					await tx.delete(tripTable).where(eq(tripTable.id, input.tripId));
				});

				return { dissolved: true };
			}

			const standaloneUpdates = standaloneTransitUpdates([activityToRemove]);
			const remainingUpdates = tripTransitUpdates(
				remainingActivities,
				trip.interClientLegs.filter(
					(leg) =>
						leg.fromActivityId !== input.activityId &&
						leg.toActivityId !== input.activityId
				)
			);

			await ctx.db.transaction(async (tx) => {
				await tx
					.delete(interClientLeg)
					.where(
						and(
							eq(interClientLeg.tripId, input.tripId),
							or(
								eq(interClientLeg.fromActivityId, input.activityId),
								eq(interClientLeg.toActivityId, input.activityId)
							)
						)
					);

				await tx
					.update(activityTable)
					.set({ tripId: null })
					.where(eq(activityTable.id, input.activityId));

				await applyTransitUpdates(tx, [
					...standaloneUpdates,
					...remainingUpdates
				]);
			});

			return {
				dissolved: false,
				trip: (await findTrip(ctx.db, input.tripId)) ?? null
			};
		}
	),

	update: authed.trip.update.handler(async ({ context: ctx, input }) => {
		const trip = await findTrip(ctx.db, input.tripId, ctx.session.user.id);

		if (!trip) {
			throw new ORPCError("NOT_FOUND");
		}

		await ctx.owned.activity.assertNoneOnLockedInvoice(
			trip.activities.map((a) => a.id)
		);

		const updates = tripTransitUpdates(trip.activities, input.interClientLegs);

		await ctx.db.transaction(async (tx) => {
			await tx
				.delete(interClientLeg)
				.where(eq(interClientLeg.tripId, input.tripId));

			if (input.interClientLegs.length > 0) {
				await tx
					.insert(interClientLeg)
					.values(legValues(input.tripId, input.interClientLegs));
			}

			await applyTransitUpdates(tx, updates);
		});

		return (await findTrip(ctx.db, input.tripId)) ?? null;
	}),

	delete: authed.trip.delete.handler(async ({ context: ctx, input }) => {
		const trip = await ctx.db.query.trip.findFirst({
			where: and(
				eq(tripTable.id, input.tripId),
				eq(tripTable.ownerId, ctx.session.user.id)
			),
			with: { activities: tripActivity }
		});

		if (!trip) {
			throw new ORPCError("NOT_FOUND");
		}

		await ctx.owned.activity.assertNoneOnLockedInvoice(
			trip.activities.map((a) => a.id)
		);

		const updates = standaloneTransitUpdates(trip.activities);

		await ctx.db.transaction(async (tx) => {
			for (const activity of trip.activities) {
				await tx
					.update(activityTable)
					.set({ tripId: null })
					.where(eq(activityTable.id, activity.id));
			}

			await applyTransitUpdates(tx, updates);

			await tx.delete(tripTable).where(eq(tripTable.id, input.tripId));
		});

		return { success: true };
	}),

	getByDate: authed.trip.getByDate.handler(async ({ context: ctx, input }) => {
		const trip = await ctx.db.query.trip.findFirst({
			where: and(
				eq(tripTable.ownerId, ctx.session.user.id),
				eq(tripTable.date, input.date)
			),
			with: {
				activities: {
					...tripActivity,
					orderBy: asc(activityTable.startTime)
				},
				interClientLegs: true
			}
		});

		return trip ?? null;
	}),

	suggestForDate: authed.trip.suggestForDate.handler(
		async ({ context: ctx, input }) => {
			const activities = await ctx.owned.activity.findMany({
				where: and(
					eq(activityTable.date, input.date),
					isNull(activityTable.tripId),
					isNotNull(activityTable.startTime),
					isNotNull(activityTable.endTime)
				),
				...tripActivity,
				orderBy: asc(activityTable.startTime)
			});

			return activities;
		}
	)
};
