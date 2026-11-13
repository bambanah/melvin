import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { modify, toastError } = vi.hoisted(() => ({
	modify: vi.fn(),
	toastError: vi.fn()
}));

vi.mock("react-toastify", () => ({
	toast: { success: vi.fn(), error: toastError }
}));
vi.mock("next/router", () => ({
	useRouter: () => ({ back: vi.fn(), push: vi.fn() })
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => null }));
vi.mock("@/components/forms/client-select", () => ({ default: () => null }));
vi.mock("@/components/forms/support-item-select", () => ({
	default: () => null
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({}),
		activity: {
			add: { useMutation: () => ({ mutateAsync: vi.fn() }) },
			modify: { useMutation: () => ({ mutateAsync: modify }) }
		},
		trip: { removeActivity: { useMutation: () => ({}) } },
		user: { fetch: { useQuery: () => ({}) } },
		clients: { byId: { useQuery: () => ({}) } }
	}
}));

import ActivityForm from "./activity-form";

describe("ActivityForm", () => {
	it("shows the server's reason when saving fails", async () => {
		modify.mockRejectedValueOnce(
			new Error("Invoice INV-7 is sent — amend it first")
		);

		render(
			<ActivityForm
				existingActivity={
					{
						id: "a1",
						date: new Date("2026-11-10T00:00:00Z"),
						client: { id: "c1" },
						supportItem: { id: "s1" },
						startTime: new Date("1970-01-01T09:00:00Z"),
						endTime: new Date("1970-01-01T11:00:00Z")
					} as never
				}
			/>
		);

		await userEvent.click(screen.getByRole("button", { name: "Update" }));

		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith(
				"Invoice INV-7 is sent — amend it first"
			)
		);
	});

	it("shows the invoice lock instead of the form when the invoice is sent", () => {
		render(
			<ActivityForm
				existingActivity={
					{
						id: "a1",
						date: new Date("2026-11-10T00:00:00Z"),
						client: { id: "c1" },
						supportItem: { id: "s1" },
						invoice: { id: "inv1", invoiceNo: "INV-7", status: "SENT" }
					} as never
				}
			/>
		);

		expect(screen.getByText(/INV-7, which is sent/)).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Open INV-7" }).getAttribute("href")
		).toBe("/dashboard/invoices/inv1");
		expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
	});
});
