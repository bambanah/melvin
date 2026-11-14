import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	update: vi.fn(),
	supportItem: {} as Record<string, unknown>,
	customRates: [] as Record<string, unknown>[]
}));

vi.mock("next/router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/head", () => ({ default: () => null }));
vi.mock("react-toastify", () => ({
	toast: { success: vi.fn(), error: vi.fn() }
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({
			supportItem: {
				list: { invalidate: vi.fn() },
				byId: { invalidate: vi.fn() }
			}
		}),
		supportItem: {
			byId: { useQuery: () => ({ data: mocks.supportItem }) },
			getCustomRatesForItem: {
				useQuery: () => ({ data: mocks.customRates })
			},
			delete: {
				useMutation: () => ({
					mutateAsync: vi.fn().mockResolvedValue("Deleted")
				})
			},
			update: {
				useMutation: () => ({ mutateAsync: mocks.update, isPending: false })
			}
		},
		user: { fetch: { useQuery: () => ({ data: undefined }) } }
	}
}));

import SupportItemPage from "./support-item-page";

const item = (weekdayRate: string, saturdayRate: string | null) => ({
	id: "s1",
	description: "Self care",
	rateType: "HOUR",
	isGroup: false,
	weekdayCode: "01_011_0107_1_1",
	weekdayRate,
	weeknightCode: null,
	weeknightRate: null,
	saturdayCode: "01_013_0107_1_1",
	saturdayRate,
	sundayCode: null,
	sundayRate: null
});

describe("SupportItemPage", () => {
	beforeEach(() => {
		mocks.customRates = [];
		mocks.update.mockReset().mockResolvedValue({});
		vi.stubGlobal(
			"confirm",
			vi.fn(() => true)
		);
	});

	it("sets every Day Rate that has an NDIS cap to it in one click", async () => {
		mocks.supportItem = item("70", "100");
		render(<SupportItemPage supportItemId="s1" />);

		await userEvent.click(
			screen.getByRole("button", { name: /use ndis caps/i })
		);

		expect(confirm).toHaveBeenCalledWith(
			"Set Weekday to $73.58, Saturday to $103.54?"
		);
		expect(mocks.update).toHaveBeenCalledWith({
			supportItem: expect.objectContaining({
				id: "s1",
				weekdayRate: 73.58,
				weeknightCode: "",
				weeknightRate: null,
				saturdayRate: 103.54,
				sundayRate: null
			})
		});
	});

	it("warns that deleting also deletes the Clients' Custom Rates", async () => {
		mocks.supportItem = item("73.58", null);
		mocks.customRates = [
			{ id: "r1", client: { id: "c1", name: "Ann" }, weekdayRate: "70" },
			{ id: "r2", client: { id: "c2", name: "Sam" }, weekdayRate: "70" }
		];
		render(<SupportItemPage supportItemId="s1" />);

		await userEvent.click(
			screen.getByRole("button", { name: /support item actions/i })
		);
		await userEvent.click(screen.getByRole("menuitem", { name: /delete/i }));

		expect(confirm).toHaveBeenCalledWith(
			"Delete Self care? This also deletes the Custom Rates for Ann, Sam. This can't be undone."
		);
	});

	it("hides the action when every rate already equals its cap", () => {
		mocks.supportItem = item("73.58", "103.54");
		render(<SupportItemPage supportItemId="s1" />);

		expect(
			screen.queryByRole("button", { name: /use ndis caps/i })
		).not.toBeInTheDocument();
	});

	it("says a code with no rate bills only clients with a custom rate", () => {
		mocks.supportItem = item("73.58", null);
		render(<SupportItemPage supportItemId="s1" />);

		const row = (label: string) => screen.getByText(label).closest("tr");
		expect(row("Saturday")).toHaveTextContent("Client custom rates only");
		expect(row("Sunday")).toHaveTextContent("Same as weekday");
	});

	it("marks each client override against the NDIS cap", () => {
		mocks.supportItem = item("73.58", "103.54");
		mocks.customRates = [
			{
				id: "r1",
				client: { id: "c1", name: "Ann" },
				weekdayRate: "70",
				saturdayRate: null
			},
			{
				id: "r2",
				client: { id: "c2", name: "Sam" },
				weekdayRate: "73.58",
				saturdayRate: "110"
			},
			{
				id: "r3",
				client: { id: "c3", name: "Bo" },
				weekdayRate: "73.58",
				saturdayRate: null
			}
		];
		render(<SupportItemPage supportItemId="s1" />);

		const row = (name: string) => screen.getByText(name).closest("li");
		expect(row("Ann")).toHaveTextContent("Below NDIS cap");
		expect(row("Sam")).toHaveTextContent("Over NDIS cap");
		expect(row("Bo")).not.toHaveTextContent("NDIS cap");
	});
});
