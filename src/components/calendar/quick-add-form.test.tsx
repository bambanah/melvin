import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "react-toastify";
import { describe, expect, it, vi } from "vitest";

const { mutateAsync, onOpenChange } = vi.hoisted(() => ({
	mutateAsync: vi.fn(),
	onOpenChange: vi.fn()
}));

vi.mock("react-toastify", () => ({
	toast: { error: vi.fn(), success: vi.fn() }
}));

vi.mock("@/components/forms/client-select", () => ({
	default: ({ onValueChange }: { onValueChange: (v: string) => void }) => (
		<input
			aria-label="Client"
			onChange={(e) => onValueChange(e.target.value)}
		/>
	)
}));

vi.mock("@/components/forms/support-item-select", () => ({
	default: ({ onValueChange }: { onValueChange: (v: string) => void }) => (
		<input
			aria-label="Support Item"
			onChange={(e) => onValueChange(e.target.value)}
		/>
	)
}));

vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({}),
		activity: {
			add: { useMutation: () => ({ mutateAsync, isPending: false }) }
		},
		user: { fetch: { useQuery: () => ({ data: {} }) } },
		clients: { byId: { useQuery: () => ({ data: undefined }) } }
	}
}));

import QuickAddForm from "./quick-add-form";

describe("QuickAddForm", () => {
	it("shows the server's reason and stays open when the add is refused", async () => {
		mutateAsync.mockRejectedValue(new Error("Overlaps Ann 09:00 - 10:00"));
		const user = userEvent.setup();
		render(
			<QuickAddForm
				day={new Date("2026-11-10T00:00:00")}
				open
				onOpenChange={onOpenChange}
			/>
		);

		await user.type(screen.getByLabelText("Client"), "bob");
		await user.type(screen.getByLabelText("Support Item"), "item");
		await user.type(screen.getByLabelText(/Start Time/), "09:30");
		await user.type(screen.getByLabelText(/End Time/), "10:30");
		await user.click(screen.getByRole("button", { name: "Add Activity" }));

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith("Overlaps Ann 09:00 - 10:00")
		);
		expect(toast.success).not.toHaveBeenCalled();
		expect(onOpenChange).not.toHaveBeenCalled();
	});
});
