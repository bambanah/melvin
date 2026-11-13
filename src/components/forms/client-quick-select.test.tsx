import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc", () => ({
	trpc: {
		clients: {
			list: {
				useQuery: () => ({
					data: {
						clients: [
							{ id: "c1", name: "Alex" },
							{ id: "c2", name: "Sam" },
							{ id: "c3", name: "Samira" }
						]
					}
				})
			}
		}
	}
}));

import { ClientQuickSelect } from "./client-quick-select";

describe("ClientQuickSelect", () => {
	it("picks the top match on Enter without submitting the form", async () => {
		const onChange = vi.fn();
		const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
		render(
			<form onSubmit={onSubmit}>
				<ClientQuickSelect onChange={onChange} />
			</form>
		);

		await userEvent.click(screen.getByTestId("client-search-input"));
		await userEvent.type(
			screen.getByPlaceholderText("Search clients..."),
			"sam{Enter}"
		);

		expect(onChange).toHaveBeenCalledWith("c2");
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("opens with the search box focused when defaultOpen is set", async () => {
		const onChange = vi.fn();
		render(<ClientQuickSelect onChange={onChange} defaultOpen />);

		await userEvent.keyboard("sam{Enter}");

		expect(onChange).toHaveBeenCalledWith("c2");
	});
});
