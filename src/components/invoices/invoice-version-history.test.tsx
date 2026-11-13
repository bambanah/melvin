import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/invoices/use-invoice-actions", () => ({
	toastInvoiceError: vi.fn(),
	useDownloadInvoicePdf: () => vi.fn(),
	useInvalidateInvoice: () => vi.fn()
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		invoice: {
			deleteVersion: { useMutation: () => ({ mutateAsync: vi.fn() }) }
		}
	}
}));

import type { InvoiceByIdOutput } from "@/server/api/routers/invoice-router";
import InvoiceVersionHistory from "./invoice-version-history";

describe("InvoiceVersionHistory", () => {
	afterEach(() => {
		delete process.env.TZ;
	});

	it("shows the day the worker sent the invoice in their own time zone", () => {
		process.env.TZ = "Australia/Sydney";
		const invoice = {
			id: "inv1",
			versions: [
				{
					versionNumber: 1,
					displayInvoiceNo: "INV-1",
					// 8am on 15 November in Sydney
					sentAt: new Date("2026-11-14T21:00:00Z"),
					paidAt: null,
					total: 100,
					backfilled: false
				}
			]
		} as unknown as InvoiceByIdOutput;

		render(<InvoiceVersionHistory invoice={invoice} />);

		expect(screen.getByText("Sent 15/11/2026")).toBeInTheDocument();
	});
});
