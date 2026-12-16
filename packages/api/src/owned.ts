import {
	activity,
	client,
	invoice,
	schema,
	supportItem,
	supportItemRates,
	workSession,
	type DbExecutor
} from "@melvin/db";
import { ORPCError } from "@orpc/server";
import {
	and,
	asc,
	desc,
	eq,
	gt,
	inArray,
	isNotNull,
	isNull,
	lt,
	ne,
	or,
	type DBQueryConfig,
	type ExtractTablesWithRelations,
	type KnownKeysOnly,
	type SQL
} from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { RelationalQueryBuilder } from "drizzle-orm/pg-core/query-builders/query";

type Schema = ExtractTablesWithRelations<typeof schema>;
type OwnedKey =
	| "client"
	| "invoice"
	| "activity"
	| "supportItem"
	| "supportItemRates"
	| "workSession";
type ManyConfig<K extends OwnedKey> = DBQueryConfig<
	"many",
	true,
	Schema,
	Schema[K]
>;
type FirstConfig<K extends OwnedKey> = Omit<ManyConfig<K>, "limit">;
type Where<K extends OwnedKey> = ManyConfig<K>["where"];

function notFound(message?: string): never {
	throw new ORPCError("NOT_FOUND", { message });
}

/** docs/adr/0004: locked ⇔ status !== CREATED — sent/paid invoices freeze content. */
export function amendFirst(invoiceNo: string): never {
	throw new ORPCError("CONFLICT", {
		message: `Invoice ${invoiceNo} is sent — amend it first`
	});
}

function scopeWhere<K extends OwnedKey>(owner: SQL, where: Where<K>): Where<K> {
	if (!where) return owner;
	if (typeof where === "function") {
		return (fields, operators) => and(owner, where(fields, operators));
	}
	return and(owner, where);
}

/**
 * The relational `findMany`/`findFirst` for a tenant table, with the caller's
 * `where` always ANDed with the owner's id, plus an `assert` that throws
 * NOT_FOUND for an id the owner does not hold.
 */
function ownedTable<K extends OwnedKey>(
	db: DbExecutor,
	key: K,
	table: PgTable & { id: PgColumn; ownerId: PgColumn },
	ownerId: string
) {
	const query = db.query[key] as unknown as RelationalQueryBuilder<
		Schema,
		Schema[K]
	>;
	const owner = eq(table.ownerId, ownerId);

	return {
		/** The owner condition ANDed with `conditions`, for core queries. */
		where(...conditions: (SQL | undefined)[]) {
			return and(owner, ...conditions) as SQL;
		},
		findMany<C extends ManyConfig<K>>(
			config?: KnownKeysOnly<C, ManyConfig<K>>
		) {
			return query.findMany<C>({
				...config,
				where: scopeWhere<K>(owner, config?.where)
			} as unknown as KnownKeysOnly<C, ManyConfig<K>>);
		},
		findFirst<C extends FirstConfig<K>>(
			config?: KnownKeysOnly<C, FirstConfig<K>>
		) {
			return query.findFirst<C>({
				...config,
				where: scopeWhere<K>(owner, config?.where)
			} as unknown as KnownKeysOnly<C, FirstConfig<K>>);
		},
		async assert(id: string) {
			const [record] = await db
				.select({ id: table.id })
				.from(table)
				.where(and(eq(table.id, id), owner));
			if (!record) notFound();
			return record;
		}
	};
}

function ownedInvoice(db: DbExecutor, ownerId: string) {
	return {
		...ownedTable(db, "invoice", invoice, ownerId),
		/** Throws NOT_FOUND if unowned, CONFLICT if sent/paid. */
		async assertUnlocked(id: string) {
			const [record] = await db
				.select({
					id: invoice.id,
					invoiceNo: invoice.invoiceNo,
					status: invoice.status
				})
				.from(invoice)
				.where(and(eq(invoice.id, id), eq(invoice.ownerId, ownerId)));
			if (!record) notFound();
			if (record.status !== "CREATED") amendFirst(record.invoiceNo);
			return record;
		}
	};
}

function ownedActivity(db: DbExecutor, ownerId: string) {
	return {
		...ownedTable(db, "activity", activity, ownerId),
		async assertAll(ids: string[], message?: string) {
			const records =
				ids.length === 0
					? []
					: await db
							.select({ id: activity.id })
							.from(activity)
							.where(
								and(inArray(activity.id, ids), eq(activity.ownerId, ownerId))
							);
			if (records.length !== ids.length) notFound(message);
			return records;
		},
		/**
		 * Throws CONFLICT if any of these activities sits on a sent/paid
		 * invoice. A no-op for activities with no invoice, or whose invoice is
		 * still a draft (ADR 0003 still applies there).
		 */
		async assertNoneOnLockedInvoice(ids: string[]) {
			if (ids.length === 0) return;

			const [locked] = await db
				.select({ invoiceNo: invoice.invoiceNo })
				.from(activity)
				.innerJoin(invoice, eq(activity.invoiceId, invoice.id))
				.where(
					and(
						inArray(activity.id, ids),
						eq(activity.ownerId, ownerId),
						ne(invoice.status, "CREATED")
					)
				)
				.limit(1);

			if (locked) amendFirst(locked.invoiceNo);
		}
	};
}

export function ownedDb(db: DbExecutor, ownerId: string) {
	return {
		client: ownedTable(db, "client", client, ownerId),
		invoice: ownedInvoice(db, ownerId),
		activity: ownedActivity(db, ownerId),
		supportItem: ownedTable(db, "supportItem", supportItem, ownerId),
		supportItemRates: ownedTable(
			db,
			"supportItemRates",
			supportItemRates,
			ownerId
		),
		workSession: ownedTable(db, "workSession", workSession, ownerId)
	};
}

export interface SortKey {
	column: PgColumn;
	direction: "asc" | "desc";
}

/**
 * Rows at or after the cursor row in `keys` order, with `id` as the final
 * tiebreak. Postgres sorts NULLs last ascending and first descending, and the
 * comparison follows suit.
 */
function atOrAfter(
	keys: SortKey[],
	idColumn: PgColumn,
	cursorRow: Record<string, unknown>
): SQL {
	const all: SortKey[] = [...keys, { column: idColumn, direction: "asc" }];
	const value = (index: number) => cursorRow[`k${index}`];

	const equal = (index: number) => {
		const current = value(index);
		const { column } = all[index];
		return current === null ? isNull(column) : eq(column, current);
	};

	const after = (index: number): SQL | undefined => {
		const current = value(index);
		const { column, direction } = all[index];
		if (direction === "asc") {
			return current === null
				? undefined
				: or(gt(column, current), isNull(column));
		}
		return current === null ? isNotNull(column) : lt(column, current);
	};

	const branches = all.flatMap((_, index) => {
		const step = after(index);
		if (!step) return [];
		return [and(...all.slice(0, index).map((__, prior) => equal(prior)), step)];
	});
	const exact = and(...all.map((_, index) => equal(index)));

	return or(...branches, exact) as SQL;
}

/**
 * Cursor pagination over `table` in `orderBy` order. `query` receives the
 * keyset condition to AND into its own `where`, the full ORDER BY, and the
 * row limit; the cursor row itself starts the next page, as Prisma's `cursor`
 * did. A cursor whose row no longer exists yields an empty page.
 */
export async function paginate<T extends { id: string }>(params: {
	db: DbExecutor;
	table: PgTable & { id: PgColumn };
	orderBy: SortKey[];
	limit: number;
	cursor?: string;
	query: (page: {
		where: SQL | undefined;
		orderBy: SQL[];
		limit: number;
	}) => Promise<T[]>;
}): Promise<{ items: T[]; nextCursor?: string }> {
	const { db, table, orderBy, limit, cursor, query } = params;

	let where: SQL | undefined;
	if (cursor) {
		const selection: Record<string, PgColumn> = Object.fromEntries(
			orderBy.map((key, index) => [`k${index}`, key.column])
		);
		selection[`k${orderBy.length}`] = table.id;
		const [cursorRow] = await db
			.select(selection)
			.from(table)
			.where(eq(table.id, cursor));
		if (!cursorRow) return { items: [] };
		where = atOrAfter(orderBy, table.id, cursorRow);
	}

	const items = await query({
		where,
		orderBy: [
			...orderBy.map(({ column, direction }) =>
				direction === "asc" ? asc(column) : desc(column)
			),
			asc(table.id)
		],
		limit: limit + 1
	});

	let nextCursor: string | undefined;
	if (items.length > limit) {
		const next = items.pop();
		nextCursor = next?.id;
	}

	return { items, nextCursor };
}
