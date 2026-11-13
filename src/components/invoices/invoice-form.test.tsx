import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { nextInvoiceNo, clientBillTo, pendingActivities } = vi.hoisted(() => ({
	nextInvoiceNo: {
		current: {} as { nextInvoiceNo: string; latestInvoiceNo?: string }
	},
	clientBillTo: { current: "" },
	pendingActivities: { current: [] as unknown[] }
}));

// Radix Checkbox measures itself, and jsdom has no ResizeObserver
vi.stubGlobal(
	"ResizeObserver",
	class {
		observe() {}
		unobserve() {}
		disconnect() {}
	}
);

vi.mock("next/router", () => ({ useRouter: () => ({ back: vi.fn() }) }));
vi.mock("@/components/forms/client-select", () => ({ default: () => null }));
vi.mock("./invoice-activity-creation-form", () => ({ default: () => null }));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		clients: {
			getBillTo: {
				useQuery: () => ({ data: clientBillTo.current, refetch: vi.fn() })
			},
			getNextInvoiceNo: {
				useQuery: () => ({ data: nextInvoiceNo.current, refetch: vi.fn() })
			}
		},
		activity: {
			list: {
				useQuery: () => ({ data: { activities: pendingActivities.current } })
			}
		}
	}
}));

import { InvoiceByIdOutput } from "@/server/api/routers/invoice-router";
import InvoiceForm from "./invoice-form";

describe("InvoiceForm", () => {
	beforeEach(() => {
		nextInvoiceNo.current = {
			nextInvoiceNo: "INV-4",
			latestInvoiceNo: "INV-3"
		};
		clientBillTo.current = "";
		pendingActivities.current = [];
	});

	it("names the previous invoice even when the Client has no Bill To", () => {
		render(<InvoiceForm defaultClientId="ann" onSubmit={vi.fn()} />);

		expect(screen.getByText("Previous invoice was INV-3")).toBeInTheDocument();
	});

	it("doesn't mention a previous invoice for a Client's first invoice", () => {
		nextInvoiceNo.current = { nextInvoiceNo: "INV-1", latestInvoiceNo: "" };
		render(<InvoiceForm defaultClientId="ann" onSubmit={vi.fn()} />);

		expect(screen.queryByText(/Previous invoice was/)).not.toBeInTheDocument();
	});

	it("keeps an existing invoice's own Bill To rather than the Client's", () => {
		clientBillTo.current = "Plan Manager Pty Ltd";
		const existingInvoice = {
			clientId: "ann",
			invoiceNo: "INV-3",
			billTo: "Ann's Guardian",
			date: new Date("2026-11-01"),
			activities: []
		} as unknown as InvoiceByIdOutput;
		render(
			<InvoiceForm existingInvoice={existingInvoice} onSubmit={vi.fn()} />
		);

		expect(screen.getByLabelText("Bill To")).toHaveValue("Ann's Guardian");
		expect(
			screen.queryByText("Loaded from client information")
		).not.toBeInTheDocument();
	});

	it("fills Bill To from the Client on a new invoice", () => {
		clientBillTo.current = "Plan Manager Pty Ltd";
		render(<InvoiceForm defaultClientId="ann" onSubmit={vi.fn()} />);

		expect(screen.getByLabelText("Bill To")).toHaveValue(
			"Plan Manager Pty Ltd"
		);
	});

	it("leaves Activities dated after today unticked on a new invoice", () => {
		const activity = (id: string, date: string) => ({
			id,
			date: new Date(date),
			startTime: new Date("1970-01-01T09:00Z"),
			endTime: new Date("1970-01-01T10:00Z"),
			supportItem: { description: "Standard Support" }
		});
		pendingActivities.current = [
			activity("past", "2026-01-05"),
			activity("future", "2999-01-01")
		];
		render(<InvoiceForm defaultClientId="ann" onSubmit={vi.fn()} />);

		expect(document.getElementById("past")).toBeChecked();
		expect(document.getElementById("future")).not.toBeChecked();
	});
});
