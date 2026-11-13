import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const { push, unbilled } = vi.hoisted(() => ({
	push: vi.fn(),
	unbilled: {
		activities: [] as unknown[],
		summary: undefined as unknown
	}
}));

vi.mock("next/router", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/shared/use-rate-context", () => ({
	useRateContext: () => undefined
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		activity: {
			unbilledList: {
				useInfiniteQuery: () => ({
					isSuccess: true,
					data: { pages: [{ activities: unbilled.activities }] }
				})
			},
			unbilledSummary: { useQuery: () => ({ data: unbilled.summary }) },
			pending: { useQuery: () => ({ data: { Sam: [] } }) }
		}
	}
}));
vi.mock("@/components/shared/infinite-list", () => ({
	default: ({ children }: { children: (rows: unknown[]) => ReactNode }) =>
		children(unbilled.activities)
}));
vi.mock("@/lib/activity-utils", () => ({ getTotalCostOfActivities: () => 0 }));
vi.mock("./activity-sub-lines", () => ({ default: () => null }));
vi.mock("@/components/invoices/create-all-invoices", () => ({
	CreateAllInvoicesButton: ({ onDone }: { onDone: () => void }) => (
		<button onClick={onDone}>Create all</button>
	)
}));

import { stripTimezone } from "@/lib/date-utils";
import CalendarAgenda from "./calendar-agenda";

const DAY = 24 * 60 * 60 * 1000;
const activityOn = (offsetDays: number) => ({
	id: `a${offsetDays}`,
	date: new Date(stripTimezone(new Date()).getTime() + offsetDays * DAY),
	supportItem: { description: "Community access" },
	client: { name: "Sam" }
});

describe("CalendarAgenda", () => {
	it("opens the Invoices list after creating all invoices", async () => {
		render(<CalendarAgenda />);
		await userEvent.click(screen.getByRole("button", { name: "Create all" }));
		expect(push).toHaveBeenCalledWith("/dashboard/invoices");
	});

	it("marks only future days as Upcoming", () => {
		unbilled.activities = [activityOn(-7), activityOn(0), activityOn(7)];
		render(<CalendarAgenda />);
		expect(screen.getAllByText("Upcoming")).toHaveLength(1);
	});

	it("shows work dated after today as upcoming beside the total", () => {
		unbilled.activities = [activityOn(-7), activityOn(7)];
		unbilled.summary = { count: 1, total: 100, upcomingCount: 1 };
		render(<CalendarAgenda />);
		expect(
			screen.getByText("1 activity · $100 · 1 upcoming")
		).toBeInTheDocument();
	});
});
