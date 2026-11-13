import { userSchema } from "@/schema/user-schema";

import { expect, test } from "vitest";

const parseBsb = (bsb: string) => userSchema.safeParse({ bsb });

test("keeps a BSB's leading zero and drops its dash", () => {
	const result = parseBsb("012-003");

	expect(result.success).toBe(true);
	expect(result.data?.bsb).toBe("012003");
});

test("clears a blank BSB", () => {
	const result = parseBsb("");

	expect(result.success).toBe(true);
	expect(result.data?.bsb).toBeNull();
});

test("refuses a BSB that isn't 6 digits", () => {
	for (const bsb of ["12003", "0120034", "012-00a"]) {
		const result = parseBsb(bsb);

		expect(result.success).toBe(false);
		expect(result.error?.issues[0]?.message).toBe("Must be 6 digits");
	}
});

test("reads an ABN pasted with spaces", () => {
	const result = userSchema.safeParse({ abn: "51 824 753 556" });

	expect(result.success).toBe(true);
	expect(result.data?.abn).toBe(51_824_753_556);
});

test("refuses an ABN that isn't 11 digits", () => {
	for (const abn of ["5182475355", "518247535567", "51 824 753 55a"]) {
		const result = userSchema.safeParse({ abn });

		expect(result.success).toBe(false);
		expect(result.error?.issues[0]?.message).toBe("Must be 11 digits");
	}
});

test("clears a blank ABN and account number", () => {
	const result = userSchema.safeParse({ abn: "", bankNumber: "" });

	expect(result.success).toBe(true);
	expect(result.data?.abn).toBeNull();
	expect(result.data?.bankNumber).toBeNull();
});

test("reads an account number typed with spaces or a dash", () => {
	const result = userSchema.safeParse({ bankNumber: "1234-5678 9" });

	expect(result.success).toBe(true);
	expect(result.data?.bankNumber).toBe("123456789");
});

test("keeps an account number's leading zero", () => {
	const result = userSchema.safeParse({ bankNumber: "0123 4567" });

	expect(result.success).toBe(true);
	expect(result.data?.bankNumber).toBe("01234567");
});
