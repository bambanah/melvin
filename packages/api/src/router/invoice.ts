import {
	displayInvoiceNo,
	invoiceCandidatesFromPaymentAmount
} from "@melvin/domain/invoice-utils";
import { buildInvoiceVersionContent } from "../invoice-version";
import { loadInvoiceForPdf } from "../pdf/pdf-generation";
import { standaloneTransitFields } from "@melvin/domain/trip-utils";
import { InvoiceSchema, totalGroupSize } from "@melvin/contract/invoice-schema";
import { amendFirst, ownedDb, paginate } from "../owned";
import { ORPCError } from "@orpc/server";
import { authed } from "../orpc";
import {
	activity as activityTable,
	client as clientTable,
	invoice as invoiceTable,
	invoiceVersion,
	supportItem,
	toDecimal,
	type Client,
	type DbExecutor,
	type Invoice,
	type InvoiceStatus
} from "@melvin/db";
import { and, count, desc, eq, inArray, or } from "drizzle-orm";
import { containsInsensitive } from "../sql";
import { parseUtcTime, utcDate } from "@melvin/domain/date-utils";
import { format } from "date-fns";
import { DEFAULT_LIST_LIMIT } from "./router.constants";

const defaultInvoiceColumns = {
	id: true,
	billTo: true,
	invoiceNo: true,
	date: true,
	status: true
} as const;

const defaultActivityColumns = {
	startTime: true,
	endTime: true,
	transitDistance: true,
	transitDuration: true,
	itemDistance: true,
	date: true
} as const;

const defaultInvoiceWith = {
	client: {
		columns: { name: true, number: true, id: true, invoiceEmail: true }
	},
	activities: {
		columns: defaultActivityColumns,
		with: { supportItem: true }
	}
} as const;

const versionColumns = {
	versionNumber: true,
	sentAt: true,
	paidAt: true,
	total: true,
	content: true
} as const;

type VersionRow = {
	versionNumber: number;
	sentAt: Date;
	paidAt: Date | null;
	total: string;
	content: unknown;
};

// The invoice row plus its versions, newest first, that every status
// transition returns to its UI caller. Shared so `send`/`amend`/`markPaid`/
// `unmarkPaid` can't drift apart.
async function invoiceWithVersions(db: DbExecutor, id: string) {
	const invoice = await db.query.invoice.findFirst({
		where: eq(invoiceTable.id, id),
		with: {
			versions: {
				columns: versionColumns,
				orderBy: desc(invoiceVersion.versionNumber)
			}
		}
	});

	if (!invoice) throw new ORPCError("NOT_FOUND");

	return invoice;
}

async function findInvoiceOrThrow(db: DbExecutor, id: string) {
	const [invoice] = await db
		.select()
		.from(invoiceTable)
		.where(eq(invoiceTable.id, id));

	if (!invoice) throw new ORPCError("NOT_FOUND");

	return invoice;
}

function latestVersion(db: DbExecutor, invoiceId: string) {
	return db.query.invoiceVersion.findFirst({
		where: eq(invoiceVersion.invoiceId, invoiceId),
		orderBy: desc(invoiceVersion.versionNumber)
	});
}

function parseVersion(invoiceNo: string, version: VersionRow) {
	const content =
		version.content && typeof version.content === "object"
			? (version.content as { backfilled?: boolean })
			: undefined;

	return {
		versionNumber: version.versionNumber,
		displayInvoiceNo: displayInvoiceNo(invoiceNo, version.versionNumber),
		sentAt: version.sentAt,
		paidAt: version.paidAt,
		total: Number(version.total),
		backfilled: content?.backfilled === true
	};
}

type ParsedInvoice<T> = Omit<T, "versions" | "date"> & {
	date: string;
} & (T extends { versions: VersionRow[] }
		? { versions: ReturnType<typeof parseVersion>[] }
		: unknown);

export function parseInvoice<
	T extends Partial<Invoice> & { versions?: VersionRow[] }
>(invoice: T): ParsedInvoice<T> {
	const { versions, ...rest } = invoice;

	return {
		...rest,
		date: format(new Date(invoice.date ?? Date.now()), "yyyy-MM-dd"),
		...(versions && {
			versions: versions
				.slice()
				.sort((a, b) => b.versionNumber - a.versionNumber)
				.map((version) => parseVersion(invoice.invoiceNo ?? "", version))
		})
	} as ParsedInvoice<T>;
}

const transitColumns = (client: Client | null) => {
	const { transitDistance, transitDuration } = standaloneTransitFields(client);

	return {
		transitDistance: toDecimal(transitDistance),
		transitDuration: toDecimal(transitDuration)
	};
};

const generateNestedWriteForActivities = (
	activitiesToCreate: InvoiceSchema["activitiesToCreate"],
	client: Client,
	ownerId: string,
	invoiceId: string
) =>
	activitiesToCreate.flatMap(
		({ supportItemId, groupClientIds, activities }) => {
			const groupSize =
				groupClientIds.length > 0 ? totalGroupSize(groupClientIds) : undefined;

			return activities.map((activity) => ({
				...activity,
				date: activity.date,
				startTime: parseUtcTime(activity.startTime),
				endTime: parseUtcTime(activity.endTime),
				clientId: client.id,
				// Each Activity created here stands alone - the invoice form builds no
				// Trips - so its Provider Travel is the return trip home → Client →
				// home, capped per leg.
				...transitColumns(client),
				supportItemId,
				groupSize,
				ownerId,
				invoiceId
			}));
		}
	);

const generateNestedWriteForGroupActivities = (
	activitiesToCreate: InvoiceSchema["activitiesToCreate"],
	ownerId: string,
	clients: Client[]
) =>
	activitiesToCreate.flatMap(
		({ supportItemId, groupClientIds, activities }) => {
			const groupSize = totalGroupSize(groupClientIds);

			return groupClientIds.flatMap((groupClientId) => {
				const client = clients.find((c) => c.id === groupClientId);

				return activities.map((activity) => ({
					...activity,
					supportItemId,
					date: activity.date,
					startTime: parseUtcTime(activity.startTime),
					endTime: parseUtcTime(activity.endTime),
					clientId: groupClientId,
					// As above: the mirrored Activity bills its own participant's return
					// trip. (Unlike a promoted group Session, where the day's travel
					// bills once - see `createActivityBatch`.)
					...transitColumns(client ?? null),
					groupSize,
					ownerId
				}));
			});
		}
	);

type RouterCtx = {
	owned: ReturnType<typeof ownedDb>;
	db: DbExecutor;
};

/**
 * Guard: a group support item on a row with no other participants can't be
 * billed (its rate would divide by 1). Both create and modify enforce this.
 */
const assertGroupRowsHaveParticipants = async (
	owned: RouterCtx["owned"],
	activitiesToCreate: InvoiceSchema["activitiesToCreate"]
) => {
	const soloRowSupportItemIds = [
		...new Set(
			activitiesToCreate
				.filter((activity) => activity.groupClientIds.length === 0)
				.map((activity) => activity.supportItemId)
		)
	];

	if (soloRowSupportItemIds.length === 0) return;

	const groupSupportItemsAmongSoloRows = await owned.supportItem.findMany({
		where: and(
			inArray(supportItem.id, soloRowSupportItemIds),
			eq(supportItem.isGroup, true)
		),
		columns: { id: true }
	});

	if (groupSupportItemsAmongSoloRows.length > 0) {
		throw new ORPCError("BAD_REQUEST", {
			message: "Group activities require at least one other participant"
		});
	}
};

/**
 * Guard: every supportItemId in activitiesToCreate must belong to the caller
 * before it's persisted onto an Activity row.
 */
const assertSupportItemsOwned = async (
	owned: RouterCtx["owned"],
	activitiesToCreate: InvoiceSchema["activitiesToCreate"]
) => {
	const supportItemIds = [
		...new Set(activitiesToCreate.map((activity) => activity.supportItemId))
	];

	await Promise.all(supportItemIds.map((id) => owned.supportItem.assert(id)));
};

/**
 * Validate group rows and fan out one mirrored (pending) activity per other
 * participant. Shared by create and modify so the invoice edit flow — which
 * renders the same participant UI — can't persist a group primary with a
 * `groupSize` but no sibling activities.
 */
const createGroupMirrorActivities = async (
	ctx: RouterCtx,
	db: DbExecutor,
	inputInvoice: InvoiceSchema,
	ownerId: string
) => {
	const groupActivitiesToCreate = inputInvoice.activitiesToCreate.filter(
		(activity) => activity.groupClientIds.length > 0
	);

	if (groupActivitiesToCreate.length === 0) return;

	for (const activity of groupActivitiesToCreate) {
		if (
			new Set(activity.groupClientIds).size !== activity.groupClientIds.length
		) {
			throw new ORPCError("BAD_REQUEST", {
				message: "Group participants must be distinct"
			});
		}

		if (activity.groupClientIds.includes(inputInvoice.clientId)) {
			throw new ORPCError("BAD_REQUEST", {
				message: "The primary client cannot also be a group participant"
			});
		}
	}

	const allGroupClientIds = groupActivitiesToCreate.flatMap(
		(activity) => activity.groupClientIds
	);

	const clients = await ctx.owned.client.findMany({
		where: inArray(clientTable.id, allGroupClientIds)
	});

	if (clients.length !== new Set(allGroupClientIds).size) {
		throw new ORPCError("NOT_FOUND", {
			message: "One or more group clients not found"
		});
	}

	const rows = generateNestedWriteForGroupActivities(
		groupActivitiesToCreate,
		ownerId,
		clients
	);

	if (rows.length > 0) await db.insert(activityTable).values(rows);
};

/** Moves `activityIds` onto the invoice and inserts `activitiesToCreate`. */
async function attachActivities(
	db: DbExecutor,
	invoiceId: string,
	activityIds: string[] | undefined,
	activitiesToCreate: (typeof activityTable.$inferInsert)[]
) {
	if (activityIds && activityIds.length > 0) {
		await db
			.update(activityTable)
			.set({ invoiceId })
			.where(inArray(activityTable.id, activityIds));
	}

	if (activitiesToCreate.length > 0) {
		await db.insert(activityTable).values(activitiesToCreate);
	}
}

/**
 * Shared scaffolding for the bulk id-list transitions (`send`, `markPaid`,
 * `unmarkPaid`): per id, assert ownership, run `work` in its own transaction,
 * and return the parsed invoices. Each transition supplies only its inner
 * transactional body.
 */
async function transitionInvoices<
	T extends Partial<Invoice> & { versions?: VersionRow[] }
>(
	ctx: RouterCtx,
	ids: string[],
	work: (tx: DbExecutor, id: string) => Promise<T>
) {
	const invoices: T[] = [];

	for (const id of ids) {
		await ctx.owned.invoice.assert(id);
		invoices.push(await ctx.db.transaction((tx) => work(tx, id)));
	}

	return { invoices: invoices.map((invoice) => parseInvoice(invoice)) };
}

/**
 * `markPaid` / `unmarkPaid`: both re-check the source status, stamp (or clear)
 * `paidAt` on the invoice and its latest version, and flip the status. They
 * differ only in the required source status, the target status, the `paidAt`
 * value, and the conflict message.
 */
function setPaidState(
	ctx: RouterCtx,
	ids: string[],
	opts: {
		from: InvoiceStatus;
		to: InvoiceStatus;
		paidAt: Date | null;
		conflictMessage: (invoiceNo: string) => string;
	}
) {
	return transitionInvoices(ctx, ids, async (tx, id) => {
		const existing = await findInvoiceOrThrow(tx, id);

		if (existing.status !== opts.from) {
			throw new ORPCError("CONFLICT", {
				message: opts.conflictMessage(existing.invoiceNo)
			});
		}

		const latest = await latestVersion(tx, id);

		if (latest) {
			await tx
				.update(invoiceVersion)
				.set({ paidAt: opts.paidAt })
				.where(eq(invoiceVersion.id, latest.id));
		}

		await tx
			.update(invoiceTable)
			.set({ status: opts.to, paidAt: opts.paidAt })
			.where(eq(invoiceTable.id, id));

		return invoiceWithVersions(tx, id);
	});
}

export const invoiceRouter = {
	list: authed.invoice.list.handler(async ({ context: ctx, input }) => {
		const limit = input.limit ?? DEFAULT_LIST_LIMIT;
		const { cursor, status, clientId, search } = input;

		const { items: invoices, nextCursor } = await paginate({
			db: ctx.db,
			table: invoiceTable,
			orderBy: [
				{ column: invoiceTable.status, direction: "asc" },
				{ column: invoiceTable.createdAt, direction: "desc" }
			],
			limit,
			cursor,
			query: (page) =>
				ctx.owned.invoice.findMany({
					columns: defaultInvoiceColumns,
					with: {
						...defaultInvoiceWith,
						versions: {
							columns: versionColumns,
							orderBy: desc(invoiceVersion.versionNumber),
							limit: 1
						}
					},
					where: and(
						status ? inArray(invoiceTable.status, status) : undefined,
						clientId ? eq(invoiceTable.clientId, clientId) : undefined,
						search
							? or(
									containsInsensitive(invoiceTable.invoiceNo, search),
									inArray(
										invoiceTable.clientId,
										ctx.db
											.select({ id: clientTable.id })
											.from(clientTable)
											.where(containsInsensitive(clientTable.name, search))
									)
								)
							: undefined,
						page.where
					),
					orderBy: page.orderBy,
					limit: page.limit
				})
		});

		const activityCounts =
			invoices.length === 0
				? []
				: await ctx.db
						.select({ invoiceId: activityTable.invoiceId, activities: count() })
						.from(activityTable)
						.where(
							inArray(
								activityTable.invoiceId,
								invoices.map((invoice) => invoice.id)
							)
						)
						.groupBy(activityTable.invoiceId);
		const activitiesByInvoice = new Map(
			activityCounts.map((row) => [row.invoiceId, row.activities])
		);

		return {
			invoices: invoices.map((invoice) =>
				parseInvoice({
					...invoice,
					_count: { activities: activitiesByInvoice.get(invoice.id) ?? 0 }
				})
			),
			nextCursor
		};
	}),
	// Sums the latest version's frozen total for each SENT invoice — not a
	// live recompute — so a post-send rate/catalogue edit can't move an
	// amount already owed.
	getTotalOwing: authed.invoice.getTotalOwing.handler(
		async ({ context: ctx }) => {
			const invoices = await ctx.owned.invoice.findMany({
				columns: { id: true },
				with: {
					versions: {
						columns: { total: true },
						orderBy: desc(invoiceVersion.versionNumber),
						limit: 1
					}
				},
				where: eq(invoiceTable.status, "SENT")
			});

			return invoices.reduce(
				(total, invoice) => total + Number(invoice.versions[0]?.total ?? 0),
				0
			);
		}
	),
	byId: authed.invoice.byId.handler(async ({ context: ctx, input }) => {
		const invoice = await ctx.owned.invoice.findFirst({
			columns: {
				...defaultInvoiceColumns,
				createdAt: true,
				clientId: true,
				ownerId: true,
				sentAt: true,
				paidAt: true
			},
			with: {
				client: defaultInvoiceWith.client,
				activities: {
					columns: {
						...defaultActivityColumns,
						id: true,
						supportItemId: true
					},
					with: { supportItem: true }
				},
				versions: {
					columns: versionColumns,
					orderBy: desc(invoiceVersion.versionNumber)
				}
			},
			where: eq(invoiceTable.id, input.id)
		});

		if (!invoice) {
			throw new ORPCError("NOT_FOUND");
		}

		return parseInvoice(invoice);
	}),
	create: authed.invoice.create.handler(async ({ context: ctx, input }) => {
		const { invoice: inputInvoice } = input;

		const client = await ctx.owned.client.findFirst({
			where: eq(clientTable.id, inputInvoice.clientId)
		});

		if (!client) {
			throw new ORPCError("NOT_FOUND", {
				message: "Can't find that client"
			});
		}

		if (inputInvoice.activityIds && inputInvoice.activityIds.length > 0) {
			await ctx.owned.activity.assertAll(
				inputInvoice.activityIds,
				"One or more activities not found"
			);
			// Attaching below would silently reassign an activity away from
			// whatever invoice currently holds it.
			await ctx.owned.activity.assertNoneOnLockedInvoice(
				inputInvoice.activityIds
			);
		}

		await assertSupportItemsOwned(ctx.owned, inputInvoice.activitiesToCreate);

		await assertGroupRowsHaveParticipants(
			ctx.owned,
			inputInvoice.activitiesToCreate
		);

		const invoice = await ctx.db.transaction(async (tx) => {
			const [invoice] = await tx
				.insert(invoiceTable)
				.values({
					invoiceNo: inputInvoice.invoiceNo,
					billTo: inputInvoice.billTo,
					clientId: inputInvoice.clientId,
					date: inputInvoice.date ? inputInvoice.date : new Date(),
					ownerId: ctx.session.user.id
				})
				.returning();

			if (!invoice) {
				throw new ORPCError("NOT_FOUND");
			}

			await attachActivities(
				tx,
				invoice.id,
				inputInvoice.activityIds,
				generateNestedWriteForActivities(
					inputInvoice.activitiesToCreate,
					client,
					ctx.session.user.id,
					invoice.id
				)
			);

			await createGroupMirrorActivities(
				ctx,
				tx,
				inputInvoice,
				ctx.session.user.id
			);

			return invoice;
		});

		return parseInvoice(invoice);
	}),
	modify: authed.invoice.modify.handler(async ({ context: ctx, input }) => {
		const { id, invoice: inputInvoice } = input;

		await ctx.owned.invoice.assertUnlocked(id);

		const client = await ctx.owned.client.findFirst({
			where: eq(clientTable.id, inputInvoice.clientId)
		});

		if (!client) {
			throw new ORPCError("NOT_FOUND", {
				message: "Can't find that client"
			});
		}

		if (inputInvoice.activityIds && inputInvoice.activityIds.length > 0) {
			await ctx.owned.activity.assertAll(
				inputInvoice.activityIds,
				"One or more activities not found"
			);
			// Attaching below would silently reassign an activity away from
			// whatever invoice currently holds it.
			await ctx.owned.activity.assertNoneOnLockedInvoice(
				inputInvoice.activityIds
			);
		}

		await assertSupportItemsOwned(ctx.owned, inputInvoice.activitiesToCreate);

		await assertGroupRowsHaveParticipants(
			ctx.owned,
			inputInvoice.activitiesToCreate
		);

		const invoice = await ctx.db.transaction(async (tx) => {
			const [invoice] = await tx
				.update(invoiceTable)
				.set({
					invoiceNo: inputInvoice.invoiceNo,
					billTo: inputInvoice.billTo,
					clientId: inputInvoice.clientId,
					date: inputInvoice.date ? utcDate(inputInvoice.date) : new Date()
				})
				.where(eq(invoiceTable.id, id))
				.returning({
					date: invoiceTable.date,
					invoiceNo: invoiceTable.invoiceNo
				});

			if (!invoice) {
				throw new ORPCError("NOT_FOUND");
			}

			await attachActivities(
				tx,
				id,
				inputInvoice.activityIds,
				generateNestedWriteForActivities(
					inputInvoice.activitiesToCreate,
					client,
					ctx.session.user.id,
					id
				)
			);

			await createGroupMirrorActivities(
				ctx,
				tx,
				inputInvoice,
				ctx.session.user.id
			);

			return invoice;
		});

		return {
			invoice: parseInvoice(invoice)
		};
	}),
	send: authed.invoice.send.handler(({ context: ctx, input }) =>
		transitionInvoices(ctx, input.ids, async (tx, id) => {
			const existing = await findInvoiceOrThrow(tx, id);

			if (existing.status !== "CREATED") {
				amendFirst(existing.invoiceNo);
			}

			const data = await loadInvoiceForPdf(id, ctx.session.user.id, tx);

			if (!data || data.invoice.activities.length === 0) {
				throw new ORPCError("BAD_REQUEST", {
					message: "Invoice has no activities"
				});
			}

			const previousVersion = await latestVersion(tx, id);
			const versionNumber = (previousVersion?.versionNumber ?? 0) + 1;
			const previousDisplayInvoiceNo = previousVersion
				? displayInvoiceNo(existing.invoiceNo, previousVersion.versionNumber)
				: undefined;

			const content = buildInvoiceVersionContent(data, {
				versionNumber,
				previousDisplayInvoiceNo
			});

			const sentAt = new Date();

			await tx.insert(invoiceVersion).values({
				invoiceId: id,
				versionNumber,
				sentAt,
				total: toDecimal(content.total),
				content
			});

			await tx
				.update(invoiceTable)
				.set({ status: "SENT", sentAt })
				.where(eq(invoiceTable.id, id));

			return invoiceWithVersions(tx, id);
		})
	),
	amend: authed.invoice.amend.handler(async ({ context: ctx, input }) => {
		await ctx.owned.invoice.assert(input.id);

		const invoice = await ctx.db.transaction(async (tx) => {
			const existing = await findInvoiceOrThrow(tx, input.id);

			if (existing.status === "CREATED") {
				throw new ORPCError("CONFLICT", {
					message: "Invoice is already a draft"
				});
			}

			await tx
				.update(invoiceTable)
				.set({ status: "CREATED", sentAt: null, paidAt: null })
				.where(eq(invoiceTable.id, input.id));

			return invoiceWithVersions(tx, input.id);
		});

		return parseInvoice(invoice);
	}),
	// Drops the most recent version outright, rather than amend+resend which
	// would burn its number and push the next send to a further suffix. Deleting
	// the sole version leaves the invoice as if it was never sent — recovering an
	// accidental send.
	deleteVersion: authed.invoice.deleteVersion.handler(
		async ({ context: ctx, input }) => {
			await ctx.owned.invoice.assert(input.id);

			const invoice = await ctx.db.transaction(async (tx) => {
				const existing = await findInvoiceOrThrow(tx, input.id);

				const latest = await latestVersion(tx, input.id);

				if (!latest) {
					throw new ORPCError("NOT_FOUND", {
						message: "Invoice has no versions"
					});
				}

				// Only the latest version can be dropped: deleting an earlier one
				// would leave a gap and misalign every later version's suffix.
				if (latest.versionNumber !== input.versionNumber) {
					throw new ORPCError("CONFLICT", {
						message: "Only the latest version can be deleted"
					});
				}

				await tx.delete(invoiceVersion).where(eq(invoiceVersion.id, latest.id));

				const remaining = await latestVersion(tx, input.id);

				// No versions left → revert to a draft, as if never sent. Otherwise
				// re-adopt the new latest version's sent/paid state — unless the
				// invoice is already being re-drafted (amended), in which case its
				// own draft status stands.
				const data =
					remaining === undefined
						? {
								status: "CREATED" as const,
								sentAt: null,
								paidAt: null
							}
						: existing.status === "CREATED"
							? undefined
							: {
									status: remaining.paidAt
										? ("PAID" as const)
										: ("SENT" as const),
									sentAt: remaining.sentAt,
									paidAt: remaining.paidAt
								};

				if (data) {
					await tx
						.update(invoiceTable)
						.set(data)
						.where(eq(invoiceTable.id, input.id));
				}

				return invoiceWithVersions(tx, input.id);
			});

			return parseInvoice(invoice);
		}
	),
	markPaid: authed.invoice.markPaid.handler(({ context: ctx, input }) =>
		setPaidState(ctx, input.ids, {
			from: "SENT",
			to: "PAID",
			paidAt: new Date(),
			conflictMessage: (invoiceNo) => `Invoice ${invoiceNo} is not sent`
		})
	),
	unmarkPaid: authed.invoice.unmarkPaid.handler(({ context: ctx, input }) =>
		setPaidState(ctx, input.ids, {
			from: "PAID",
			to: "SENT",
			paidAt: null,
			conflictMessage: (invoiceNo) => `Invoice ${invoiceNo} is not paid`
		})
	),
	// Keys candidates on each invoice's latest version's frozen total, not a
	// live recompute.
	matchByPayment: authed.invoice.matchByPayment.handler(
		async ({ context: ctx, input }) => {
			const { paymentAmount } = input;

			const invoices = await ctx.owned.invoice.findMany({
				where: eq(invoiceTable.status, "SENT"),
				columns: {
					id: true,
					invoiceNo: true,
					date: true
				},
				with: {
					client: {
						columns: {
							name: true
						}
					},
					versions: {
						columns: { total: true },
						orderBy: desc(invoiceVersion.versionNumber),
						limit: 1
					}
				}
			});

			if (invoices.length === 0) {
				return {
					invoiceIds: [],
					invoiceDetails: []
				};
			}

			// Convert array of invoices to map of <total, invoiceId>
			const totals = new Map<number, string | string[]>();
			for (const invoice of invoices) {
				const total = Number(invoice.versions[0]?.total ?? 0);

				if (totals.has(total)) {
					const val = totals.get(total) as string | string[];

					if (Array.isArray(val)) {
						val.push(invoice.id);
					} else {
						totals.set(total, [val, invoice.id]);
					}
				} else {
					totals.set(total, invoice.id);
				}
			}

			const invoiceIds = invoiceCandidatesFromPaymentAmount(
				paymentAmount,
				totals
			);

			const invoiceDetails = invoices
				.filter((invoice) => invoiceIds.flat(2).includes(invoice.id))
				.map((invoice) => ({
					id: invoice.id,
					invoiceNo: invoice.invoiceNo,
					date: invoice.date,
					client: invoice.client,
					total: Number(invoice.versions[0]?.total ?? 0)
				}));

			return {
				invoiceIds,
				invoiceDetails
			};
		}
	),
	delete: authed.invoice.delete.handler(async ({ context: ctx, input }) => {
		await ctx.owned.invoice.assert(input.id);

		const [{ versionCount }] = await ctx.db
			.select({ versionCount: count() })
			.from(invoiceVersion)
			.where(eq(invoiceVersion.invoiceId, input.id));
		if (versionCount > 0) {
			throw new ORPCError("CONFLICT", {
				message: "Invoice has been sent and can't be deleted"
			});
		}

		const [invoice] = await ctx.db
			.delete(invoiceTable)
			.where(eq(invoiceTable.id, input.id))
			.returning({ id: invoiceTable.id });

		if (!invoice) {
			throw new ORPCError("NOT_FOUND");
		}

		return {};
	})
};
