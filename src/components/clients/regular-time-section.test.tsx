import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { clear, toastError } = vi.hoisted(() => ({
	clear: vi.fn(),
	toastError: vi.fn()
}));

vi.mock("react-toastify", () => ({
	toast: { success: vi.fn(), error: toastError }
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({}),
		regularTime: { clear: { useMutation: () => ({ mutateAsync: clear }) } }
	}
}));

import type { ClientByIdOutput } from "@/server/api/routers/client-router";
import { RegularTimeSection } from "./regular-time-section";

const client = {
	id: "client-1",
	name: "Ann",
	regularTime: {
		startTime: new Date("1970-01-01T09:00:00"),
		endTime: new Date("1970-01-01T12:00:00"),
		supportItem: { id: "item-1", description: "Standard Support" },
		claimsTravel: false
	}
} as unknown as ClientByIdOutput;

describe("RegularTimeSection", () => {
	it("only clears once the user confirms", async () => {
		const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false);
		clear.mockResolvedValue(undefined);
		render(<RegularTimeSection client={client} />);
		const button = screen.getByRole("button", { name: "Clear regular time" });

		await userEvent.click(button);
		expect(confirm).toHaveBeenCalledWith(
			"Clear Ann's regular time? Ann will no longer appear in the Regular time tab."
		);
		expect(clear).not.toHaveBeenCalled();

		confirm.mockReturnValueOnce(true);
		await userEvent.click(button);
		expect(clear).toHaveBeenCalledWith({ clientId: "client-1" });
	});

	it("toasts the server's reason when clearing is refused", async () => {
		vi.spyOn(window, "confirm").mockReturnValueOnce(true);
		clear.mockRejectedValueOnce(new Error("Database unavailable"));
		render(<RegularTimeSection client={client} />);

		await userEvent.click(
			screen.getByRole("button", { name: "Clear regular time" })
		);

		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith("Database unavailable")
		);
	});
});
