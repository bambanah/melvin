import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { create, replace } = vi.hoisted(() => ({
	create: vi.fn().mockResolvedValue({ id: "new-client" }),
	replace: vi.fn()
}));

vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));
vi.mock("next/router", () => ({
	useRouter: () => ({ replace, back: vi.fn() })
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({ clients: { list: { invalidate: vi.fn() } } }),
		clients: {
			create: { useMutation: () => ({ mutateAsync: create }) },
			update: { useMutation: () => ({ mutateAsync: vi.fn() }) }
		}
	}
}));

import ClientForm from "./client-form";

describe("ClientForm", () => {
	it("opens the new Client's page after creating it", async () => {
		render(<ClientForm />);

		await userEvent.type(screen.getByLabelText(/Participant Name/), "Sam");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await waitFor(() =>
			expect(replace).toHaveBeenCalledWith("/dashboard/clients/new-client")
		);
	});
});
