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
					sentAt: new Date("2026-11-15T08:00:00+11:00"),
					paidAt: null,
					total: 100,
					backfilled: false
				}
			]
		} as unknown as InvoiceByIdOutput;

		render(<InvoiceVersionHistory invoice={invoice} />);

		expect(screen.getByText(/15\/11\/2026/)).toBeInTheDocument();
	});
});
