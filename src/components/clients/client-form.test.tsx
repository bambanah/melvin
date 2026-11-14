import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { create, replace, back } = vi.hoisted(() => ({
	create: vi.fn().mockResolvedValue({ id: "new-client" }),
	replace: vi.fn(),
	back: vi.fn()
}));

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("react-toastify", () => ({
	toast: { success: vi.fn(), error: toastError }
}));
vi.mock("next/router", () => ({
	useRouter: () => ({ replace, back })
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
	beforeEach(() => replace.mockClear());

	it("opens the new Client's page after creating it", async () => {
		render(<ClientForm />);

		await userEvent.type(screen.getByLabelText(/Participant Name/), "Sam");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await waitFor(() =>
			expect(replace).toHaveBeenCalledWith("/dashboard/clients/new-client")
		);
	});

	it("goes back to the previous page on Cancel", async () => {
		render(<ClientForm />);

		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

		expect(back).toHaveBeenCalled();
	});

	it("toasts the server's reason when the save is refused", async () => {
		create.mockRejectedValueOnce(new Error("Database unavailable"));
		render(<ClientForm />);

		await userEvent.type(screen.getByLabelText(/Participant Name/), "Sam");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith("Database unavailable")
		);
		expect(replace).not.toHaveBeenCalled();
	});

	it("refuses an invoice email that isn't an email address", async () => {
		create.mockClear();
		render(<ClientForm />);

		await userEvent.type(screen.getByLabelText(/Participant Name/), "Sam");
		await userEvent.type(screen.getByLabelText(/Invoice Email/), "sam@");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		expect(
			await screen.findByText("Must be an email address")
		).toBeInTheDocument();
		expect(create).not.toHaveBeenCalled();
	});

	it("refuses a participant number that isn't 9 digits", async () => {
		create.mockClear();
		render(<ClientForm />);

		await userEvent.type(screen.getByLabelText(/Participant Name/), "Sam");
		await userEvent.type(
			screen.getByLabelText(/Participant Number/),
			"43012345"
		);
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		expect(await screen.findByText("Must be 9 digits")).toBeInTheDocument();
		expect(create).not.toHaveBeenCalled();
	});

	it("saves a participant number typed with spaces as its digits", async () => {
		create.mockClear();
		render(<ClientForm />);

		await userEvent.type(screen.getByLabelText(/Participant Name/), "Sam");
		await userEvent.type(
			screen.getByLabelText(/Participant Number/),
			"430 123 456"
		);
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await waitFor(() =>
			expect(create).toHaveBeenCalledWith({
				client: expect.objectContaining({ number: "430123456" })
			})
		);
	});

	it("refuses a negative travel distance, time or rate", async () => {
		create.mockClear();
		render(<ClientForm />);

		await userEvent.type(screen.getByLabelText(/Participant Name/), "Sam");
		await userEvent.type(screen.getByLabelText(/Distance to Client/), "-15");
		await userEvent.type(screen.getByLabelText(/Travel Time to Client/), "-20");
		await userEvent.type(screen.getByLabelText(/Transit Rate/), "-1");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		expect(await screen.findAllByText("Must be positive")).toHaveLength(3);
		expect(create).not.toHaveBeenCalled();
	});
});
