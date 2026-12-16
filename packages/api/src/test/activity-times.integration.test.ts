import { activity, db, supportItem as supportItemTable } from "@melvin/db";
import { count, eq } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { beforeEach, expect, test } from "vitest";
import { callerFor, createTestUser, resetDb } from "./harness";

beforeEach(async () => {
	await resetDb();
});

test("activity.add rejects an end-before-start (overnight) time range and creates no row", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.client.create({
		client: { name: "A's client" }
	});
	const [supportItem] = await db
		.insert(supportItemTable)
		.values({
			description: "Support",
			weekdayCode: "01",
			weekdayRate: "100",
			ownerId: user.id
		})
		.returning();

	await expect(
		caller.activity.add({
			activity: {
				clientId: client.id,
				supportItemId: supportItem.id,
				date: new Date("2024-01-01"),
				startTime: "23:00",
				endTime: "01:00",
				itemDistance: 0
			}
		})
	).rejects.toThrow(ORPCError);

	const [{ value }] = await db
		.select({ value: count() })
		.from(activity)
		.where(eq(activity.ownerId, user.id));
	expect(value).toBe(0);
});
