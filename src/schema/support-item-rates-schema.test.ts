import { supportItemRatesSchema } from "@/schema/support-item-rates-schema";

import { expect, test } from "vitest";

/**
 * Custom Rate overrides are typed into number inputs, so they arrive as
 * strings. These assertions pin the message each path shows the Provider,
 * matching the wording of the Support Item form's own rate fields.
 */
const messageFor = (input: unknown, field: string) => {
	const result = supportItemRatesSchema.safeParse(input);
	if (result.success) return undefined;
	return result.error.issues.find((issue) => issue.path.join(".") === field)
		?.message;
};

test("coerces overrides typed as strings and leaves absent ones unset", () => {
	const result = supportItemRatesSchema.safeParse({
		supportItemId: "support-item-1",
		weekdayRate: "67.56"
	});

	expect(result.success).toBe(true);
	expect(result.data?.weekdayRate).toBe(67.56);
	expect(result.data?.sundayRate).toBeUndefined();
});

test("leaves a blank override unset rather than $0", () => {
	const result = supportItemRatesSchema.safeParse({
		supportItemId: "support-item-1",
		weekdayRate: "67.56",
		sundayRate: ""
	});

	expect(result.success).toBe(true);
	expect(result.data?.sundayRate).toBeNull();
});

test("requires at least one non-zero rate", () => {
	expect(
		messageFor(
			{ supportItemId: "support-item-1", weekdayRate: "", sundayRate: "0" },
			"weekdayRate"
		)
	).toBe("Enter at least one rate");
});

test("rejects a non-numeric override", () => {
	expect(
		messageFor(
			{ supportItemId: "support-item-1", weekdayRate: "abc" },
			"weekdayRate"
		)
	).toBe("Must be a number");
});

test("rejects more than two decimal places", () => {
	expect(
		messageFor(
			{ supportItemId: "support-item-1", sundayRate: "1.234" },
			"sundayRate"
		)
	).toBe("Can't be more than 2 decimal places (x.xx)");
});

test("requires a support item", () => {
	expect(messageFor({ supportItemId: "" }, "supportItemId")).toBe("Required");
});

test("rejects a negative override", () => {
	expect(
		messageFor(
			{
				supportItemId: "support-item-1",
				weekdayRate: "67.56",
				sundayRate: "-5"
			},
			"sundayRate"
		)
	).toBe("Can't be negative");
});
