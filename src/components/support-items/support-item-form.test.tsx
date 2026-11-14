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

// Radix Select needs pointer capture and scrollIntoView, which jsdom lacks
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};
Element.prototype.scrollIntoView = () => {};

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

	it("fills the blanks from the weekday code's NDIS catalogue support", async () => {
		render(<SupportItemForm />);

		await userEvent.type(
			screen.getAllByPlaceholderText("XX_XXX_XXXX_X_X")[0],
			"01_011_0107_1_1"
		);
		await userEvent.type(screen.getAllByPlaceholderText("rate")[0], "70");
		await userEvent.click(
			screen.getByRole("button", { name: "Fill blanks from NDIS catalogue" })
		);
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await waitFor(() =>
			expect(create).toHaveBeenCalledWith({
				supportItem: expect.objectContaining({
					description: "Assistance With Self-Care Activities - Standard",
					weekdayCode: "01_011_0107_1_1",
					weekdayRate: 70,
					weeknightCode: "01_015_0107_1_1",
					weeknightRate: 81.07,
					saturdayCode: "01_013_0107_1_1",
					saturdayRate: 103.54,
					sundayCode: "01_014_0107_1_1",
					sundayRate: 133.5
				})
			})
		);
		expect(
			screen.queryByRole("button", { name: "Fill blanks from NDIS catalogue" })
		).not.toBeInTheDocument();
	});

	it("fills the form from a support picked in the NDIS catalogue", async () => {
		render(<SupportItemForm />);

		await userEvent.click(
			screen.getByRole("combobox", { name: "Start from the NDIS catalogue" })
		);
		await userEvent.click(
			screen.getByRole("option", {
				name: "Access Community Social and Rec Activ - Standard (04_104_0125_6_1)"
			})
		);
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await waitFor(() =>
			expect(create).toHaveBeenCalledWith({
				supportItem: expect.objectContaining({
					description: "Access Community Social and Rec Activ - Standard",
					weekdayCode: "04_104_0125_6_1",
					weekdayRate: 73.58,
					weeknightCode: "04_103_0125_6_1",
					weeknightRate: 81.07,
					saturdayCode: "04_105_0125_6_1",
					saturdayRate: 103.54,
					sundayCode: "04_106_0125_6_1",
					sundayRate: 133.5
				})
			})
		);
		expect(
			screen.queryByRole("combobox", { name: "Start from the NDIS catalogue" })
		).not.toBeInTheDocument();
	});

	it("ticks group activity for a group support picked in the NDIS catalogue", async () => {
		render(<SupportItemForm />);

		await userEvent.click(
			screen.getByRole("combobox", { name: "Start from the NDIS catalogue" })
		);
		await userEvent.click(
			screen.getByRole("option", {
				name: "Group Activities - Standard (04_102_0136_6_1)"
			})
		);
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await waitFor(() =>
			expect(create).toHaveBeenCalledWith({
				supportItem: expect.objectContaining({
					description: "Group Activities - Standard",
					isGroup: true
				})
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

	it("warns that a code with no rate bills only clients with a custom rate", async () => {
		render(<SupportItemForm />);

		const message = /only Clients with a Saturday Custom Rate bill this code/;
		const [, , saturdayCode] =
			screen.getAllByPlaceholderText("XX_XXX_XXXX_X_X");
		await userEvent.type(saturdayCode, "01_013_0107_1_1");
		expect(screen.getByText(message)).toBeInTheDocument();

		await userEvent.type(screen.getAllByPlaceholderText("rate")[2], "90");
		expect(screen.queryByText(message)).not.toBeInTheDocument();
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

	it("locks the rate type and group setting of a Support Item in use", () => {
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
						sundayRate: null,
						usedBy: "2 Activities"
					} as never
				}
			/>
		);

		expect(screen.getByRole("combobox", { name: "Rate Type" })).toBeDisabled();
		expect(screen.getByRole("checkbox")).toBeDisabled();
		expect(
			screen.getAllByText(
				"Used by 2 Activities, so this can't change - create a new Support Item instead"
			)
		).toHaveLength(2);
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
