import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { update, create, toastError } = vi.hoisted(() => ({
	update: vi.fn().mockResolvedValue({}),
	create: vi.fn().mockResolvedValue({ id: "new1" }),
	toastError: vi.fn()
}));

const stubDomApisRadixNeeds = () => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
	Element.prototype.hasPointerCapture = () => false;
	Element.prototype.releasePointerCapture = () => {};
	Element.prototype.scrollIntoView = () => {};
};
stubDomApisRadixNeeds();

vi.mock("react-toastify", () => ({
	toast: { success: vi.fn(), error: toastError }
}));
vi.mock("next/router", () => ({
	useRouter: () => ({ push: vi.fn(), replace: vi.fn() })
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

const existingSupportItem = (changes: Record<string, unknown> = {}) =>
	({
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
		...changes
	}) as never;

const pickFromCatalogue = async (option: RegExp) => {
	await userEvent.click(
		screen.getByRole("combobox", { name: /ndis catalogue/i })
	);
	await userEvent.click(screen.getByRole("option", { name: option }));
};

describe("SupportItemForm", () => {
	it("sets a rate to its code's price limit", async () => {
		render(<SupportItemForm existingSupportItem={existingSupportItem()} />);

		await userEvent.click(
			screen.getByRole("button", { name: /use price limit/i })
		);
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
		await userEvent.click(screen.getByRole("button", { name: /fill blanks/i }));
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
	});

	it("fills the form from a support picked in the NDIS catalogue", async () => {
		render(<SupportItemForm />);

		await pickFromCatalogue(/04_104_0125_6_1/);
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
	});

	it("ticks group activity for a group support picked in the NDIS catalogue", async () => {
		render(<SupportItemForm />);

		await pickFromCatalogue(/04_102_0136_6_1/);
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await waitFor(() =>
			expect(create).toHaveBeenCalledWith({
				supportItem: expect.objectContaining({ isGroup: true })
			})
		);
	});

	it("clears a rate left blank instead of saving $0", async () => {
		render(
			<SupportItemForm
				existingSupportItem={existingSupportItem({
					saturdayCode: "01_011_0107_1_1",
					saturdayRate: "90"
				})}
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
		render(<SupportItemForm existingSupportItem={existingSupportItem()} />);

		await userEvent.click(screen.getByRole("button", { name: "Update" }));

		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith("Support Item not found")
		);
	});

	it("locks the rate type and group setting of a Support Item in use", () => {
		render(
			<SupportItemForm
				existingSupportItem={existingSupportItem({ usedBy: "2 Activities" })}
			/>
		);

		expect(screen.getByRole("combobox", { name: "Rate Type" })).toBeDisabled();
		expect(screen.getByRole("checkbox")).toBeDisabled();
	});
});
