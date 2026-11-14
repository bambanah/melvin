import { invoiceSchema } from "@/schema/invoice-schema";

import { expect, test } from "vitest";

test("rejects a negative distance on an Activity created inline", () => {
	const result = invoiceSchema.safeParse({
		clientId: "client-1",
		invoiceNo: "INV-1",
		activitiesToCreate: [
			{
				supportItemId: "support-item-1",
				activities: [{ date: new Date("2026-07-08"), itemDistance: -12 }]
			}
		]
	});

	expect(result.success).toBe(false);
	if (!result.success) {
		const issue = result.error.issues.find(
			(i) =>
				i.path.join(".") === "activitiesToCreate.0.activities.0.itemDistance"
		);
		expect(issue?.message).toBe("Can't be negative");
	}
});
