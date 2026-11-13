import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { markPaid, toastError, invoice } = vi.hoisted(() => ({
	markPaid: vi.fn(),
	toastError: vi.fn(),
	invoice: { current: {} as Record<string, unknown> }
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
					useQuery: () => ({ data: invoice.current })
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

const sentInvoice = {
	id: "inv1",
	invoiceNo: "INV-1",
	date: new Date("2026-11-02"),
	status: "SENT",
	billTo: "",
	client: { id: "c1", name: "Ann" },
	activities: [],
	versions: [{ versionNumber: 1, total: 100 }]
};

describe("InvoicePage", () => {
	beforeEach(() => {
		invoice.current = sentInvoice;
	});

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

	it("records the payment on the worker's local today", async () => {
		process.env.TZ = "Australia/Sydney";
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-11-14T21:00:00Z"));
		markPaid.mockResolvedValue({});
		render(<InvoicePage invoiceId="inv1" />);

		await userEvent.click(screen.getByRole("button", { name: "Mark as Paid" }));

		expect(markPaid).toHaveBeenCalledWith({
			ids: ["inv1"],
			paidAt: new Date("2026-11-15T00:00:00Z")
		});
		vi.useRealTimers();
		delete process.env.TZ;
	});

	it("emails a sent invoice to the Client's invoice email", async () => {
		invoice.current = {
			...sentInvoice,
			client: {
				id: "c1",
				name: "Ann",
				number: "430123456",
				invoiceEmail: "plans@example.com"
			}
		};
		render(<InvoicePage invoiceId="inv1" />);

		await userEvent.click(
			screen.getByRole("button", { name: "Invoice actions" })
		);
		const href = screen.getByText("Email invoice").closest("a")?.href ?? "";
		const url = new URL(href);

		expect(url.protocol).toBe("mailto:");
		expect(url.pathname).toBe("plans@example.com");
		expect(url.searchParams.get("subject")).toBe("Invoice INV-1 - Ann");
		expect(url.searchParams.get("body")).toContain(
			"invoice INV-1 for Ann (NDIS 430123456), totalling $100.00"
		);
	});

	it("doesn't offer to email a draft", async () => {
		invoice.current = {
			...sentInvoice,
			status: "CREATED",
			client: { id: "c1", name: "Ann", invoiceEmail: "plans@example.com" }
		};
		render(<InvoicePage invoiceId="inv1" />);

		await userEvent.click(
			screen.getByRole("button", { name: "Invoice actions" })
		);

		expect(screen.queryByText("Email invoice")).not.toBeInTheDocument();
	});
});
