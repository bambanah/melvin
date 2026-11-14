import prisma from "@/server/prisma";
import { beforeEach, describe, expect, test } from "vitest";
import { callerFor, createTestUser, resetDb } from "./harness";

beforeEach(async () => {
	await resetDb();
});

describe("user.update", () => {
	test("refuses a default Support Item that is per-km or someone else's", async () => {
		const owner = await createTestUser();
		const other = await createTestUser();
		const caller = callerFor(owner);

		const [hourlyItem, groupItem, perKmItem, othersItem] = await Promise.all([
			prisma.supportItem.create({
				data: {
					description: "Self-Care Standard",
					weekdayCode: "01_011_0107_1_1",
					weekdayRate: 65.09,
					ownerId: owner.id
				}
			}),
			prisma.supportItem.create({
				data: {
					description: "Group Self-Care",
					isGroup: true,
					weekdayCode: "01_011_0107_1_1",
					weekdayRate: 65.09,
					ownerId: owner.id
				}
			}),
			prisma.supportItem.create({
				data: {
					description: "Provider Travel",
					rateType: "KM",
					weekdayCode: "01_799_0107_1_1",
					weekdayRate: 0.99,
					ownerId: owner.id
				}
			}),
			prisma.supportItem.create({
				data: {
					description: "Self-Care Standard",
					weekdayCode: "01_011_0107_1_1",
					weekdayRate: 65.09,
					ownerId: other.id
				}
			})
		]);

		await expect(
			caller.user.update({ user: { defaultSupportItemId: perKmItem.id } })
		).rejects.toThrow(
			"A default Support Item must be one of your hourly items"
		);
		await expect(
			caller.user.update({
				user: { defaultGroupSupportItemId: othersItem.id }
			})
		).rejects.toThrow(
			"A default Support Item must be one of your hourly items"
		);

		await caller.user.update({
			user: {
				defaultSupportItemId: hourlyItem.id,
				defaultGroupSupportItemId: groupItem.id
			}
		});
		const saved = await prisma.user.findUniqueOrThrow({
			where: { id: owner.id }
		});
		expect(saved.defaultSupportItemId).toBe(hourlyItem.id);
		expect(saved.defaultGroupSupportItemId).toBe(groupItem.id);
	});

	test("clears a default Support Item sent as null", async () => {
		const owner = await createTestUser();
		const caller = callerFor(owner);
		const [item, groupItem] = await Promise.all([
			prisma.supportItem.create({
				data: {
					description: "Self-Care Standard",
					weekdayCode: "01_011_0107_1_1",
					weekdayRate: 65.09,
					ownerId: owner.id
				}
			}),
			prisma.supportItem.create({
				data: {
					description: "Group Self-Care",
					isGroup: true,
					weekdayCode: "01_011_0107_1_1",
					weekdayRate: 65.09,
					ownerId: owner.id
				}
			})
		]);
		await caller.user.update({
			user: {
				defaultSupportItemId: item.id,
				defaultGroupSupportItemId: groupItem.id
			}
		});

		await caller.user.update({
			user: { defaultSupportItemId: null, defaultGroupSupportItemId: null }
		});

		const saved = await prisma.user.findUniqueOrThrow({
			where: { id: owner.id }
		});
		expect(saved.defaultSupportItemId).toBeNull();
		expect(saved.defaultGroupSupportItemId).toBeNull();
	});

	test("refuses a group default for solo work and a solo default for group work", async () => {
		const owner = await createTestUser();
		const caller = callerFor(owner);
		const [soloItem, groupItem] = await Promise.all([
			prisma.supportItem.create({
				data: {
					description: "Self-Care Standard",
					weekdayCode: "01_011_0107_1_1",
					weekdayRate: 65.09,
					ownerId: owner.id
				}
			}),
			prisma.supportItem.create({
				data: {
					description: "Group Self-Care",
					isGroup: true,
					weekdayCode: "01_011_0107_1_1",
					weekdayRate: 65.09,
					ownerId: owner.id
				}
			})
		]);

		await expect(
			caller.user.update({ user: { defaultSupportItemId: groupItem.id } })
		).rejects.toThrow("The Default Support Item must not be a group item");
		await expect(
			caller.user.update({ user: { defaultGroupSupportItemId: soloItem.id } })
		).rejects.toThrow("The Default Group Support Item must be a group item");

		const saved = await prisma.user.findUniqueOrThrow({
			where: { id: owner.id }
		});
		expect(saved.defaultSupportItemId).toBeNull();
		expect(saved.defaultGroupSupportItemId).toBeNull();
	});
});
