import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = {
	pathname: "/dashboard/activities",
	query: {} as Record<string, string>,
	replace: vi.fn()
};
const listQuery = vi.fn();
let listResult: unknown = { isSuccess: false };

vi.stubGlobal(
	"IntersectionObserver",
	class {
		observe() {}
		disconnect() {}
	}
);

vi.mock("next/router", () => ({ useRouter: () => router }));
vi.mock("@/components/shared/use-rate-context", () => ({
	useRateContext: () => ({})
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		clients: {
			list: {
				useQuery: () => ({
					data: { clients: [{ id: "c1", name: "Ann" }] }
				})
			}
		},
		activity: {
			list: {
				useInfiniteQuery: (input: unknown) => {
					listQuery(input);
					return listResult;
				}
			}
		}
	}
}));

import ActivityList from "./activity-list";

describe("ActivityList", () => {
	beforeEach(() => {
		listQuery.mockClear();
		listResult = { isSuccess: false };
		router.query = {};
		router.replace.mockClear();
	});

	it("lists every Client's Activities when no Client is chosen", () => {
		render(<ActivityList />);

		expect(listQuery).toHaveBeenLastCalledWith(
			expect.objectContaining({ clientId: undefined })
		);
		expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
	});

	it("filters to the Client in the URL", () => {
		router.query = { client: "c1" };
		render(<ActivityList />);

		expect(listQuery).toHaveBeenLastCalledWith(
			expect.objectContaining({ clientId: "c1" })
		);
		expect(
			screen.getByRole("combobox", { name: "Client filter" })
		).toHaveTextContent("Ann");
		expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
	});

	it("keeps the Unassigned filter in the URL alongside the Client", async () => {
		router.query = { client: "c1" };
		render(<ActivityList />);

		await userEvent.click(screen.getByRole("button", { name: "UNASSIGNED" }));

		expect(router.replace).toHaveBeenCalledWith(
			expect.objectContaining({
				query: { client: "c1", assigned: "unassigned" }
			}),
			undefined,
			{ shallow: true }
		);
	});

	it("filters to unassigned Activities from the URL", () => {
		router.query = { assigned: "unassigned" };
		render(<ActivityList />);

		expect(listQuery).toHaveBeenLastCalledWith(
			expect.objectContaining({ assigned: false })
		);
	});

	it("adds a new Activity for the filtered Client and returns to the filters", () => {
		router.query = { client: "c1", assigned: "unassigned" };
		render(<ActivityList />);

		const href = new URL(
			screen.getByRole("link", { name: /add/i }).getAttribute("href")!,
			"http://x"
		);
		expect(href.pathname).toBe("/dashboard/activities/create");
		expect(href.searchParams.get("client")).toBe("c1");
		expect(href.searchParams.get("redirectUrl")).toBe(
			"/dashboard/activities?client=c1&assigned=unassigned"
		);
	});

	it("links each invoiced Activity to its invoice and status", () => {
		const activity = {
			date: new Date("2026-11-02"),
			startTime: new Date("1970-01-01T09:00:00Z"),
			endTime: new Date("1970-01-01T10:00:00Z"),
			supportItem: { description: "Community access" },
			client: { id: "c1", name: "Ann" }
		};
		listResult = {
			isSuccess: true,
			data: {
				pages: [
					{
						activities: [
							{
								...activity,
								id: "a1",
								invoice: {
									id: "i1",
									invoiceNo: "ANN-3",
									displayInvoiceNo: "ANN-3a",
									status: "SENT"
								}
							},
							{ ...activity, id: "a2", invoice: null }
						]
					}
				]
			}
		};
		render(<ActivityList />);

		expect(screen.getByRole("link", { name: /ANN-3a/ })).toHaveAttribute(
			"href",
			"/dashboard/invoices/i1"
		);
		expect(screen.getByText("SENT")).toBeInTheDocument();
		expect(screen.getAllByRole("link", { name: /ANN-3/ })).toHaveLength(1);
	});
});
