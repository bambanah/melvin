import { activity, client, db, supportItem } from "@melvin/db";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { ownedDb, paginate, type SortKey } from "./owned";
import { createTestUser, resetDb } from "./test/harness";

beforeEach(async () => {
	await resetDb();
});

test("assert throws NOT_FOUND for a foreign id", async () => {
	const owner = await createTestUser();
	const otherOwner = await createTestUser();

	const [created] = await db
		.insert(client)
		.values({ name: "Owner's client", ownerId: owner.id })
		.returning();

	const asOwner = ownedDb(db, owner.id);
	const asOther = ownedDb(db, otherOwner.id);

	await expect(asOwner.client.assert(created.id)).resolves.toEqual({
		id: created.id
	});
	await expect(asOther.client.assert(created.id)).rejects.toThrow(ORPCError);
});

test("paginate visits every row once, in order, across tied and null sort keys", async () => {
	const owner = await createTestUser();
	const [item] = await db
		.insert(supportItem)
		.values({
			description: "Support",
			weekdayCode: "01",
			weekdayRate: "60",
			ownerId: owner.id
		})
		.returning();

	const day = (date: string) => new Date(`${date}T00:00:00Z`);
	const time = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00Z`);
	const rows = [
		{ date: day("2024-03-02"), startTime: null },
		{ date: day("2024-03-02"), startTime: time("09:00") },
		{ date: day("2024-03-02"), startTime: time("09:00") },
		{ date: day("2024-03-02"), startTime: time("13:00") },
		{ date: day("2024-03-01"), startTime: null },
		{ date: day("2024-03-01"), startTime: null },
		{ date: day("2024-03-01"), startTime: time("08:00") }
	];
	await db
		.insert(activity)
		.values(
			rows.map((row) => ({ ...row, ownerId: owner.id, supportItemId: item.id }))
		);

	const orderBy: SortKey[] = [
		{ column: activity.date, direction: "desc" },
		{ column: activity.startTime, direction: "desc" }
	];
	const page = (cursor?: string) =>
		paginate({
			db,
			table: activity,
			orderBy,
			limit: 2,
			cursor,
			query: (page) =>
				db.query.activity.findMany({
					where: and(eq(activity.ownerId, owner.id), page.where),
					orderBy: page.orderBy,
					limit: page.limit
				})
		});

	const visited: string[] = [];
	let cursor: string | undefined;
	do {
		const result = await page(cursor);
		visited.push(...result.items.map((row) => row.id));
		cursor = result.nextCursor;
	} while (cursor);

	const expected = await db.query.activity.findMany({
		where: eq(activity.ownerId, owner.id),
		orderBy: (fields, { asc, desc }) => [
			desc(fields.date),
			desc(fields.startTime),
			asc(fields.id)
		]
	});
	expect(visited).toEqual(expected.map((row) => row.id));
	expect(expected.map((row) => row.startTime?.toISOString() ?? null)).toEqual([
		null,
		"1970-01-01T13:00:00.000Z",
		"1970-01-01T09:00:00.000Z",
		"1970-01-01T09:00:00.000Z",
		null,
		null,
		"1970-01-01T08:00:00.000Z"
	]);
});

test("paginate returns an empty page for a cursor whose row is gone", async () => {
	const result = await paginate({
		db,
		table: activity,
		orderBy: [{ column: activity.date, direction: "asc" }],
		limit: 2,
		cursor: "missing",
		query: () => db.query.activity.findMany()
	});

	expect(result).toEqual({ items: [] });
});
