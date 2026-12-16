import {
	billableTravelDuration,
	defaultTravelDuration
} from "@melvin/domain/log-utils";
import {
	LogRuleError,
	OPEN_SESSION_EDIT_MESSAGE,
	assertCanChangeParticipants,
	assertEndsSameDayAfterStart,
	handoverGapMinutes,
	dayWindow as dayWindowOf,
	instantOnSessionDay,
	isOnDay,
	isStale,
	participantsAfterChange,
	resolveStart
} from "@melvin/domain/log/log-rules";
import {
	LEGACY_TIME_ZONE,
	dayKeyIn,
	instantOf
} from "@melvin/domain/log/log-time";
import {
	assertSupportItemsFit,
	handoverLegs,
	promotableDay,
	promotedActivities,
	supportItemsForSessions
} from "@melvin/domain/log/promotion";
import {
	client as clientTable,
	supportItem,
	toDecimal,
	user as userTable,
	workSession,
	workSessionParticipant,
	workSessionTransportItem,
	type ActivityTransportType,
	type DbExecutor
} from "@melvin/db";
import {
	and,
	asc,
	eq,
	exists,
	gte,
	inArray,
	isNull,
	lt,
	ne
} from "drizzle-orm";
import { ownedDb } from "../owned";
import {
	createActivityBatch,
	type CreatedActivity
} from "../activity-creation";
import { type ParticipantChangeSchema } from "@melvin/contract/log-schema";
import { ORPCError } from "@orpc/server";
import { authed } from "../orpc";

const ERROR_CODE = {
	invalid: "BAD_REQUEST",
	conflict: "CONFLICT",
	not_found: "NOT_FOUND"
} as const;

/** Runs `rule`, answering a broken Log rule with the matching API error. */
function enforce<T>(rule: () => T): T {
	try {
		return rule();
	} catch (error) {
		if (error instanceof LogRuleError) {
			throw new ORPCError(ERROR_CODE[error.kind], {
				message: error.message || undefined,
				cause: error
			});
		}
		throw error;
	}
}

// A Session's participants have no natural order - the join table is keyed by
// (Session, Client) - so every read orders them by clientId. Promotion treats
// the first as the Session's primary participant (the Activity that carries
// the captured transport and joins the Trip), and that choice has to be the
// same on every read of the same Session.
const participantsOrdered = {
	columns: { clientId: true },
	with: { client: { columns: { name: true } } },
	orderBy: asc(workSessionParticipant.clientId)
} as const;

const transportItemColumns = {
	id: true,
	type: true,
	amount: true,
	note: true
} as const;

const workSessionQuery = {
	columns: {
		id: true,
		startAt: true,
		endAt: true,
		timeZone: true,
		precededByWorkSessionId: true,
		handoverType: true,
		interClientDistance: true,
		interClientDuration: true,
		updatedAt: true
	},
	with: {
		participants: participantsOrdered,
		transportItems: { columns: transportItemColumns }
	}
} as const;

type LogContext = {
	db: DbExecutor;
	owned: ReturnType<typeof ownedDb>;
	session: { user: { id: string } };
};

const dayWindow = (date: Date) => {
	const { from, to } = dayWindowOf(date);
	return and(gte(workSession.startAt, from), lt(workSession.startAt, to));
};

/** Reads a Session by id in the shape every Log procedure returns. */
async function loadSession(db: DbExecutor, id: string) {
	const loaded = await db.query.workSession.findFirst({
		...workSessionQuery,
		where: eq(workSession.id, id)
	});
	if (!loaded) throw new ORPCError("NOT_FOUND");
	return loaded;
}

async function insertParticipants(
	db: DbExecutor,
	workSessionId: string,
	clientIds: string[]
) {
	if (clientIds.length === 0) return;
	await db
		.insert(workSessionParticipant)
		.values(clientIds.map((clientId) => ({ workSessionId, clientId })));
}

/** The Session as it currently stands - what a dropped stale write returns. */
async function readBack(ctx: LogContext, id: string) {
	const current = await ctx.owned.workSession.findFirst({
		...workSessionQuery,
		where: eq(workSession.id, id)
	});
	if (!current) throw new ORPCError("NOT_FOUND");
	return current;
}

// Shared by recordTrip (a DISTANCE item in km) and recordCost (flat Transport
// Expenses). Idempotent on the client-generated item id for offline replays.
async function createTransportItem(
	ctx: LogContext,
	item: {
		id?: string;
		workSessionId: string;
		type: ActivityTransportType;
		amount: number;
		note?: string;
	}
) {
	await ctx.owned.workSession.assert(item.workSessionId);

	const returned = {
		id: workSessionTransportItem.id,
		type: workSessionTransportItem.type,
		amount: workSessionTransportItem.amount,
		note: workSessionTransportItem.note
	};

	if (item.id) {
		const [existing] = await ctx.db
			.select(returned)
			.from(workSessionTransportItem)
			.innerJoin(
				workSession,
				eq(workSessionTransportItem.workSessionId, workSession.id)
			)
			.where(
				and(
					eq(workSessionTransportItem.id, item.id),
					eq(workSession.ownerId, ctx.session.user.id)
				)
			)
			.limit(1);
		// A replayed capture that already synced is a no-op, never a duplicate.
		if (existing) return existing;
	}

	const [created] = await ctx.db
		.insert(workSessionTransportItem)
		.values({
			id: item.id,
			workSessionId: item.workSessionId,
			type: item.type,
			amount: toDecimal(item.amount),
			note: item.note
		})
		.returning(returned);
	return created;
}

// A composition change is an In-Place Handover: the current Session closes at
// the pivot instant and a new one opens at the same instant carrying the
// existing Client(s) plus/minus one - producing the correct per-composition
// split. No driving is recorded: nobody moved.
async function splitAtPivot(
	ctx: LogContext,
	input: ParticipantChangeSchema,
	change: "add" | "remove"
) {
	if (input.newWorkSessionId) {
		const replayed = await ctx.owned.workSession.findFirst({
			...workSessionQuery,
			where: eq(workSession.id, input.newWorkSessionId)
		});
		if (replayed) return replayed;
	}

	const session = await ctx.owned.workSession.findFirst({
		columns: {
			id: true,
			startAt: true,
			endAt: true,
			timeZone: true,
			ownerId: true,
			updatedAt: true
		},
		with: { participants: participantsOrdered },
		where: eq(workSession.id, input.workSessionId)
	});
	if (!session) throw new ORPCError("NOT_FOUND");

	if (isStale(session, input.updatedAt)) return readBack(ctx, session.id);

	const pivot =
		input.pivotAt ?? instantOnSessionDay(session, input.at as string);
	enforce(() => assertCanChangeParticipants(session, pivot));

	const clientIds = enforce(() =>
		participantsAfterChange(
			session.participants.map((p) => p.clientId),
			input.clientId,
			change
		)
	);

	return ctx.db.transaction(async (tx) => {
		await tx
			.update(workSession)
			.set({ endAt: pivot, updatedAt: input.updatedAt })
			.where(eq(workSession.id, session.id));

		const [created] = await tx
			.insert(workSession)
			.values({
				id: input.newWorkSessionId,
				ownerId: session.ownerId,
				startAt: pivot,
				timeZone: session.timeZone,
				precededByWorkSessionId: session.id,
				handoverType: "IN_PLACE",
				updatedAt: input.updatedAt
			})
			.returning({ id: workSession.id });
		await insertParticipants(tx, created.id, clientIds);

		return loadSession(tx, created.id);
	});
}

export const logRouter = {
	start: authed.log.start.handler(async ({ context: ctx, input }) => {
		for (const clientId of input.clientIds) {
			await ctx.owned.client.assert(clientId);
		}

		// Offline replay: a start that already synced is a no-op, so a
		// delayed duplicate upload never re-runs the handover below.
		if (input.id) {
			const existing = await ctx.owned.workSession.findFirst({
				...workSessionQuery,
				where: eq(workSession.id, input.id)
			});
			if (existing) return existing;
		}

		const { startAt, timeZone } = resolveStart(input);

		// At most one Open Session per Provider: starting the next Client
		// auto-closes the previous at the moment the new one begins, which
		// has to fall on the open Session's own day.
		const open = await ctx.owned.workSession.findFirst({
			columns: { id: true, startAt: true, timeZone: true },
			where: isNull(workSession.endAt)
		});

		if (open) {
			const sameDay =
				dayKeyIn(open.startAt, open.timeZone) ===
				dayKeyIn(startAt, open.timeZone);
			if (!sameDay || open.startAt > startAt) {
				throw new ORPCError("CONFLICT", {
					message:
						"An Open Session can't be closed at this start time - end it with the right time first"
				});
			}
		}

		return ctx.db.transaction(async (tx) => {
			if (open) {
				await tx
					.update(workSession)
					// Stamped with the new Session's tap time so a later-queued
					// stamped write to the auto-closed Session isn't dropped as
					// stale by last-write-wins.
					.set({ endAt: startAt, updatedAt: input.updatedAt })
					.where(eq(workSession.id, open.id));
			}

			const [created] = await tx
				.insert(workSession)
				.values({
					id: input.id,
					ownerId: ctx.session.user.id,
					startAt,
					timeZone,
					updatedAt: input.updatedAt
				})
				.returning({ id: workSession.id });
			await insertParticipants(tx, created.id, input.clientIds);

			return loadSession(tx, created.id);
		});
	}),

	end: authed.log.end.handler(async ({ context: ctx, input }) => {
		const session = await ctx.owned.workSession.findFirst({
			columns: { id: true, startAt: true, timeZone: true, updatedAt: true },
			where: eq(workSession.id, input.id)
		});
		if (!session) throw new ORPCError("NOT_FOUND");

		if (isStale(session, input.updatedAt)) return readBack(ctx, input.id);

		const endAt =
			input.endAt ?? instantOnSessionDay(session, input.endTime as string);
		enforce(() =>
			assertEndsSameDayAfterStart(session.startAt, endAt, session.timeZone)
		);

		const [updated] = await ctx.db
			.update(workSession)
			.set({ endAt, updatedAt: input.updatedAt })
			.where(eq(workSession.id, session.id))
			.returning({ id: workSession.id });
		if (!updated) throw new ORPCError("NOT_FOUND");

		return loadSession(ctx.db, updated.id);
	}),

	edit: authed.log.edit.handler(async ({ context: ctx, input }) => {
		for (const clientId of input.clientIds) {
			await ctx.owned.client.assert(clientId);
		}

		// Raw (unscoped) read by design: the upsert must distinguish "exists
		// but unowned" (NOT_FOUND) from "absent, safe to create with this
		// client-generated id" - ctx.owned can't express that.
		const existing = await ctx.db.query.workSession.findFirst({
			columns: { id: true, ownerId: true, updatedAt: true, timeZone: true },
			where: eq(workSession.id, input.id)
		});
		if (existing && existing.ownerId !== ctx.session.user.id) {
			throw new ORPCError("NOT_FOUND");
		}

		if (existing && isStale(existing, input.updatedAt)) {
			return readBack(ctx, input.id);
		}

		// A wall-clock edit keeps the Session's own timezone.
		const { startAt, timeZone } = resolveStart(
			input,
			existing?.timeZone ?? LEGACY_TIME_ZONE
		);
		const endAt =
			input.startAt !== undefined
				? (input.endAt ?? null)
				: input.endTime
					? instantOf(dayKeyIn(startAt, timeZone), input.endTime, timeZone)
					: null;
		if (endAt) {
			enforce(() => assertEndsSameDayAfterStart(startAt, endAt, timeZone));
		}

		// At most one Open Session per Provider: an edit that leaves this
		// Session Open (or backfills a new Open one) must not create a second.
		if (!endAt) {
			const open = await ctx.owned.workSession.findFirst({
				columns: { id: true },
				where: and(isNull(workSession.endAt), ne(workSession.id, input.id))
			});
			if (open) {
				throw new ORPCError("CONFLICT", {
					message: OPEN_SESSION_EDIT_MESSAGE
				});
			}
		}

		const data = { startAt, endAt, timeZone, updatedAt: input.updatedAt };

		const transportItems = input.transportItems?.map((item) => ({
			...item,
			amount: toDecimal(item.amount)
		}));

		return ctx.db.transaction(async (tx) => {
			if (existing) {
				await tx
					.delete(workSessionParticipant)
					.where(eq(workSessionParticipant.workSessionId, existing.id));
				// Full-replace when provided; omitting the field leaves the
				// captured trips and costs alone.
				if (transportItems) {
					await tx
						.delete(workSessionTransportItem)
						.where(eq(workSessionTransportItem.workSessionId, existing.id));
				}
				await tx
					.update(workSession)
					.set(data)
					.where(eq(workSession.id, existing.id));
			} else {
				await tx.insert(workSession).values({
					...data,
					id: input.id,
					ownerId: ctx.session.user.id
				});
			}

			await insertParticipants(tx, input.id, input.clientIds);
			if (transportItems?.length) {
				await tx
					.insert(workSessionTransportItem)
					.values(
						transportItems.map((item) => ({ ...item, workSessionId: input.id }))
					);
			}

			return loadSession(tx, input.id);
		});
	}),

	delete: authed.log.delete.handler(async ({ context: ctx, input }) => {
		// Scoped deleteMany keeps this idempotent for offline replays and a
		// no-op against other Providers' Sessions.
		await ctx.db
			.delete(workSession)
			.where(ctx.owned.workSession.where(eq(workSession.id, input.id)));
		return true;
	}),

	addParticipant: authed.log.addParticipant.handler(
		async ({ context: ctx, input }) => {
			await ctx.owned.client.assert(input.clientId);
			return splitAtPivot(ctx, input, "add");
		}
	),

	removeParticipant: authed.log.removeParticipant.handler(
		async ({ context: ctx, input }) => {
			return splitAtPivot(ctx, input, "remove");
		}
	),

	captureHandover: authed.log.captureHandover.handler(
		async ({ context: ctx, input }) => {
			const session = await ctx.owned.workSession.findFirst({
				columns: { id: true, startAt: true, timeZone: true, updatedAt: true },
				where: eq(workSession.id, input.workSessionId)
			});
			const preceding = await ctx.owned.workSession.findFirst({
				columns: { id: true, startAt: true, endAt: true, timeZone: true },
				where: eq(workSession.id, input.precededByWorkSessionId)
			});
			if (!session || !preceding) {
				throw new ORPCError("NOT_FOUND");
			}
			const gapMinutes = enforce(() => handoverGapMinutes(preceding, session));

			const isTravel = input.handoverType === "TRAVEL";

			const stale = isStale(session, input.updatedAt);
			if (!stale) {
				await ctx.db
					.update(workSession)
					.set({
						precededByWorkSessionId: preceding.id,
						handoverType: input.handoverType,
						interClientDistance: isTravel
							? toDecimal(input.interClientDistance)
							: null,
						interClientDuration: isTravel
							? toDecimal(input.interClientDuration ?? null)
							: null,
						updatedAt: input.updatedAt
					})
					.where(eq(workSession.id, session.id));
			}
			const stored = stale
				? await readBack(ctx, session.id)
				: await loadSession(ctx.db, session.id);

			// The gap between the two stamped times is known here, so surface the
			// pre-fill and the fits-the-gap warning to the capture UI. Warn, never
			// block - the billable clamp is applied at Promotion. Computed from the
			// row as stored, so a dropped stale replay reports what actually won.
			const { exceedsGap } = billableTravelDuration(
				stored.interClientDuration === null
					? null
					: Number(stored.interClientDuration),
				gapMinutes
			);

			return {
				workSession: stored,
				gapMinutes,
				defaultDuration: defaultTravelDuration(gapMinutes),
				exceedsGap
			};
		}
	),

	recordTrip: authed.log.recordTrip.handler(async ({ context: ctx, input }) => {
		return createTransportItem(ctx, {
			id: input.id,
			workSessionId: input.workSessionId,
			type: "DISTANCE",
			amount: input.distance,
			note: input.note
		});
	}),

	recordCost: authed.log.recordCost.handler(async ({ context: ctx, input }) => {
		return createTransportItem(ctx, input);
	}),

	// Day-atomic Promotion: every captured Session becomes a Pending Activity
	// (group Sessions mirrored per participant sharing a groupSize) and the
	// day's Handover links assemble into a Trip whose inter-client legs bill
	// the captured distances. Consumed Sessions are deleted - the Log is a
	// pure capture layer and the Activity/Invoice world is the source of truth.
	promoteDay: authed.log.promoteDay.handler(async ({ context: ctx, input }) => {
		const sessions = (
			await ctx.owned.workSession.findMany({
				columns: {
					id: true,
					startAt: true,
					endAt: true,
					timeZone: true,
					precededByWorkSessionId: true,
					handoverType: true,
					interClientDistance: true,
					interClientDuration: true
				},
				with: {
					participants: participantsOrdered,
					transportItems: {
						columns: { type: true, amount: true, note: true }
					}
				},
				where: dayWindow(input.date),
				orderBy: asc(workSession.startAt)
			})
		).filter(isOnDay(input.date));

		const closed = enforce(() => promotableDay(sessions));

		const user = await ctx.db.query.user.findFirst({
			columns: { defaultSupportItemId: true, defaultGroupSupportItemId: true },
			where: eq(userTable.id, ctx.session.user.id)
		});
		if (!user) throw new ORPCError("NOT_FOUND");

		const supportItemIdBySession = enforce(() =>
			supportItemsForSessions(sessions, user, input.supportItemOverrides)
		);

		const supportItems = await ctx.owned.supportItem.findMany({
			columns: { id: true, isGroup: true },
			where: inArray(supportItem.id, [
				...new Set(supportItemIdBySession.values())
			])
		});
		enforce(() =>
			assertSupportItemsFit(
				sessions,
				supportItemIdBySession,
				new Map(supportItems.map((item) => [item.id, item]))
			)
		);

		const legPlans = handoverLegs(closed);
		const { activities: drafts, primarySessionIdByIndex } = enforce(() =>
			promotedActivities(closed, supportItemIdBySession, input.date)
		);

		return ctx.db.transaction(async (tx) => {
			// Provider Travel bills once per Session, on the primary Activity:
			// mirrors never join the Trip. Home legs derive from the Clients'
			// stored distances through the same allocation engine as manually
			// assembled days.
			const { activities, tripId } = await createActivityBatch(
				tx,
				ctx.session.user.id,
				drafts,
				(created) => {
					const primaryBySessionId = new Map<string, CreatedActivity>();
					created.forEach((activity, index) => {
						const sessionId = primarySessionIdByIndex.get(index);
						if (sessionId) primaryBySessionId.set(sessionId, activity);
					});

					const legs = legPlans.flatMap((leg) => {
						const from = primaryBySessionId.get(leg.fromSessionId);
						const to = primaryBySessionId.get(leg.toSessionId);
						if (!from || !to) return []; // unreachable: legs link loaded sessions
						return [
							{
								fromActivityId: from.id,
								toActivityId: to.id,
								distance: leg.distance,
								duration: leg.duration
							}
						];
					});

					return { activities: [...primaryBySessionId.values()], legs };
				}
			);

			if (sessions.length > 0) {
				await tx.delete(workSession).where(
					inArray(
						workSession.id,
						sessions.map((session) => session.id)
					)
				);
			}

			return { activityIds: activities.map((a) => a.id), tripId };
		});
	}),

	// The per-Client sections of the Log tab, mirroring the notes-app habit.
	// Every active Client keeps a section - standing scaffolding - even with no
	// current Sessions; a group Session appears under each of its participants.
	// A deactivated Client keeps their section while unpromoted Sessions remain,
	// so captured work never silently disappears from the Log.
	listByClient: authed.log.listByClient.handler(async ({ context: ctx }) => {
		const clients = await ctx.owned.client.findMany({
			columns: { id: true, name: true },
			where: (fields, { or }) =>
				or(
					eq(fields.active, true),
					exists(
						ctx.db
							.select({ clientId: workSessionParticipant.clientId })
							.from(workSessionParticipant)
							.where(eq(workSessionParticipant.clientId, fields.id))
					)
				),
			orderBy: asc(clientTable.name)
		});

		const sessions = await ctx.owned.workSession.findMany({
			...workSessionQuery,
			orderBy: asc(workSession.startAt)
		});

		return clients.map((client) => ({
			client,
			sessions: sessions.filter((session) =>
				session.participants.some((p) => p.clientId === client.id)
			)
		}));
	}),

	listByDay: authed.log.listByDay.handler(async ({ context: ctx, input }) => {
		const sessions = await ctx.owned.workSession.findMany({
			...workSessionQuery,
			where: dayWindow(input.date),
			orderBy: asc(workSession.startAt)
		});
		return sessions.filter(isOnDay(input.date));
	})
};
