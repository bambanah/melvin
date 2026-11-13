import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/clients/regular-time-section", () => ({
	RegularTimeSection: () => null
}));
vi.mock("@/components/clients/custom-rates-table", () => ({
	default: () => null
}));
vi.mock("@/components/clients/support-item-override-dialog", () => ({
	default: () => null
}));
vi.mock("@/components/invoices/invoice-list", () => ({ default: () => null }));
vi.mock("@/lib/trpc", () => {
	const mutation = { useMutation: () => ({ mutateAsync: vi.fn() }) };
	return {
		trpc: {
			useUtils: () => ({}),
			clients: {
				byId: {
					useQuery: () => ({
						data: {
							id: "c1",
							name: "Ann",
							number: "",
							billTo: "",
							active: true,
							regularTime: null
						}
					})
				},
				delete: mutation,
				update: mutation
			}
		}
	};
});

import ClientPage from "./client-page";

describe("ClientPage", () => {
	it("treats a blanked participant number and Bill To as not set", () => {
		render(<ClientPage clientId="c1" />);

		expect(screen.getByText("Bill to Ann")).toBeInTheDocument();
		const number = screen.getByText("Participant number").parentElement!;
		expect(within(number).getByText("Not set")).toBeInTheDocument();
	});

	it("names the Client in the delete confirmation", async () => {
		const user = userEvent.setup();
		const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
		render(<ClientPage clientId="c1" />);

		await user.click(screen.getByRole("button", { name: "Client actions" }));
		await user.click(screen.getByText("Delete"));

		expect(confirm).toHaveBeenCalledWith("Delete Ann? This can't be undone.");
	});

	it("links Log activity to the form prefilled with this Client", async () => {
		const user = userEvent.setup();
		render(<ClientPage clientId="c1" />);

		await user.click(screen.getByRole("button", { name: "Client actions" }));
		const href = screen
			.getByText("Log activity")
			.closest("a")!
			.getAttribute("href")!;

		const params = new URL(href, "http://x").searchParams;
		expect(href.startsWith("/dashboard/activities/create?")).toBe(true);
		expect(params.get("client")).toBe("c1");
		expect(params.get("redirectUrl")).toBe("/dashboard/clients/c1");
	});
});
