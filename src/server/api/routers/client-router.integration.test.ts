import prisma from "@/server/prisma";
import { beforeEach, expect, test } from "vitest";
import { callerFor, createTestUser, resetDb } from "../test/harness";

beforeEach(async () => {
	await resetDb();
});

test("clients.list defaults to active-only, with an opt-in to include inactive", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const active = await caller.clients.create({
		client: { name: "Active Client" }
	});
	const inactive = await caller.clients.create({
		client: { name: "Inactive Client" }
	});
	await caller.clients.update({
		id: inactive.id,
		client: { name: inactive.name, active: false }
	});

	const defaultList = await caller.clients.list({});
	expect(defaultList.clients.map((c) => c.id)).toEqual([active.id]);

	const fullList = await caller.clients.list({ includeInactive: true });
	expect(fullList.clients.map((c) => c.id).sort()).toEqual(
		[active.id, inactive.id].sort()
	);
});

test("clients.list orders clients by name", async () => {
	const caller = callerFor(await createTestUser());

	for (const name of ["Sam", "Ann", "Kim"])
		await caller.clients.create({ client: { name } });

	const { clients } = await caller.clients.list({});
	expect(clients.map((c) => c.name)).toEqual(["Ann", "Kim", "Sam"]);
});

test("clients.list counts every invoice a client has", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.clients.create({ client: { name: "Ann" } });
	for (const invoiceNo of ["INV-1", "INV-2", "INV-3"])
		await caller.invoice.create({
			invoice: {
				clientId: client.id,
				invoiceNo,
				activityIds: [],
				activitiesToCreate: []
			}
		});

	const { clients } = await caller.clients.list({});
	expect(clients[0]?._count.invoices).toBe(3);
});

test("clients.update can reactivate a deactivated client", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.clients.create({
		client: { name: "Some Client" }
	});
	await caller.clients.update({
		id: client.id,
		client: { name: client.name, active: false }
	});

	let byId = await caller.clients.byId({ id: client.id });
	expect(byId.active).toBe(false);

	await caller.clients.update({
		id: client.id,
		client: { name: client.name, active: true }
	});

	byId = await caller.clients.byId({ id: client.id });
	expect(byId.active).toBe(true);
});

test("new clients default to active", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.clients.create({
		client: { name: "Fresh Client" }
	});

	expect(client.active).toBe(true);
});

test("clients.update clears a blank distance, travel time or transit rate and keeps an absent one", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.clients.create({
		client: {
			name: "Travel Client",
			distanceToClient: "12",
			travelTimeToClient: "20",
			transitRatePerKm: "0.5"
		}
	});
	await caller.clients.update({
		id: client.id,
		client: { name: client.name, distanceToClient: "", transitRatePerKm: "" }
	});

	const byId = await caller.clients.byId({ id: client.id });
	expect(byId.distanceToClient).toBeNull();
	expect(byId.transitRatePerKm).toBeNull();
	expect(byId.travelTimeToClient?.toString()).toBe("20");
});

test("clients.create refuses a negative distance or a transit rate over the cap", async () => {
	const caller = callerFor(await createTestUser());

	await expect(
		caller.clients.create({ client: { name: "Sam", distanceToClient: "-12" } })
	).rejects.toThrow("Must be positive");
	await expect(
		caller.clients.create({ client: { name: "Sam", transitRatePerKm: "1.5" } })
	).rejects.toThrow("Maximum $0.99/km");
});

test("delete refuses a Client with unbilled Activities", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);
	const supportItem = await prisma.supportItem.create({
		data: {
			description: "Standard Support",
			weekdayCode: "01_001_0125_6_1",
			weekdayRate: 100,
			ownerId: user.id
		}
	});
	const client = await caller.clients.create({ client: { name: "Jane" } });
	await caller.activity.add({
		activity: {
			clientId: client.id,
			supportItemId: supportItem.id,
			date: new Date("2024-01-01"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0
		}
	});

	await expect(caller.clients.delete({ id: client.id })).rejects.toThrow(
		"This Client has 1 Activity and can't be deleted - deactivate instead"
	);
	expect(await prisma.activity.count()).toBe(1);
});

test("delete removes a Client with no Activities", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);
	const client = await caller.clients.create({ client: { name: "Jane" } });

	await caller.clients.delete({ id: client.id });

	expect(await prisma.client.count()).toBe(0);
});

test("delete refuses a Client with Sessions in the Log", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);
	const client = await caller.clients.create({ client: { name: "Jane" } });
	await caller.log.start({
		date: new Date("2024-01-01"),
		startTime: "09:00",
		clientIds: [client.id]
	});

	await expect(caller.clients.delete({ id: client.id })).rejects.toThrow(
		"This Client has 1 Session in the Log and can't be deleted - promote or delete it first"
	);
	expect(await prisma.workSessionParticipant.count()).toBe(1);
});
