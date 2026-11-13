import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "react-toastify";
import { describe, expect, it, vi } from "vitest";

const { mutateAsync, datesWithActivity, fetchDates, clashes, fetchClashes } =
	vi.hoisted(() => ({
		mutateAsync: vi.fn().mockResolvedValue({ count: 1 }),
		datesWithActivity: { data: [] as string[] },
		fetchDates: vi.fn(),
		clashes: { data: {} as Record<string, string> },
		fetchClashes: vi.fn().mockResolvedValue({})
	}));

vi.mock("react-toastify", () => ({
	toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() }
}));

const regularTime = (clientId: string) => ({
	clientId,
	startTime: new Date("1970-01-01T09:00:00.000Z"),
	endTime: new Date("1970-01-01T10:00:00.000Z"),
	supportItemId: "item",
	claimsTravel: false,
	client: { name: clientId }
});

vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({
			activity: { invalidate: vi.fn() },
			regularTime: {
				datesWithActivity: { invalidate: vi.fn(), fetch: fetchDates },
				clashes: { invalidate: vi.fn(), fetch: fetchClashes }
			}
		}),
		regularTime: {
			list: {
				useQuery: () => ({
					data: [regularTime("Ann"), regularTime("Bob"), regularTime("Cat")]
				})
			},
			datesWithActivity: { useQuery: () => datesWithActivity },
			clashes: { useQuery: () => clashes },
			applyToDates: {
				useMutation: () => ({ mutateAsync, isPending: false })
			}
		}
	}
}));

import { stripTimezone } from "@/lib/date-utils";
import { format, subDays } from "date-fns";
import { RegularTimeTab } from "./regular-time-tab";

const isPicked = (name: string) =>
	screen
		.getByRole("button", { name: new RegExp(`^${name}`) })
		.getAttribute("aria-pressed");

describe("RegularTimeTab", () => {
	it("opens on the first Client", () => {
		render(<RegularTimeTab date={new Date()} />);

		expect(isPicked("Ann")).toBe("true");
	});

	it("moves on to the next Client with nothing created after creating", async () => {
		const user = userEvent.setup();
		render(<RegularTimeTab date={new Date()} />);

		await user.click(screen.getByRole("button", { name: /^Bob/ }));
		await user.click(screen.getByRole("button", { name: "Create 1 Activity" }));
		await waitFor(() => expect(isPicked("Cat")).toBe("true"));

		await user.click(screen.getByRole("button", { name: "Create 1 Activity" }));
		await waitFor(() => expect(isPicked("Ann")).toBe("true"));

		await user.click(screen.getByRole("button", { name: "Create 1 Activity" }));
		await waitFor(() =>
			expect(["Ann", "Bob", "Cat"].map(isPicked)).toEqual([
				"false",
				"false",
				"false"
			])
		);
		expect(mutateAsync.mock.calls.map(([input]) => input.clientId)).toEqual([
			"Bob",
			"Cat",
			"Ann"
		]);
	});

	it("also ticks this week's days the Client had an Activity on last week", () => {
		const daysAgo = (n: number) => format(subDays(new Date(), n), "yyyy-MM-dd");
		// 9 and 10 days ago were last week; 2 days ago already has an Activity.
		datesWithActivity.data = [daysAgo(2), daysAgo(9), daysAgo(10)].sort();
		render(<RegularTimeTab date={new Date()} />);
		datesWithActivity.data = [];

		// Today, plus 3 days ago (10 - 7) but not 2 days ago (9 - 7).
		expect(
			screen.getByRole("button", { name: "Create 2 Activities" })
		).toBeEnabled();
	});

	it("shows and leaves unticked a day that clashes with another Client", () => {
		const daysAgo = (n: number) => format(subDays(new Date(), n), "yyyy-MM-dd");
		datesWithActivity.data = [daysAgo(8), daysAgo(9)];
		clashes.data = { [daysAgo(1)]: "Overlaps Bob 9:00am - 10:00am" };
		render(<RegularTimeTab date={new Date()} />);
		datesWithActivity.data = [];
		clashes.data = {};

		expect(
			screen.getByText("Overlaps Bob 9:00am - 10:00am")
		).toBeInTheDocument();
		// Today and 2 days ago, but not the clashing day before.
		expect(
			screen.getByRole("button", { name: "Create 2 Activities" })
		).toBeEnabled();
	});

	it("repeats last week for every Client in one click", async () => {
		const user = userEvent.setup();
		const daysAgo = (n: number) => format(subDays(new Date(), n), "yyyy-MM-dd");
		// Ann had 8, 9 and 10 days ago, already has 1 day ago and would clash 2
		// days ago; Bob had nothing.
		fetchDates.mockImplementation(
			async ({ clientId }) =>
				({
					Ann: [daysAgo(1), daysAgo(8), daysAgo(9), daysAgo(10)],
					Cat: [daysAgo(7)]
				})[clientId as string] ?? []
		);
		fetchClashes.mockImplementation(async ({ clientId }) =>
			clientId === "Ann" ? { [daysAgo(2)]: "Overlaps Bob" } : {}
		);
		mutateAsync.mockClear();
		render(<RegularTimeTab date={new Date()} />);

		await user.click(
			screen.getByRole("button", { name: "Repeat last week for every Client" })
		);

		await waitFor(() => expect(isPicked("Bob")).toBe("true"));
		const day = (n: number) => stripTimezone(subDays(new Date(), n));
		expect(mutateAsync.mock.calls.map(([input]) => input)).toEqual([
			{ clientId: "Ann", dates: [day(3)] },
			{ clientId: "Cat", dates: [day(0)] }
		]);
	});

	it("carries on past a Client the server refuses when repeating last week", async () => {
		const user = userEvent.setup();
		const daysAgo = (n: number) => format(subDays(new Date(), n), "yyyy-MM-dd");
		fetchDates.mockImplementation(async () => [daysAgo(7)]);
		mutateAsync.mockClear();
		mutateAsync.mockImplementation(async ({ clientId }) => {
			if (clientId === "Ann") throw new Error("Overlaps Bob 09:00 - 10:00");
			return { count: 1 };
		});
		render(<RegularTimeTab date={new Date()} />);

		await user.click(
			screen.getByRole("button", { name: "Repeat last week for every Client" })
		);

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"2 activities created. Skipped Ann (Overlaps Bob 09:00 - 10:00)"
			)
		);
		expect(isPicked("Ann")).toBe("true");
		expect(mutateAsync.mock.calls.map(([input]) => input.clientId)).toEqual([
			"Ann",
			"Bob",
			"Cat"
		]);
		mutateAsync.mockResolvedValue({ count: 1 });
	});
});
