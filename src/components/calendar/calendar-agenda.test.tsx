import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/router", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/shared/use-rate-context", () => ({
	useRateContext: () => undefined
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		activity: {
			unbilledList: {
				useInfiniteQuery: () => ({ isSuccess: false })
			},
			unbilledSummary: { useQuery: () => ({ data: undefined }) },
			pending: { useQuery: () => ({ data: { Sam: [] } }) }
		}
	}
}));
vi.mock("@/components/shared/infinite-list", () => ({ default: () => null }));
vi.mock("@/components/invoices/create-all-invoices", () => ({
	CreateAllInvoicesButton: ({ onDone }: { onDone: () => void }) => (
		<button onClick={onDone}>Create all</button>
	)
}));

import CalendarAgenda from "./calendar-agenda";

describe("CalendarAgenda", () => {
	it("opens the Invoices list after creating all invoices", async () => {
		render(<CalendarAgenda />);
		await userEvent.click(screen.getByRole("button", { name: "Create all" }));
		expect(push).toHaveBeenCalledWith("/dashboard/invoices");
	});
});
