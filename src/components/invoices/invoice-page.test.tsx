import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { markPaid, toastError } = vi.hoisted(() => ({
	markPaid: vi.fn(),
	toastError: vi.fn()
}));

vi.mock("react-toastify", () => ({
	toast: { success: vi.fn(), error: toastError }
}));
vi.mock("next/router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/shared/use-rate-context", () => ({
	useRateContext: () => ({})
}));
vi.mock("@/components/invoices/invoice-document", () => ({
	default: () => null
}));
vi.mock("@/components/invoices/invoice-version-history", () => ({
	default: () => null
}));
vi.mock("@/components/invoices/invoice-activities", () => ({
	default: () => null
}));

vi.mock("@/lib/trpc", () => {
	const mutation = { useMutation: () => ({ mutateAsync: vi.fn() }) };
	return {
		trpc: {
			useUtils: () => ({
				invoice: {
					byId: { invalidate: vi.fn() },
					list: { invalidate: vi.fn() }
				}
			}),
			invoice: {
				byId: {
					useQuery: () => ({
						data: {
							id: "inv1",
							invoiceNo: "INV-1",
							date: new Date("2026-11-02"),
							status: "SENT",
							billTo: "",
							client: { id: "c1", name: "Ann" },
							activities: [],
							versions: [{ versionNumber: 1, total: 100 }]
						}
					})
				},
				send: mutation,
				amend: mutation,
				unmarkPaid: mutation,
				delete: mutation,
				markPaid: { useMutation: () => ({ mutateAsync: markPaid }) }
			}
		}
	};
});

import InvoicePage from "./invoice-page";

describe("InvoicePage", () => {
	it("bills the Client by name when Bill To was left blank", () => {
		render(<InvoicePage invoiceId="inv1" />);

		expect(screen.getByText("Bill to Ann")).toBeInTheDocument();
	});

	it("shows the server's reason when a status change is refused", async () => {
		markPaid.mockRejectedValue(new Error("INV-1 must be sent first"));
		render(<InvoicePage invoiceId="inv1" />);

		await userEvent.click(screen.getByRole("button", { name: "Mark as Paid" }));

		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith("INV-1 must be sent first")
		);
	});
});
