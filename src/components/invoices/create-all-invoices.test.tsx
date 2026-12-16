import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mutateAsync, invoiceNos, toast } = vi.hoisted(() => ({
	mutateAsync: vi.fn().mockResolvedValue({}),
	invoiceNos: new Map<string, string>(),
	toast: { error: vi.fn(), success: vi.fn() }
}));

vi.mock("react-toastify", () => ({ toast }));

vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({
			clients: {
				getNextInvoiceNo: {
					fetch: async ({ id }: { id: string }) => ({
						nextInvoiceNo: invoiceNos.get(id) ?? ""
					})
				},
				getBillTo: { fetch: async ({ id }: { id: string }) => `${id} bill` }
			},
			invoice: { list: { invalidate: vi.fn() } },
			activity: { invalidate: vi.fn() }
		}),
		invoice: { create: { useMutation: () => ({ mutateAsync }) } }
	}
}));

import { ActivityPendingOutput } from "@/server/api/routers/activity-router";
import { CreateAllInvoicesButton } from "./create-all-invoices";

const activity = (id: string, clientId: string, date = "2026-01-05") => ({
	id,
	date: new Date(date),
	client: { id: clientId, name: "Sam" }
});

const twoClientsSharingAName = {
	Sam: [activity("a1", "c1"), activity("a2", "c2"), activity("a3", "c1")]
} as unknown as ActivityPendingOutput;

describe("CreateAllInvoicesButton", () => {
	beforeEach(() => {
		mutateAsync.mockClear();
		toast.error.mockClear();
		invoiceNos.clear();
	});

	it("creates one invoice per Client with all its Pending Activities", async () => {
		invoiceNos.set("c1", "A-2").set("c2", "B-7");
		const onDone = vi.fn();
		render(
			<CreateAllInvoicesButton
				pending={twoClientsSharingAName}
				onDone={onDone}
			/>
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Create all 2 invoices" })
		);

		await waitFor(() => expect(onDone).toHaveBeenCalled());
		expect(mutateAsync.mock.calls.map(([{ invoice }]) => invoice)).toEqual([
			expect.objectContaining({
				clientId: "c1",
				invoiceNo: "A-2",
				billTo: "c1 bill",
				activityIds: ["a1", "a3"]
			}),
			expect.objectContaining({
				clientId: "c2",
				invoiceNo: "B-7",
				billTo: "c2 bill",
				activityIds: ["a2"]
			})
		]);
	});

	it("skips a Client that has no next invoice number", async () => {
		invoiceNos.set("c1", "A-2");
		const onDone = vi.fn();
		render(
			<CreateAllInvoicesButton
				pending={twoClientsSharingAName}
				onDone={onDone}
			/>
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Create all 2 invoices" })
		);

		await waitFor(() => expect(onDone).toHaveBeenCalled());
		expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Sam"));
		expect(mutateAsync.mock.calls.map(([{ invoice }]) => invoice)).toEqual([
			expect.objectContaining({ clientId: "c1", invoiceNo: "A-2" })
		]);
	});

	it("creates nothing when no Client has a next invoice number", async () => {
		const onDone = vi.fn();
		render(
			<CreateAllInvoicesButton
				pending={twoClientsSharingAName}
				onDone={onDone}
			/>
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Create all 2 invoices" })
		);

		await waitFor(() => expect(toast.error).toHaveBeenCalled());
		expect(mutateAsync).not.toHaveBeenCalled();
		expect(onDone).not.toHaveBeenCalled();
	});

	it("leaves out Activities dated after today", async () => {
		invoiceNos.set("c1", "A-2").set("c2", "B-7").set("c3", "C-1");
		const onDone = vi.fn();
		const withFuture = {
			Sam: [
				activity("a1", "c1"),
				activity("a2", "c1", "2999-01-01"),
				activity("a3", "c2"),
				activity("a4", "c3", "2999-01-01")
			]
		} as unknown as ActivityPendingOutput;
		render(<CreateAllInvoicesButton pending={withFuture} onDone={onDone} />);

		await userEvent.click(
			screen.getByRole("button", { name: "Create all 2 invoices" })
		);

		await waitFor(() => expect(onDone).toHaveBeenCalled());
		expect(
			mutateAsync.mock.calls.map(([{ invoice }]) => invoice.activityIds)
		).toEqual([["a1"], ["a3"]]);
	});
});
