import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { send, fetchPdf, downloadOrSharePdf, toastError } = vi.hoisted(() => ({
	send: vi.fn(),
	fetchPdf: vi.fn(),
	downloadOrSharePdf: vi.fn(),
	toastError: vi.fn()
}));

vi.mock("react-toastify", () => ({ toast: { error: toastError } }));
vi.mock("@/lib/download-pdf", () => ({ downloadOrSharePdf }));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({
			invoice: {
				byId: { invalidate: vi.fn() },
				list: { invalidate: vi.fn() }
			},
			pdf: { forInvoice: { fetch: fetchPdf } }
		}),
		invoice: { send: { useMutation: () => ({ mutateAsync: send }) } }
	}
}));

import {
	useDownloadInvoicePdf,
	useSendAndDownloadInvoices
} from "./use-invoice-actions";

beforeEach(() => vi.clearAllMocks());

describe("useSendAndDownloadInvoices", () => {
	it("toasts the server's reason when the send is refused", async () => {
		send.mockRejectedValue(new Error("Invoice has no activities"));
		const { result } = renderHook(() => useSendAndDownloadInvoices());

		await result.current(["inv1"]);

		expect(toastError).toHaveBeenCalledWith("Invoice has no activities");
		expect(fetchPdf).not.toHaveBeenCalled();
	});

	it("names the sent invoice whose PDF failed and still downloads the rest", async () => {
		send.mockResolvedValue({
			invoices: [
				{ id: "inv1", invoiceNo: "INV-1", versions: [] },
				{ id: "inv2", invoiceNo: "INV-2", versions: [] }
			]
		});
		fetchPdf
			.mockRejectedValueOnce(new Error("render failed"))
			.mockResolvedValueOnce("data:application/pdf;base64,");
		const { result } = renderHook(() => useSendAndDownloadInvoices());

		await result.current(["inv1", "inv2"]);

		expect(toastError).toHaveBeenCalledWith(
			"INV-1 was sent, but its PDF failed to download - download it from the invoice page"
		);
		expect(downloadOrSharePdf).toHaveBeenCalledWith(
			"data:application/pdf;base64,",
			"INV-2.pdf"
		);
	});
});

describe("useDownloadInvoicePdf", () => {
	it("toasts instead of failing silently", async () => {
		fetchPdf.mockRejectedValue(new Error("render failed"));
		const { result } = renderHook(() => useDownloadInvoicePdf("inv1"));

		await result.current("INV-1");

		expect(toastError).toHaveBeenCalledWith("render failed");
	});
});
