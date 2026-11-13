import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { markPaid, matches } = vi.hoisted(() => ({
	markPaid: vi.fn().mockResolvedValue({}),
	matches: { invoiceIds: [] as (string | string[])[][] }
}));

vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));

const invoiceDetails = ["i1", "i2", "i3"].map((id) => ({
	id,
	invoiceNo: id.toUpperCase(),
	date: new Date("2026-07-20"),
	client: { name: `Client ${id}` },
	total: 100
}));

vi.mock("@/lib/trpc", async () => {
	const { useCallback, useState } = await import("react");
	return {
		trpc: {
			useUtils: () => ({
				invoice: {
					list: { invalidate: vi.fn() },
					matchByPayment: { invalidate: vi.fn() }
				}
			}),
			invoice: {
				matchByPayment: {
					useQuery: () => {
						const [data, setData] = useState<unknown>();
						const refetch = useCallback(async () => {
							const result = { ...matches, invoiceDetails };
							setData(result);
							return { data: result };
						}, []);
						return { data, isPending: !data, refetch };
					}
				},
				markPaid: { useMutation: () => ({ mutateAsync: markPaid }) }
			}
		}
	};
});

import LogPaymentDialog from "./log-payment-dialog";

const enterPayment = async () => {
	render(<LogPaymentDialog />);
	await userEvent.click(screen.getByRole("button", { name: "Log Payment" }));
	await userEvent.type(screen.getByPlaceholderText("Payment Amount"), "300");
	await screen.findByText("I1", undefined, { timeout: 2000 });
};

describe("LogPaymentDialog", () => {
	beforeEach(() => markPaid.mockClear());

	it("ticks every invoice of a single unambiguous match", async () => {
		matches.invoiceIds = [["i1", "i2", "i3"]];
		await enterPayment();

		await waitFor(() =>
			expect(
				screen
					.getAllByRole("checkbox")
					.every((box) => box.ariaChecked === "true")
			).toBe(true)
		);
		await userEvent.click(screen.getByRole("button", { name: "Mark as Paid" }));
		expect(markPaid).toHaveBeenCalledWith({
			ids: ["i1", "i2", "i3"],
			paidAt: expect.any(Date)
		});
	});

	it("leaves the choice to the user when the match is ambiguous", async () => {
		matches.invoiceIds = [["i1", ["i2", "i3"]]];
		await enterPayment();

		expect(
			screen.getAllByRole("checkbox").some((box) => box.ariaChecked === "true")
		).toBe(false);
		expect(screen.getByRole("button", { name: "Mark as Paid" })).toBeDisabled();
	});

	it("records the payment on the chosen day", async () => {
		matches.invoiceIds = [["i1"]];
		await enterPayment();

		fireEvent.change(screen.getByLabelText("Paid on"), {
			target: { value: "2026-07-24" }
		});
		await userEvent.click(screen.getByRole("button", { name: "Mark as Paid" }));
		expect(markPaid).toHaveBeenCalledWith({
			ids: ["i1"],
			paidAt: new Date("2026-07-24T00:00:00Z")
		});
	});
});
