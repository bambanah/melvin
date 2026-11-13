import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";

const { updateCustomRate, deleteCustomRate } = vi.hoisted(() => ({
	updateCustomRate: vi.fn().mockResolvedValue({}),
	deleteCustomRate: vi.fn().mockResolvedValue({})
}));

vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({
			supportItem: { getCustomRatesForClient: { invalidate: vi.fn() } }
		}),
		supportItem: {
			deleteCustomRate: {
				useMutation: () => ({ mutateAsync: deleteCustomRate })
			},
			updateCustomRate: {
				useMutation: () => ({ mutateAsync: updateCustomRate })
			}
		}
	}
}));

import { CustomRatesRow } from "./custom-rates-row";

const rate = {
	id: "r1",
	weekdayRate: "80",
	weeknightRate: null,
	saturdayRate: null,
	sundayRate: null,
	supportItem: {
		description: "Access Community",
		weekdayCode: "01_011_0107_1_1",
		weeknightCode: null,
		saturdayCode: null,
		sundayCode: null
	}
} as unknown as ComponentProps<typeof CustomRatesRow>["rate"];

const renderRow = (customRate: typeof rate) =>
	render(
		<table>
			<tbody>
				<CustomRatesRow clientId="c1" rate={customRate} />
			</tbody>
		</table>
	);

describe("CustomRatesRow", () => {
	it("flags a saved Custom Rate over the NDIS cap, showing cents", () => {
		renderRow({ ...rate, weekdayRate: "73.6" } as unknown as typeof rate);

		expect(screen.getByText("$73.60")).toBeInTheDocument();
		expect(screen.getByText("Over NDIS cap")).toBeInTheDocument();
	});

	it("doesn't flag a saved Custom Rate at the NDIS cap", () => {
		renderRow({ ...rate, weekdayRate: "73.58" } as unknown as typeof rate);

		expect(screen.queryByText("Over NDIS cap")).not.toBeInTheDocument();
	});

	it("flags an edited Custom Rate over the NDIS cap and sets it to the cap with 'Use cap'", async () => {
		const user = userEvent.setup();
		renderRow(rate);

		await user.click(screen.getByRole("button", { name: "Edit" }));

		expect(screen.getByText(/Over NDIS cap \$73\.58/)).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Use cap" }));
		await user.click(screen.getByRole("button", { name: "Save" }));

		expect(updateCustomRate).toHaveBeenCalledWith({
			id: "r1",
			supportItemRates: expect.objectContaining({ weekdayRate: 73.58 })
		});
	});

	it("only deletes a Custom Rate once the user confirms", async () => {
		const user = userEvent.setup();
		const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false);
		renderRow(rate);

		await user.click(screen.getByRole("button", { name: "Delete" }));
		expect(confirm).toHaveBeenCalledWith(
			expect.stringContaining("Access Community")
		);
		expect(deleteCustomRate).not.toHaveBeenCalled();

		confirm.mockReturnValueOnce(true);
		await user.click(screen.getByRole("button", { name: "Delete" }));
		expect(deleteCustomRate).toHaveBeenCalledWith({ id: "r1" });
	});
});
