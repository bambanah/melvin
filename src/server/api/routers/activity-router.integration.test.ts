import {
	activityFormDefaults,
	toActivityPayload
} from "@/components/activities/activity-form-model";
import { Prisma } from "@/generated/client";
import { utcDate } from "@/lib/date-utils";
import prisma from "@/server/prisma";
import { format } from "date-fns";
import superjson from "superjson";
import { beforeEach, expect, test } from "vitest";
import { callerFor, createTestUser, resetDb } from "../test/harness";

beforeEach(async () => {
	await resetDb();
});

async function createSupportItem(ownerId: string) {
	return prisma.supportItem.create({
		data: {
			description: "Standard Support",
			weekdayCode: "01_001_0125_6_1",
			weekdayRate: 100,
			ownerId
		}
	});
}

// These are characterization tests: they pin the wire shape `activity.list`
// returns today (cursor contract + Decimal serialization) so the better-auth
// migration (#418), which reworks context/session, can't silently drift it.

test("activity.list cursor advances across pages without overlap or gaps", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.clients.create({ client: { name: "Jane" } });
	const supportItem = await createSupportItem(user.id);

	// Three activities on distinct dates; list orders date desc, so the stable
	// order is 03, 02, 01.
	const byDate: Record<string, string> = {};
	for (const day of ["2024-01-01", "2024-01-02", "2024-01-03"]) {
		const created = await caller.activity.add({
			activity: {
				clientId: client.id,
				supportItemId: supportItem.id,
				date: new Date(day),
				startTime: "09:00",
				endTime: "10:00",
				itemDistance: 0
			}
		});
		byDate[day] = created.id;
	}
	const expectedOrder = [
		byDate["2024-01-03"],
		byDate["2024-01-02"],
		byDate["2024-01-01"]
	];

	const page1 = await caller.activity.list({ limit: 2 });
	expect(page1.activities).toHaveLength(2);
	expect(page1.nextCursor).toBeTypeOf("string");

	const page2 = await caller.activity.list({
		limit: 2,
		cursor: page1.nextCursor
	});
	expect(page2.activities).toHaveLength(1);
	expect(page2.nextCursor).toBeUndefined();

	// The two pages, concatenated, must equal the full seeded set in order: no
	// overlap (a repeated row would break the equality) and no gaps (a dropped
	// row would too). Oracle is the known seeding order, not another list() call.
	const ids = [...page1.activities, ...page2.activities].map((a) => a.id);
	expect(ids).toEqual(expectedOrder);
});

// A group session is one Activity per participant at the same date and time.
async function seedGroupSession(ownerId: string, size: number) {
	const supportItem = await createSupportItem(ownerId);
	const ids: string[] = [];
	for (let i = 0; i < size; i++) {
		const client = await prisma.client.create({
			data: { name: `Participant ${i}`, ownerId }
		});
		const activity = await prisma.activity.create({
			data: {
				date: new Date("2024-01-01"),
				startTime: new Date("1970-01-01T09:00:00Z"),
				endTime: new Date("1970-01-01T10:00:00Z"),
				ownerId,
				clientId: client.id,
				supportItemId: supportItem.id
			}
		});
		ids.push(activity.id);
	}
	return ids;
}

test("activity.list pages through a group session without repeats or gaps", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);
	const ids = await seedGroupSession(user.id, 5);

	const seen: string[] = [];
	let cursor: string | undefined;
	do {
		const page = await caller.activity.list({ limit: 1, cursor });
		seen.push(...page.activities.map((a) => a.id));
		cursor = page.nextCursor;
	} while (cursor && seen.length <= ids.length);

	expect(seen.toSorted()).toEqual(ids.toSorted());
});

test("activity.unbilledList pages through a group session without repeats or gaps", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);
	const ids = await seedGroupSession(user.id, 5);

	const seen: string[] = [];
	let cursor: string | undefined;
	do {
		const page = await caller.activity.unbilledList({ limit: 1, cursor });
		seen.push(...page.activities.map((a) => a.id));
		cursor = page.nextCursor;
	} while (cursor && seen.length <= ids.length);

	expect(seen.toSorted()).toEqual(ids.toSorted());
});

test("activity.list serializes Decimal fields in the current on-the-wire shape", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.clients.create({ client: { name: "Jane" } });
	const supportItem = await createSupportItem(user.id);

	await caller.activity.add({
		activity: {
			clientId: client.id,
			supportItemId: supportItem.id,
			date: new Date("2024-01-01"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0,
			transitDistance: "12.5"
		}
	});

	const { activities } = await caller.activity.list({ limit: 10 });
	const [activity] = activities;

	// The caller returns a Prisma.Decimal instance...
	expect(activity.transitDistance).toBeInstanceOf(Prisma.Decimal);
	expect(activity.transitDistance?.toString()).toBe("12.5");

	// ...and superjson.stringify - exactly what the tRPC transformer puts on the
	// wire - renders the row's Decimal as a plain JSON string with no type tag,
	// unlike the Date fields beside it, which carry a `["Date"]` tag in
	// meta.values. This pins the on-the-wire shape of the row; a regression that
	// boxed or re-typed the Decimal breaks here.
	const wire = JSON.parse(superjson.stringify(activity));
	expect(wire.json.transitDistance).toBe("12.5");
	expect(wire.meta?.values ?? {}).not.toHaveProperty("transitDistance");
	expect(wire.meta?.values).toHaveProperty("date");
});

// The edit form's round trip: byId -> form defaults -> submit payload -> modify.
// Exercised end to end because the loss the form used to cause was invisible at
// either end on its own - the payload looked valid, it just omitted fields.
test("editing an activity through the form's transforms keeps its transport and travel", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.clients.create({ client: { name: "Jane" } });
	const supportItem = await createSupportItem(user.id);

	const created = await caller.activity.add({
		activity: {
			clientId: client.id,
			supportItemId: supportItem.id,
			date: new Date("2024-01-01"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0,
			transitDistance: "12.5",
			transitDuration: "20",
			transportItems: [
				{ type: "DISTANCE", amount: 8.4 },
				{ type: "PARKING", amount: 6.5, note: "carpark" }
			]
		}
	});

	const existing = await caller.activity.byId({ id: created.id });
	const defaults = activityFormDefaults(existing);

	// The worker only edits the end time; everything else must survive untouched.
	await caller.activity.modify({
		id: created.id,
		activity: toActivityPayload({ ...defaults, endTime: "11:00" }, "HOUR")
	});

	const saved = await caller.activity.byId({ id: created.id });

	expect(format(utcDate(saved.endTime!), "HH:mm")).toBe("11:00");
	expect(saved.supportItem.id).toBe(supportItem.id);
	expect(saved.transitDistance?.toString()).toBe("12.5");
	expect(saved.transitDuration?.toString()).toBe("20");
	expect(
		saved.transportItems
			.map((item) => ({ type: item.type, amount: Number(item.amount) }))
			.sort((a, b) => a.type.localeCompare(b.type))
	).toEqual([
		{ type: "DISTANCE", amount: 8.4 },
		{ type: "PARKING", amount: 6.5 }
	]);
});

test("clearing an activity's provider travel and transport removes them", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.clients.create({ client: { name: "Jane" } });
	const supportItem = await createSupportItem(user.id);

	const created = await caller.activity.add({
		activity: {
			clientId: client.id,
			supportItemId: supportItem.id,
			date: new Date("2024-01-01"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0,
			transitDistance: "12.5",
			transportItems: [{ type: "DISTANCE", amount: 8.4 }]
		}
	});

	const defaults = activityFormDefaults(
		await caller.activity.byId({ id: created.id })
	);

	await caller.activity.modify({
		id: created.id,
		activity: toActivityPayload(
			{
				...defaults,
				transitDistance: "",
				transitDuration: "",
				transportItems: [{ type: "DISTANCE", amount: 0 }]
			},
			"HOUR"
		)
	});

	const saved = await caller.activity.byId({ id: created.id });

	expect(saved.transitDistance).toBeNull();
	expect(saved.transitDuration).toBeNull();
	expect(saved.transportItems).toEqual([]);
});

test("activity.bulkAdd rejects two Activities in the batch that overlap each other", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const jane = await caller.clients.create({ client: { name: "Jane" } });
	const supportItem = await createSupportItem(user.id);
	const date = new Date("2024-01-01");

	await expect(
		caller.activity.bulkAdd({
			activities: [
				{
					clientId: jane.id,
					supportItemId: supportItem.id,
					date,
					startTime: "09:00",
					endTime: "10:00"
				},
				{
					clientId: jane.id,
					supportItemId: supportItem.id,
					date,
					startTime: "09:30",
					endTime: "10:30"
				}
			]
		})
	).rejects.toThrow(
		"Two of these activities overlap on Mon 1 Jan (09:00 - 10:00 and 09:30 - 10:30)"
	);

	const { activities } = await caller.activity.list({ limit: 10 });
	expect(activities).toHaveLength(0);
});

test("activity.bulkAdd rejects an Activity that overlaps an existing one", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const jane = await caller.clients.create({ client: { name: "Jane" } });
	const supportItem = await createSupportItem(user.id);
	const date = new Date("2024-01-01");

	await caller.activity.add({
		activity: {
			clientId: jane.id,
			supportItemId: supportItem.id,
			date,
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0
		}
	});

	await expect(
		caller.activity.bulkAdd({
			activities: [
				{
					clientId: jane.id,
					supportItemId: supportItem.id,
					date,
					startTime: "09:30",
					endTime: "10:30"
				}
			]
		})
	).rejects.toThrow(
		"This time overlaps with an activity for Jane (09:00 - 10:00)"
	);

	const { activities } = await caller.activity.list({ limit: 10 });
	expect(activities).toHaveLength(1);
});

test("add, modify and bulkAdd refuse an Activity missing what its Support Item bills on", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);
	const client = await caller.clients.create({ client: { name: "Jane" } });
	const hourlyItem = await createSupportItem(user.id);
	const perKmItem = await prisma.supportItem.create({
		data: {
			description: "Activity Based Transport",
			weekdayCode: "04_590_0125_6_1",
			weekdayRate: 1,
			rateType: "KM",
			ownerId: user.id
		}
	});
	const timed = {
		clientId: client.id,
		date: new Date("2024-01-02"),
		startTime: "09:00",
		endTime: "10:00"
	};
	const distanceOnly = {
		clientId: client.id,
		date: new Date("2024-01-02"),
		itemDistance: 12
	};

	await expect(
		caller.activity.add({
			activity: { ...timed, supportItemId: perKmItem.id }
		})
	).rejects.toThrow("A per-km Activity needs a distance");
	await expect(
		caller.activity.bulkAdd({
			activities: [{ ...distanceOnly, supportItemId: hourlyItem.id }]
		})
	).rejects.toThrow("An hourly Activity needs a start and end time");

	const saved = await caller.activity.add({
		activity: { ...timed, supportItemId: hourlyItem.id }
	});
	await expect(
		caller.activity.modify({
			id: saved.id,
			activity: { ...timed, supportItemId: perKmItem.id }
		})
	).rejects.toThrow("A per-km Activity needs a distance");

	const { activities } = await caller.activity.bulkAdd({
		activities: [{ ...distanceOnly, supportItemId: perKmItem.id }]
	});
	expect(Number(activities[0].itemDistance)).toBe(12);
	expect(await prisma.activity.count()).toBe(2);
});
