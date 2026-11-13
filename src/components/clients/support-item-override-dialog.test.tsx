import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "react-toastify";
import { describe, expect, it, vi } from "vitest";

const { addCustomRates } = vi.hoisted(() => ({
	addCustomRates: vi.fn().mockResolvedValue({})
}));

vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/forms/support-item-select", () => ({
	default: ({
		value,
		onValueChange
	}: {
		value: string;
		onValueChange: (value: string) => void;
	}) => (
		<select
			aria-label="support item"
			value={value}
			onChange={(e) => onValueChange(e.target.value)}
		>
			<option value="" />
			<option value="s1">Access Community</option>
		</select>
	)
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({
			supportItem: { getCustomRatesForClient: { invalidate: vi.fn() } }
		}),
		supportItem: {
			byId: {
				useQuery: (_: unknown, { enabled }: { enabled: boolean }) => ({
					data: enabled
						? {
								id: "s1",
								weekdayCode: "01_011_0107_1_1",
								weekdayRate: "70",
								weeknightCode: null,
								weeknightRate: null,
								saturdayCode: null,
								saturdayRate: null,
								sundayCode: null,
								sundayRate: null
							}
						: undefined
				})
			},
			addCustomRates: { useMutation: () => ({ mutateAsync: addCustomRates }) }
		}
	}
}));

import SupportItemOverrideDialog from "./support-item-override-dialog";

describe("SupportItemOverrideDialog", () => {
	it("flags a Custom Rate over the NDIS cap and sets it to the cap with 'Use cap'", async () => {
		const user = userEvent.setup();
		render(<SupportItemOverrideDialog clientId="c1" />);

		await user.click(screen.getByRole("button", { name: /Add Custom Rates/ }));
		await user.selectOptions(screen.getByLabelText("support item"), "s1");
		await user.type(screen.getByPlaceholderText("70.00"), "80");

		expect(screen.getByText(/Over NDIS cap \$73\.58/)).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Use cap" }));
		await user.click(screen.getByRole("button", { name: "Add Override" }));

		await waitFor(() =>
			expect(addCustomRates).toHaveBeenCalledWith({
				supportItemRates: expect.objectContaining({
					clientId: "c1",
					supportItemId: "s1",
					weekdayRate: 73.58
				})
			})
		);
	});

	it("toasts a refused add and keeps the dialog open", async () => {
		addCustomRates.mockRejectedValueOnce(
			new Error(
				"Access Community already has custom rates for this client - edit them instead"
			)
		);
		const user = userEvent.setup();
		render(<SupportItemOverrideDialog clientId="c1" />);

		await user.click(screen.getByRole("button", { name: /Add Custom Rates/ }));
		await user.selectOptions(screen.getByLabelText("support item"), "s1");
		await user.type(screen.getByPlaceholderText("70.00"), "72");
		await user.click(screen.getByRole("button", { name: "Add Override" }));

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Access Community already has custom rates for this client - edit them instead"
			)
		);
		expect(
			screen.getByRole("button", { name: "Add Override" })
		).toBeInTheDocument();
	});

	it("saves a rate typed then cleared as unset, not $0", async () => {
		addCustomRates.mockClear();
		const user = userEvent.setup();
		render(<SupportItemOverrideDialog clientId="c1" />);

		await user.click(screen.getByRole("button", { name: /Add Custom Rates/ }));
		await user.selectOptions(screen.getByLabelText("support item"), "s1");
		await user.type(screen.getByPlaceholderText("70.00"), "72");
		const [, , saturday] = screen.getAllByRole("textbox");
		await user.type(saturday, "90");
		await user.clear(saturday);
		await user.click(screen.getByRole("button", { name: "Add Override" }));

		await waitFor(() =>
			expect(addCustomRates).toHaveBeenCalledWith({
				supportItemRates: expect.objectContaining({
					weekdayRate: 72,
					saturdayRate: null
				})
			})
		);
	});

	it("refuses to add Custom Rates with every rate blank", async () => {
		addCustomRates.mockClear();
		const user = userEvent.setup();
		render(<SupportItemOverrideDialog clientId="c1" />);

		await user.click(screen.getByRole("button", { name: /Add Custom Rates/ }));
		await user.selectOptions(screen.getByLabelText("support item"), "s1");
		await user.click(screen.getByRole("button", { name: "Add Override" }));

		expect(
			await screen.findByText("Enter at least one rate")
		).toBeInTheDocument();
		expect(addCustomRates).not.toHaveBeenCalled();
	});
});
