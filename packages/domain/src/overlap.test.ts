import { findOverlap } from "./overlap";
import { expect, test } from "vitest";

const at = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00.000Z`);

const activity = (
	id: string,
	start: string,
	end: string,
	isGroup: boolean | null = false
) => ({
	id,
	startTime: at(start),
	endTime: at(end),
	client: { name: id },
	isGroup
});

test("a span that intersects a solo Activity conflicts with it", () => {
	const lunch = activity("lunch", "12:00", "13:00");

	expect(
		findOverlap({ startTime: at("12:30"), endTime: at("14:00") }, [lunch])
	).toBe(lunch);
});

test("touching end-to-start is not an overlap", () => {
	expect(
		findOverlap({ startTime: at("13:00"), endTime: at("14:00") }, [
			activity("lunch", "12:00", "13:00")
		])
	).toBeNull();
});

test("only Activities under an explicitly solo Support Item conflict", () => {
	const span = { startTime: at("12:30"), endTime: at("14:00") };

	expect(
		findOverlap(span, [activity("group", "12:00", "13:00", true)])
	).toBeNull();
	expect(
		findOverlap(span, [activity("unset", "12:00", "13:00", null)])
	).toBeNull();
});

test("a span without both times never conflicts", () => {
	expect(
		findOverlap({ startTime: at("12:30"), endTime: null }, [
			activity("lunch", "12:00", "13:00")
		])
	).toBeNull();
});
