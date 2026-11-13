import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { update } = vi.hoisted(() => ({
	update: vi.fn().mockResolvedValue({})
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

vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));
vi.mock("next/router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({
			supportItem: {
				list: { invalidate: vi.fn() },
				byId: { invalidate: vi.fn() }
			}
		}),
		supportItem: {
			create: { useMutation: () => ({ mutateAsync: vi.fn() }) },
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
});
