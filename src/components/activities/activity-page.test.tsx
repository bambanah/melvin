import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { activity } = vi.hoisted(() => ({
	activity: {
		id: "a1",
		date: new Date("2026-11-10T00:00:00Z"),
		startTime: new Date("1970-01-01T09:00:00Z"),
		endTime: new Date("1970-01-01T11:00:00Z"),
		supportItem: { description: "Community access" },
		client: { id: "c1", name: "Sam" },
		invoice: null as null | { id: string; invoiceNo: string; status: string }
	}
}));

vi.mock("next/router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/activities/activity-breakdown", () => ({
	default: () => null
}));
vi.mock("@/lib/billing-lines", () => ({
	getRateForActivity: () => ["01_011"]
}));
vi.mock("@/lib/trip-utils", () => ({
	standaloneTransit: () => ({ durationCapped: false })
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({}),
		user: { fetch: { useQuery: () => ({}) } },
		activity: {
			byId: { useQuery: () => ({ data: activity }) },
			delete: { useMutation: () => ({}) }
		}
	}
}));

import ActivityPage from "./activity-page";

describe("ActivityPage", () => {
	it("offers Edit for an Activity on a draft invoice", () => {
		activity.invoice = { id: "i1", invoiceNo: "INV-7", status: "CREATED" };
		render(<ActivityPage activityId="a1" />);

		expect(screen.getByRole("link", { name: "Edit" })).toBeTruthy();
		expect(screen.queryByRole("link", { name: /Amend/ })).toBeNull();
	});

	it("points to amending the invoice instead of Edit and Delete once it is sent", () => {
		activity.invoice = { id: "i1", invoiceNo: "INV-7", status: "SENT" };
		render(<ActivityPage activityId="a1" />);

		expect(
			screen
				.getByRole("link", { name: "Amend INV-7 to edit" })
				.getAttribute("href")
		).toBe("/dashboard/invoices/i1");
		expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Activity actions" })
		).toBeNull();
	});
});
