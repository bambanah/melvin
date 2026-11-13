import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const busyDay = new Date(2026, 6, 20);
const emptyDay = new Date(2026, 6, 21);

vi.mock("@/lib/trpc", () => ({
	trpc: {
		activity: {
			byDateRange: {
				useQuery: () => ({
					data: [{ id: "a", date: busyDay }],
					isLoading: false,
					refetch: vi.fn()
				})
			}
		}
	}
}));
vi.mock("@/components/shared/layout", () => ({
	default: ({ children }: { children: ReactNode }) => <div>{children}</div>
}));
vi.mock("./calendar-month", () => ({
	default: ({ onDayClick }: { onDayClick: (day: Date) => void }) => (
		<>
			<button onClick={() => onDayClick(busyDay)}>busy</button>
			<button onClick={() => onDayClick(emptyDay)}>empty</button>
		</>
	)
}));
vi.mock("./calendar-day-modal", () => ({
	default: ({ open }: { open: boolean }) => (open ? <div>day modal</div> : null)
}));
vi.mock("@/components/activities/multi-activity-form", () => ({
	MultiActivityForm: ({ open }: { open: boolean }) =>
		open ? <div>add activities</div> : null
}));

import CalendarView from "./calendar-view";

describe("CalendarView", () => {
	it("opens the day modal for a day with Activities", async () => {
		render(<CalendarView />);
		await userEvent.click(screen.getByRole("button", { name: "busy" }));
		expect(screen.getByText("day modal")).toBeInTheDocument();
		expect(screen.queryByText("add activities")).toBeNull();
	});

	it("opens Add Activities straight away for an empty day", async () => {
		render(<CalendarView />);
		await userEvent.click(screen.getByRole("button", { name: "empty" }));
		expect(screen.getByText("add activities")).toBeInTheDocument();
		expect(screen.queryByText("day modal")).toBeNull();
	});
});
