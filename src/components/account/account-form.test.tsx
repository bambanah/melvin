import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { update, toastSuccess, toastError } = vi.hoisted(() => ({
	update: vi.fn().mockResolvedValue({}),
	toastSuccess: vi.fn(),
	toastError: vi.fn()
}));

vi.mock("react-toastify", () => ({
	toast: { success: toastSuccess, error: toastError }
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({ user: { fetch: { invalidate: vi.fn() } } }),
		user: { update: { useMutation: () => ({ mutateAsync: update }) } },
		supportItem: { list: { useQuery: () => ({ data: { supportItems: [] } }) } }
	}
}));

import AccountForm from "./account-form";

const existingUser = { name: "Sam" } as Parameters<
	typeof AccountForm
>[0]["existingUser"];

describe("AccountForm", () => {
	it("confirms the save", async () => {
		render(<AccountForm existingUser={existingUser} />);

		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() =>
			expect(toastSuccess).toHaveBeenCalledWith("Account saved")
		);
	});

	it("toasts the server's reason when the save is refused", async () => {
		update.mockRejectedValueOnce(new Error("Database unavailable"));
		render(<AccountForm existingUser={existingUser} />);

		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith("Database unavailable")
		);
	});

	it("clears a saved ABN that is blanked", async () => {
		render(
			<AccountForm
				existingUser={{ ...existingUser, abn: BigInt("51824753556") }}
			/>
		);

		await userEvent.clear(screen.getByLabelText("ABN"));
		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() =>
			expect(update).toHaveBeenCalledWith({
				user: expect.objectContaining({ abn: null })
			})
		);
	});

	it("clears a saved Default Support Item", async () => {
		render(
			<AccountForm
				existingUser={{ ...existingUser, defaultSupportItemId: "item-1" }}
			/>
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Clear Default Support Item" })
		);
		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() =>
			expect(update).toHaveBeenCalledWith({
				user: expect.objectContaining({ defaultSupportItemId: null })
			})
		);
		expect(
			screen.queryByRole("button", { name: "Clear Default Support Item" })
		).toBeNull();
	});
});
