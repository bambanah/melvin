import { getTotalCostOfActivities } from "@/lib/activity-utils";
import prisma from "@/server/prisma";
import { TRPCError } from "@trpc/server";
import { beforeEach, expect, test } from "vitest";
import { callerFor, createTestUser, resetDb } from "../test/harness";

beforeEach(async () => {
	await resetDb();
});

async function setupInvoiceWithActivity(
	user: Awaited<ReturnType<typeof createTestUser>>
) {
	const caller = callerFor(user);

	const client = await caller.clients.create({
		client: { name: "Jane Citizen" }
	});
	const supportItem = await prisma.supportItem.create({
		data: {
			description: "Support",
			weekdayCode: "01_001_0125_6_1",
			weekdayRate: 100,
			ownerId: user.id
		}
	});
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
	const invoice = await caller.invoice.create({
		invoice: {
			clientId: client.id,
			invoiceNo: "INV-1",
			activityIds: [activity.id],
			activitiesToCreate: []
		}
	});

	return { caller, client, supportItem, activity, invoice };
}

test("send freezes v1 with correct content and locks the invoice", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	const { invoices } = await caller.invoice.send({ ids: [invoice.id] });

	expect(invoices[0].status).toBe("SENT");
	expect(invoices[0].versions).toHaveLength(1);
	expect(invoices[0].versions![0].versionNumber).toBe(1);
	expect(invoices[0].versions![0].displayInvoiceNo).toBe("INV-1");
	expect(invoices[0].versions![0].total).toBeGreaterThan(0);

	const versions = await prisma.invoiceVersion.findMany({
		where: { invoiceId: invoice.id }
	});
	expect(versions).toHaveLength(1);
	expect(versions[0].versionNumber).toBe(1);

	const content = versions[0].content as { lines: unknown[]; total: number };
	expect(content.lines.length).toBeGreaterThan(0);
	expect(content.total).toBe(Number(versions[0].total));
});

test("double-send is rejected", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });

	await expect(caller.invoice.send({ ids: [invoice.id] })).rejects.toThrow(
		TRPCError
	);

	const versions = await prisma.invoiceVersion.findMany({
		where: { invoiceId: invoice.id }
	});
	expect(versions).toHaveLength(1);
});

test("sending an invoice with no activities is rejected", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);
	const client = await caller.clients.create({
		client: { name: "No Activities" }
	});
	const invoice = await caller.invoice.create({
		invoice: {
			clientId: client.id,
			invoiceNo: "INV-EMPTY",
			activitiesToCreate: []
		}
	});

	await expect(caller.invoice.send({ ids: [invoice.id] })).rejects.toThrow(
		TRPCError
	);

	const unchanged = await caller.invoice.byId({ id: invoice.id });
	expect(unchanged.status).toBe("CREATED");
});

test("amend unlocks a SENT invoice back to CREATED", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });
	const amended = await caller.invoice.amend({ id: invoice.id });

	expect(amended.status).toBe("CREATED");
	expect(amended.sentAt).toBeNull();

	const byId = await caller.invoice.byId({ id: invoice.id });
	expect(byId.versions).toHaveLength(1);
});

test("amend unlocks a PAID invoice back to CREATED, and re-sending adds v2 with the supersedes reference", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });
	await caller.invoice.markPaid({ ids: [invoice.id], paidAt: new Date() });

	const amended = await caller.invoice.amend({ id: invoice.id });
	expect(amended.status).toBe("CREATED");
	expect(amended.paidAt).toBeNull();

	// The paid version keeps its own paidAt even after the invoice-level
	// field is cleared by amend.
	const v1 = await prisma.invoiceVersion.findFirstOrThrow({
		where: { invoiceId: invoice.id, versionNumber: 1 }
	});
	expect(v1.paidAt).not.toBeNull();

	const { invoices } = await caller.invoice.send({ ids: [invoice.id] });
	expect(invoices[0].versions).toHaveLength(2);
	const v2 = invoices[0].versions!.find((v) => v.versionNumber === 2)!;
	expect(v2.displayInvoiceNo).toBe("INV-1a");

	const v2Content = (
		await prisma.invoiceVersion.findFirstOrThrow({
			where: { invoiceId: invoice.id, versionNumber: 2 }
		})
	).content as { header: { amendsDisplayInvoiceNo?: string } };
	expect(v2Content.header.amendsDisplayInvoiceNo).toBe("INV-1");
});

test("amend rejects a draft invoice", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await expect(caller.invoice.amend({ id: invoice.id })).rejects.toThrow(
		TRPCError
	);
});

test("markPaid rejects a draft invoice", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await expect(
		caller.invoice.markPaid({ ids: [invoice.id], paidAt: new Date() })
	).rejects.toThrow(TRPCError);
});

test("markPaid records the given paid date on the invoice and the latest version", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);
	const paidAt = new Date("2026-07-24T00:00:00Z");

	await caller.invoice.send({ ids: [invoice.id] });
	const { invoices } = await caller.invoice.markPaid({
		ids: [invoice.id],
		paidAt
	});
	expect(invoices[0].paidAt).toEqual(paidAt);

	const v1 = await prisma.invoiceVersion.findFirstOrThrow({
		where: { invoiceId: invoice.id, versionNumber: 1 }
	});
	expect(v1.paidAt).toEqual(paidAt);
});

test("unmarkPaid clears paidAt on the invoice and the latest version", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });
	await caller.invoice.markPaid({ ids: [invoice.id], paidAt: new Date() });

	const { invoices } = await caller.invoice.unmarkPaid({ ids: [invoice.id] });
	expect(invoices[0].status).toBe("SENT");
	expect(invoices[0].paidAt).toBeNull();

	const v1 = await prisma.invoiceVersion.findFirstOrThrow({
		where: { invoiceId: invoice.id, versionNumber: 1 }
	});
	expect(v1.paidAt).toBeNull();
});

test("unmarkPaid rejects a sent (not paid) invoice", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });

	await expect(
		caller.invoice.unmarkPaid({ ids: [invoice.id] })
	).rejects.toThrow(TRPCError);
});

test("getTotalOwing sums frozen version totals, unaffected by a post-send rate edit", async () => {
	const user = await createTestUser();
	const { caller, invoice, supportItem } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });

	const owingBeforeEdit = await caller.invoice.getTotalOwing();
	expect(owingBeforeEdit).toBeGreaterThan(0);

	await prisma.supportItem.update({
		where: { id: supportItem.id },
		data: { weekdayRate: 999999 }
	});

	const owingAfterEdit = await caller.invoice.getTotalOwing();
	expect(owingAfterEdit).toBe(owingBeforeEdit);
});

test("matchByPayment finds the frozen amount, unaffected by a post-send rate edit", async () => {
	const user = await createTestUser();
	const { caller, invoice, supportItem } = await setupInvoiceWithActivity(user);

	const { invoices } = await caller.invoice.send({ ids: [invoice.id] });
	const frozenTotal = invoices[0].versions![0].total;

	await prisma.supportItem.update({
		where: { id: supportItem.id },
		data: { weekdayRate: 999999 }
	});

	const { invoiceIds, invoiceDetails } = await caller.invoice.matchByPayment({
		paymentAmount: frozenTotal
	});

	expect(invoiceIds.flat(2)).toContain(invoice.id);
	const matched = invoiceDetails.find((i) => i.id === invoice.id)!;
	expect(matched.total).toBe(frozenTotal);
});

test("deleteVersion drops the sole version and reverts the invoice to draft", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });

	const result = await caller.invoice.deleteVersion({
		id: invoice.id,
		versionNumber: 1
	});
	expect(result.status).toBe("CREATED");
	expect(result.sentAt).toBeNull();
	expect(result.versions).toHaveLength(0);

	const versions = await prisma.invoiceVersion.findMany({
		where: { invoiceId: invoice.id }
	});
	expect(versions).toHaveLength(0);
});

test("deleting the sole version then re-sending reuses v1 with no suffix", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });
	await caller.invoice.deleteVersion({ id: invoice.id, versionNumber: 1 });

	const { invoices } = await caller.invoice.send({ ids: [invoice.id] });
	expect(invoices[0].versions).toHaveLength(1);
	expect(invoices[0].versions![0].versionNumber).toBe(1);
	expect(invoices[0].versions![0].displayInvoiceNo).toBe("INV-1");
});

test("deleting the latest of two versions re-adopts the previous version's state and reuses its number", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	// v1, then amend + re-send for v2 (INV-1a).
	await caller.invoice.send({ ids: [invoice.id] });
	await caller.invoice.amend({ id: invoice.id });
	await caller.invoice.send({ ids: [invoice.id] });

	const deleted = await caller.invoice.deleteVersion({
		id: invoice.id,
		versionNumber: 2
	});
	expect(deleted.status).toBe("SENT");
	expect(deleted.versions).toHaveLength(1);
	expect(deleted.versions![0].versionNumber).toBe(1);

	// Re-sending reuses number 2 (INV-1a) rather than pushing to a further suffix.
	await caller.invoice.amend({ id: invoice.id });
	const { invoices } = await caller.invoice.send({ ids: [invoice.id] });
	const latest = invoices[0].versions![0];
	expect(latest.versionNumber).toBe(2);
	expect(latest.displayInvoiceNo).toBe("INV-1a");
});

test("deleteVersion rejects deleting a non-latest version", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });
	await caller.invoice.amend({ id: invoice.id });
	await caller.invoice.send({ ids: [invoice.id] });

	await expect(
		caller.invoice.deleteVersion({ id: invoice.id, versionNumber: 1 })
	).rejects.toThrow(TRPCError);

	const versions = await prisma.invoiceVersion.findMany({
		where: { invoiceId: invoice.id }
	});
	expect(versions).toHaveLength(2);
});

test("send/amend/markPaid/unmarkPaid/deleteVersion are scoped to the caller's own invoices", async () => {
	const userA = await createTestUser();
	const userB = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(userA);
	const callerB = callerFor(userB);

	await caller.invoice.send({ ids: [invoice.id] });

	await expect(callerB.invoice.send({ ids: [invoice.id] })).rejects.toThrow(
		TRPCError
	);
	await expect(callerB.invoice.amend({ id: invoice.id })).rejects.toThrow(
		TRPCError
	);
	await expect(
		callerB.invoice.markPaid({ ids: [invoice.id], paidAt: new Date() })
	).rejects.toThrow(TRPCError);
	await expect(
		callerB.invoice.unmarkPaid({ ids: [invoice.id] })
	).rejects.toThrow(TRPCError);
	await expect(
		callerB.invoice.deleteVersion({ id: invoice.id, versionNumber: 1 })
	).rejects.toThrow(TRPCError);
});

test("an invoice number already used for the Client is rejected", async () => {
	const user = await createTestUser();
	const { caller, client, invoice } = await setupInvoiceWithActivity(user);
	const other = await caller.invoice.create({
		invoice: { clientId: client.id, invoiceNo: "INV-2", activitiesToCreate: [] }
	});

	await expect(
		caller.invoice.create({
			invoice: {
				clientId: client.id,
				invoiceNo: "INV-1",
				activitiesToCreate: []
			}
		})
	).rejects.toThrow("INV-1 is already used for this client");
	await expect(
		caller.invoice.modify({
			id: other.id,
			invoice: {
				clientId: client.id,
				invoiceNo: "INV-1",
				activitiesToCreate: []
			}
		})
	).rejects.toThrow("INV-1 is already used for this client");

	// Saving an invoice under its own number, or reusing it for another Client, is fine.
	await caller.invoice.modify({
		id: invoice.id,
		invoice: { clientId: client.id, invoiceNo: "INV-1", activitiesToCreate: [] }
	});
	const otherClient = await caller.clients.create({ client: { name: "Bob" } });
	await caller.invoice.create({
		invoice: {
			clientId: otherClient.id,
			invoiceNo: "INV-1",
			activitiesToCreate: []
		}
	});
});

test("list search finds an amended invoice by its versioned number", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });
	await caller.invoice.amend({ id: invoice.id });
	await caller.invoice.send({ ids: [invoice.id] });

	const { invoices } = await caller.invoice.list({ search: "inv-1a" });
	expect(invoices.map((i) => i.id)).toEqual([invoice.id]);

	const { invoices: none } = await caller.invoice.list({ search: "INV-1b" });
	expect(none).toEqual([]);
});

test("an Activity on a re-sent amended invoice shows its versioned number", async () => {
	const user = await createTestUser();
	const { caller, invoice, activity } = await setupInvoiceWithActivity(user);

	await caller.invoice.send({ ids: [invoice.id] });
	await caller.invoice.amend({ id: invoice.id });
	await caller.invoice.send({ ids: [invoice.id] });

	const byId = await caller.activity.byId({ id: activity.id });
	expect(byId.invoice?.displayInvoiceNo).toBe("INV-1a");

	const { activities } = await caller.activity.list({});
	expect(activities[0].invoice?.displayInvoiceNo).toBe("INV-1a");
});

test("invoice.list pages through invoices created at the same moment without repeats or gaps", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);
	const client = await caller.clients.create({ client: { name: "Jane" } });
	const createdAt = new Date("2024-07-01T00:00:00Z");
	const ids = await Promise.all(
		[1, 2, 3, 4, 5].map(async (n) => {
			const invoice = await prisma.invoice.create({
				data: {
					invoiceNo: `INV-${n}`,
					clientId: client.id,
					ownerId: user.id,
					createdAt,
					date: createdAt
				}
			});
			return invoice.id;
		})
	);

	const seen: string[] = [];
	let cursor: string | undefined;
	do {
		const page = await caller.invoice.list({ limit: 1, cursor });
		seen.push(...page.invoices.map((i) => i.id));
		cursor = page.nextCursor;
	} while (cursor && seen.length <= ids.length);

	expect(seen.toSorted()).toEqual(ids.toSorted());
});

test("a draft's live total bills the Client's custom rate, as the sent invoice does", async () => {
	const user = await createTestUser();
	const { caller, client, supportItem, invoice } =
		await setupInvoiceWithActivity(user);
	const otherClient = await caller.clients.create({
		client: { name: "Other Client" }
	});
	await prisma.supportItemRates.createMany({
		data: [
			{
				supportItemId: supportItem.id,
				clientId: client.id,
				weekdayRate: 120,
				ownerId: user.id
			},
			{
				supportItemId: supportItem.id,
				clientId: otherClient.id,
				weekdayRate: 150,
				ownerId: user.id
			}
		]
	});

	const draft = await caller.invoice.byId({ id: invoice.id });
	const { invoices } = await caller.invoice.list({});

	expect(getTotalCostOfActivities(draft.activities)).toBe(120);
	expect(getTotalCostOfActivities(invoices[0].activities)).toBe(120);

	const sent = await caller.invoice.send({ ids: [invoice.id] });
	expect(sent.invoices[0].versions![0].total).toBe(120);
});

test("modify takes unticked Activities off a draft and back to Pending", async () => {
	const user = await createTestUser();
	const { caller, client, supportItem, activity, invoice } =
		await setupInvoiceWithActivity(user);
	const kept = await caller.activity.add({
		activity: {
			clientId: client.id,
			supportItemId: supportItem.id,
			date: new Date("2024-01-02"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0
		}
	});

	await caller.invoice.modify({
		id: invoice.id,
		invoice: {
			clientId: client.id,
			invoiceNo: "INV-1",
			activityIds: [kept.id],
			activitiesToCreate: []
		}
	});

	const onInvoice = await prisma.activity.findMany({
		where: { invoiceId: invoice.id },
		select: { id: true }
	});
	expect(onInvoice).toEqual([{ id: kept.id }]);
	const removed = await prisma.activity.findUniqueOrThrow({
		where: { id: activity.id }
	});
	expect(removed.invoiceId).toBeNull();
});

test("create and modify reject another Client's Activities", async () => {
	const user = await createTestUser();
	const { caller, supportItem, invoice } = await setupInvoiceWithActivity(user);
	const bob = await caller.clients.create({ client: { name: "Bob" } });
	const bobsActivity = await caller.activity.add({
		activity: {
			clientId: bob.id,
			supportItemId: supportItem.id,
			date: new Date("2024-01-02"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0
		}
	});

	await expect(
		caller.invoice.modify({
			id: invoice.id,
			invoice: {
				clientId: invoice.clientId,
				invoiceNo: "INV-1",
				activityIds: [bobsActivity.id],
				activitiesToCreate: []
			}
		})
	).rejects.toThrow("Activities must belong to the invoice's client");
	await expect(
		caller.invoice.create({
			invoice: {
				clientId: invoice.clientId,
				invoiceNo: "INV-2",
				activityIds: [bobsActivity.id],
				activitiesToCreate: []
			}
		})
	).rejects.toThrow("Activities must belong to the invoice's client");

	const unchanged = await prisma.activity.findUniqueOrThrow({
		where: { id: bobsActivity.id }
	});
	expect(unchanged.invoiceId).toBeNull();
});

test("create and modify refuse new Activities that double-book the worker", async () => {
	const user = await createTestUser();
	const { caller, client, supportItem, invoice } =
		await setupInvoiceWithActivity(user);
	const overlapping = {
		supportItemId: supportItem.id,
		groupClientIds: [],
		activities: [
			{ date: new Date("2024-01-01"), startTime: "09:30", endTime: "11:00" }
		]
	};
	const doubledUp = {
		supportItemId: supportItem.id,
		groupClientIds: [],
		activities: [
			{ date: new Date("2024-01-02"), startTime: "09:00", endTime: "10:00" },
			{ date: new Date("2024-01-02"), startTime: "09:30", endTime: "10:30" }
		]
	};

	await expect(
		caller.invoice.create({
			invoice: {
				clientId: client.id,
				invoiceNo: "INV-2",
				activitiesToCreate: [overlapping]
			}
		})
	).rejects.toThrow(
		"This time overlaps with an activity for Jane Citizen (09:00 - 10:00)"
	);
	await expect(
		caller.invoice.modify({
			id: invoice.id,
			invoice: {
				clientId: client.id,
				invoiceNo: "INV-1",
				activitiesToCreate: [doubledUp]
			}
		})
	).rejects.toThrow("Two of these activities overlap");

	expect(await prisma.activity.count()).toBe(1);
	expect(await prisma.invoice.count()).toBe(1);
});

test("create and modify refuse a new per-km Activity with no distance, and an hourly one with no times", async () => {
	const user = await createTestUser();
	const { caller, client, supportItem, invoice } =
		await setupInvoiceWithActivity(user);
	const perKmItem = await prisma.supportItem.create({
		data: {
			description: "Activity Based Transport",
			weekdayCode: "04_590_0125_6_1",
			weekdayRate: 1,
			rateType: "KM",
			ownerId: user.id
		}
	});
	const timedPerKm = {
		supportItemId: perKmItem.id,
		groupClientIds: [],
		activities: [
			{ date: new Date("2024-01-02"), startTime: "09:00", endTime: "10:00" }
		]
	};
	const distanceOnlyHourly = {
		supportItemId: supportItem.id,
		groupClientIds: [],
		activities: [{ date: new Date("2024-01-02"), itemDistance: 12 }]
	};

	await expect(
		caller.invoice.create({
			invoice: {
				clientId: client.id,
				invoiceNo: "INV-2",
				activitiesToCreate: [timedPerKm]
			}
		})
	).rejects.toThrow("A per-km Activity needs a distance");
	await expect(
		caller.invoice.modify({
			id: invoice.id,
			invoice: {
				clientId: client.id,
				invoiceNo: "INV-1",
				activitiesToCreate: [distanceOnlyHourly]
			}
		})
	).rejects.toThrow("An hourly Activity needs a start and end time");

	expect(await prisma.activity.count()).toBe(1);
	expect(await prisma.invoice.count()).toBe(1);
});
