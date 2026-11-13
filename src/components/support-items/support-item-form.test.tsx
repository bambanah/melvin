import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { update, create, replace, toastError } = vi.hoisted(() => ({
	update: vi.fn().mockResolvedValue({}),
	create: vi.fn().mockResolvedValue({ id: "new1" }),
	replace: vi.fn(),
	toastError: vi.fn()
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

vi.mock("react-toastify", () => ({
	toast: { success: vi.fn(), error: toastError }
}));
vi.mock("next/router", () => ({
	useRouter: () => ({ push: vi.fn(), replace })
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({
			supportItem: {
				list: { invalidate: vi.fn() },
				byId: { invalidate: vi.fn() }
			}
		}),
		supportItem: {
			create: { useMutation: () => ({ mutateAsync: create }) },
			update: { useMutation: () => ({ mutateAsync: update }) }
		}
	}
}));

import SupportItemForm from "./support-item-form";

describe("SupportItemForm", () => {
	it("sets a rate to its code's NDIS cap with 'Use cap'", async () => {
		render(
			<SupportItemForm
				existingSupportItem={
					{
						id: "s1",
						description: "Access Community",
						rateType: "HOUR",
						isGroup: false,
						weekdayCode: "01_011_0107_1_1",
						weekdayRate: "70",
						weeknightCode: null,
						weeknightRate: null,
						saturdayCode: null,
						saturdayRate: null,
						sundayCode: null,
						sundayRate: null
					} as never
				}
			/>
		);

		expect(screen.getByText(/NDIS cap \$73\.58/)).toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Use cap" }));
		await userEvent.click(screen.getByRole("button", { name: "Update" }));

		await waitFor(() =>
			expect(update).toHaveBeenCalledWith({
				supportItem: expect.objectContaining({ weekdayRate: 73.58 })
			})
		);
	});

	it("clears a rate left blank instead of saving $0", async () => {
		render(
			<SupportItemForm
				existingSupportItem={
					{
						id: "s1",
						description: "Access Community",
						rateType: "HOUR",
						isGroup: false,
						weekdayCode: "01_011_0107_1_1",
						weekdayRate: "70",
						weeknightCode: null,
						weeknightRate: null,
						saturdayCode: "01_011_0107_1_1",
						saturdayRate: "90",
						sundayCode: null,
						sundayRate: null
					} as never
				}
			/>
		);

		await userEvent.clear(screen.getByDisplayValue("90"));
		await userEvent.click(screen.getByRole("button", { name: "Update" }));

		await waitFor(() =>
			expect(update).toHaveBeenCalledWith({
				supportItem: expect.objectContaining({ saturdayRate: null })
			})
		);
	});

	it("shows the server's reason when the save fails", async () => {
		update.mockRejectedValueOnce(new Error("Support Item not found"));
		render(
			<SupportItemForm
				existingSupportItem={
					{
						id: "s1",
						description: "Access Community",
						rateType: "HOUR",
						isGroup: false,
						weekdayCode: "01_011_0107_1_1",
						weekdayRate: "70",
						weeknightCode: null,
						weeknightRate: null,
						saturdayCode: null,
						saturdayRate: null,
						sundayCode: null,
						sundayRate: null
					} as never
				}
			/>
		);

		await userEvent.click(screen.getByRole("button", { name: "Update" }));

		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith("Support Item not found")
		);
	});

	it("disables Update until the save finishes", async () => {
		update.mockReturnValueOnce(new Promise(() => {}));
		render(
			<SupportItemForm
				existingSupportItem={
					{
						id: "s1",
						description: "Access Community",
						rateType: "HOUR",
						isGroup: false,
						weekdayCode: "01_011_0107_1_1",
						weekdayRate: "70",
						weeknightCode: null,
						weeknightRate: null,
						saturdayCode: null,
						saturdayRate: null,
						sundayCode: null,
						sundayRate: null
					} as never
				}
			/>
		);

		await userEvent.click(screen.getByRole("button", { name: "Update" }));

		await waitFor(() => expect(update).toHaveBeenCalled());
		expect(screen.getByRole("button", { name: "Update" })).toBeDisabled();
	});

	it("returns to the Support Item's page after saving", async () => {
		render(
			<SupportItemForm
				existingSupportItem={
					{
						id: "s1",
						description: "Access Community",
						rateType: "HOUR",
						isGroup: false,
						weekdayCode: "01_011_0107_1_1",
						weekdayRate: "70",
						weeknightCode: null,
						weeknightRate: null,
						saturdayCode: null,
						saturdayRate: null,
						sundayCode: null,
						sundayRate: null
					} as never
				}
			/>
		);

		await userEvent.click(screen.getByRole("button", { name: "Update" }));

		await waitFor(() =>
			expect(replace).toHaveBeenCalledWith("/dashboard/support-items/s1")
		);
	});

	it("opens the Price Guide in a new tab, keeping the form's input", () => {
		render(<SupportItemForm />);

		const link = screen.getByRole("link", { name: "Price Guide" });
		expect(link).toHaveAttribute(
			"href",
			"https://www.ndis.gov.au/providers/pricing-arrangements"
		);
		expect(link).toHaveAttribute("target", "_blank");
	});
});
