import {
	activity,
	client as clientTable,
	regularTime as regularTimeTable,
	supportItem as supportItemTable
} from "@melvin/db";
import { parseUtcTime, utcDate } from "@melvin/domain/date-utils";
import { standaloneTransitFields } from "@melvin/domain/trip-utils";
import { createActivityBatch } from "../activity-creation";
import { ORPCError } from "@orpc/server";
import { authed } from "../orpc";
import { format } from "date-fns";
import { and, asc, eq, inArray } from "drizzle-orm";

// The server can't see the Provider's timezone, so a date is only future once
// no timezone (UTC+14 is the furthest ahead) has reached it yet.
function latestToday() {
	const ahead = new Date(Date.now() + 14 * 60 * 60 * 1000);
	return new Date(
		Date.UTC(ahead.getUTCFullYear(), ahead.getUTCMonth(), ahead.getUTCDate())
	);
}

export const regularTimeRouter = {
	list: authed.regularTime.list.handler(({ context: ctx }) =>
		ctx.db
			.select({
				clientId: regularTimeTable.clientId,
				startTime: regularTimeTable.startTime,
				endTime: regularTimeTable.endTime,
				claimsTravel: regularTimeTable.claimsTravel,
				client: { name: clientTable.name }
			})
			.from(regularTimeTable)
			.innerJoin(clientTable, eq(clientTable.id, regularTimeTable.clientId))
			.where(
				and(
					eq(clientTable.ownerId, ctx.session.user.id),
					eq(clientTable.active, true)
				)
			)
			.orderBy(asc(clientTable.name))
	),
	set: authed.regularTime.set.handler(async ({ context: ctx, input }) => {
		const { clientId, regularTime } = input;
		await ctx.owned.client.assert(clientId);

		// A per-km item bills its own distance, which a time span has nowhere to
		// hold; a group item needs a participant set.
		const supportItem = await ctx.owned.supportItem.findFirst({
			where: eq(supportItemTable.id, regularTime.supportItemId),
			columns: { rateType: true, isGroup: true }
		});
		if (!supportItem) throw new ORPCError("NOT_FOUND");
		if (supportItem.rateType !== "HOUR" || supportItem.isGroup) {
			throw new ORPCError("BAD_REQUEST", {
				message: "A regular time takes a solo, hourly Support Item"
			});
		}

		const data = {
			startTime: parseUtcTime(regularTime.startTime),
			endTime: parseUtcTime(regularTime.endTime),
			supportItemId: regularTime.supportItemId,
			claimsTravel: regularTime.claimsTravel
		};

		const [saved] = await ctx.db
			.insert(regularTimeTable)
			.values({ clientId, ...data })
			.onConflictDoUpdate({ target: regularTimeTable.clientId, set: data })
			.returning();

		return saved;
	}),
	clear: authed.regularTime.clear.handler(async ({ context: ctx, input }) => {
		await ctx.owned.client.assert(input.clientId);

		await ctx.db
			.delete(regularTimeTable)
			.where(eq(regularTimeTable.clientId, input.clientId));
	}),
	applyToDates: authed.regularTime.applyToDates.handler(
		async ({ context: ctx, input }) => {
			// A future Pending Activity would be swept into the next Invoice before
			// the work happened.
			const latest = latestToday();
			if (input.dates.some((date) => date > latest)) {
				throw new ORPCError("BAD_REQUEST", {
					message: "A regular time can't be applied to a future date"
				});
			}

			const client = await ctx.owned.client.findFirst({
				where: eq(clientTable.id, input.clientId),
				columns: {
					distanceToClient: true,
					travelTimeToClient: true
				},
				with: { regularTime: true }
			});
			if (!client?.regularTime) throw new ORPCError("NOT_FOUND");
			const { regularTime } = client;
			const travel = regularTime.claimsTravel
				? standaloneTransitFields(client)
				: {};

			const drafts = input.dates.map((date) => ({
				clientId: input.clientId,
				supportItemId: regularTime.supportItemId,
				date,
				startTime: regularTime.startTime,
				endTime: regularTime.endTime,
				...travel
			}));

			// The Regular Time fixes the travel, so nothing joins a Trip.
			const { activities } = await ctx.db.transaction((tx) =>
				createActivityBatch(tx, ctx.session.user.id, drafts, () => null)
			);

			return { count: activities.length };
		}
	),
	/** The `dates` already holding an Activity for the Client, as yyyy-MM-dd. */
	datesWithActivity: authed.regularTime.datesWithActivity.handler(
		async ({ context: ctx, input }) => {
			const activities = await ctx.db
				.selectDistinct({ date: activity.date })
				.from(activity)
				.where(
					ctx.owned.activity.where(
						eq(activity.clientId, input.clientId),
						inArray(activity.date, input.dates)
					)
				);

			return activities
				.map((activity) => format(utcDate(activity.date), "yyyy-MM-dd"))
				.sort();
		}
	)
};
