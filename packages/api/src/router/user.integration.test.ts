import { placeholderName } from "../placeholder-name";
import {
	activity as activityTable,
	client as clientTable,
	db,
	invoice as invoiceTable,
	invoiceVersion,
	supportItem as supportItemTable,
	user as userTable
} from "@melvin/db";
import { count, eq } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { beforeEach, expect, test } from "vitest";
import { callerFor, createTestUser, resetDb } from "../test/harness";

beforeEach(async () => {
	await resetDb();
});

const PROFILE = {
	name: "Provider Name",
	abn: 12_345_678_901,
	bankName: "Test Bank",
	bankNumber: 12_345_678,
	bsb: 123_456
};

async function createSupportItem(ownerId: string, description = "Support") {
	const [created] = await db
		.insert(supportItemTable)
		.values({
			description,
			weekdayCode: "01_001_0125_6_1",
			weekdayRate: "100",
			ownerId
		})
		.returning();
	return created;
}

async function countOwned(
	table: PgTable & { ownerId: PgColumn },
	ownerId: string
) {
	const [row] = await db
		.select({ count: count() })
		.from(table)
		.where(eq(table.ownerId, ownerId));
	return row.count;
}

async function countVersionsOwnedBy(ownerId: string) {
	const [row] = await db
		.select({ count: count() })
		.from(invoiceVersion)
		.innerJoin(invoiceTable, eq(invoiceVersion.invoiceId, invoiceTable.id))
		.where(eq(invoiceTable.ownerId, ownerId));
	return row.count;
}

async function findUser(id: string) {
	const [found] = await db.select().from(userTable).where(eq(userTable.id, id));
	if (!found) throw new Error(`User ${id} not found`);
	return found;
}

test("update then fetch round-trips the profile and bank fields", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	await caller.user.update({ user: PROFILE });

	const fetched = await caller.user.fetch();
	expect(fetched.name).toBe(PROFILE.name);
	expect(Number(fetched.abn)).toBe(PROFILE.abn);
	expect(fetched.bankName).toBe(PROFILE.bankName);
	expect(Number(fetched.bankNumber)).toBe(PROFILE.bankNumber);
	expect(fetched.bsb).toBe(PROFILE.bsb);
});

test("getBankDetails returns exactly the payment fields and never another user's", async () => {
	const userA = await createTestUser();
	const userB = await createTestUser();
	const callerA = callerFor(userA);
	const callerB = callerFor(userB);

	await callerA.user.update({ user: PROFILE });

	const details = await callerA.user.getBankDetails();
	expect(Object.keys(details).sort()).toEqual([
		"abn",
		"bankName",
		"bankNumber",
		"bsb",
		"name"
	]);
	expect(details.name).toBe(PROFILE.name);
	expect(Number(details.abn)).toBe(PROFILE.abn);
	expect(Number(details.bankNumber)).toBe(PROFILE.bankNumber);
	expect(details.bankName).toBe(PROFILE.bankName);
	expect(details.bsb).toBe(PROFILE.bsb);

	// User B never set any details, and A's details must not leak across.
	const detailsB = await callerB.user.getBankDetails();
	expect(detailsB).toEqual({
		name: userB.name,
		abn: null,
		bankNumber: null,
		bankName: null,
		bsb: null
	});
});

test("reset clears all owned data and nulls the profile, leaving other users untouched", async () => {
	const owner = await createTestUser();
	const caller = callerFor(owner);
	await caller.user.update({ user: PROFILE });

	const other = await createTestUser();
	const otherCaller = callerFor(other);

	const supportItem = await createSupportItem(owner.id);
	const client = await caller.client.create({ client: { name: "Jane" } });
	const activity = await caller.activity.add({
		activity: {
			clientId: client.id,
			supportItemId: supportItem.id,
			date: new Date("2024-01-01"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0
		}
	});
	// An unsent (CREATED) invoice - deletable, so it actually exercises the
	// cascade rather than leaving the Invoice assertion vacuous.
	await caller.invoice.create({
		invoice: {
			clientId: client.id,
			invoiceNo: "INV-1",
			activityIds: [activity.id],
			activitiesToCreate: []
		}
	});

	// Another user's data, to prove reset is owner-scoped.
	const otherSupportItem = await createSupportItem(other.id, "Other Support");
	const otherClient = await otherCaller.client.create({
		client: { name: "Other Client" }
	});
	await otherCaller.activity.add({
		activity: {
			clientId: otherClient.id,
			supportItemId: otherSupportItem.id,
			date: new Date("2024-01-01"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0
		}
	});

	await caller.user.reset();

	expect(await countOwned(clientTable, owner.id)).toBe(0);
	expect(await countOwned(invoiceTable, owner.id)).toBe(0);
	expect(await countOwned(activityTable, owner.id)).toBe(0);
	expect(await countOwned(supportItemTable, owner.id)).toBe(0);

	const nulled = await findUser(owner.id);
	expect(nulled.abn).toBeNull();
	// Name is NOT NULL since #418, so it drops back to the placeholder.
	expect(nulled.name).toBe(placeholderName(owner.email));
	expect(nulled.bankName).toBeNull();
	expect(nulled.bankNumber).toBeNull();
	expect(nulled.bsb).toBeNull();

	// The other user is untouched.
	expect(await countOwned(clientTable, other.id)).toBe(1);
	expect(await countOwned(activityTable, other.id)).toBe(1);
	expect(await countOwned(supportItemTable, other.id)).toBe(1);
});

// A confirmed account reset is the sanctioned exception to ADR-0004's
// InvoiceVersion onDelete: Restrict (see issue #445): it deletes the frozen
// versions explicitly first, so a sent invoice no longer blocks the wipe. The
// whole account - including the sent invoice and its version - is cleared and
// the profile nulled.
test("reset wipes everything including a sent invoice and its frozen version", async () => {
	const owner = await createTestUser();
	const caller = callerFor(owner);
	await caller.user.update({ user: PROFILE });

	// Client 1: has a sent invoice (the reset blocker).
	const sentSupportItem = await createSupportItem(owner.id, "Sent Support");
	const sentClient = await caller.client.create({ client: { name: "Sent" } });
	const sentActivity = await caller.activity.add({
		activity: {
			clientId: sentClient.id,
			supportItemId: sentSupportItem.id,
			date: new Date("2024-01-01"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0
		}
	});
	const sentInvoice = await caller.invoice.create({
		invoice: {
			clientId: sentClient.id,
			invoiceNo: "INV-1",
			activityIds: [sentActivity.id],
			activitiesToCreate: []
		}
	});
	await caller.invoice.send({ ids: [sentInvoice.id] });

	// Client 2: entirely clean, with its own support item and activity - its
	// survival proves all-or-nothing.
	const cleanSupportItem = await createSupportItem(owner.id, "Clean Support");
	const cleanClient = await caller.client.create({
		client: { name: "Clean" }
	});
	const cleanActivity = await caller.activity.add({
		activity: {
			clientId: cleanClient.id,
			supportItemId: cleanSupportItem.id,
			date: new Date("2024-01-02"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0
		}
	});

	// Sending froze a version - the record ADR-0004 restricts.
	expect(await countVersionsOwnedBy(owner.id)).toBe(1);

	await caller.user.reset();

	// Everything is gone, including the sent invoice and its frozen version.
	expect(await countOwned(clientTable, owner.id)).toBe(0);
	expect(
		await db
			.select()
			.from(invoiceTable)
			.where(eq(invoiceTable.id, sentInvoice.id))
	).toHaveLength(0);
	expect(await countOwned(activityTable, owner.id)).toBe(0);
	expect(
		await db
			.select()
			.from(activityTable)
			.where(eq(activityTable.id, cleanActivity.id))
	).toHaveLength(0);
	expect(await countOwned(supportItemTable, owner.id)).toBe(0);
	expect(await countVersionsOwnedBy(owner.id)).toBe(0);

	// Billing profile fields all nulled.
	const nulled = await findUser(owner.id);
	expect(nulled.abn).toBeNull();
	// Name is NOT NULL since #418, so it drops back to the placeholder.
	expect(nulled.name).toBe(placeholderName(owner.email));
	expect(nulled.bankName).toBeNull();
	expect(nulled.bankNumber).toBeNull();
	expect(nulled.bsb).toBeNull();
});
