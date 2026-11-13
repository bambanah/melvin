import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, listQuery, clientsQuery } = vi.hoisted(() => ({
	router: {
		query: {} as Record<string, string>,
		pathname: "/dashboard/invoices",
		replace: vi.fn()
	},
	listQuery: vi.fn(),
	clientsQuery: vi.fn()
}));

vi.mock("next/router", () => ({ useRouter: () => router }));

vi.mock("@/lib/trpc", () => {
	const mutation = { useMutation: () => ({ mutateAsync: vi.fn() }) };
	return {
		trpc: {
			invoice: {
				list: { useQuery: listQuery },
				send: mutation,
				amend: mutation,
				markPaid: mutation,
				unmarkPaid: mutation,
				delete: mutation
			},
			clients: { list: { useQuery: clientsQuery } },
			activity: { pending: { useQuery: () => ({ data: undefined }) } },
			user: { fetch: { useQuery: () => ({ data: undefined }) } },
			useUtils: () => ({})
		}
	};
});

vi.mock("./log-payment-dialog", () => ({ default: () => null }));
vi.mock("./missing-payment-details", () => ({
	MissingPaymentDetails: () => null
}));
vi.mock("./use-invoice-actions", () => ({
	useSendAndDownloadInvoices: () => vi.fn(),
	toastInvoiceError: () => vi.fn()
}));

import InvoiceList from "./invoice-list";

const sentInvoice = (id: string, invoiceNo: string, total: number) => ({
	id,
	invoiceNo,
	status: "SENT",
	date: new Date("2026-11-02T00:00:00Z"),
	client: { id: "c1", name: "Ann", number: null, invoiceEmail: null },
	activities: [],
	versions: [
		{
			total,
			displayInvoiceNo: invoiceNo,
			sentAt: new Date("2026-11-02T12:00:00")
		}
	]
});

describe("InvoiceList", () => {
	beforeEach(() => {
		router.query = {};
		clientsQuery.mockImplementation(
			({ includeInactive }: { includeInactive?: boolean }) => ({
				data: {
					clients: [
						{ id: "c1", name: "Ann" },
						...(includeInactive ? [{ id: "c2", name: "Bob" }] : [])
					]
				}
			})
		);
		listQuery.mockReturnValue({
			data: {
				invoices: [
					sentInvoice("i1", "INV-1", 200.25),
					sentInvoice("i2", "INV-2", 100.25)
				]
			}
		});
	});

	it("lists only sent invoices under Awaiting payment", () => {
		router.query = { status: "sent" };
		render(<InvoiceList />);

		expect(listQuery).toHaveBeenCalledWith(
			expect.objectContaining({ status: ["SENT"] })
		);
		expect(screen.getByText("Awaiting payment")).toBeTruthy();
	});

	it("shows how long ago each awaiting invoice was sent", () => {
		vi.useFakeTimers({
			toFake: ["Date"],
			now: new Date("2026-11-25T03:00:00")
		});
		render(<InvoiceList />);
		vi.useRealTimers();

		expect(screen.getAllByText("Sent 23 days ago")).toHaveLength(2);
	});

	it("shows an inactive Client picked in the Client filter", () => {
		router.query = { client: "c2" };
		render(<InvoiceList />);

		expect(
			screen
				.getAllByRole("combobox")
				.some((combobox) => combobox.textContent === "Bob")
		).toBe(true);
	});

	it("totals the listed invoices", () => {
		render(<InvoiceList />);

		expect(screen.getByText("2 invoices, total $300.50")).toBeTruthy();
	});

	it("shows an amended invoice under its versioned number", () => {
		listQuery.mockReturnValue({
			data: {
				invoices: [
					{
						...sentInvoice("i1", "INV-1", 100),
						versions: [{ total: 100, displayInvoiceNo: "INV-1a" }]
					}
				]
			}
		});
		render(<InvoiceList />);

		expect(screen.getByText("INV-1a")).toBeTruthy();
	});

	it("offers to email a sent invoice to the Client's invoice email", async () => {
		listQuery.mockReturnValue({
			data: {
				invoices: [
					{
						...sentInvoice("i1", "INV-1", 100),
						client: {
							id: "c1",
							name: "Ann",
							number: "430000001",
							invoiceEmail: "plan@example.com"
						}
					}
				]
			}
		});
		render(<InvoiceList />);

		await userEvent.click(screen.getByTestId("more-actions"));
		const href = screen.getByText("Email invoice").closest("a")!.href;
		const url = new URL(href);

		expect(url.pathname).toBe("plan@example.com");
		expect(url.searchParams.get("subject")).toBe("Invoice INV-1 - Ann");
		expect(url.searchParams.get("body")).toContain(
			"invoice INV-1 for Ann (NDIS 430000001), totalling $100.00"
		);
	});

	it("doesn't offer to email a draft", async () => {
		listQuery.mockReturnValue({
			data: {
				invoices: [
					{
						...sentInvoice("i1", "INV-1", 100),
						status: "CREATED",
						versions: [],
						client: {
							id: "c1",
							name: "Ann",
							number: null,
							invoiceEmail: "plan@example.com"
						}
					}
				]
			}
		});
		render(<InvoiceList />);

		await userEvent.click(screen.getByTestId("more-actions"));

		expect(screen.getByText("Copy Email")).toBeTruthy();
		expect(screen.queryByText("Email invoice")).toBeNull();
	});

	it("offers Edit and Delete only on a draft that has never been sent", async () => {
		listQuery.mockReturnValue({
			data: {
				invoices: [
					sentInvoice("i1", "INV-1", 100),
					{ ...sentInvoice("i2", "INV-2", 100), status: "CREATED" },
					{
						...sentInvoice("i3", "INV-3", 100),
						status: "CREATED",
						versions: []
					}
				]
			}
		});
		render(<InvoiceList />);
		const [sent, amended, draft] = screen.getAllByTestId("more-actions");

		await userEvent.click(sent);
		expect(screen.queryByText("Edit")).toBeNull();
		expect(screen.queryByText("Delete")).toBeNull();
		await userEvent.keyboard("{Escape}");

		await userEvent.click(amended);
		expect(screen.getByText("Edit")).toBeTruthy();
		expect(screen.queryByText("Delete")).toBeNull();
		await userEvent.keyboard("{Escape}");

		await userEvent.click(draft);
		expect(screen.getByText("Edit")).toBeTruthy();
		expect(screen.getByText("Delete")).toBeTruthy();
	});
});
