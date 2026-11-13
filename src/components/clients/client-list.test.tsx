import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc", () => ({
	trpc: {
		clients: {
			list: {
				useQuery: () => ({
					data: {
						clients: [
							{
								id: "c1",
								name: "Ann",
								number: null,
								invoiceNumberPrefix: "ANN-",
								active: true,
								_count: { invoices: 2 }
							},
							{
								id: "c2",
								name: "Bob",
								number: null,
								invoiceNumberPrefix: null,
								active: true,
								_count: { invoices: 0 }
							}
						]
					}
				})
			}
		}
	}
}));

vi.mock("@/components/shared/delete-entity-button", () => ({
	DeleteEntityButton: () => null
}));

import ClientList from "./client-list";

describe("ClientList", () => {
	it("shows the invoice prefix pattern only for Clients with a prefix", () => {
		render(<ClientList />);

		const rows = screen.getAllByRole("row");
		const annRow = rows.find((row) => row.textContent?.includes("Ann"));
		const bobRow = rows.find((row) => row.textContent?.includes("Bob"));

		expect(annRow?.textContent).toContain("ANN-##");
		expect(bobRow?.textContent).not.toContain("##");
	});
});
