import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { nextInvoiceNo, clientBillTo, pendingActivities, invoiceActivities } =
	vi.hoisted(() => ({
		nextInvoiceNo: {
			current: {} as { nextInvoiceNo: string; latestInvoiceNo?: string }
		},
		clientBillTo: { current: "" },
		pendingActivities: { current: [] as unknown[] },
		invoiceActivities: { current: [] as unknown[] }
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
vi.mock("@/components/forms/client-select", () => ({
	default: ({ onValueChange }: { onValueChange: (id: string) => void }) => (
		<>
			<button type="button" onClick={() => onValueChange("bob")}>
				Pick Bob
			</button>
			<button type="button" onClick={() => onValueChange("ann")}>
				Pick Ann
			</button>
		</>
	)
}));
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
				useQuery: (
					{ invoiceId }: { invoiceId?: string },
					opts?: { enabled?: boolean }
				) => ({
					data:
						opts?.enabled === false
							? undefined
							: {
									activities: invoiceId
										? invoiceActivities.current
										: pendingActivities.current
								}
				})
			}
		},
		user: {
			fetch: { useQuery: () => ({ data: { transitRatePerKm: 0.99 } }) }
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
		invoiceActivities.current = [];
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

	it("marks Activities dated after today as upcoming", () => {
		const activity = (id: string, date: string) => ({
			id,
			date: new Date(date),
			startTime: new Date("1970-01-01T09:00Z"),
			endTime: new Date("1970-01-01T10:00Z"),
			supportItem: { description: id }
		});
		pendingActivities.current = [
			activity("past", "2026-01-05"),
			activity("future", "2999-01-01")
		];
		render(<InvoiceForm defaultClientId="ann" onSubmit={vi.fn()} />);

		expect(screen.getAllByText("Upcoming")).toHaveLength(1);
		expect(screen.getByText("future").parentElement).toHaveTextContent(
			"Upcoming"
		);
	});

	it("counts the selected Activities and selects or clears them all", async () => {
		const activity = (id: string, date: string) => ({
			id,
			date: new Date(date),
			startTime: new Date("1970-01-01T09:00Z"),
			endTime: new Date("1970-01-01T10:00Z"),
			supportItem: { description: id }
		});
		pendingActivities.current = [
			activity("past", "2026-01-05"),
			activity("future", "2999-01-01")
		];
		render(<InvoiceForm defaultClientId="ann" onSubmit={vi.fn()} />);

		expect(screen.getByText("1 of 2 selected")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Select all" }));
		expect(await screen.findByText("2 of 2 selected")).toBeInTheDocument();
		expect(document.getElementById("future")).toBeChecked();

		fireEvent.click(screen.getByRole("button", { name: "Clear" }));
		expect(await screen.findByText("0 of 2 selected")).toBeInTheDocument();
		expect(document.getElementById("past")).not.toBeChecked();
	});

	it("lists an existing invoice's own Activities so they can be unticked", async () => {
		const activity = (id: string) => ({
			id,
			date: new Date("2026-01-05"),
			startTime: new Date("1970-01-01T09:00Z"),
			endTime: new Date("1970-01-01T10:00Z"),
			supportItem: { description: id }
		});
		invoiceActivities.current = [activity("own")];
		pendingActivities.current = [activity("pending")];
		const existingInvoice = {
			id: "inv",
			clientId: "ann",
			invoiceNo: "INV-3",
			billTo: "Ann",
			date: new Date("2026-11-01"),
			activities: [{ id: "own" }, { id: "unlisted" }],
			activitiesToCreate: []
		} as unknown as InvoiceByIdOutput;
		const onSubmit = vi.fn();
		render(
			<InvoiceForm existingInvoice={existingInvoice} onSubmit={onSubmit} />
		);

		expect(document.getElementById("own")).toBeChecked();
		expect(screen.getByText("1 of 2 selected")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Select all" }));
		fireEvent.click(await screen.findByRole("button", { name: "Clear" }));
		fireEvent.click(screen.getByRole("button", { name: "Update" }));

		await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled());
		expect(onSubmit.mock.calls[0][0].activityIds).toEqual(["unlisted"]);
	});

	it("swaps an existing invoice's Activities when its Client is changed", async () => {
		const activity = (id: string) => ({
			id,
			date: new Date("2026-01-05"),
			startTime: new Date("1970-01-01T09:00Z"),
			endTime: new Date("1970-01-01T10:00Z"),
			supportItem: { description: id }
		});
		invoiceActivities.current = [activity("own")];
		pendingActivities.current = [activity("pending")];
		const existingInvoice = {
			id: "inv",
			clientId: "ann",
			invoiceNo: "INV-3",
			billTo: "Ann",
			date: new Date("2026-11-01"),
			activities: [{ id: "own" }, { id: "unlisted" }],
			activitiesToCreate: []
		} as unknown as InvoiceByIdOutput;
		const onSubmit = vi.fn();
		render(
			<InvoiceForm existingInvoice={existingInvoice} onSubmit={onSubmit} />
		);

		fireEvent.click(screen.getByRole("button", { name: "Pick Bob" }));
		expect(await screen.findByText("1 of 1 selected")).toBeInTheDocument();
		expect(document.getElementById("own")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Pick Ann" }));
		expect(await screen.findByText("1 of 2 selected")).toBeInTheDocument();
		expect(document.getElementById("own")).toBeChecked();

		fireEvent.click(screen.getByRole("button", { name: "Pick Bob" }));
		await screen.findByText("1 of 1 selected");
		fireEvent.click(screen.getByRole("button", { name: "Update" }));

		await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled());
		expect(onSubmit.mock.calls[0][0].activityIds).toEqual(["pending"]);
	});

	it("totals the selected Activities at the Client's custom rate", async () => {
		const activity = (id: string, date: string) => ({
			id,
			date: new Date(date),
			startTime: new Date("1970-01-01T09:00Z"),
			endTime: new Date("1970-01-01T11:00Z"),
			supportItem: {
				description: id,
				rateType: "HOUR",
				weekdayCode: "01_011_0107_1_1",
				weekdayRate: 100,
				supportItemRates: [{ weekdayRate: 120 }]
			}
		});
		pendingActivities.current = [
			activity("monday", "2026-01-05"),
			activity("tuesday", "2026-01-06")
		];
		render(<InvoiceForm defaultClientId="ann" onSubmit={vi.fn()} />);

		expect(screen.getByText("$480.00")).toBeInTheDocument();

		fireEvent.click(document.getElementById("tuesday")!);
		expect(await screen.findByText("$240.00")).toBeInTheDocument();
	});
});
