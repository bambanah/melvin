import { getTotalCostOfActivities } from "@melvin/domain/activity-utils";
import { DEFAULT_TRANSIT_RATE } from "@melvin/domain/billing-lines";
import { formatOverlapError } from "@melvin/domain/overlap";
import {
	activity as activityTable,
	activityTransportItem,
	invoice,
	supportItem,
	toDecimal,
	user,
	type DbExecutor
} from "@melvin/db";
import {
	and,
	asc,
	eq,
	gte,
	inArray,
	isNotNull,
	isNull,
	lt,
	or
} from "drizzle-orm";
import { checkActivityOverlap } from "../overlap";
import { createActivityBatch, type ActivityDraft } from "../activity-creation";
import { paginate } from "../owned";
import { ORPCError } from "@orpc/server";
import { authed } from "../orpc";

import { parseUtcTime, utcDate } from "@melvin/domain/date-utils";
import { format } from "date-fns";
import {
	DEFAULT_LIST_LIMIT,
	DEFAULT_UNBILLED_PAGE_SIZE
} from "./router.constants";

const defaultActivityColumns = {
	id: true,
	startTime: true,
	endTime: true,
	transitDistance: true,
	transitDuration: true,
	itemDistance: true,
	date: true,
	tripId: true
} as const;

const defaultActivityWith = {
	supportItem: true,
	client: true,
	invoice: {
		columns: {
			invoiceNo: true,
			id: true
		}
	},
	trip: {
		columns: {
			id: true,
			date: true
		}
	},
	transportItems: {
		columns: {
			id: true,
			type: true,
			amount: true,
			note: true
		}
	}
} as const;

const invoiceWithStatus = {
	columns: {
		invoiceNo: true,
		id: true,
		status: true
	}
} as const;

// byId feeds the activity detail / billing-breakdown page, which needs the
// invoice's status and the trip's sibling legs to render the live breakdown
// and trip summary. Kept separate from the default select so list/forInvoice
// payloads stay lean — deliberately do not widen the shared select.
const byIdActivityColumns = {
	...defaultActivityColumns,
	// Without this the page's groupSizeOf falls back to the default group size
	// and renders the wrong apportionment for groups of 3+.
	groupSize: true
} as const;

const byIdActivityWith = {
	...defaultActivityWith,
	invoice: invoiceWithStatus,
	trip: {
		columns: {
			id: true,
			date: true
		},
		with: {
			activities: {
				columns: {
					id: true,
					startTime: true,
					endTime: true,
					itemDistance: true,
					transitDistance: true,
					transitDuration: true
				},
				with: {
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
							description: true
						}
					}
				}
			},
			interClientLegs: {
				columns: {
					fromActivityId: true,
					toActivityId: true,
					distance: true,
					duration: true
				}
			}
		}
	}
} as const;

// "Unbilled" = work that still needs to be invoiced: either never attached to
// an invoice, or attached to a draft still in status CREATED (never-sent drafts
// and re-opened amendments). Sent (SENT) and paid (PAID) work is billed and
// excluded. Deliberately broader than `activity.pending` (unattached only) and
// deliberately NOT changing it — pick-up still means unattached.
function unbilledActivityWhere(db: DbExecutor) {
	return or(
		isNull(activityTable.invoiceId),
		inArray(
			activityTable.invoiceId,
			db
				.select({ id: invoice.id })
				.from(invoice)
				.where(eq(invoice.status, "CREATED"))
		)
	);
}

// List/summary need groupSize for correct group apportionment and the invoice
// status to badge draft-attached rows, on top of the shared lean select.
const unbilledActivityColumns = {
	...defaultActivityColumns,
	groupSize: true,
	invoiceId: true
} as const;

const unbilledActivityWith = {
	...defaultActivityWith,
	invoice: invoiceWithStatus
} as const;

function getInvoiceIdWhereCondition(invoiceIdAssigned?: boolean) {
	if (invoiceIdAssigned === undefined) return;

	return invoiceIdAssigned
		? isNotNull(activityTable.invoiceId)
		: isNull(activityTable.invoiceId);
}

export const activityRouter = {
	list: authed.activity.list.handler(async ({ context: ctx, input }) => {
		const limit = input.limit ?? DEFAULT_LIST_LIMIT;
		const { assigned, invoiceId, clientId, cursor } = input;

		const { items: activities, nextCursor } = await paginate({
			db: ctx.db,
			table: activityTable,
			orderBy: [
				{ column: activityTable.date, direction: "desc" },
				{ column: activityTable.startTime, direction: "desc" }
			],
			limit,
			cursor,
			query: (page) =>
				ctx.owned.activity.findMany({
					columns: defaultActivityColumns,
					with: defaultActivityWith,
					where: and(
						invoiceId !== undefined
							? eq(activityTable.invoiceId, invoiceId)
							: getInvoiceIdWhereCondition(assigned),
						clientId !== undefined
							? eq(activityTable.clientId, clientId)
							: undefined,
						page.where
					),
					orderBy: page.orderBy,
					limit: page.limit
				})
		});

		return {
			activities,
			nextCursor
		};
	}),
	// The dashboard "Unbilled" list: all-time, oldest-first, infinite-scrolled.
	unbilledList: authed.activity.unbilledList.handler(
		async ({ context: ctx, input }) => {
			const limit = input.limit ?? DEFAULT_UNBILLED_PAGE_SIZE;

			const { items: activities, nextCursor } = await paginate({
				db: ctx.db,
				table: activityTable,
				orderBy: [
					{ column: activityTable.date, direction: "asc" },
					{ column: activityTable.startTime, direction: "asc" }
				],
				limit,
				cursor: input.cursor,
				query: (page) =>
					ctx.owned.activity.findMany({
						columns: unbilledActivityColumns,
						with: unbilledActivityWith,
						where: and(unbilledActivityWhere(ctx.db), page.where),
						orderBy: page.orderBy,
						limit: page.limit
					})
			});

			return { activities, nextCursor };
		}
	),
	// Count + grand total for the whole unbilled set, computed by running every
	// unbilled activity through the single billing path — never summed from the
	// loaded pages, so the header stays correct regardless of how far the user
	// has scrolled.
	unbilledSummary: authed.activity.unbilledSummary.handler(
		async ({ context: ctx }) => {
			const activities = await ctx.owned.activity.findMany({
				columns: { ...defaultActivityColumns, groupSize: true },
				with: defaultActivityWith,
				where: unbilledActivityWhere(ctx.db)
			});

			const owner = await ctx.db.query.user.findFirst({
				where: eq(user.id, ctx.session.user.id),
				columns: { transitRatePerKm: true }
			});

			const rateContext = {
				userTransitRatePerKm: Number(
					owner?.transitRatePerKm ?? DEFAULT_TRANSIT_RATE
				)
			};

			const total = getTotalCostOfActivities(activities, rateContext, {
				forDisplay: true
			});

			return { count: activities.length, total };
		}
	),
	pending: authed.activity.pending.handler(async ({ context: ctx }) => {
		const activities = await ctx.owned.activity.findMany({
			columns: defaultActivityColumns,
			with: defaultActivityWith,
			where: isNull(activityTable.invoiceId)
		});

		const groupedActivities = activities.reduce<
			Record<string, typeof activities>
		>((acc, activity) => {
			const clientName = activity.client?.name;
			if (!clientName) return acc;

			if (!acc[clientName]) {
				acc[clientName] = [];
			}

			// Add the activity to the appropriate group
			acc[clientName].push(activity);

			return acc;
		}, {});

		return groupedActivities;
	}),
	byDateRange: authed.activity.byDateRange.handler(
		async ({ context: ctx, input }) => {
			const activities = await ctx.owned.activity.findMany({
				columns: {
					...defaultActivityColumns,
					invoiceId: true
				},
				with: defaultActivityWith,
				where: and(
					gte(activityTable.date, input.startDate),
					lt(activityTable.date, input.endDate)
				),
				orderBy: [asc(activityTable.date), asc(activityTable.startTime)]
			});

			return activities;
		}
	),
	byId: authed.activity.byId.handler(async ({ context: ctx, input }) => {
		const activity = await ctx.owned.activity.findFirst({
			columns: byIdActivityColumns,
			with: byIdActivityWith,
			where: eq(activityTable.id, input.id)
		});

		if (!activity) {
			throw new ORPCError("NOT_FOUND");
		}

		return activity;
	}),
	forInvoice: authed.activity.forInvoice.handler(
		async ({ context: ctx, input }) => {
			const activities = await ctx.owned.activity.findMany({
				columns: defaultActivityColumns,
				with: defaultActivityWith,
				where: eq(activityTable.invoiceId, input.invoiceId)
			});

			return { activities };
		}
	),
	add: authed.activity.add.handler(async ({ context: ctx, input }) => {
		const { activity: inputActivity } = input;
		const { transportItems, ...activityData } = inputActivity;

		const startTime = activityData.startTime
			? parseUtcTime(activityData.startTime)
			: undefined;
		const endTime = activityData.endTime
			? parseUtcTime(activityData.endTime)
			: undefined;

		const conflicting = await checkActivityOverlap(ctx.db, {
			date: activityData.date,
			startTime,
			endTime,
			ownerId: ctx.session.user.id
		});

		if (conflicting) {
			throw new ORPCError("CONFLICT", {
				message: formatOverlapError(conflicting)
			});
		}

		await ctx.owned.client.assert(activityData.clientId);
		await ctx.owned.supportItem.assert(activityData.supportItemId);

		const activity = await ctx.db.transaction(async (tx) => {
			const [created] = await tx
				.insert(activityTable)
				.values({
					...activityData,
					startTime,
					endTime,
					transitDistance: activityData.transitDistance || undefined,
					transitDuration: activityData.transitDuration || undefined,
					ownerId: ctx.session.user.id
				})
				.returning();

			const createdItems =
				transportItems && transportItems.length > 0
					? await tx
							.insert(activityTransportItem)
							.values(
								transportItems.map((item) => ({
									activityId: created.id,
									type: item.type,
									amount: toDecimal(item.amount),
									note: item.note
								}))
							)
							.returning()
					: [];

			return { ...created, transportItems: createdItems };
		});

		return activity;
	}),
	modify: authed.activity.modify.handler(async ({ context: ctx, input }) => {
		const { transportItems, ...activityData } = input.activity;

		const startTime = activityData.startTime
			? parseUtcTime(activityData.startTime)
			: undefined;
		const endTime = activityData.endTime
			? parseUtcTime(activityData.endTime)
			: undefined;

		const conflicting = await checkActivityOverlap(ctx.db, {
			date: activityData.date,
			startTime,
			endTime,
			ownerId: ctx.session.user.id,
			excludeActivityId: input.id
		});

		if (conflicting) {
			throw new ORPCError("CONFLICT", {
				message: formatOverlapError(conflicting)
			});
		}

		await ctx.owned.activity.assert(input.id);
		await ctx.owned.activity.assertNoneOnLockedInvoice([input.id]);
		await ctx.owned.client.assert(activityData.clientId);
		await ctx.owned.supportItem.assert(activityData.supportItemId);

		const activity = await ctx.db.transaction(async (tx) => {
			// Delete existing transport items and recreate
			if (transportItems !== undefined) {
				await tx
					.delete(activityTransportItem)
					.where(eq(activityTransportItem.activityId, input.id));
			}

			const [updated] = await tx
				.update(activityTable)
				.set({
					...activityData,
					startTime,
					endTime,
					// Blanked out means the Activity has no Provider Travel, so clear it
					// rather than leaving the previous value in place.
					transitDistance: activityData.transitDistance || null,
					transitDuration: activityData.transitDuration || null
				})
				.where(eq(activityTable.id, input.id))
				.returning();

			if (!updated) {
				throw new ORPCError("NOT_FOUND");
			}

			if (transportItems && transportItems.length > 0) {
				await tx.insert(activityTransportItem).values(
					transportItems.map((item) => ({
						activityId: updated.id,
						type: item.type,
						amount: toDecimal(item.amount),
						note: item.note
					}))
				);
			}

			const items = await tx
				.select()
				.from(activityTransportItem)
				.where(eq(activityTransportItem.activityId, updated.id));

			return { ...updated, transportItems: items };
		});

		return { activity };
	}),
	delete: authed.activity.delete.handler(async ({ context: ctx, input }) => {
		await ctx.owned.activity.assert(input.id);
		await ctx.owned.activity.assertNoneOnLockedInvoice([input.id]);

		const [activity] = await ctx.db
			.delete(activityTable)
			.where(eq(activityTable.id, input.id))
			.returning({ id: activityTable.id });

		if (!activity) {
			throw new ORPCError("NOT_FOUND");
		}

		return true;
	}),
	bulkAdd: authed.activity.bulkAdd.handler(async ({ context: ctx, input }) => {
		const { activities: inputActivities, autoCreateTrip } = input;

		if (inputActivities.length === 0) {
			return { activities: [], tripId: null };
		}

		const clientIds = [...new Set(inputActivities.map((a) => a.clientId))];
		const supportItemIds = [
			...new Set(inputActivities.map((a) => a.supportItemId))
		];
		for (const clientId of clientIds) {
			await ctx.owned.client.assert(clientId);
		}
		for (const supportItemId of supportItemIds) {
			await ctx.owned.supportItem.assert(supportItemId);
		}

		const groupSizeSupportItemIds = [
			...new Set(
				inputActivities
					.filter((activity) => activity.groupSize !== undefined)
					.map((activity) => activity.supportItemId)
			)
		];

		if (groupSizeSupportItemIds.length > 0) {
			const groupSupportItems = await ctx.owned.supportItem.findMany({
				where: and(
					inArray(supportItem.id, groupSizeSupportItemIds),
					eq(supportItem.isGroup, true)
				)
			});

			if (groupSupportItems.length !== groupSizeSupportItemIds.length) {
				throw new ORPCError("BAD_REQUEST", {
					message: "groupSize can only be set for group support items"
				});
			}
		}

		// Parse and validate all activities
		const parsedActivities: ActivityDraft[] = inputActivities.map(
			(activity) => ({
				clientId: activity.clientId,
				supportItemId: activity.supportItemId,
				date: activity.date,
				startTime: activity.startTime
					? parseUtcTime(activity.startTime)
					: undefined,
				endTime: activity.endTime ? parseUtcTime(activity.endTime) : undefined,
				groupSize: activity.groupSize,
				transitDistance: activity.transitDistance || undefined,
				transitDuration: activity.transitDuration || undefined,
				transportItems: activity.transportItems
			})
		);

		// Sort by start time for contiguity check
		const sorted = [...parsedActivities].sort((a, b) => {
			if (!a.startTime || !b.startTime) return 0;
			return a.startTime.getTime() - b.startTime.getTime();
		});

		const { activities, tripId } = await ctx.db.transaction((tx) =>
			createActivityBatch(tx, ctx.session.user.id, sorted, (created) => {
				// A lone Activity forms no Trip but still drives home → Client →
				// home, so it bills the standalone return trip - the same travel it
				// would get from Promotion or from being dropped out of a Trip.
				// Transit entered by hand stays untouched.
				if (created.length === 1) {
					const [only] = created;
					const handEntered =
						Number(only.transitDistance ?? 0) > 0 ||
						Number(only.transitDuration ?? 0) > 0;

					return handEntered ? null : { activities: created, legs: [] };
				}

				// A manually entered day only becomes a Trip when its Activities
				// run back to back (end time equals the next start time); anything
				// else keeps the transit that was entered by hand.
				if (
					!autoCreateTrip ||
					created.length < 2 ||
					!created.every((a) => a.startTime && a.endTime)
				) {
					return null;
				}

				const isContiguous = created.every((activity, index) => {
					if (index === 0) return true;
					const prevActivity = created[index - 1];
					if (!prevActivity.endTime || !activity.startTime) return false;
					// Check if end time of previous equals start time of current
					return (
						format(utcDate(prevActivity.endTime), "HH:mm") ===
						format(utcDate(activity.startTime), "HH:mm")
					);
				});
				if (!isContiguous) return null;

				// Inter-client legs of a manually entered day derive from each
				// Client's stored distance - see ADR 0002.
				const legs = [];
				for (let i = 0; i < created.length - 1; i++) {
					const toActivity = created[i + 1];
					legs.push({
						fromActivityId: created[i].id,
						toActivityId: toActivity.id,
						distance: Number(toActivity.client?.distanceToClient ?? 0),
						duration: Number(toActivity.client?.travelTimeToClient ?? 0)
					});
				}

				return { activities: created, legs };
			})
		);

		return { activities, tripId };
	})
};
